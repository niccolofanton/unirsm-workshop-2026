// Scena del PIR: un branco di pesciolini nuota formando una sfera. Se qualcosa si muove scappano
// ovunque e si sfaldano in punti; nella quiete, piano piano, tornano insieme.
import { loadThree, NOISE, COL, BG, Builder, samplePoints, rng } from './flowers.js';

let T;
const FLOOR = -5.6, TAU = Math.PI * 2;
const KINDS = [ // quanti, dorso, pancia, pinne
  [400, COL.blue, COL.pale, COL.deep],
  [190, COL.deep, COL.blue, COL.yellow],
  [210, COL.pale, COL.grey, COL.blue],
  [70, COL.yellow, COL.gold, COL.pale],
];
const N = KINDS.reduce((s, k) => s + k[0], 0);
const M = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) =>
  new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));

// pesce gonfio lungo circa 1, muso verso -z
function fishGeo(back, belly, fin) {
  const b = new Builder(), ball = new T.SphereGeometry(1, 14, 10), low = new T.SphereGeometry(1, 8, 6);
  b.add(ball, M(0, 0.02, -0.08, 0.2, 0.25, 0.4), back);
  b.add(ball, M(0, -0.05, -0.12, 0.185, 0.2, 0.35), belly);
  b.add(low, M(0, 0, 0.3, 0.07, 0.1, 0.16), back);
  for (const s of [-1, 1]) {
    b.add(low, M(0, s * 0.13, 0.47, 0.035, 0.09, 0.19, s * -0.75), fin);       // coda
    b.add(low, M(s * 0.22, -0.07, -0.06, 0.12, 0.025, 0.08, 0, s * -0.5, s * -0.5), fin); // pinne
    b.add(low, M(s * 0.15, 0.07, -0.33, 0.07), '#ffffff').add(low, M(s * 0.19, 0.075, -0.355, 0.04), '#08080c'); // occhi
  }
  b.add(low, M(0, 0.25, 0, 0.03, 0.11, 0.16, -0.3), fin);
  return b.build();
}

// coralli e anemoni gonfi sul fondo
function reefGeo(kind) {
  const b = new Builder(), ball = new T.SphereGeometry(1, 14, 10), tube = new T.CapsuleGeometry(1, 2, 5, 12), r = rng(11 + kind);
  if (kind === 0) for (let i = 0; i < 9; i++) { // anemone
    const a = i * 2.4, d = i ? 0.42 : 0, x = Math.cos(a) * d, z = Math.sin(a) * d;
    b.add(tube, M(x, 0.45, z, 0.085, 0.24, 0.085, z * 0.7, 0, -x * 0.7), i % 2 ? COL.blue : COL.deep).add(ball, M(x * 1.6, 0.98, z * 1.6, 0.12), COL.yellow);
  }
  if (kind === 1) for (let i = 0; i < 7; i++) b.add(ball, M((r() - 0.5) * 1.1, 0.1 + r() * 0.35, (r() - 0.5) * 1.1, 0.25 + r() * 0.25), i % 3 ? COL.grey : COL.pale); // sassi tondi
  if (kind === 2) for (let i = 0; i < 4; i++) { // canne
    const h = 0.6 + r() * 0.9, x = (r() - 0.5) * 0.8, z = (r() - 0.5) * 0.8;
    b.add(tube, M(x, h * 0.5, z, 0.15, h * 0.3, 0.15), i % 2 ? COL.pale : COL.blue).add(ball, M(x, h * 1.07, z, 0.11, 0.07, 0.11), COL.dark);
  }
  return b.build();
}

