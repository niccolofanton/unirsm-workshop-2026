// Scena immersiva: campo di fiori 3D con un mazzo al centro, guidato dall'IMU.
// Three.js viene scaricato solo quando la scena si apre.
export const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

export const COL = { blue: '#3a3dff', deep: '#1d1f9e', pale: '#c9cbd6', grey: '#7d808c', stem: '#4a4d59', dark: '#2b2d36', yellow: '#f5b52e', gold: '#d9932a' };
export const BG = 0x10121e;

export const NOISE = /* glsl */`
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return vnoise(p)*.6+vnoise(p*2.3+7.)*.28+vnoise(p*5.1+3.)*.12; }
vec3 vnoise3(vec3 p){ return vec3(vnoise(p),vnoise(p+31.7),vnoise(p+71.3))*2.-1.; }
vec3 sway(vec3 p, vec3 root, float t, float e){ float k=p.y*p.y*(.018+.03*e);
  p.x+=sin(t*1.1+root.x*.7+root.z*.5)*k; p.z+=cos(t*.9+root.z*.8+root.x*.3)*k*.7; return p; }
float thrE(float e, float amount){ return smoothstep(.02,.12,e)*.22 + e*(amount-.22); }
float dissolveN(vec3 p, float t){ return fbm(p*2.2+vec3(0.,-t*.35,t*.12)); }
`;

let T; // modulo three
export const loadThree = async () => (T ??= await import(THREE_URL));

// ------------------------------------------------------------- geometrie
// accumula pezzi colorati in un'unica geometria
export class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; }
  add(geo, matrix, color) {
    const p = geo.attributes.position, n = geo.attributes.normal;
    const base = this.pos.length / 3, v = new T.Vector3(), nm = new T.Matrix3().getNormalMatrix(matrix), c = new T.Color(color);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nor.push(v.x, v.y, v.z);
      this.col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    return this;
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}
const mat = (x, y, z, sx = 1, sy = sx, sz = sx) => new T.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z);

// petalo gonfio: attaccato in x=0, stretto alla base, incurvato
function petalGeo(len, wid, thick, curve, d) {
  const g = new T.SphereGeometry(1, d, Math.max(5, Math.round(d * 0.65)));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = (p.getX(i) + 1) / 2;
    const taper = 0.4 + 0.6 * Math.sin(Math.min(1, u * 1.25) * Math.PI / 2);
    p.setXYZ(i, u * len, p.getY(i) * thick * taper + curve * u * u, p.getZ(i) * wid * taper);
  }
  g.computeVertexNormals();
  return g;
}

const KINDS = {
  daisy: { n: 8, len: 0.56, wid: 0.235, th: 0.11, curve: -0.05, lift: 0.16, r: 0.13, color: COL.blue, beads: true },
  droop: { n: 8, len: 0.46, wid: 0.17, th: 0.1, curve: -0.2, lift: -0.35, r: 0.1, color: COL.pale, stamens: true },
  cup: { n: 6, len: 0.46, wid: 0.22, th: 0.09, curve: 0.2, lift: 0.5, r: 0.08, color: COL.deep, stamens: true },
  bud: { n: 7, len: 0.5, wid: 0.17, th: 0.1, curve: 0.2, lift: 1.05, r: 0.13, color: COL.pale, calyx: true },
  ball: {},
  leaf: {},
};

