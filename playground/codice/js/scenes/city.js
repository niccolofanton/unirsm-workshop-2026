// Scena immersiva dell'IMU: un aeroplanino vola da solo in città, inclinando la board si schivano i palazzi.
// Stesso stile del campo di fiori: forme gonfie, nero/blu/grigio/giallo, noise e point cloud.
import { loadThree, NOISE, COL, BG, Builder, samplePoints, rng } from './flowers.js';

let T;
const STEP = 19;      // metri tra una fila di palazzi e la successiva
const ROWS = 14;      // file visibili
const SPEED = 17;     // m/s, fissa
const PP = 900;       // punti della nuvola per fila
const LANES = [-8, -4.8, -1.6, 1.6, 4.8, 8];
const MAXX = 9.2;
const MINY = 1.1, MAXY = 9; // quota
// Curve: il gioco ragiona su una strada dritta (x = distanza dal centro, z = avanti), poi tutto viene portato su questa linea.
const bend = (z) => 26 * Math.sin(z / 62) + 12 * Math.sin(z / 37 + 1);
const slope = (z) => (26 / 62) * Math.cos(z / 62) + (12 / 37) * Math.cos(z / 37 + 1);
const curv = (z) => -(26 / 3844) * Math.sin(z / 62) - (12 / 1369) * Math.sin(z / 37 + 1);
const worldX = (x, z) => bend(z) + x * Math.hypot(1, slope(z));
const BEND = `float bendL(vec3 w){ float c=26.*sin(w.z/62.)+12.*sin(w.z/37.+1.), s=26./62.*cos(w.z/62.)+12./37.*cos(w.z/37.+1.); return (w.x-c)/sqrt(1.+s*s); }`;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// scatola con gli spigoli tondi, appoggiata a terra
function rbox(w, h, d, r) {
  const g = new T.BoxGeometry(1, 1, 1, 6, 6, 6), p = g.attributes.position, n = g.attributes.normal, half = [w / 2, h / 2, d / 2];
  const fit = (u, H) => { const i = Math.round((u + 0.5) * 6); return i < 3 ? -H + r * i / 2 : i > 3 ? H - r * (6 - i) / 2 : 0; };
  const v = new T.Vector3(), q = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(fit(p.getX(i), half[0]), fit(p.getY(i), half[1]), fit(p.getZ(i), half[2]));
    q.set(clamp(v.x, r - half[0], half[0] - r), clamp(v.y, r - half[1], half[1] - r), clamp(v.z, r - half[2], half[2] - r));
    const dir = v.clone().sub(q);
    if (dir.lengthSq() < 1e-9) dir.fromBufferAttribute(n, i);
    dir.normalize();
    q.addScaledVector(dir, r);
    p.setXYZ(i, q.x, q.y + h / 2, q.z);
    n.setXYZ(i, dir.x, dir.y, dir.z);
  }
  return g;
}
const M = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) =>
  new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));