function build(renderer) {
  const v = (value) => ({ value });
  const U = { uTime: v(0), uE: v(0), uSwim: v(0), uPx: v(1) };
  const scene = new T.Scene();
  scene.background = new T.Color(BG);
  scene.fog = new T.FogExp2(BG, 0.034);
  const camera = new T.PerspectiveCamera(42, 1, 0.1, 120);
  scene.add(new T.HemisphereLight(0xaab4ff, 0x10101a, 1.2));
  const key = new T.DirectionalLight(0xfff4e2, 2.5);
  key.position.set(-5, 13, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 34 });
  key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03; key.shadow.radius = 5;
  const rim = new T.DirectionalLight(0x4a4dff, 3);
  rim.position.set(7, 3, -9);
  const heart = new T.PointLight(0x4a4dff, 45, 16, 2); // bagliore nel cuore del branco
  scene.add(key, rim, heart);

  const make = (fish) => {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    m.customProgramCacheKey = () => 'shoal-' + fish;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime,uSwim; varying vec3 vL,vW; varying float vSd; ${fish ? 'attribute float ph;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vL=position; vSd=${fish ? 'ph' : 'fract(instanceMatrix[3].x*.37)'};
          ${fish ? 'transformed.x+=sin(uSwim+ph*40.-position.z*5.)*.16*(position.z+.45)*(position.z+.45);' : 'transformed.x+=sin(uTime*.9+vSd*20.+position.y)*.05*position.y*position.y;'}
          vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime,uE; varying vec3 vL,vW; varying float vSd;${NOISE}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float thr=max(thrE(uE,${fish ? '.5' : '.3'}),1.-smoothstep(1.5,4.,distance(cameraPosition,vW)));
          if(thr>.01){ float dn=fbm(vL*${fish ? '5.' : '2.2'}+vSd*50.+vec3(0.,-uTime*.35,0.)); if(dn<thr) discard;
            totalEmissiveRadiance+=mix(vec3(.12,.14,1.),vec3(1.,.62,.1),step(.72,vSd))*(1.-smoothstep(0.,.07,dn-thr))*min(1.,uE*1.5)*1.4; }`);
    };
    return m;
  };

  // --- pesci
  const rand = rng(21), fishMat = make(true), meshes = [];
  const FRAG = 'varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5); if(d>.5||vA<.01) discard; gl_FragColor=vec4(vC*1.4,min(1.,vA)*smoothstep(.5,.1,d)); }';
  const points = (g, attr, body) => {
    const p = new T.Points(g, new T.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fragmentShader: FRAG,
      vertexShader: `uniform float uTime,uE,uPx; attribute vec3 seed; ${attr} varying vec3 vC; varying float vA; ${NOISE}
        void main(){ vec3 p=position; float size=.03; vA=0.; vC=vec3(.6,.65,1.); ${body}
          vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(uPx*size/-mv.z,1.,16.); vA*=smoothstep(.6,3.,-mv.z); }`,
    }));
    p.frustumCulled = false;
    scene.add(p);
  };
  const seeds = (n) => new T.BufferAttribute(Float32Array.from({ length: n * 3 }, rand), 3);
  for (const [n, ...cols] of KINDS) {
    const g = fishGeo(...cols);
    g.setAttribute('ph', new T.InstancedBufferAttribute(Float32Array.from({ length: n }, rand), 1));
    const m = new T.InstancedMesh(g, fishMat, n);
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    scene.add(m);
    meshes.push(m);
    // ogni pesce ha la sua nuvola, che scappando resta indietro come una scia
    const PN = 34, s = samplePoints(g, PN, rand), pg = new T.InstancedBufferGeometry();
    pg.instanceCount = n;
    pg.setAttribute('position', new T.BufferAttribute(s.pos, 3));
    pg.setAttribute('color', new T.BufferAttribute(s.col, 3));
    pg.setAttribute('seed', seeds(PN));
    pg.setAttribute('im', m.instanceMatrix);
    points(pg, 'attribute vec3 color; attribute mat4 im;', `
      p.z+=seed.x*seed.x*uE*4.5; p=(im*vec4(p,1.)).xyz; p+=vnoise3(p*.9+vec3(0.,-uTime*.5,seed.y))*uE*(.15+.9*seed.x);
      vC=mix(color,seed.y<.7?vec3(.3,.33,1.):vec3(1.,.66,.15),.5); size=.03+.03*seed.z; vA=uE*(.9-.6*seed.x);`);
  }

  // la sagoma del branco resta un attimo sospesa e si disperde
  const nG = 9000, gp = new Float32Array(nG * 3);
  for (let i = 0; i < nG; i++) {
    const y = rand() * 2 - 1, a = rand() * TAU, r = 2.4 + 1.3 * rand(), c = Math.sqrt(1 - y * y);
    gp.set([Math.cos(a) * c * r, y * r, Math.sin(a) * c * r], i * 3);
  }
  const gg = new T.BufferGeometry();
  gg.setAttribute('position', new T.BufferAttribute(gp, 3));
  gg.setAttribute('seed', seeds(nG));
  points(gg, '', `float a=uTime*.35; p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz; p*=1.+uE*seed.x*seed.x*1.6; p+=vnoise3(p*.5+vec3(0.,uTime*.25,seed.z))*(.25+uE*1.9);
    vC=seed.y<.72?vec3(.3,.34,1.):seed.y<.9?vec3(.8,.83,1.):vec3(1.,.66,.15); size=.022+.03*seed.z; vA=.05+uE*.6;`);
  // plancton
  const nD = 1800, dg = new T.BufferGeometry();
  dg.setAttribute('position', new T.BufferAttribute(new Float32Array(nD * 3), 3));
  dg.setAttribute('seed', seeds(nD));
  points(dg, '', `p=(seed-.5)*vec3(34.,16.,30.); p.y=mod(p.y+uTime*(.08+.15*seed.x)+8.,16.)-${(-FLOOR).toFixed(1)}; p+=vnoise3(p*.25+uTime*.12)*(.6+uE*2.); size=.025+.02*seed.z; vA=.16+.2*uE;`);

  // --- fondale
  const ground = new T.Mesh(new T.CircleGeometry(60, 64).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x1a1d30, roughness: 1 }));
  ground.position.y = FLOOR;
  ground.receiveShadow = true;
  scene.add(ground);
  const reefMat = make(false), o = new T.Object3D();
  [70, 60, 60].forEach((n, k) => {
    const m = new T.InstancedMesh(reefGeo(k), reefMat, n);
    for (let i = 0; i < n; i++) {
      const a = rand() * TAU, d = 2.5 + 17 * Math.sqrt(rand());
      o.position.set(Math.cos(a) * d, FLOOR, Math.sin(a) * d);
      o.rotation.y = rand() * TAU;
      o.scale.setScalar(0.6 + rand() * 0.9);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    scene.add(m);
  });

  // --- passaggio finale
  const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 });
  const post = new T.ShaderMaterial({
    uniforms: { ...U, tex: v(rt.texture), uRes: v(new T.Vector2(1, 1)) }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D tex; uniform float uTime,uE; uniform vec2 uRes; varying vec2 vUv;${NOISE}
      void main(){
        vec2 c=vUv-.5; float edge=dot(c,c)*2.; vec2 asp=vec2(uRes.x/uRes.y,1.);
        vec2 w=(vec2(vnoise(vec3(vUv*asp*6.,uTime)),vnoise(vec3(vUv*asp*6.+9.,uTime)))-.5)*(.003+.02*uE);
        vec2 ca=c*(.001+.008*uE)*(.3+edge), uv=vUv+w;
        vec3 col=vec3(texture2D(tex,uv+ca).r,texture2D(tex,uv).g,texture2D(tex,uv-ca).b);
        col*=1.-edge*.7;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(h31(vec3(floor(gl_FragCoord.xy*.75),floor(uTime*24.)))-.5)*(.045+.06*uE);
      }` });
  const pScene = new T.Scene(), quad = new T.Mesh(new T.PlaneGeometry(2, 2), post), pCam = new T.Camera();
  quad.frustumCulled = false;
  pScene.add(quad);

  // --- comportamento: ogni pesce insegue il suo posto sulla sfera, o il suo rifugio quando ha paura
  const F = [];
  meshes.forEach((m, k) => { for (let i = 0; i < KINDS[k][0]; i++) F.push({ m, i }); });
  for (let i = F.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [F[i], F[j]] = [F[j], F[i]]; } // colori mescolati
  F.forEach((f, i) => {
    const y = 1 - 2 * (i + 0.5) / N, r = 3.7 * (0.62 + 0.38 * Math.sqrt(rand())), c = Math.sqrt(1 - y * y), a = i * 2.39996;
    const far = rand() < 0.68 ? 5 + 4.5 * rand() : 9 + 6 * rand();
    Object.assign(f, {
      a, y: y * r * 0.95, rad: Math.max(0.35, c * r), w: 0.3 + 0.16 * rand(), s: 0.42 + 0.22 * rand(),
      fy: clampY(y * 0.9 + (rand() - 0.5) * 0.9) * far * 0.62, frad: far, fa: (rand() - 0.5) * 1.2, fw: (rand() < 0.5 ? -1 : 1) * (0.05 + 0.15 * rand()),
      slow: 1.6 + 3.6 * rand(), wait: 0, fear: 0, p: rand() * TAU, x: Math.cos(a) * c * r, py: y * r, z: Math.sin(a) * c * r, vx: 0, vy: 0, vz: 0, dx: 1, dy: 0, dz: 0,
    });
  });
  function clampY(y) { return Math.min(1, Math.max(-1, y)); }

  let turn = 0;
  function scare() { // l'allarme attraversa il branco partendo da chi è più vicino a noi
    for (const f of F) if (f.fear < 0.3) f.wait = Math.hypot(f.x, f.py, f.z - 4) * 0.055;
  }
  function step(dt, on, t) {
    const tilt = 0.28 * Math.sin(t * 0.17), ct = Math.cos(tilt), st = Math.sin(tilt), breath = 1 + 0.035 * Math.sin(t * 0.8);
    turn += dt;
    let together = 0;
    for (const f of F) {
      f.wait -= dt;
      if (on && f.wait <= 0) f.fear += (1 - f.fear) * (1 - Math.exp(-dt / 0.1));
      else if (!on) f.fear *= Math.exp(-dt / f.slow);
      const k = f.fear < 0.02 ? 0 : f.fear, ang = f.a + turn * f.w;
      // posto nella sfera
      let x = Math.cos(ang) * f.rad, y = f.y + 0.18 * Math.sin(t * 0.9 + f.p), z = Math.sin(ang) * f.rad;
      const hx = (x * ct - y * st) * breath, hy = (x * st + y * ct) * breath, hz = z * breath;
      let tx = hx, ty = hy, tz = hz;
      if (k) { // rifugio: lontano, in tutte le direzioni
        const fa = ang + f.fa + t * f.fw, q = Math.min(1, k * 1.6);
        tx += (Math.cos(fa) * f.frad * 1.25 - hx) * q;
        ty += (f.fy + 0.5 * Math.sin(t * 1.3 + f.p) - hy) * q;
        tz += (Math.sin(fa) * f.frad * 0.8 - hz) * q;
      }
      ty = Math.max(FLOOR + 0.6, ty);
      // velocità: segue la corrente della sfera e corregge verso il suo posto
      const cur = (1 - k) * f.w;
      let ax = tx - f.x, ay = ty - f.py, az = tz - f.z;
      const d = Math.hypot(ax, ay, az) || 1e-6, vmax = 2.6 + 12 * k, sp = Math.min(vmax, d * (1.7 + 2.2 * k)) / d;
      ax = ax * sp - Math.sin(ang) * f.rad * cur; ay *= sp; az = az * sp + Math.cos(ang) * f.rad * cur;
      const g = 1 - Math.exp(-dt * (2.6 + 5 * k));
      f.vx += (ax - f.vx) * g; f.vy += (ay - f.vy) * g; f.vz += (az - f.vz) * g;
      f.x += f.vx * dt; f.py += f.vy * dt; f.z += f.vz * dt;
      together += Math.max(0, 1 - Math.hypot(f.x - hx, f.py - hy, f.z - hz) / 4);
      // direzione del muso
      const vl = Math.hypot(f.vx, f.vy, f.vz);
      if (vl > 0.05) {
        const h = 1 - Math.exp(-dt * 7);
        f.dx += (f.vx / vl - f.dx) * h; f.dy += (f.vy / vl * 0.85 - f.dy) * h; f.dz += (f.vz / vl - f.dz) * h;
      }
      const dl = Math.hypot(f.dx, f.dy, f.dz) || 1, zx = -f.dx / dl, zy = -f.dy / dl, zz = -f.dz / dl;
      const xl = Math.hypot(zx, zz) || 1e-4, xx = zz / xl, xz = -zx / xl; // x = su × z
      const s = f.s, e = f.m.instanceMatrix.array, n = f.i * 16;
      e[n] = xx * s; e[n + 1] = 0; e[n + 2] = xz * s;
      e[n + 4] = zy * xz * s; e[n + 5] = (zz * xx - zx * xz) * s; e[n + 6] = -zy * xx * s;
      e[n + 8] = zx * s; e[n + 9] = zy * s; e[n + 10] = zz * s;
      e[n + 12] = f.x; e[n + 13] = f.py; e[n + 14] = f.z; e[n + 15] = 1;
    }
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    return together / N;
  }

  return {
    U, camera, heart, scare, step,
    resize(w, h, dpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      rt.setSize(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)));
      post.uniforms.uRes.value.set(w, h);
      U.uPx.value = h * dpr;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    render() {
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(pScene, pCam);
    },
    dispose() {
      for (const sc of [scene, pScene]) sc.traverse((x) => { x.geometry?.dispose(); x.material?.dispose?.(); x.dispose?.(); });
      rt.dispose();
    },
  };
}