// fiore completo con radice in (0,0,0); head = cima dello stelo, dir = dove guarda la corolla
function addFlower(b, kind, { root = [0, 0, 0], head, dir, size = 1, detail = 18, color }) {
  const k = KINDS[kind], R = new T.Vector3(...root), H = new T.Vector3(...head), D = new T.Vector3(...dir).normalize();
  const mid = new T.Vector3().lerpVectors(R, H, 0.6); mid.x = T.MathUtils.lerp(R.x, H.x, 0.25); mid.z = T.MathUtils.lerp(R.z, H.z, 0.25);
  const end = H.clone().addScaledVector(D, -0.06 * size);
  const tube = new T.TubeGeometry(new T.QuadraticBezierCurve3(R, mid, end), detail > 12 ? 18 : 5, 0.035 * Math.sqrt(size), detail > 12 ? 8 : 4);
  b.add(tube, new T.Matrix4(), COL.stem);
  const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), D);
  const base = new T.Matrix4().compose(H, q, new T.Vector3(size, size, size));
  const at = (m) => base.clone().multiply(m);
  const sph = new T.SphereGeometry(1, detail, Math.max(5, Math.round(detail * 0.65)));
  const small = new T.SphereGeometry(1, detail > 12 ? 10 : 5, detail > 12 ? 8 : 4);
  if (kind === 'ball') {
    b.add(sph, at(mat(0, 0.16, 0, 0.25)), color ?? COL.yellow);
    b.add(sph, at(mat(0, -0.01, 0, 0.17, 0.13, 0.17)), COL.grey);
    return;
  }
  if (kind === 'leaf') {
    b.add(sph, at(mat(0, 0.3, 0, 0.25, 0.42, 0.05)), color ?? COL.grey);
    return;
  }
  const petal = petalGeo(k.len, k.wid, k.th, k.curve, detail);
  for (let i = 0; i < k.n; i++) {
    const a = (i / k.n) * Math.PI * 2;
    const m = new T.Matrix4().makeRotationY(a)
      .multiply(new T.Matrix4().makeTranslation(k.r * 0.6, (i % 2) * 0.02, 0))
      .multiply(new T.Matrix4().makeRotationZ(k.lift));
    b.add(petal, at(m), color ?? k.color);
  }
  if (k.calyx || kind === 'cup') b.add(sph, at(mat(0, -0.02, 0, 0.17, 0.1, 0.17)), COL.grey);
  if (k.calyx) return;
  b.add(sph, at(mat(0, 0.06, 0, 0.18, 0.13, 0.18)), COL.yellow);
  if (k.beads) {
    const n = detail > 12 ? 14 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      b.add(small, at(mat(Math.cos(a) * 0.2, 0.09, Math.sin(a) * 0.2, detail > 12 ? 0.052 : 0.08)), COL.gold);
    }
  }
  if (k.stamens && detail > 12) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4, tip = new T.Vector3(Math.cos(a) * 0.16, 0.36, Math.sin(a) * 0.16);
      const st = new T.TubeGeometry(new T.LineCurve3(new T.Vector3(0, 0.1, 0), tip), 1, 0.015, 6);
      b.add(st, base, COL.gold).add(small, at(mat(tip.x, tip.y, tip.z, 0.042)), COL.yellow);
    }
  }
}

// mazzo centrale: [tipo, angolo°, distanza, altezza, dimensione, quanto guarda in fuori, colore]
const BOUQUET = [
  ['daisy', 108, 0.55, 3.25, 1.2, 0.9],
  ['daisy', 48, 0.75, 2.35, 1.08, 0.75],
  ['daisy', 225, 0.95, 2.75, 1.05, 0.9],
  ['daisy', 325, 1.0, 2.5, 1.0, 0.9],
  ['droop', 15, 1.1, 3.05, 1.0, 0.45],
  ['droop', 150, 1.25, 2.4, 0.95, 0.5],
  ['droop', 270, 0.75, 3.35, 0.95, 0.4],
  ['cup', 85, 1.0, 1.45, 1.0, 0.7, COL.blue],
  ['cup', 190, 1.25, 1.7, 0.95, 0.6],
  ['bud', 40, 1.45, 1.4, 0.9, 0.15],
  ['bud', 285, 1.4, 1.65, 0.9, 0.2],
  ['ball', 5, 1.75, 2.1, 1.0, 0.5],
  ['ball', 200, 0.5, 3.7, 0.85, 0.2],
  ['ball', 130, 0.95, 1.75, 0.8, 0.4],
  ['leaf', 165, 1.5, 1.2, 1.1, 0.35],
  ['leaf', 60, 1.2, 0.8, 0.9, 0.5],
  ['leaf', 310, 1.5, 1.0, 1.1, 0.4],
  ['leaf', 240, 1.4, 0.9, 1.0, 0.5],
];

function bouquetGeo() {
  const b = new Builder();
  for (const [kind, deg, r, h, size, out, color] of BOUQUET) {
    const a = deg * Math.PI / 180, x = Math.cos(a), z = Math.sin(a);
    addFlower(b, kind, { root: [x * r * 0.25, 0, z * r * 0.25], head: [x * r, h, z * r], dir: [x * out, 1 - out * 0.35, z * out], size, detail: 24, color });
  }
  return b.build();
}

