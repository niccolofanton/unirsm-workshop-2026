// Scena della distanza: un'esplosione di luce prismatica che cresce quando ci si avvicina.
// 1) una mappa polare (angolo × raggio) disegna petali e raggi; 2) lo schermo la legge più volte,
// una per "lunghezza d'onda" dal giallo al blu, e così nasce la dispersione; 3) sopra, la point cloud.
import { THREE_URL, NOISE, rng } from './flowers.js';

let T;
const SHAPE = NOISE + /* glsl */`
// quanto arriva lontano la luce nella direzione c (sei petali irregolari)
float petalR(vec2 c, float t, float s){
  float a=atan(c.y,c.x);
  float six=pow(max(.0001,.5+.5*cos(a*6.+s*2.1+sin(t*.2+s)*.4)),.8);
  float n=vnoise(vec3(c*1.9+s*9.,t*.16)), j=vnoise(vec3(c*6.5+s*3.,t*.22)), k=vnoise(vec3(c*26.+s*5.,t*.3));
  return .24+.52*six*(.35+.95*n)+.26*(j-.5)+.11*(k-.5);
}
vec2 rot2(vec2 c, float a){ return vec2(c.x*cos(a)-c.y*sin(a),c.x*sin(a)+c.y*cos(a)); }
`;
const CY = 0.12; // il centro sta un po' sopra la metà: sotto c'è la barra di collegamento

let open = null;
export const close = () => open?.();