// tipi di oggetto: geometria + ingombro [larghezza, altezza da, altezza a, profondità] per urti e punti
function kinds() {
  const ball = new T.SphereGeometry(1, 16, 11), cyl = new T.CylinderGeometry(1, 1, 1, 22), thin = new T.CylinderGeometry(1, 1, 1, 8);
  const stamens = (b, y) => { for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4, x = Math.cos(a), z = Math.sin(a); b.add(thin, M(x * 0.25, y + 0.6, z * 0.25, 0.05, 1.3, 0.05, z * 0.3, 0, -x * 0.3), COL.gold).add(ball, M(x * 0.45, y + 1.28, z * 0.45, 0.17), COL.yellow); } };
  const K = {};
  const add = (id, color, box, f) => { const b = new Builder(); f(b, color); K[id] = { geo: b.build(), boxes: box, color }; };
  add('low', COL.blue, [[2.7, 0, 4.4, 2.7]], (b, c) => { b.add(rbox(2.7, 4, 2.7, 0.4), M(0, 0, 0), c).add(ball, M(0, 4, 0, 0.85, 0.42, 0.85), COL.yellow); });
  add('mid', COL.pale, [[2.7, 0, 7.7, 2.7]], (b, c) => { b.add(rbox(2.7, 7.4, 2.7, 0.45), M(0, 0, 0), c).add(cyl, M(0.5, 7.6, 0.4, 0.5, 0.7, 0.5), COL.grey).add(ball, M(0.5, 7.95, 0.4, 0.52, 0.3, 0.52), COL.grey); });
  add('step', COL.deep, [[2.8, 0, 10.8, 2.8]], (b, c) => { b.add(rbox(2.8, 6.2, 2.8, 0.4), M(0, 0, 0), c).add(rbox(2.2, 3, 2.2, 0.4), M(0, 6, 0), COL.blue).add(rbox(1.5, 1.6, 1.5, 0.35), M(0, 8.9, 0), COL.pale).add(ball, M(0, 10.7, 0, 0.26), COL.yellow); });
  add('tower', COL.grey, [[2.5, 0, 12.6, 2.5]], (b, c) => { b.add(cyl, M(0, 5.7, 0, 1.25, 11.4, 1.25), c).add(ball, M(0, 11.4, 0, 1.25, 1.1, 1.25), COL.blue).add(ball, M(0, 12.5, 0, 0.2), COL.yellow); });
  add('spire', COL.blue, [[2.4, 0, 9.4, 2.4]], (b, c) => { b.add(rbox(2.4, 8.8, 2.4, 0.9), M(0, 0, 0), c).add(ball, M(0, 8.8, 0, 0.6, 0.35, 0.6), COL.yellow); stamens(b, 8.9); });
  add('tree', COL.deep, [], (b) => { b.add(thin, M(0, 0.6, 0, 0.12, 1.3, 0.12), COL.stem); for (const [x, y, z, s] of [[0, 1.75, 0, 0.7], [0.5, 1.4, 0.1, 0.5], [-0.45, 1.45, -0.1, 0.52]]) b.add(ball, M(x, y, z, s), COL.deep); });
  add('lamp', COL.yellow, [], (b) => { b.add(thin, M(0, 0.9, 0, 0.05, 1.8, 0.05), COL.stem).add(ball, M(0, 1.9, 0, 0.22), COL.yellow); });
  add('cloud', COL.grey, [], (b) => { for (const [x, y, z, s] of [[0, 0, 0, 1.5], [1.5, -0.2, 0.2, 1.1], [-1.5, -0.25, 0, 1.15], [0.5, 0.4, -0.5, 1.1]]) b.add(ball, M(x, y, z, s, s * 0.75, s), COL.grey); });
  // finestre solo sui muri
  for (const [id, k] of Object.entries(K)) {
    const c = k.geo.attributes.color, w = new Float32Array(c.count), wall = k.boxes.length;
    const warm = new T.Color(COL.yellow), gold = new T.Color(COL.gold);
    for (let i = 0; i < c.count; i++) w[i] = wall && Math.abs(c.getX(i) - warm.r) > 0.02 && Math.abs(c.getX(i) - gold.r) > 0.02 ? 1 : 0;
    k.geo.setAttribute('win', new T.BufferAttribute(w, 1));
  }
  return K;
}

function planeGeo() {
  const b = new Builder(), ball = new T.SphereGeometry(1, 28, 18), thin = new T.CylinderGeometry(1, 1, 1, 12);
  b.add(ball, M(0, 0, 0, 0.36, 0.36, 1.15), COL.pale);
  b.add(ball, M(0, 0, -0.78, 0.33, 0.33, 0.38), COL.blue);
  b.add(ball, M(0, 0.27, -0.12, 0.23, 0.22, 0.4), COL.deep);
  for (const s of [-1, 1]) {
    b.add(ball, M(s * 0.8, -0.02, -0.12, 0.82, 0.085, 0.32, 0, s * 0.1, s * 0.07), COL.blue);
    b.add(ball, M(s * 1.45, 0.06, -0.08, 0.16, 0.1, 0.22), COL.yellow);
    b.add(ball, M(s * 0.38, 0.08, 0.95, 0.4, 0.06, 0.18), COL.blue);
    b.add(thin, M(s * 0.22, -0.4, -0.35, 0.03, 0.3, 0.03), COL.stem).add(ball, M(s * 0.22, -0.54, -0.35, 0.07, 0.13, 0.13), COL.dark);
  }
  b.add(ball, M(0, 0.34, 0.98, 0.06, 0.36, 0.2), COL.yellow);
  b.add(ball, M(0, 0, -1.18, 0.12, 0.12, 0.16), COL.yellow);
  return b.build();
}