export function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

// punti distribuiti sulle superfici di una geometria
export function samplePoints(geo, count, rand) {
  const p = geo.attributes.position, c = geo.attributes.color, ix = geo.index;
  const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3(), cum = [];
  let tot = 0;
  for (let i = 0; i < ix.count; i += 3) {
    A.fromBufferAttribute(p, ix.getX(i)); B.fromBufferAttribute(p, ix.getX(i + 1)).sub(A); C.fromBufferAttribute(p, ix.getX(i + 2)).sub(A);
    cum.push(tot += B.cross(C).length());
  }
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
  for (let n = 0; n < count; n++) {
    const r = rand() * tot;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
    const i = lo * 3;
    let u = rand(), v = rand();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    A.fromBufferAttribute(p, ix.getX(i)); B.fromBufferAttribute(p, ix.getX(i + 1)); C.fromBufferAttribute(p, ix.getX(i + 2));
    A.multiplyScalar(1 - u - v).addScaledVector(B, u).addScaledVector(C, v).toArray(pos, n * 3);
    col.set([c.getX(ix.getX(i)), c.getY(ix.getX(i)), c.getZ(ix.getX(i))], n * 3);
  }
  return { pos, col };
}

// ------------------------------------------------------------- mondo
function buildWorld(renderer) {
  const U = { uTime: { value: 0 }, uE: { value: 0 } };
  const scene = new T.Scene();
  scene.background = new T.Color(BG);
  scene.fog = new T.FogExp2(BG, 0.062);
  const camera = new T.PerspectiveCamera(38, 1, 0.1, 80);

  scene.add(new T.HemisphereLight(0xaab4ff, 0x10101a, 1.1));
  const key = new T.DirectionalLight(0xfff4e2, 2.6);
  key.position.set(4, 9, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 5, bottom: -4, near: 1, far: 22 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.radius = 6;
  scene.add(key);
  const rim = new T.DirectionalLight(0x4a4dff, 3);
  rim.position.set(-6, 4, -7);
  scene.add(rim);
  const pool = new T.PointLight(0x5a5dff, 30, 9, 1.8); // alone di luce sul mazzo
  pool.position.set(0, 4.8, 0);
  scene.add(pool);

  // materiale: ondeggia con il vento e si dissolve nel rumore quando ci si muove
  const flowerMat = (amount, nearA, nearB) => { // nearA/B: distanza dalla camera a cui svanisce per non coprire la vista
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    m.customProgramCacheKey = () => 'fl' + amount;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime,uE; varying vec3 vW;${NOISE}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          mat4 mW = modelMatrix;
          #ifdef USE_INSTANCING
            mW = modelMatrix * instanceMatrix;
          #endif
          transformed = sway(transformed, mW[3].xyz, uTime, uE);
          vW = (mW * vec4(transformed,1.)).xyz;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime,uE; varying vec3 vW;${NOISE}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float nearK = 1. - smoothstep(${nearA.toFixed(1)}, ${nearB.toFixed(1)}, distance(cameraPosition, vW));
          float thr = max(thrE(uE, ${amount.toFixed(2)}), nearK);
          if (thr > .01) {
            float dn = dissolveN(vW, uTime);
            if (dn < thr) discard;
            float edge = 1. - smoothstep(0., .07, dn - thr);
            totalEmissiveRadiance += mix(vec3(.12,.14,1.), vec3(1.,.62,.1), step(.75, vnoise(vW*3.))) * edge * uE * 1.6;
          }`);
    };
    return m;
  };

  // mazzo
  const bGeo = bouquetGeo();
  const bouquet = new T.Mesh(bGeo, flowerMat(0.47, 0.3, 0.9));
  bouquet.castShadow = bouquet.receiveShadow = true;
  bouquet.frustumCulled = false;
  scene.add(bouquet);

  // campo
  const rand = rng(7);
  const dummy = new T.Object3D();
  const fMat = flowerMat(0.4, 1, 3.2);
  const place = (mesh, n, rMin, rMax, sMin, sMax) => {
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(rMin * rMin + rand() * (rMax * rMax - rMin * rMin)), a = rand() * Math.PI * 2;
      dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
      dummy.scale.setScalar((sMin + rand() * (sMax - sMin)) * Math.min(1, 0.5 + r * 0.05)); // bassi vicino: non coprono il mazzo
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.frustumCulled = false;
    scene.add(mesh);
  };
  const FIELD = [['daisy', 320, COL.blue], ['daisy', 120, COL.grey], ['droop', 230], ['cup', 180], ['bud', 170], ['ball', 150], ['leaf', 300, COL.dark]];
  for (const [kind, n, color] of FIELD) {
    const b = new Builder();
    addFlower(b, kind, { head: [0.2, kind === 'leaf' ? 0.7 : 1.55, 0.1], dir: [0.35, 0.8, 0.3], size: 0.85, detail: 8, color });
    place(new T.InstancedMesh(b.build(), fMat, n), n, 2.5, 21, 0.45, 0.95);
  }
  const blade = new T.ConeGeometry(0.025, 0.7, 4, 3);
  blade.translate(0, 0.35, 0);
  const bladeB = new Builder().add(blade, new T.Matrix4(), '#2a2d3d').build();
  place(new T.InstancedMesh(bladeB, fMat, 6000), 6000, 0.3, 20, 0.4, 1.2);

  const ground = new T.Mesh(new T.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x12141f, roughness: 1 }));
  ground.receiveShadow = true;
  scene.add(ground);

  // point cloud: nasce dalle parti di mazzo dissolte; un'altra parte è polvere nel campo
  const cloud = (pos, col, dust) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.setAttribute('seed', new T.BufferAttribute(Float32Array.from({ length: pos.length / 3 }, rand), 1));
    const uPx = { value: 1 };
    const m = new T.ShaderMaterial({
      uniforms: { ...U, uPx }, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `uniform float uTime,uE,uPx; attribute vec3 color; attribute float seed; varying vec3 vC; varying float vA;${NOISE}
        void main(){
          vec3 p = position;
          ${dust ? `
          p.y += mod(seed*3. + uTime*.06, 1.) ;
          p += vnoise3(p*.45 + uTime*.12) * (.5 + uE*2.2);
          vA = (.10 + uE*.6) * (.4+.6*sin(uTime*(.5+seed)+seed*40.)*.5+.3);
          ` : `
          p = sway(p, vec3(0.), uTime, uE);
          float thr = thrE(uE,.53), dn = dissolveN(p, uTime);
          float out_ = clamp((thr-dn)*4.+uE*.25*step(seed,.35), 0., 1.);
          vec3 dir = vnoise3(p*1.1 + vec3(0.,-uTime*.4,uTime*.15));
          dir += normalize(vec3(p.x, .25, p.z)+.001)*.45 + vec3(0.,.25,0.);
          p += dir * out_ * (.25 + seed*seed*2.2) * (.25+uE);
          p += vnoise3(p*6.+uTime)*.05*out_;
          vA = out_ * (1.-.55*seed);
          `}
          vC = mix(color, mix(vec3(.2,.22,1.),vec3(1.,.66,.15),step(.82,fract(seed*17.))), .45);
          vec4 mv = modelViewMatrix*vec4(p,1.);
          gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp(uPx*(.012+.02*fract(seed*7.))/-mv.z, 1., 14.);
          vA *= exp(-pow(-mv.z*.05,2.)) * smoothstep(.3,1.2,-mv.z);
        }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5); if(d>.5||vA<.01) discard; gl_FragColor=vec4(vC*1.4, vA*smoothstep(.5,.1,d)); }`,
    });
    const pts = new T.Points(g, m);
    pts.frustumCulled = false;
    scene.add(pts);
    return uPx;
  };
  const s = samplePoints(bGeo, 32000, rand);
  const px = [cloud(s.pos, s.col, false)];
  const nD = 9000, dp = new Float32Array(nD * 3), dc = new Float32Array(nD * 3);
  const pal = [COL.blue, COL.pale, COL.yellow, COL.blue].map((c) => new T.Color(c));
  for (let i = 0; i < nD; i++) {
    const r = Math.sqrt(rand()) * 13, a = rand() * Math.PI * 2;
    dp.set([Math.cos(a) * r, 0.1 + rand() * 4, Math.sin(a) * r], i * 3);
    pal[(rand() * 4) | 0].toArray(dc, i * 3);
  }
  px.push(cloud(dp, dc, true));

  // passaggio finale: deformazione e grana
  const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 });
  const post = new T.ShaderMaterial({
    uniforms: { ...U, tex: { value: rt.texture }, uRes: { value: new T.Vector2(1, 1) } },
    depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D tex; uniform float uTime,uE; uniform vec2 uRes; varying vec2 vUv;${NOISE}
      void main(){
        vec2 c = vUv-.5; float edge = dot(c,c)*2.;
        vec2 asp = vec2(uRes.x/uRes.y,1.);
        vec2 w = (vec2(vnoise(vec3(vUv*asp*7.,uTime*1.5)),vnoise(vec3(vUv*asp*7.+9.,uTime*1.5)))-.5)*.022*uE*(.25+edge);
        vec2 ca = c*(.001+.008*uE)*(.3+edge);
        vec2 uv = vUv+w;
        vec3 col = vec3(texture2D(tex,uv+ca).r, texture2D(tex,uv).g, texture2D(tex,uv-ca).b);
        col *= 1.-edge*.75;
        gl_FragColor = vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float g = h31(vec3(floor(gl_FragCoord.xy*.75), floor(uTime*24.)))-.5;
        gl_FragColor.rgb += g*(.045+.07*uE);
      }`,
  });
  const pScene = new T.Scene(), pCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), post);
  quad.frustumCulled = false;
  pScene.add(quad);

  return {
    U, camera,
    resize(w, h, dpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      rt.setSize(w * dpr, h * dpr);
      post.uniforms.uRes.value.set(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      px.forEach((u) => { u.value = h * dpr; });
    },
    render() {
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(pScene, pCam);
    },
    dispose() {
      for (const sc of [scene, pScene]) sc.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); o.dispose?.(); });
      rt.dispose();
      renderer.dispose();
    },
  };
}