let open = null;
export const close = () => open?.();

export async function start(host, ch) {
  open?.();
  const el = document.createElement('div');
  el.className = 'scene3d embed prism';
  el.innerHTML = '<canvas></canvas><div class="prism-hud"><div class="ph-val mono"></div><div class="ph-bar"><i></i></div><div class="ph-lab mono"></div></div>';
  host.appendChild(el);
  const q = (s) => el.querySelector(s), ac = new AbortController();
  let raf = 0, closed = false, renderer = null, W = null;
  const stop = () => {
    if (closed) return;
    closed = true;
    if (open === stop) open = null;
    cancelAnimationFrame(raf);
    ac.abort();
    W?.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    el.remove();
  };
  open = stop;
  window.addEventListener('hashchange', stop, { signal: ac.signal });
  try {
    T = await loadThree();
    if (closed) return true;
    renderer = new T.WebGLRenderer({ canvas: q('canvas'), powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    W = build(renderer);
  } catch (err) {
    console.error(err);
    stop();
    return false;
  }

  const U = W.U;
  let last = performance.now(), w = 0, h = 0, dpr = Math.min(1.5, devicePixelRatio || 1), slow = 0, e = 0, was = false, changed = last, back = 0, val = '', lab = '', bar = 1;
  const loop = (now) => {
    if (closed) return;
    raf = requestAnimationFrame(loop);
    if (!el.clientWidth || !el.clientHeight) return;
    const raw = (now - last) / 1000, dt = Math.min(0.05, Math.max(0.001, raw));
    last = now;
    slow = raw > 0.04 && raw < 0.12 ? slow + raw : Math.max(0, slow - raw);
    let fit = el.clientWidth !== w || el.clientHeight !== h;
    if (slow > 1.5 && dpr > 0.75) { dpr = Math.max(0.75, dpr - 0.25); slow = 0; fit = true; }
    if (fit) { w = el.clientWidth; h = el.clientHeight; W.resize(w, h, dpr); }

    const on = ch.raw === 1;
    if (on !== was) { was = on; changed = now; if (on) W.scare(); }
    const since = (now - changed) / 1000;

    // energia: sale morbida alla fuga, resta finché c'è movimento, scende piano (niente lampi)
    const eT = on ? (since < 0.9 ? 0.95 : 0.4) : 0;
    e += (eT - e) * (1 - Math.exp(-dt / (eT > e ? 0.25 : 1.1)));
    U.uTime.value += dt;
    U.uE.value = e;
    U.uSwim.value = (U.uSwim.value + dt * (7 + 16 * e)) % (TAU * 100);
    const t = U.uTime.value;
    const tog = W.step(dt, on, t);
    W.heart.intensity = 45 * (0.35 + 0.65 * tog);

    back += ((on ? 1 : 0) - back) * (1 - Math.exp(-dt / (on ? 0.7 : 2.5)));
    const dist = 14.5 * Math.max(1, 1.15 / W.camera.aspect) + back * 1.8, az = 0.35 * Math.sin(t * 0.09);
    W.camera.position.set(Math.sin(az) * dist, 0.9 + 0.35 * Math.sin(t * 0.21), Math.cos(az) * dist);
    W.camera.lookAt(0, -0.75, 0);
    W.render();

    bar += (tog - bar) * (1 - Math.exp(-dt / 0.3));
    q('.ph-bar i').style.transform = `scaleX(${Math.min(1, bar * 1.04).toFixed(3)})`;
    const n = ch.extra.count ?? 0;
    const V = ch.raw == null ? 'In attesa' : on ? 'Movimento' : bar > 0.85 ? 'Quiete' : 'Si calma';
    const L = ch.raw == null ? 'COLLEGA IL PIR' : `${n} ${n === 1 ? 'EVENTO' : 'EVENTI'}${on ? '' : ` · FERMO DA ${Math.floor(since)} S`}`;
    if (V !== val) q('.ph-val').textContent = val = V;
    if (L !== lab) q('.ph-lab').textContent = lab = L;
  };
  raf = requestAnimationFrame(loop);
  return true;
}