export async function start(host, ch, _save, sensor) {
  open?.();
  const el = document.createElement('div');
  el.className = 'scene3d embed prism';
  el.innerHTML = `<canvas></canvas><div class="prism-hud"><div class="ph-val mono"></div><div class="ph-bar"><i></i></div><div class="ph-lab mono"></div></div>`;
  host.appendChild(el);
  const q = (s) => el.querySelector(s);
  const ac = new AbortController();
  let raf = 0, closed = false, renderer = null, rt = null;
  const stop = () => {
    if (closed) return;
    closed = true;
    if (open === stop) open = null;
    cancelAnimationFrame(raf);
    ac.abort();
    rt?.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    el.remove();
  };
  open = stop;
  window.addEventListener('hashchange', stop, { signal: ac.signal });

  const v = (value) => ({ value });
  let polarS, polarC, mainS, U, uniforms;
  try {
    T ??= await import(THREE_URL);
    if (closed) return true;
    renderer = new T.WebGLRenderer({ canvas: q('canvas'), powerPreference: 'high-performance' });
    renderer.autoClear = false;
    rt = new T.WebGLRenderTarget(2048, 224, { type: T.HalfFloatType, depthBuffer: false, wrapS: T.RepeatWrapping });
    U = uniforms = { uT: v(0), uN: v(0), uE: v(0), uS: v(0.4), uRot: v(0), uAsp: v(1), uPx: v(1), tex: v(rt.texture) };
    const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
    const quad = (frag) => {
      const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false }));
      m.frustumCulled = false;
      const s = new T.Scene();
      s.add(m);
      return s;
    };
    polarC = new T.Camera();
    polarS = quad(`varying vec2 vUv; uniform float uT,uN,uE; ${SHAPE}
      void main(){
        float a=vUv.x*6.2831853, rho=vUv.y*1.3, I=0.;
        for(int i=0;i<3;i++){ float s=float(i);
          vec2 c=vec2(cos(a+s*.37+uT*.03*(s-1.)),sin(a+s*.37+uT*.03*(s-1.)));
          float R=petalR(c,uT,s)*(1.-.12*s), q=rho/R;
          float inside=smoothstep(1.03,.96,q);
          float broad=vnoise(vec3(c*9.+s*7.,uT*.25+q*.5)), mid=vnoise(vec3(c*34.+s*3.,uT*.35+q*.4)), fine=vnoise(vec3(c*110.,s+q*.25+uT*.2));
          float streak=pow(broad,2.6)*1.9*(.12+1.5*mid*mid)*(.3+1.5*fine*fine);
          float rim=exp(-(1.-min(q,1.))*(7.+9.*mid))*pow(vnoise(vec3(c*5.+s*13.,uT*.2)),1.6)*(.25+1.8*mid*mid)*(.5+fine);
          I+=inside*(streak*(.28+.5*smoothstep(0.,.8,q)*(1.-.5*q))+rim*3.)*(1.-.22*s);
        }
        gl_FragColor=vec4(I,0.,0.,1.);
      }`);
    mainS = quad(`varying vec2 vUv; uniform sampler2D tex; uniform float uT,uN,uE,uS,uRot,uAsp; ${SHAPE}
      vec3 spec(float s){ vec3 y=vec3(1.,.5,.1), w=vec3(1.), b=vec3(.16,.2,1.); return s<.5?mix(y,w,smoothstep(.15,.5,s)):mix(w,b,smoothstep(.5,.85,s)); }
      void main(){
        vec2 p=(vUv-.5)*2.*vec2(uAsp,1.); p.y-=${CY};
        p+=vnoise3(vec3(p*3.2,uT*.9)).xy*uE*.07;
        float r=length(p), rho=r/uS, a=atan(p.y,p.x)+uRot, dith=h31(vec3(gl_FragCoord.xy,floor(uT*24.)));
        vec3 col=vec3(0.); float disp=.2+.08*uN+.2*uE;
        const int N=18;
        for(int i=0;i<N;i++){ float s=(float(i)+dith)/float(N), k=s-.5;
          float ri=rho*(1.-k*disp);
          float th=a/6.2831853+k*(.003+.007*rho);
          float I=ri<1.28?texture2D(tex,vec2(th,ri/1.3)).r:0.;
          col+=spec(s)*I; }
        col*=2.5/float(N);
        // noise: muovendosi la luce si sfalda
        float f=fbm(vec3(p*3.4,uT*.35)); col*=mix(1.,smoothstep(uE*.5-.06,uE*.5+.08,f)*1.15,smoothstep(.03,.15,uE));
        col=mix(vec3(dot(col,vec3(.33))),col,1.7); col=max(col,0.)*(.6+.75*uN);
        vec3 blue=vec3(.14,.16,1.);
        col+=vec3(1.,.97,.93)*(exp(-rho*8.5)*(1.6+2.4*uN)+.012*(.4+uN)/(rho*rho+.02));
        col+=blue*(.12+.14*uN)*exp(-r*1.9/(uS+.25));
        col+=vec3(1.,.62,.15)*.05*uN*exp(-pow((rho-.75)*3.,2.));
        col=1.-exp(-col*1.15);
        col*=1.-dot(vUv-.5,vUv-.5)*.5;
        col+=(dith-.5)*(.04+.05*uE);
        gl_FragColor=vec4(col,1.);
      }`);

    const rand = rng(5), NP = 16000, g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(NP * 3), 3));
    g.setAttribute('seed', new T.BufferAttribute(Float32Array.from({ length: NP * 3 }, rand), 3));
    const pts = new T.Points(g, new T.ShaderMaterial({
      uniforms: U, transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `uniform float uT,uN,uE,uS,uRot,uAsp,uPx; attribute vec3 seed; varying vec3 vC; varying float vA; ${SHAPE}
        void main(){
          float a=seed.x*6.2831853; vec2 c=vec2(cos(a),sin(a));
          float R=petalR(c,uT,0.), q=fract(seed.y+uT*(.015+.07*uN)*(.3+seed.z)); // scorrono verso l'esterno
          float rr=R*(.15+.92*sqrt(q));
          float fly=uE*(.1+1.5*seed.z*seed.z*seed.z);
          vec2 p=rot2(c,-uRot)*(rr*uS+fly);
          vec3 n=vnoise3(vec3(p*2.6,uT*.35+seed.z)); p+=n.xy*(.015+.05*uS+uE*.34);
          float depth=.6+.8*fract(seed.z*13.);
          vC=seed.z<.5?vec3(.75,.8,1.):seed.z<.8?vec3(.3,.33,1.):vec3(1.,.7,.2);
          vA=smoothstep(0.,.1,q)*smoothstep(1.,.8,q)*(.06+.14*uN)+uE*.85*(.3+.7*fract(seed.x*37.));
          gl_Position=vec4(p.x/uAsp,p.y+${CY},0.,1.);
          gl_PointSize=uPx*depth*(1.4+1.6*fract(seed.y*17.)+uE*1.6);
        }`,
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(vC,min(1.,vA)*smoothstep(.5,.1,d)); }',
    }));
    pts.frustumCulled = false;
    pts.renderOrder = 1;
    mainS.add(pts);
  } catch (err) {
    console.error(err);
    stop();
    return false;
  }

  let last = performance.now(), n = 0, e = 0, w = 0, h = 0, dpr = Math.min(1.5, devicePixelRatio || 1), slow = 0, lab = '';
  const loop = (now) => {
    if (closed) return;
    raf = requestAnimationFrame(loop);
    const cw = el.clientWidth, chh = el.clientHeight;
    if (!cw || !chh) return;
    const dt = Math.min(0.12, Math.max(0.001, (now - last) / 1000));
    last = now;
    slow = dt > 0.04 && dt < 0.12 ? slow + dt : Math.max(0, slow - dt);
    let fit = cw !== w || chh !== h;
    if (slow > 1.5 && dpr > 0.75) { dpr = Math.max(0.75, dpr - 0.25); slow = 0; fit = true; }
    if (fit) {
      w = cw; h = chh;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      U.uAsp.value = w / h;
      U.uPx.value = dpr;
    }

    const live = !!sensor.present(ch), target = live ? ch.norm : 0;
    const prev = n;
    n += (target - n) * (1 - Math.exp(-dt / (live ? 0.16 : 0.6)));
    const speed = Math.abs(n - prev) / dt;
    const eT = Math.min(1, Math.max(0, speed - 0.12) * 1.1);
    e += (eT - e) * (1 - Math.exp(-dt / (eT > e ? 0.2 : 1.1))); // sale morbido, scende piano: niente lampi

    U.uT.value += dt;
    U.uN.value = n;
    U.uE.value = e;
    U.uS.value = (0.3 + 1.0 * Math.pow(n, 1.2)) * Math.min(1, (w / h) * 0.95) * (1 + 0.015 * Math.sin(U.uT.value * 1.6));
    U.uRot.value = (U.uRot.value + dt * (0.03 + 0.3 * n * n)) % (Math.PI * 2);

    renderer.setRenderTarget(rt);
    renderer.render(polarS, polarC);
    renderer.setRenderTarget(null);
    renderer.render(mainS, polarC);

    const L = ch.raw == null ? 'COLLEGA L\'HC-SR04' : !live ? 'FUORI PORTATA / NESSUNA ECO' : n > 0.66 ? 'VICINO' : n > 0.33 ? 'MEDIO' : 'LONTANO';
    const val = live ? `${ch.smooth.toFixed(1)} cm` : '— cm';
    if (q('.ph-val').textContent !== val) q('.ph-val').textContent = val;
    if (L !== lab) q('.ph-lab').textContent = lab = L;
    q('.ph-bar i').style.transform = `scaleX(${n.toFixed(3)})`;
  };
  raf = requestAnimationFrame(loop);
  return true;
}