// ------------------------------------------------------------- apertura
let open = false;
export async function openFlowers(ch, sensor) {
  if (open) return;
  open = true;
  const el = document.createElement('div');
  el.className = 'scene3d';
  el.innerHTML = `<canvas></canvas>
    <div class="scene-top"><button class="btn" data-a="close">← Playbook</button><span></span>
      <button class="btn" data-a="zero">Azzera posizione</button><button class="btn" data-a="full">⛶ Fullscreen</button></div>
    <div class="scene-msg">Carico la scena…</div>`;
  document.body.appendChild(el);
  const q = (s) => el.querySelector(s);
  const msg = q('.scene-msg');
  const ac = new AbortController(), on = (t, ev, f, o) => t.addEventListener(ev, f, { signal: ac.signal, ...o });
  let raf = 0, world = null, closed = false;
  const manual = { az: 0, el: 0 };
  let near = 0; // zoom manuale: 0 = partenza, 1 = vicinissimo
  const nudge = (d) => { near = Math.min(1, Math.max(-0.3, near + d)); };
  const reset = () => { sensor.zero(ch); manual.az = manual.el = near = 0; };
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.().catch(() => {}));
  const close = () => {
    if (closed) return;
    closed = true;
    open = false;
    cancelAnimationFrame(raf);
    ac.abort();
    world?.dispose();
    if (document.fullscreenElement === el) document.exitFullscreen();
    el.remove();
  };
  on(q('[data-a=close]'), 'click', close);
  on(q('[data-a=zero]'), 'click', reset);
  on(q('[data-a=full]'), 'click', full);
  on(window, 'hashchange', close);
  on(window, 'keydown', (e) => {
    e.stopPropagation(); // le scorciatoie del Playbook restano ferme
    const k = e.key.toLowerCase();
    if (k === 'escape') close();
    else if (k === 'f') full();
    else if (k === 'z') reset();
    else if (k === 'arrowup') nudge(0.06);
    else if (k === 'arrowdown') nudge(-0.06);
    else return;
    e.preventDefault();
  }, { capture: true });
  on(el, 'wheel', (e) => { e.preventDefault(); nudge(-e.deltaY * 0.0012); }, { passive: false });
  on(q('canvas'), 'pointermove', (e) => { if (e.buttons) { manual.az -= e.movementX * 0.005; manual.el += e.movementY * 0.004; } });
  // i comandi spariscono se il mouse sta fermo
  let hideT;
  const wake = () => { el.classList.remove('idle'); clearTimeout(hideT); hideT = setTimeout(() => el.classList.add('idle'), 3000); };
  on(el, 'pointermove', wake);
  wake();

  let renderer;
  try {
    T ??= await import(THREE_URL);
    if (closed) return;
    renderer = new T.WebGLRenderer({ canvas: q('canvas'), powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    world = buildWorld(renderer);
  } catch (err) {
    console.error(err);
    msg.textContent = T ? 'La scheda grafica non riesce ad aprire la scena 3D.' : 'Serve la connessione a internet per caricare la scena 3D.';
    return;
  }

  const target = new T.Vector3(0, 2.15, 0), up = new T.Vector3(), fwd = new T.Vector3();
  let az = 0, elv = 0, roll = 0, yaw = 0, rollT = 0, rad = 7.6, energy = 0, last = performance.now(), prevQ = null, w = 0, h = 0, time = 0;
  let dpr = Math.min(1.5, devicePixelRatio || 1), slow = 0;
  const loop = (now) => {
    if (closed) return;
    raf = requestAnimationFrame(loop);
    if (!el.clientWidth || !el.clientHeight) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    time += dt;
    if (el.clientWidth !== w || el.clientHeight !== h) {
      w = el.clientWidth; h = el.clientHeight;
      world.resize(w, h, dpr);
    }
    // se il computer fatica (sotto 25 fps per 1,5 s) abbassa la risoluzione
    slow = dt > 0.04 ? slow + dt : Math.max(0, slow - dt);
    if (slow > 1.5 && dpr > 0.75 && time > 2) { dpr = Math.max(0.75, dpr - 0.25); slow = 0; world.resize(w, h, dpr); }
    const a = ch.extra.angles, live = sensor.present(ch);
    const D = Math.PI / 180;

    // la freccia della board è l'obiettivo, sempre puntato sul mazzo:
    // freccia in giù = ripresa dall'alto, freccia in su = ripresa dal basso
    const ease = 1 - Math.exp(-dt * 11);
    const steep = a && Math.abs(a.pitch) > 78; // quasi in verticale direzione e rollio non sono affidabili
    if (a && !steep) { yaw = a.yaw * D; rollT = a.roll * D; }
    let d = (yaw + manual.az - az) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
    az += d * ease;
    elv += (T.MathUtils.clamp(0.12 - (a ? a.pitch * D : 0) + manual.el, -0.75, 1.4) - elv) * ease;
    roll += (T.MathUtils.clamp(rollT, -1.2, 1.2) - roll) * ease;
    rad += (T.MathUtils.lerp(7.6, 3, near) - rad) * (1 - Math.exp(-dt * 5));

    // quanto ci si sta muovendo: la velocità di rotazione (sale in fretta, scende piano: niente lampi)
    let speed = 0;
    const cq = ch.extra.q;
    if (cq && prevQ) {
      const dot = Math.min(1, Math.abs(cq.reduce((s, v, i) => s + v * prevQ[i], 0)));
      speed = 2 * Math.acos(dot) / D / dt;
    }
    prevQ = cq ? [...cq] : null;
    const eT = Math.min(1, Math.max(0, (speed - 6) / 90));
    energy += (eT - energy) * (1 - Math.exp(-dt / (eT > energy ? 0.18 : 1.1)));

    const cam = world.camera;
    // dal basso il terreno è un limite: si conserva l'angolo, avvicinandosi e allargando l'obiettivo
    const low = Math.sin(-elv), dist = low > 0 ? Math.min(rad, (target.y - 0.35) / Math.max(low, 0.01)) : rad;
    cam.position.set(Math.sin(az) * Math.cos(elv) * dist, target.y + Math.sin(elv) * dist, Math.cos(az) * Math.cos(elv) * dist);
    const fov = 38 + 30 * Math.min(1, Math.max(0, (rad - dist) / rad) * 1.4);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    fwd.subVectors(target, cam.position).normalize();
    up.set(0, 1, 0).applyAxisAngle(fwd, roll);
    cam.up.copy(up);
    cam.lookAt(target);

    world.U.uTime.value = time;
    world.U.uE.value = energy;
    world.render();
    msg.textContent = live ? '' : 'Collega l\'IMU o attiva la simulazione · trascina e usa la rotella per esplorare';
  };
  raf = requestAnimationFrame(loop);
}