function build(renderer) {
  const v = (value) => ({ value });
  const U = { uTime: v(0), uE: v(0), uC: v(1), uPx: v(1), uCam: v(new T.Vector3()) };
  const scene = new T.Scene();
  scene.background = new T.Color(BG);
  scene.fog = new T.FogExp2(BG, 0.0105);
  const camera = new T.PerspectiveCamera(52, 1, 0.1, 400);
  scene.add(new T.HemisphereLight(0xaab4ff, 0x10101a, 1.15));
  const key = new T.DirectionalLight(0xfff4e2, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -22, right: 22, top: 30, bottom: -14, near: 1, far: 70 });
  key.shadow.bias = -0.0008; key.shadow.normalBias = 0.06; key.shadow.radius = 5;
  const rim = new T.DirectionalLight(0x4a4dff, 2.8);
  scene.add(key, key.target, rim, rim.target);

  // materiale: si dissolve nel rumore; `who` = 'city' | 'plane'
  const make = (who) => {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    m.customProgramCacheKey = () => 'city-' + who;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      const city = who === 'city';
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW,vL,vNl; varying float vWin,vSd; ${city ? 'attribute float win;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          mat4 mW=modelMatrix;
          #ifdef USE_INSTANCING
            mW=modelMatrix*instanceMatrix;
          #endif
          vL=transformed; vNl=normal; vW=(mW*vec4(transformed,1.)).xyz; vSd=fract(mW[3].x*.371+mW[3].z*.117); vWin=${city ? 'win' : '0.'};`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime,uE,uC; varying vec3 vW,vL,vNl; varying float vWin,vSd;${NOISE}`)
        .replace('#include <emissivemap_fragment>', city ? `#include <emissivemap_fragment>
          if(vWin>.5&&abs(vNl.y)<.35&&vL.y>.5){
            vec2 g=vec2(abs(vNl.x)>abs(vNl.z)?vL.z:vL.x,vL.y)*vec2(1.5,1.15); vec2 f=fract(g+.5), c=floor(g+.5);
            float wn=smoothstep(.2,.27,f.x)*smoothstep(.8,.73,f.x)*smoothstep(.22,.29,f.y)*smoothstep(.78,.71,f.y);
            float h=h31(vec3(c,floor(vSd*97.)+sign(vNl.x+vNl.z)*3.)); float lit=step(.6,h);
            diffuseColor.rgb*=1.-wn*.6;
            totalEmissiveRadiance+=wn*lit*mix(vec3(1.,.62,.16),vec3(.35,.4,1.),step(.86,h))*.85;
          }
          float cd=distance(cameraPosition,vW);
          float thr=max(thrE(uE,.34),max(1.-smoothstep(2.,5.,cd),smoothstep(120.,225.,cd)));
          if(thr>.01){ float dn=fbm(vW*.55+vec3(0.,-uTime*.3,0.)); if(dn<thr) discard;
            totalEmissiveRadiance+=mix(vec3(.12,.14,1.),vec3(1.,.62,.1),step(.7,vnoise(vW*.8)))*(1.-smoothstep(0.,.06,dn-thr))*min(1.,uE+smoothstep(100.,170.,cd))*1.5; }` : `#include <emissivemap_fragment>
          if(uC>.01){ float dn=fbm(vL*3.+uTime*.4); if(dn<uC*1.02) discard; totalEmissiveRadiance+=vec3(1.,.62,.1)*(1.-smoothstep(0.,.08,dn-uC))*1.6; }
          totalEmissiveRadiance+=diffuseColor.rgb*.12;`);
    };
    return m;
  };
  const cityMat = make('city'), planeMat = make('plane');

  const K = kinds(), CAP = 260, meshes = {};
  for (const id in K) {
    const m = new T.InstancedMesh(K[id].geo, cityMat, CAP);
    m.castShadow = m.receiveShadow = id !== 'cloud';
    m.frustumCulled = false;
    m.count = 0;
    scene.add(m);
    meshes[id] = m;
  }

  // monete
  const cb = new Builder(), cBall = new T.SphereGeometry(1, 20, 14);
  cb.add(cBall, M(0, 0, 0, 0.5, 0.5, 0.12), COL.yellow).add(new T.TorusGeometry(0.5, 0.1, 10, 28), M(0, 0, 0), COL.gold).add(cBall, M(0, 0, 0, 0.2, 0.2, 0.18), '#ffe9b0');
  const coinMat = make('city');
  coinMat.emissive.set(COL.gold);
  coinMat.emissiveIntensity = 0.4;
  const coinMesh = new T.InstancedMesh(cb.build(), coinMat, 80);
  coinMesh.castShadow = true;
  coinMesh.frustumCulled = false;
  scene.add(coinMesh);
  const coins = new Map(); // fila → monete

  // strada
  const gm = new T.MeshStandardMaterial({ color: 0x14172a, roughness: 1 });
  gm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;' + BEND).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float L=bendL(vW);
      float side=smoothstep(9.6,9.8,abs(L))*smoothstep(10.9,10.7,abs(L));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.07,.08,.16),side);
      float dash=smoothstep(.12,.07,abs(L))*step(.5,fract(vW.z/5.));
      float edge=smoothstep(.1,.05,abs(abs(L)-9.4));
      totalEmissiveRadiance+=vec3(1.,.66,.15)*dash*.7+vec3(.16,.18,1.)*edge*.9;`);
  };
  const ground = new T.Mesh(new T.PlaneGeometry(500, 600).rotateX(-Math.PI / 2), gm);
  ground.receiveShadow = true;
  ground.frustumCulled = false;
  scene.add(ground);

  // luna
  const moon = new T.Mesh(new T.SphereGeometry(13, 40, 26), new T.ShaderMaterial({
    vertexShader: 'varying vec3 vN; void main(){ vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 vN; void main(){ float l=.35+.65*max(0.,dot(vN,normalize(vec3(.4,.6,.7)))); gl_FragColor=vec4(vec3(1.,.68,.2)*l*1.1,1.); }',
  }));
  scene.add(moon);

  // aeroplanino
  const pg = planeGeo(), plane = new T.Group(), body = new T.Mesh(pg, planeMat);
  body.castShadow = true;
  const pb = new Builder(), bl = new T.SphereGeometry(1, 12, 8);
  for (const s of [-1, 1]) pb.add(bl, M(s * 0.3, 0, 0, 0.3, 0.06, 0.03, 0, 0, 0), COL.yellow);
  const prop = new T.Mesh(pb.build(), planeMat);
  prop.position.z = -1.26;
  plane.add(body, prop);
  scene.add(plane);

  // point cloud
  const rand = rng(3);
  const seeds = (n) => new T.BufferAttribute(Float32Array.from({ length: n * 3 }, rand), 3);
  const FRAG = 'varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5); if(d>.5||vA<.01) discard; gl_FragColor=vec4(vC*1.4,min(1.,vA)*smoothstep(.5,.1,d)); }';
  const points = (attrs, n, body_, extra = '') => {
    const g = new T.BufferGeometry();
    for (const k in attrs) g.setAttribute(k, attrs[k]);
    g.setAttribute('seed', seeds(n));
    const m = new T.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fragmentShader: FRAG,
      vertexShader: `uniform float uTime,uE,uC,uPx; uniform vec3 uCam; attribute vec3 seed; attribute vec3 color; ${extra} varying vec3 vC; varying float vA; ${NOISE}
        void main(){ vec3 p=position; float size=.03+.04*seed.x; vA=0.; vC=mix(color,seed.y<.75?vec3(.25,.28,1.):vec3(1.,.66,.15),.45); ${body_}
          vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(uPx*size/-mv.z,1.,18.); vA*=smoothstep(.5,3.,-mv.z); }`,
    });
    const o = new T.Points(g, m);
    o.frustumCulled = false;
    scene.add(o);
    return o;
  };
  // palazzi: da lontano nascono dai punti, quando si vira ci si sfaldano
  const nC = ROWS * PP, cPos = new T.BufferAttribute(new Float32Array(nC * 3), 3), cCol = new T.BufferAttribute(new Float32Array(nC * 3), 3);
  points({ position: cPos, color: cCol }, nC, `float d=distance(uCam,p), far=smoothstep(85.,160.,d);
    float a=uE*(.4+seed.z)+far*1.3; p+=vnoise3(p*.22+vec3(0.,-uTime*.4,seed.x))*a*(.6+2.2*seed.z*seed.z); p.y+=a*seed.y*.8;
    size*=1.6+far*1.5; vA=uE*.85*step(seed.y,.75)+far*.75; vA*=1.-smoothstep(200.,255.,d);`);
  // aria: pulviscolo che fa sentire la velocità
  const nD = 2600;
  points({ position: new T.BufferAttribute(new Float32Array(nD * 3), 3), color: new T.BufferAttribute(new Float32Array(nD * 3).fill(0.7), 3) }, nD, `vec3 B=vec3(44.,22.,90.);
    p=mod(seed*B-uCam,B)-B*vec3(.5,.0,1.)+uCam; p.y=mod(seed.y*22.+uTime*.2,22.); p+=vnoise3(p*.3+uTime*.2)*(.4+uE*2.); size*=.8; vA=.16+uE*.7;`);
  // aeroplanino che esplode e si ricompone
  const ps = samplePoints(pg, 7000, rand);
  const burst = points({ position: new T.BufferAttribute(ps.pos, 3), color: new T.BufferAttribute(ps.col, 3) }, 7000, `vec3 d=normalize(p+vec3(0.,.1,0.)+.001);
    p+=d*uC*(.2+seed.x*seed.x*5.)+vnoise3(p*1.6+uTime*.5)*uC*1.6; size*=.9; vA=uC*(.45+.55*seed.z);`);
  // scintille delle monete prese: seguono l'aereo
  const SPK = 70, nS = SPK * 10, birth = new T.BufferAttribute(new Float32Array(nS).fill(-9), 1);
  const sparkPos = new T.BufferAttribute(new Float32Array(nS * 3), 3);
  const sparks = points({ position: sparkPos, color: new T.BufferAttribute(new Float32Array(nS * 3).fill(1), 3), birth }, nS, `float a=(uTime-birth)/.8;
    p+=normalize(seed-.5)*(.3+1.8*seed.x)*sqrt(max(a,0.)); vC=seed.y<.75?vec3(1.,.72,.2):vec3(.5,.55,1.); size=.05+.05*seed.z; vA=a<1.?(1.-a):0.;`, 'attribute float birth;');
  let spk = 0;
  // scia
  const nT = 500;
  const trail = points({ position: new T.BufferAttribute(new Float32Array(nT * 3), 3), color: new T.BufferAttribute(new Float32Array(nT * 3).fill(0.8), 3) }, nT, `float a=fract(seed.x+uTime*1.3); float s=seed.y<.5?-1.:1.;
    p=vec3(s*1.45,.06,0.)+vec3(0.,0.,a*5.)+(seed-.5)*a*.5; vA=(1.-a)*.55*(1.-uC); size*=.7;`);

  // passaggio finale
  const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 });
  const post = new T.ShaderMaterial({
    uniforms: { ...U, tex: v(rt.texture), uRes: v(new T.Vector2(1, 1)) }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D tex; uniform float uTime,uE; uniform vec2 uRes; varying vec2 vUv;${NOISE}
      void main(){
        vec2 c=vUv-.5; float edge=dot(c,c)*2.; vec2 asp=vec2(uRes.x/uRes.y,1.);
        vec2 w=(vec2(vnoise(vec3(vUv*asp*7.,uTime*1.5)),vnoise(vec3(vUv*asp*7.+9.,uTime*1.5)))-.5)*.02*uE*(.2+edge);
        vec2 ca=c*(.001+.008*uE)*(.3+edge), uv=vUv+w;
        vec3 col=vec3(texture2D(tex,uv+ca).r,texture2D(tex,uv).g,texture2D(tex,uv-ca).b);
        col*=1.-edge*.7;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(h31(vec3(floor(gl_FragCoord.xy*.75),floor(uTime*24.)))-.5)*(.045+.06*uE);
      }` });
  const pScene = new T.Scene(), quad = new T.Mesh(new T.PlaneGeometry(2, 2), post);
  quad.frustumCulled = false;
  pScene.add(quad);
  const pCam = new T.Camera();

  // ---------------------------------------------------------- file di palazzi
  const rows = new Map();
  let gap = 0, coinY = 3, R = Math.random;
  const pick = (a) => a[(R() * a.length) | 0];
  const TALL = ['mid', 'step', 'tower', 'spire', 'low'];
  function makeRow(k, free) {
    const z = -k * STEP, items = [], line = [];
    const g0 = gap, y0 = coinY;
    if (!free) {
      gap = clamp(gap + (R() - 0.5) * 9, -6.4, 6.4);
      // una fila di monete porta dal varco precedente a questo
      coinY = 1.9 + R() * 3.6;
      if (R() < 0.75) for (let i = 0; i < 4; i++) {
        const u = 0.28 + i * 0.16, e = u * u * (3 - 2 * u), cz = z + STEP * (1 - u), x = g0 + (gap - g0) * e;
        line.push({ x, y: y0 + (coinY - y0) * e, z: cz, wx: worldX(x, cz), th: Math.atan(slope(cz)) });
      }
      for (const x of LANES) {
        if (Math.abs(x - gap) < 3.3) continue;
        if (R() < 0.8) items.push({ id: pick(TALL), x: x + (R() - 0.5) * 0.4, z: z + (R() - 0.5) * 3, s: 1, ry: (R() * 4 | 0) * Math.PI / 2, hit: true });
      }
    }
    for (const side of [-1, 1]) {
      for (const [x0, s0] of [[13.5, 1.15], [19.5, 1.5], [28, 2.1]]) items.push({ id: pick(TALL), x: side * (x0 + R() * 3), z: z + (R() - 0.5) * 12, s: s0 + R() * 0.3, ry: (R() * 4 | 0) * Math.PI / 2 });
      items.push({ id: 'lamp', x: side * 10.2, z: z + 5, s: 1.2, ry: 0 }, { id: 'tree', x: side * 10.8, z: z - 4 + R() * 3, s: 0.9 + R() * 0.5, ry: R() * 6 });
    }
    if (R() < 0.6) items.push({ id: 'cloud', x: (R() - 0.5) * 60, y: 17 + R() * 6, z, s: 0.8 + R(), ry: 0 });
    for (const it of items) { it.wx = worldX(it.x, it.z); it.th = Math.atan(slope(it.z)); }
    // punti sulle pareti
    const solid = items.filter((i) => K[i.id].boxes.length), base = (((k % ROWS) + ROWS) % ROWS) * PP, col = new T.Color();
    for (let n = 0; n < PP; n++) {
      const it = solid[n % solid.length], [w, y0, y1, d] = K[it.id].boxes[0], s = it.s;
      const face = (R() * 4) | 0, u = R() - 0.5, e = face % 2 ? 0.5 : -0.5;
      const px = face < 2 ? e : u, pz = face < 2 ? u : e;
      const c = Math.cos(it.th), sn = Math.sin(it.th), lx = px * w * s, lz = pz * d * s;
      cPos.setXYZ(base + n, it.wx + lx * c + lz * sn, (y0 + R() * (y1 - y0)) * s, it.z - lx * sn + lz * c);
      col.set(K[it.id].color);
      cCol.setXYZ(base + n, col.r, col.g, col.b);
    }
    cPos.needsUpdate = cCol.needsUpdate = true;
    rows.set(k, items);
    coins.set(k, line);
  }
  const o = new T.Object3D();
  function sync(k0, freeUntil) { // mantiene le file da k0-1 a k0+ROWS-2
    let dirty = false;
    for (const k of rows.keys()) if (k < k0 - 1 || k > k0 + ROWS - 2) { rows.delete(k); dirty = true; }
    for (let k = k0 - 1; k <= k0 + ROWS - 2; k++) if (!rows.has(k)) { makeRow(k, k <= freeUntil); dirty = true; }
    if (!dirty) return;
    const cnt = {};
    for (const id in meshes) cnt[id] = 0;
    for (const items of rows.values()) for (const it of items) {
      if (cnt[it.id] >= CAP) continue;
      o.position.set(it.wx, it.y ?? 0, it.z);
      o.rotation.set(0, it.ry + it.th, 0);
      o.scale.setScalar(it.s);
      o.updateMatrix();
      meshes[it.id].setMatrixAt(cnt[it.id]++, o.matrix);
    }
    for (const id in meshes) { meshes[id].count = cnt[id]; meshes[id].instanceMatrix.needsUpdate = true; }
  }
  // fa girare le monete; se l'aereo ne tocca, le toglie e dice quante
  function stepCoins(x, y, z, t, take) {
    let n = 0, got = 0;
    for (const [k, line] of coins) {
      if (!rows.has(k)) { coins.delete(k); continue; }
      for (let i = line.length - 1; i >= 0; i--) {
        const c = line[i];
        if (take && Math.abs(c.z - z) < 1.2 && Math.abs(c.x - x) < 1.5 && Math.abs(c.y - y) < 1.1) {
          line.splice(i, 1);
          got++;
          for (let j = 0; j < SPK; j++) { birth.setX(spk, t); sparkPos.setXYZ(spk, (c.x - x) * 0.6, c.y - y, -0.6); spk = (spk + 1) % nS; }
          birth.needsUpdate = sparkPos.needsUpdate = true;
        } else if (n < 80) {
          o.position.set(c.wx, c.y + 0.12 * Math.sin(t * 2.5 + c.z), c.z);
          o.rotation.set(0, c.th + t * 2.6 + c.z * 0.25, 0);
          o.scale.setScalar(1);
          o.updateMatrix();
          coinMesh.setMatrixAt(n++, o.matrix);
        }
      }
    }
    coinMesh.count = n;
    coinMesh.instanceMatrix.needsUpdate = true;
    return got;
  }
  // distanza minima dai palazzi: <0 = urto
  function clearance(x, y, z) {
    let best = 9;
    for (const items of rows.values()) for (const it of items) {
      if (!it.hit || Math.abs(it.z - z) > 4) continue;
      const [w, , top, d] = K[it.id].boxes[0];
      if (Math.abs(it.z - z) < d / 2 + 0.8) best = Math.min(best, Math.max(Math.abs(x - it.x) - w / 2 - 0.85, y - top - 0.2));
    }
    return best;
  }

  return {
    U, scene, camera, plane, prop, burst, trail, key, rim, ground, moon, rows, sync, clearance, stepCoins, sparks,
    resize(w, h, dpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      rt.setSize(Math.round(w * dpr), Math.round(h * dpr));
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
      rt.dispose(); renderer.dispose(); renderer.forceContextLoss();
    },
  };
}

// ------------------------------------------------------------- apertura
let open = false;
export async function openCity(ch, sensor, save) {
  if (open) return;
  open = true;
  const el = document.createElement('div');
  el.className = 'scene3d';
  el.innerHTML = `<canvas></canvas>
    <div class="scene-top"><button class="btn" data-a="close">← Playbook</button><span></span>
      <button class="btn" data-a="zero">Azzera posizione</button><button class="btn" data-a="full">⛶ Fullscreen</button></div>
    <div class="city-score"><b>0 m</b><i>0</i><span></span></div>
    <div class="scene-msg city-msg">Costruisco la città…</div>`;
  document.body.appendChild(el);
  const q = (s) => el.querySelector(s), ac = new AbortController(), on = (t, ev, f, o) => t.addEventListener(ev, f, { signal: ac.signal, ...o });
  let raf = 0, W = null, closed = false;
  const keys = new Set();
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.().catch(() => {}));
  const reset = () => sensor.zero(ch);
  const close = () => {
    if (closed) return;
    closed = true; open = false;
    cancelAnimationFrame(raf); ac.abort(); W?.dispose();
    if (document.fullscreenElement === el) document.exitFullscreen();
    el.remove();
  };
  on(q('[data-a=close]'), 'click', close);
  on(q('[data-a=zero]'), 'click', (e) => { e.currentTarget.blur(); reset(); });
  on(q('[data-a=full]'), 'click', (e) => { e.currentTarget.blur(); full(); });
  on(window, 'hashchange', close);
  on(window, 'keydown', (e) => {
    e.stopPropagation();
    const k = e.key.toLowerCase();
    if (k === 'escape') close();
    else if (k === 'f') full();
    else if (k === 'z') reset();
    else if (k.startsWith('arrow')) keys.add(k);
    else return;
    e.preventDefault();
  }, { capture: true });
  on(window, 'keyup', (e) => keys.delete(e.key.toLowerCase()));
  on(window, 'blur', () => keys.clear());
  let hideT;
  const wake = () => { el.classList.remove('idle'); clearTimeout(hideT); hideT = setTimeout(() => el.classList.add('idle'), 3000); };
  on(el, 'pointermove', wake);
  wake();

  try {
    T = await loadThree();
    await new Promise((r) => setTimeout(r, 30));
    if (closed) return;
    const renderer = new T.WebGLRenderer({ canvas: q('canvas'), powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    W = build(renderer);
  } catch (err) {
    console.error(err);
    q('.scene-msg').textContent = T ? 'La scheda grafica non riesce ad aprire la scena 3D.' : 'Serve la connessione a internet per caricare la scena 3D.';
    return;
  }

  const U = W.U, D = Math.PI / 180;
  const p = { x: 0, y: 3.2, z: 0, vx: 0, vy: 0, bank: 0, nose: 0 };
  // stato: 'form' (si ricompone) → 'fly' → 'crash' → 'form'
  let state = 'form', st = 0, start = 0, best = ch.cfg.flight ?? 0, speed = SPEED, energy = 0.6, prevQ = null, freeUntil = 4;
  let last = performance.now(), w = 0, h = 0, dpr = Math.min(1.5, devicePixelRatio || 1), slow = 0, camX = 0, camY = 4, camRoll = 0, passed = 0, txt = null, purse = 0, pop = 0, shown = -1;
  const say = (t) => { if (t !== txt) q('.city-msg').textContent = txt = t; };
  const fwd = new T.Vector3(), look = new T.Vector3();
  const axis = (deg, span) => { const s = Math.sign(deg), a = Math.max(0, Math.abs(deg) - 3); return s * Math.min(1, a / span); }; // 3° di gioco al centro

  const loop = (now) => {
    if (closed) return;
    raf = requestAnimationFrame(loop);
    if (!el.clientWidth || !el.clientHeight) return;
    const raw = (now - last) / 1000, dt = clamp(raw, 0.001, 0.05);
    last = now;
    slow = raw > 0.04 && raw < 0.12 ? slow + raw : Math.max(0, slow - raw);
    let fit = el.clientWidth !== w || el.clientHeight !== h;
    if (slow > 1.5 && dpr > 0.75) { dpr = Math.max(0.75, dpr - 0.25); slow = 0; fit = true; }
    if (fit) { w = el.clientWidth; h = el.clientHeight; W.resize(w, h, dpr); }
    st += dt;

    // --- comandi: la board è l'aereo. La freccia è la punta: su = sale, giù = scende; inclinata di lato = si sposta
    const a = ch.extra.angles, live = sensor.present(ch);
    const kx = (keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0), ky = (keys.has('arrowup') ? 1 : 0) - (keys.has('arrowdown') ? 1 : 0);
    const ix = kx || (live && a ? axis(a.roll, 27) : 0), iy = ky || (live && a ? axis(a.pitch, 24) : 0);

    // --- stati
    if (state === 'crash') {
      speed += (SPEED * 0.12 - speed) * (1 - Math.exp(-dt * 5));
      U.uC.value += (1 - U.uC.value) * (1 - Math.exp(-dt / 0.12));
      if (st > 1.8) {
        state = 'form'; st = 0; purse = 0;
        p.x = p.vx = p.vy = 0; p.y = 3.2;
        const k = Math.ceil(-p.z / STEP);
        freeUntil = k + 3; // via libera per ripartire
        for (const key of [...W.rows.keys()]) if (key <= freeUntil) W.rows.delete(key);
        energy = 0.8;
      }
    } else {
      speed += (SPEED - speed) * (1 - Math.exp(-dt * 2));
      p.vx += (ix * 11.5 - p.vx) * (1 - Math.exp(-dt * 5.5));
      p.vy += (iy * 7.5 - p.vy) * (1 - Math.exp(-dt * 5.5));
      p.x = clamp(p.x + p.vx * dt, -MAXX, MAXX);
      p.y = clamp(p.y + p.vy * dt, MINY, MAXY);
      if (state === 'form') {
        U.uC.value = Math.max(0, 1 - st / 1.2);
        if (st > 2) { state = 'fly'; st = 0; start = p.z; U.uC.value = 0; }
      }
    }
    p.z -= speed * dt / Math.hypot(1, slope(p.z));

    if (state === 'fly') {
      const c = W.clearance(p.x, p.y, p.z);
      if (c < 0) {
        state = 'crash'; st = 0; energy = 1;
        const m = Math.round(start - p.z);
        if (m > best) { best = ch.cfg.flight = m; save?.(); }
        passed = m;
      } else if (c < 1.1) energy = Math.max(energy, 0.42); // sfiorato!
    }

    // --- energia: più si vira, più la città si sfalda
    let spin = 0;
    const cq = ch.extra.q;
    if (cq && prevQ) spin = 2 * Math.acos(Math.min(1, Math.abs(cq.reduce((s, v, i) => s + v * prevQ[i], 0)))) / D / dt;
    prevQ = cq ? [...cq] : null;
    const eT = Math.min(0.75, Math.max(0, (spin - 15) / 170) + (Math.abs(p.vx) / 11.5) * 0.16);
    if (eT > energy) energy += (eT - energy) * (1 - Math.exp(-dt / 0.2));
    else energy += (eT - energy) * (1 - Math.exp(-dt / 0.9));

    // --- città
    W.sync(Math.floor(-p.z / STEP), freeUntil);
    const got = W.stepCoins(p.x, p.y, p.z, U.uTime.value, state !== 'crash');
    purse += got;
    pop = got ? 1 : pop * Math.exp(-dt * 6);
    if (st < 0.01 && state === 'fly') freeUntil = -1e9;

    // --- aeroplanino
    U.uTime.value += dt;
    U.uE.value += (energy - U.uE.value) * (1 - Math.exp(-dt / 0.12));
    p.bank += ((kx ? ix * 35 * D : live && a ? clamp(a.roll, -70, 70) * D : 0) - p.bank) * (1 - Math.exp(-dt * 9));
    p.nose += ((ky ? ky * 25 * D : live && a ? clamp(a.pitch, -50, 50) * D : 0) - p.nose) * (1 - Math.exp(-dt * 9));
    const th = Math.atan(slope(p.z)), wx = worldX(p.x, p.z);
    W.plane.position.set(wx, p.y + Math.sin(U.uTime.value * 2.2) * 0.06, p.z);
    W.plane.rotation.set(p.nose, th - p.vx * 0.025, -p.bank - curv(p.z) * 12, 'YXZ');
    W.prop.rotation.z += dt * 26;
    for (const g of [W.burst, W.trail, W.sparks]) { g.position.copy(W.plane.position); g.rotation.copy(W.plane.rotation); }

    // --- camera dietro l'aereo
    const ek = 1 - Math.exp(-dt * 4.5);
    camX += (p.x * 0.82 - camX) * ek;
    camY += (p.y * 0.8 + 2.3 - camY) * ek;
    camRoll += (clamp(p.bank, -0.8, 0.8) * 0.22 - camRoll) * ek;
    const cam = W.camera;
    const zc = p.z + 8.2 * Math.cos(th), zl = p.z - 14 * Math.cos(th);
    cam.position.set(worldX(camX, zc), camY, zc);
    look.set(worldX(p.x * 0.9, zl), p.y * 0.86 + 0.5, zl);
    fwd.subVectors(look, cam.position).normalize();
    cam.up.set(0, 1, 0).applyAxisAngle(fwd, camRoll);
    cam.lookAt(look);
    U.uCam.value.copy(cam.position);

    W.key.position.set(wx - 9, 24, p.z + 14); W.key.target.position.set(wx, 0, p.z - 8);
    W.rim.position.set(wx + 14, 12, p.z - 40); W.rim.target.position.set(wx, 3, p.z);
    W.ground.position.set(wx, 0, p.z - 200);
    W.moon.position.set(cam.position.x + 34, 38, p.z - 240);
    W.render();

    // --- scritte
    const m = state === 'fly' ? Math.round(start - p.z) : state === 'crash' ? passed : 0;
    q('.city-score b').textContent = `${m} m`;
    const coinEl = q('.city-score i');
    if (purse !== shown) coinEl.textContent = shown = purse;
    coinEl.style.transform = `scale(${(1 + pop * 0.35).toFixed(3)})`;
    q('.city-score span').textContent = `record ${Math.max(best, m)} m`;
    say(state === 'crash' ? (passed >= best && passed > 0 ? `Nuovo record: ${passed} m` : 'Schianto!') + (purse ? ` · ${purse} ${purse === 1 ? 'moneta' : 'monete'}` : '') : state === 'form' ? (live ? 'La freccia è la punta dell\'aereo: inclina la board per volare' : 'Collega l\'IMU o usa le frecce') : '');
  };
  raf = requestAnimationFrame(loop);
}
