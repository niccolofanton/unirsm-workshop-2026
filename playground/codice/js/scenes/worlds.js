// Scena immersiva dell'encoder: una sfera cromata sospesa sopra un mondo.
// Gira = cambia mondo · tieni premuto e gira = cambia colori · clic = la sfera parte e il mondo reagisce.
import { THREE_URL, NOISE, rng } from './flowers.js';

let T;
const TAU = Math.PI * 2;
const mod = (a, n) => ((a % n) + n) % n;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------- colori
// ruoli: 0 terreno basso, 1 terreno alto, 2 vegetazione/roccia, 3 scuro, 4 chiaro, 5 accento luminoso
const P = (top, hor, sun, ...r) => ({ top, hor, sun, r });
const COLORS = [
  { name: 'Naturale', sw: ['#5d86b8', '#f0b27c', '#5f7d33'] }, // dipende dal mondo
  { name: 'Monogrid', ...P('#04050b', '#12142a', '#6b6eff', '#0e1020', '#2a2dc0', '#3a3dff', '#3a3d49', '#c9cbd6', '#f5b52e') },
  { name: 'Tramonto', ...P('#2b1b57', '#ff8a5c', '#ffd27a', '#4b1f5e', '#c4476f', '#7a2f7d', '#2e1740', '#ffe3c9', '#ffb02e') },
  { name: 'Caramella', ...P('#7fb8f0', '#ffd3e2', '#fff3c4', '#e86a9a', '#ffc2d6', '#ff7fa8', '#a8507e', '#fff6f2', '#ffc93c') },
  { name: 'Smeraldo', ...P('#03202a', '#1f8f83', '#b8ffd9', '#06343a', '#12a07a', '#0c6b5c', '#08302f', '#d8fff0', '#ffe14a') },
  { name: 'Cenere', ...P('#17181c', '#7c7f87', '#ffffff', '#2a2b30', '#8b8d94', '#55575e', '#1d1e22', '#f0f0f2', '#ffffff') },
];
const WORLDS = [
  { name: 'Colline', event: 'Bagliore', pal: P('#3d6aa6', '#f0ac74', '#ffcf86', '#2c451c', '#8c9a3c', '#4c6d2a', '#4b3524', '#f6f1e6', '#f5b52e') },
  { name: 'Deserto', event: 'Tempesta di sabbia', pal: P('#3f86b5', '#b4d2dc', '#fff0d0', '#a85a28', '#ecb268', '#5f8a5a', '#7a5240', '#f6dfc2', '#ff9a3d') },
  { name: 'Vulcano', event: 'Eruzione', pal: P('#0d0a14', '#5c2019', '#ff6a33', '#17131a', '#3d3038', '#2c2630', '#171318', '#8d8088', '#ff5a1c') },
  { name: 'Ghiacci', event: 'Aurora', pal: P('#071433', '#47709f', '#d8efff', '#5d8abb', '#d6e8fa', '#9fd2ff', '#4a78b0', '#ffffff', '#6dffd0') },
  { name: 'Oceano', event: 'Maremoto', pal: P('#1d3f7c', '#f2a99c', '#ffe0b8', '#0b3a60', '#2f9fb4', '#3f7a55', '#6b5040', '#f4ecda', '#ffc04d') },
];
const VOLCANO = [-9, -20]; // x, z del cratere

// ------------------------------------------------------------- terreno
const h2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function n2(x, z) {
  const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v;
}
const fbm = (x, z) => n2(x, z) * 0.55 + n2(x * 2.1 + 5, z * 2.1) * 0.28 + n2(x * 4.3, z * 4.3 + 9) * 0.17;
const ridge = (x, z) => 1 - Math.abs(fbm(x, z) * 2 - 1);
const HEIGHT = [
  (x, z, r) => (fbm(x * 0.09 + 3, z * 0.09) - 0.5) * (2.2 + sstep(12, 24, r) * 5) + sstep(20, 40, r) * fbm(x * 0.07, z * 0.07) * 7,
  (x, z, r) => {
    const w = x * 0.2 + z * 0.12 + fbm(x * 0.08, z * 0.08) * 3;
    return (1 - Math.abs(Math.sin(w))) * 1.5 - 0.8 + sstep(24, 40, r) * (ridge(x * 0.13, z * 0.13) ** 2) * 9;
  },
  (x, z, r) => {
    const d = Math.hypot(x - VOLCANO[0], z - VOLCANO[1]);
    const cone = d < 1.7 ? 8.2 - (1.7 - d) * 0.8 : 8.2 * Math.max(0, 1 - (d - 1.7) / 10) ** 1.6;
    return (ridge(x * 0.16, z * 0.16) - 0.6) * 1.8 + sstep(22, 40, r) * ridge(x * 0.12, z * 0.12) ** 2 * 7 + cone;
  },
  (x, z, r) => (fbm(x * 0.12, z * 0.12) - 0.5) * 2 + sstep(20, 40, r) * ridge(x * 0.1, z * 0.1) ** 3 * 11,
  () => -0.3,
];
const heightAt = (k, x, z) => HEIGHT[k](x, z, Math.hypot(x, z));

// ------------------------------------------------------------- geometrie
class Builder {
  constructor() { this.pos = []; this.nor = []; this.role = []; this.idx = []; }
  add(geo, m, role) {
    const p = geo.attributes.position, n = geo.attributes.normal, base = this.pos.length / 3;
    const v = new T.Vector3(), nm = new T.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nor.push(v.x, v.y, v.z);
      this.role.push(role);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    return this;
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('role', new T.Float32BufferAttribute(this.role, 1));
    g.setIndex(this.idx);
    return g;
  }
}
const M = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rz = 0) =>
  new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, ry, rz)), new T.Vector3(sx, sy, sz));

// oggetti morbidi e gonfi, nello stile dei fiori
function props(k, rand) {
  const b = new Builder();
  const ball = new T.SphereGeometry(1, 14, 9), cyl = new T.CylinderGeometry(0.7, 1, 1, 9);
  const cap = new T.CapsuleGeometry(1, 1.6, 6, 14), cry = new T.ConeGeometry(1, 1, 6);
  const rock = new T.SphereGeometry(1, 14, 10);
  { const p = rock.attributes.position;
    for (let i = 0; i < p.count; i++) { const s = 0.75 + 0.5 * n2(p.getX(i) * 2 + 7, p.getY(i) * 2 + p.getZ(i) * 2); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.8, p.getZ(i) * s); }
    rock.computeVertexNormals(); }
  const around = (n, r0, r1, f) => { for (let i = 0; i < n; i++) { const r = Math.sqrt(r0 * r0 + rand() * (r1 * r1 - r0 * r0)), a = rand() * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r; f(x, heightAt(k, x, z), z, 0.7 + rand() * 0.7, r); } };
  const tree = (x, y, z, s) => {
    b.add(cyl, M(x, y + 0.5 * s, z, 0.1 * s, 1.2 * s, 0.1 * s), 3);
    for (const [dx, dy, dz, q] of [[0, 1.5, 0, 0.62], [0.42, 1.2, 0.1, 0.45], [-0.4, 1.25, -0.1, 0.48], [0.05, 1.15, 0.4, 0.42], [0, 1.15, -0.4, 0.42]]) b.add(ball, M(x + dx * s, y + dy * s, z + dz * s, q * s), 2);
  };
  if (k === 0) {
    around(46, 15.5, 34, (x, y, z, s, r) => tree(x, y - 0.1, z, s * (r > 22 ? 1.5 : 1)));
    around(60, 4, 30, (x, y, z, s) => { b.add(ball, M(x, y + 0.1, z, 0.35 * s, 0.28 * s, 0.35 * s), 2).add(ball, M(x + 0.3 * s, y + 0.05, z, 0.25 * s, 0.2 * s, 0.25 * s), 2); });
  } else if (k === 1) {
    around(34, 8, 26, (x, y, z, s) => {
      if (Math.hypot(x, z) < 15 && Math.hypot(x, z) > 11) return; // lì passa la camera
      b.add(cap, M(x, y + 0.6 * s, z, 0.22 * s, 0.42 * s, 0.22 * s), 2);
      for (const d of [-1, 1]) { b.add(cap, M(x + d * 0.3 * s, y + 0.6 * s, z, 0.1 * s, 0.14 * s, 0.1 * s, 0, d * -1.2), 2).add(cap, M(x + d * 0.42 * s, y + 0.82 * s, z, 0.1 * s, 0.17 * s, 0.1 * s), 2); }
      b.add(ball, M(x, y + 1.42 * s, z, 0.09 * s), 5);
    });
    around(40, 4, 30, (x, y, z, s) => b.add(rock, M(x, y, z, 0.4 * s, 0.35 * s, 0.4 * s, s * 9), 3));
  } else if (k === 2) {
    around(80, 4, 30, (x, y, z, s, r) => r > 11 && r < 15 ? 0 : b.add(rock, M(x, y, z, 0.5 * s, 0.6 * s, 0.5 * s, s * 9), 2));
    around(26, 4, 11, (x, y, z, s) => b.add(ball, M(x, y, z, 0.28 * s, 0.12 * s, 0.28 * s), 5));
    b.add(ball, M(VOLCANO[0], 7.9, VOLCANO[1], 1.7, 0.5, 1.7), 5);
    for (let i = 0; i < 7; i++) { // colate
      const a = (i / 7) * TAU + rand() * 0.5, pts = [];
      for (let j = 0; j <= 10; j++) { const d = 1.2 + j * 0.62, w = a + Math.sin(j * 0.9 + i) * 0.12, x = VOLCANO[0] + Math.cos(w) * d, z = VOLCANO[1] + Math.sin(w) * d; pts.push(new T.Vector3(x, heightAt(2, x, z) + 0.02, z)); }
      b.add(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 30, 0.2, 7), new T.Matrix4(), 5);
    }
  } else if (k === 3) {
    around(60, 5, 30, (x, y, z, s, r) => {
      if (r > 11 && r < 15) return;
      const big = r > 15 ? 1.9 : 1;
      for (let i = 0; i < 4; i++) b.add(cry, M(x + (rand() - 0.5) * 0.7 * big, y + 0.45 * s * big, z + (rand() - 0.5) * 0.7 * big, 0.22 * s * big, (0.8 + rand() * 1.3) * s * big, 0.22 * s * big, rand() * 6, (rand() - 0.5) * 0.6), i ? 2 : 4);
    });
    around(60, 3, 28, (x, y, z, s) => b.add(ball, M(x, y, z, 0.55 * s, 0.28 * s, 0.55 * s), 4));
  } else {
    around(15, 15.5, 30, (x, y, z, s) => {
      b.add(ball, M(x, y - 0.1, z, 2 * s, 0.7 * s, 2 * s), 4);
      b.add(ball, M(x, y + 0.2, z, 1.5 * s, 0.7 * s, 1.5 * s), 2);
      for (let i = 0; i < 3; i++) tree(x + (rand() - 0.5) * 1.6 * s, y + 0.7 * s, z + (rand() - 0.5) * 1.6 * s, 0.8 * s);
    });
    around(26, 4, 11, (x, y, z, s) => b.add(rock, M(x, y - 0.05, z, 0.5 * s, 0.4 * s, 0.5 * s, s * 9), 3));
    around(12, 5, 10, (x, y, z) => b.add(ball, M(x, y + 0.1, z, 0.2), 5));
  }
  return b.build();
}
// ciuffi e fiorellini ripetuti in gran numero
function tuft(k) {
  const b = new Builder();
  if (k === 0) return b.add(new T.ConeGeometry(0.03, 0.5, 3).translate(0, 0.25, 0), new T.Matrix4(), 0.75).build();
  const ball = new T.SphereGeometry(1, 8, 6);
  b.add(new T.CylinderGeometry(0.014, 0.014, 0.4, 4).translate(0, 0.2, 0), new T.Matrix4(), 2);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.add(ball, M(Math.cos(a) * 0.09, 0.41, Math.sin(a) * 0.09, 0.085, 0.035, 0.06, -a), 4); }
  return b.add(ball, M(0, 0.43, 0, 0.05), 5).build();
}

// ------------------------------------------------------------- shader comuni
const PAL = /* glsl */`
uniform vec3 uPA[6], uPB[6]; uniform float uPM;
vec3 palAt(vec3 a[6], float r){ int i=int(clamp(floor(r),0.,4.)); return mix(a[i],a[i+1],clamp(r-float(i),0.,1.)); }
float palK(vec3 p){ return uPM<=0.?0.:uPM>=1.?1.:smoothstep(0.,.14,uPM*1.2-fbm(p*.45)); }
vec3 palCol(float r, vec3 p){ return mix(palAt(uPA,r),palAt(uPB,r),palK(p)); }
`;
// movimento del terreno: onde del mare, dune che scorrono
const DISP = /* glsl */`
float disp(vec2 p){
  float r=length(p), y=0.;
  if(uK<.5) y=0.;
  else if(uK<1.5) y=uEv*.35*sin(p.x*.55+p.y*.3-uTime*2.6)*smoothstep(3.,8.,r);
  else if(uK>3.5){ y=sin(p.x*.5+uTime*.9)*.16+sin(p.y*.7-uTime*.7+p.x*.2)*.14+sin((p.x+p.y)*1.3+uTime*1.4)*.05;
    float f=uEvT*5.; y+=uEv*1.7*exp(-pow((r-f)*.45,2.))+uEv*.35*sin(r*1.2-uTime*4.)*exp(-r*.06); }
  return y;
}`;

function sphereMatUniforms(U, cubeTex) { return { ...U, env: { value: cubeTex } }; }

// ------------------------------------------------------------- mondo
function build(renderer) {
  const cols = () => Array.from({ length: 6 }, () => new T.Color());
  const v = (value) => ({ value });
  const U = {
    uTime: v(0), uE: v(0), uD: v(0), uEv: v(0), uEvT: v(0), uK: v(0), uPM: v(1), uPA: v(cols()), uPB: v(cols()),
    uTop: v(new T.Color()), uHor: v(new T.Color()), uSun: v(new T.Color()), uSunDir: v(new T.Vector3(0.5, 0.17, -0.85).normalize()),
  };
  const DECL = 'uniform float uTime,uE,uD,uEv,uEvT,uK; uniform vec3 uTop,uHor,uSun,uSunDir;' + NOISE + PAL;
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0, 0.013);
  const camera = new T.PerspectiveCamera(40, 1, 0.1, 200);

  const hemi = new T.HemisphereLight(0xffffff, 0x222222, 0.75);
  const key = new T.DirectionalLight(0xfff4e6, 1.9);
  key.position.set(-5, 10, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 32 });
  key.shadow.bias = -0.0008; key.shadow.normalBias = 0.04; key.shadow.radius = 6;
  const rim = new T.DirectionalLight(0xffffff, 2.6);
  rim.position.copy(U.uSunDir.value).multiplyScalar(20);
  const boom = new T.PointLight(0xffffff, 0, 40, 1.5); // luce dell'evento
  scene.add(hemi, key, rim, boom);

  // cielo
  const sky = new T.Mesh(new T.SphereGeometry(90, 32, 20), new T.ShaderMaterial({
    uniforms: U, side: T.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vD; ${DECL}
      void main(){
        vec3 d=normalize(vD); float y=max(d.y,0.);
        vec3 c=mix(uHor,uTop,pow(smoothstep(-.02,.5,y),.7));
        vec2 q=d.xz/(d.y+.22);
        float cl=y<.01?0.:smoothstep(.5,.78,fbm(vec3(q*1.3+uTime*.015,uTime*.02+uD*2.)))*smoothstep(.02,.16,y)*(1.-smoothstep(.5,.9,y));
        c=mix(c,mix(uHor,uSun,.45),cl*.6);
        float lum=dot(uTop,vec3(.33)); // stelle solo se il cielo è scuro
        vec3 sp=d*70.; float st=step(.988,h31(floor(sp)))*smoothstep(.45,.1,length(fract(sp)-.5));
        c+=st*(1.-cl)*smoothstep(.12,.02,lum)*smoothstep(.05,.3,y)*.8;
        float k0=uK<.5?uEv:0., k2=(uK>1.5&&uK<2.5)?uEv:0., k3=(uK>2.5&&uK<3.5)?uEv:0.;
        float s=max(dot(d,uSunDir),0.);
        vec3 side=normalize(cross(uSunDir,vec3(0.,1.,0.))), up=cross(side,uSunDir);
        float an=atan(dot(d,up),dot(d,side));
        float rays=k0>.01?.5+.5*vnoise(vec3(cos(an)*5.,sin(an)*5.,uTime*.4)):0.;
        c+=uSun*(pow(s,1400.)*7.+pow(s,60.)*.4+pow(s,7.)*.16);
        c+=uSun*k0*(pow(s,260.)*5.+pow(s,4.)*rays*.9+pow(s,16.)*.7);
        vec3 vd=normalize(vec3(${VOLCANO[0]}.,7.,${VOLCANO[1]}.)); // bagliore dell'eruzione
        c+=palAt(uPB,5.)*k2*(pow(max(dot(d,vd),0.),14.)*.9+.12*(1.-y));
        float ax=atan(d.x,-d.z)*3., ay=d.y; // aurora
        if(uK>2.5&&uK<3.5&&ay>.1) for(int i=0;i<3;i++){ float f=float(i);
          float base=.2+.11*f+.09*(vnoise(vec3(ax*.8+f*4.,uTime*.25,f))-.5);
          float h=ay-base, strip=smoothstep(0.,.015,h)*exp(-h*7.)*(.45+.55*vnoise(vec3(ax*7.+f*9.,uTime*.7,f)));
          c+=mix(palAt(uPB,5.),palAt(uPB,2.),clamp(h*4.+f*.25,0.,1.))*strip*(k3*1.1+(uK>2.5&&uK<3.5?.1:0.)); }
        c=mix(c,palAt(uPB,1.)*.8,(uK>.5&&uK<1.5?uEv:0.)*(.85-.6*smoothstep(0.,.6,y))); // polvere
        if(uD>.01){ float n=fbm(d*9.+uTime*.3); c*=1.-uD*(.8+.17*smoothstep(.35,.65,n)); }
        gl_FragColor=vec4(c,1.);
      }` }));
  scene.add(sky);

  // materiale di terreno e oggetti: colori per ruolo, dissolvenza nel rumore
  const make = (kind) => { // 'ground' | 'prop' | 'tuft'
    const m = new T.MeshStandardMaterial({ roughness: 0.6 });
    m.customProgramCacheKey = () => 'world-' + kind;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float role; varying float vRole; varying vec3 vW;${DECL}${DISP}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          ${kind === 'ground' ? 'if(uK>.5){ float e=.15, h0=disp(position.xz); objectNormal=normalize(objectNormal-vec3(disp(position.xz+vec2(e,0.))-h0,0.,disp(position.xz+vec2(0.,e))-h0)/e); }' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vRole=role;
          mat4 mW=modelMatrix;
          #ifdef USE_INSTANCING
            mW=modelMatrix*instanceMatrix;
          #endif
          ${kind === 'ground' ? 'float dy=disp(position.xz); transformed.y+=dy; if(uK>3.5) vRole=clamp(.25+dy*.9,0.,1.);' : ''}
          ${kind === 'prop' ? 'if(uK>3.5&&length(position.xz)<12.) transformed.y+=disp(position.xz)*.8; if(uK>2.5&&uK<3.5) transformed.y+=max(transformed.y,0.)*uEv*.22*smoothstep(.4,1.2,transformed.y);' : ''}
          ${kind === 'tuft' ? 'float kk=transformed.y*transformed.y*(.5+2.2*uEv); transformed.x+=sin(uTime*(1.4+uEv)+mW[3].x*.8+mW[3].z*.4)*kk;' : ''}
          vW=(mW*vec4(transformed,1.)).xyz;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vRole; varying vec3 vW;${DECL}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb=palCol(vRole,vW);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float lava=(uK>1.5&&uK<2.5)?1.:0.;
          totalEmissiveRadiance+=diffuseColor.rgb*step(4.5,vRole)*(.12+lava*(.8+.5*vnoise(vW*2.+uTime)))*(1.+uEv*2.);
          float thr=max(thrE(uE,.42), uD*1.02);
          if(thr>.01){ float dn=fbm(vW*1.1+vec3(0.,-uTime*.3,uTime*.1)); if(dn<thr) discard;
            totalEmissiveRadiance+=palAt(uPB,5.)*(1.-smoothstep(0.,.06,dn-thr))*min(1.,uE+uD)*1.3; }
          float pk=palK(vW); totalEmissiveRadiance+=palAt(uPB,5.)*pk*(1.-pk)*2.2;`);
    };
    return m;
  };
  const mats = { ground: make('ground'), prop: make('prop'), tuft: make('tuft') };

  const rand = rng(11), NP = 42000;
  const worlds = new T.Group();
  scene.add(worlds);
  const tufts = [];
  const list = WORLDS.map((_, k) => {
    const g = new T.Group();
    const plane = new T.PlaneGeometry(96, 96, 140, 140).rotateX(-Math.PI / 2);
    const p = plane.attributes.position, role = new Float32Array(p.count);
    const terr = (x, z) => Math.min(0.99, Math.max(0, 0.45 + heightAt(k, x, z) * 0.16 + (fbm(x * 0.3, z * 0.3) - 0.5) * 0.7));
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, heightAt(k, x, z)); role[i] = terr(x, z); }
    plane.setAttribute('role', new T.BufferAttribute(role, 1));
    plane.computeVertexNormals();
    const ground = new T.Mesh(plane, mats.ground);
    ground.receiveShadow = true;
    const pg = props(k, rand), pm = new T.Mesh(pg, mats.prop);
    pm.castShadow = pm.receiveShadow = true;
    g.add(ground, pm);
    if (k === 0) {
      const o = new T.Object3D();
      [[tuft(0), 6000, 19], [tuft(1), 600, 19]].forEach(([geo, n, R]) => {
        const im = new T.InstancedMesh(geo, mats.tuft, n);
        for (let i = 0; i < n; i++) {
          const r = Math.sqrt(rand()) * R, a = rand() * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r;
          o.position.set(x, heightAt(0, x, z) - 0.03, z);
          o.rotation.set((rand() - 0.5) * 0.5, rand() * TAU, (rand() - 0.5) * 0.5);
          o.scale.setScalar(0.6 + rand() * 0.9);
          o.updateMatrix();
          im.setMatrixAt(i, o.matrix);
        }
        im.frustumCulled = false;
        g.add(im);
        tufts.push(im);
      });
    }
    g.traverse((m) => { m.frustumCulled = false; });
    g.visible = false;
    worlds.add(g);
    // punti della nuvola: metà terreno, metà oggetti
    const pos = new Float32Array(NP * 3), rl = new Float32Array(NP), pp = pg.attributes.position, pr = pg.attributes.role;
    for (let i = 0; i < NP; i++) {
      if (i % 2) { const j = (rand() * pp.count) | 0; pos.set([pp.getX(j), pp.getY(j), pp.getZ(j)], i * 3); rl[i] = pr.getX(j); continue; }
      const r = Math.pow(rand(), 0.7) * 24, a = rand() * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos.set([x, heightAt(k, x, z), z], i * 3);
      rl[i] = terr(x, z);
    }
    return { g, pos: new T.BufferAttribute(pos, 3), role: new T.BufferAttribute(rl, 1) };
  });

  // point cloud
  const uMorph = v(0), uPx = v(1);
  const seeds = (n) => new T.BufferAttribute(Float32Array.from({ length: n * 3 }, rand), 3);
  const FRAG = 'varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5); if(d>.5||vA<.01) discard; gl_FragColor=vec4(vC*1.35,vA*smoothstep(.5,.1,d)); }';
  const points = (g, body) => {
    const m = new T.ShaderMaterial({
      uniforms: { ...U, uMorph, uPx }, transparent: true, depthWrite: false, blending: T.NormalBlending, // anche sui cieli chiari i punti si vedono
     
      vertexShader: `${DECL} uniform float uMorph,uPx; attribute vec3 seed; varying vec3 vC; varying float vA;
        #ifdef A_B
        attribute vec3 posB; attribute float roleA, roleB;
        #endif
        void main(){ vec3 p=position; float size=.02+.03*seed.x; vA=0.; vC=vec3(1.); ${body}
          vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
          gl_PointSize=clamp(uPx*size/-mv.z,1.,16.); vA*=smoothstep(.4,2.,-mv.z); }`,
      fragmentShader: FRAG,
    });
    const o = new T.Points(g, m);
    o.frustumCulled = false;
    return o;
  };
  // 1) il paesaggio che si trasforma in un altro
  const cg = new T.BufferGeometry();
  cg.setAttribute('seed', seeds(NP));
  const land = points(cg, `
    float k=smoothstep(seed.y*.5,.5+seed.y*.5,uMorph); p=mix(p,posB,k);
    size*=1.7; float a=uE*.5+uD*1.1; vec3 d=vnoise3(p*.35+vec3(0.,-uTime*.4,uTime*.15));
    p+=d*a*(.4+seed.z*seed.z*3.); p.y+=a*seed.x*seed.x*3.+uD*sin(k*3.14)*1.6;
    float an=uD*.9*sin(uMorph*3.14)*(.3+seed.z); p.xz=mat2(cos(an),-sin(an),sin(an),cos(an))*p.xz;
    vC=mix(palCol(roleA,p),palCol(roleB,p),k); vC=vC*(.8+seed.x)+.12*uD; vC=mix(vC,palAt(uPB,5.),step(.88,seed.y)*.8);
    vA=min(1.,uD*1.8+thrE(uE,.8)*step(seed.y,.5))*(.55+.45*seed.z);`);
  land.material.defines = { A_B: 1 };
  worlds.add(land);
  const setCloud = (a, b) => { cg.setAttribute('position', list[a].pos); cg.setAttribute('roleA', list[a].role); cg.setAttribute('posB', list[b].pos); cg.setAttribute('roleB', list[b].role); };
  // 2) la sfera che si sbriciola
  const SR = 2.1, SY = 4.35, ns = 9000, sg = new T.BufferGeometry(), sp = new Float32Array(ns * 3);
  for (let i = 0; i < ns; i++) { const y = 1 - 2 * (i + 0.5) / ns, r = Math.sqrt(1 - y * y), a = i * 2.39996; sp.set([Math.cos(a) * r * SR, y * SR, Math.sin(a) * r * SR], i * 3); }
  sg.setAttribute('position', new T.BufferAttribute(sp, 3));
  sg.setAttribute('seed', seeds(ns));
  const shell = points(sg, `
    vec3 n=normalize(p); float a=max(uD,uE*.55); p+=n*a*(.1+seed.x*seed.x*2.4)+vnoise3(p*.9+uTime*.4)*a*.9;
    vC=mix(palCol(4.,p),palCol(seed.y<.4?5.:2.,p),.7); vA=min(1.,uD+thrE(uE,.9)*step(seed.z,.6))*(.4+.6*seed.y); size*=.8;`);
  scene.add(shell);
  // 3) particelle dell'evento, diverse per ogni mondo
  const ne = 14000, eg = new T.BufferGeometry();
  eg.setAttribute('position', new T.BufferAttribute(new Float32Array(ne * 3), 3));
  eg.setAttribute('seed', seeds(ne));
  const ev = points(eg, `
    float t=uEvT, a=seed.x*6.2832, R=0.; float role=seed.z<.35?5.:4.;
    if(uK<.5){ R=1.5+12.*sqrt(seed.y); a+=t*.45*(1.2-seed.y); float up=1.-exp(-t*(.3+seed.z*.7));
      p=vec3(cos(a)*R,up*(1.+9.*fract(seed.z*7.3)),sin(a)*R); p+=vnoise3(p*.4+uTime*.25)*1.2; size*=1.5; }
    else if(uK<1.5){ R=3.2+15.*seed.y; a-=uTime*(1.1+seed.z)*(9./(R+3.)); float h=fract(seed.z*5.7);
      p=vec3(cos(a)*R,.1+h*h*7.5,sin(a)*R); p+=vnoise3(p*.5+uTime*.6)*1.3; role=seed.z<.75?.8:seed.z<.9?1.:4.; size*=1.5; }
    else if(uK<2.5){ float tau=mod(t+seed.x*9.,2.4+seed.y); float vy=7.+7.*seed.y, vr=3.6*sqrt(seed.z); a=seed.x*43.;
      p=vec3(${VOLCANO[0]}.+cos(a)*(vr*tau+.5*seed.z),8.+vy*tau-4.6*tau*tau,${VOLCANO[1]}.+sin(a)*(vr*tau+.5*seed.z)); p+=vnoise3(p*.6+uTime)*.4; role=seed.z<.8?5.:4.; size*=6.; vA=-step(t,seed.x*.5); }
    else if(uK<3.5){ R=1.+13.*sqrt(seed.y); a+=uTime*.22; float yy=mod(seed.z*11.+uTime*(.5+seed.y)*(1.+uEv),11.);
      p=vec3(cos(a)*R,yy-.5,sin(a)*R)+vnoise3(vec3(a,yy*.4,uTime*.2))*.9; size*=1.3; }
    else { float w=mod(t+seed.z*1.2,2.6); R=2.+w*(3.2+seed.y*2.); p=vec3(cos(a)*R,-.2+(5.+6.*seed.y)*w-4.9*w*w,sin(a)*R); p+=vnoise3(p*.7+uTime*.5)*.4; role=seed.y<.7?4.:1.; size*=1.2; }
    vC=palCol(role,p); if(uK>1.5&&uK<2.5) vC=mix(vC,vec3(1.,.86,.55),seed.y*.7)*2.6; vA=max(0.,uEv*(.35+.65*seed.y)+vA*9.)*(1.-uD);`);
  worlds.add(ev);

  // sfera cromata: riflette davvero il mondo
  const cubeRT = new T.WebGLCubeRenderTarget(320, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  const cube = new T.CubeCamera(0.5, 150, cubeRT);
  scene.add(cube);
  const orb = new T.Mesh(new T.SphereGeometry(SR, 96, 64), new T.ShaderMaterial({
    uniforms: sphereMatUniforms(U, cubeRT.texture),
    vertexShader: `${DECL} varying vec3 vN,vP,vO;
      void main(){ vO=normalize(position); vec3 p=position*(1.+uEv*.05*(vnoise(vO*2.5+uTime*1.2)-.5));
        vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${DECL} uniform samplerCube env; varying vec3 vN,vP,vO;
      void main(){
        float thr=max(thrE(uE,.36),uD*1.02), dn=fbm(vO*2.4+vec3(0.,-uTime*.3,0.)); if(thr>.01&&dn<thr) discard;
        vec3 I=normalize(vP-cameraPosition), n=normalize(vN);
        float land=fbm(vO*2.6+3.), mask=smoothstep(.5,.6,land), fine=fbm(vO*14.);
        n=normalize(n+(vnoise3(vO*5.)*.02+vnoise3(vO*22.)*.012*mask));
        vec3 R=reflect(I,n); float f=pow(1.-max(dot(-I,n),0.),3.);
        vec3 c=textureCube(env,R).rgb;
        vec3 soft=textureLod(env,R,4.).rgb;
        c=mix(c*1.02,soft*.75+palCol(4.,vP)*.1,mask*(.28+.3*fine)); // chiazze satinate: fanno vedere la rotazione
        c+=uSun*smoothstep(.02,0.,abs(land-.5))*.03*(1.+uEv*5.);
        c+=mix(uHor,uSun,.5)*f*(.3+uEv*.7);
        if(thr>.01) c+=palAt(uPB,5.)*(1.-smoothstep(0.,.05,dn-thr))*min(1.,uE+uD)*1.4;
        gl_FragColor=vec4(c,1.);
      }` }));
  orb.castShadow = true;
  scene.add(orb);

  // passaggio finale: alone, deformazione e grana
  const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  const post = new T.ShaderMaterial({
    uniforms: { ...U, tex: v(rt.texture), uRes: v(new T.Vector2(1, 1)) }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D tex; uniform float uTime,uE,uD,uEv; uniform vec2 uRes; varying vec2 vUv;${NOISE}
      void main(){
        float E=min(1.,max(uE,uD)+uEv*.15);
        vec2 c=vUv-.5; float edge=dot(c,c)*2.; vec2 asp=vec2(uRes.x/uRes.y,1.);
        vec2 w=(vec2(vnoise(vec3(vUv*asp*7.,uTime*1.5)),vnoise(vec3(vUv*asp*7.+9.,uTime*1.5)))-.5)*.022*E*(.25+edge);
        vec2 ca=c*(.001+.008*E)*(.3+edge), uv=vUv+w;
        vec3 col=vec3(texture2D(tex,uv+ca).r,texture2D(tex,uv).g,texture2D(tex,uv-ca).b);
        vec3 b=vec3(0.); for(int i=0;i<8;i++){ float a=float(i)*.785; vec2 o=vec2(cos(a),sin(a))/asp; b+=max(textureLod(tex,uv+o*.018,4.).rgb-.85,0.)+max(textureLod(tex,uv+o*.05,5.).rgb-.85,0.); }
        col+=min(b/16.,vec3(1.5))*(.35+.35*uEv);
        col*=1.-edge*.8;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(h31(vec3(floor(gl_FragCoord.xy*.75),floor(uTime*24.)))-.5)*(.035+.06*E);
      }` });
  const pScene = new T.Scene(), pCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), post);
  quad.frustumCulled = false;
  pScene.add(quad);

  let frame = 0;
  return {
    U, camera, scene, worlds, list, orb, shell, boom, hemi, rim, uMorph, setCloud, SY,
    resize(w, h, dpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      rt.setSize(Math.round(w * dpr), Math.round(h * dpr));
      post.uniforms.uRes.value.set(w, h);
      uPx.value = h * dpr;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    render() {
      // riflesso: una faccia del cubo per fotogramma (tutte all'inizio), senza ombre né erba
      renderer.shadowMap.autoUpdate = false;
      orb.visible = shell.visible = false;
      tufts.forEach((o) => { o.visible = false; });
      cube.position.copy(orb.position);
      if (frame === 0) { cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem(); renderer.shadowMap.needsUpdate = true; }
      cube.updateMatrixWorld();
      for (let n = frame === 0 ? 6 : 1; n > 0; n--) {
        const face = frame === 0 ? 6 - n : frame % 6;
        cubeRT.texture.generateMipmaps = face === 5;
        renderer.setRenderTarget(cubeRT, face);
        renderer.render(scene, cube.children[face]);
      }
      orb.visible = shell.visible = true;
      tufts.forEach((o) => { o.visible = true; });
      if (frame++ % 2 === 0) renderer.shadowMap.needsUpdate = true;
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(pScene, pCam);
    },
    dispose() {
      for (const sc of [scene, pScene]) sc.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); o.dispose?.(); });
      rt.dispose(); cubeRT.dispose(); renderer.dispose(); renderer.forceContextLoss();
    },
  };
}

// ------------------------------------------------------------- apertura
let open = null; // chiude la scena aperta
export const close = () => open?.();
// host = riquadro della pagina Encoder in cui vive la scena; restituisce true quando è pronta
export async function start(host, ch, save) {
  open?.();
  const el = document.createElement('div');
  el.className = 'scene3d embed';
  const sw = (c) => { const s = c.sw ?? [c.top, c.r[1], c.r[5]]; return `linear-gradient(135deg, ${s[0]} 0 40%, ${s[1]} 40% 70%, ${s[2]} 70%)`; };
  el.innerHTML = `<canvas></canvas>
    <div class="scene-msg" style="bottom:50%">Creo i mondi…</div>
    <div class="world-hud">
      <div class="wh-row" role="group" aria-label="Mondo">${WORLDS.map((w, i) => `<button data-w="${i}">${w.name}</button>`).join('')}</div>
      <div class="wh-row wh-colors" role="group" aria-label="Colori">${COLORS.map((c, i) => `<button data-c="${i}" title="${c.name}" aria-label="${c.name}" style="background:${sw(c)}"></button>`).join('')}<span class="wh-cname"></span></div>
      <div class="wh-hint"><b>Gira</b> mondo · <b>Premi e gira</b> colori · <b>Clic</b> <span class="wh-ev"></span></div>
    </div>`;
  host.appendChild(el);
  const q = (s) => el.querySelector(s);
  const ac = new AbortController(), on = (t, e, f, o) => t.addEventListener(e, f, { signal: ac.signal, ...o });
  const st = () => ch.extra.st ?? { target: 0, clicks: 0 };
  let raf = 0, W = null, closed = false;
  let sel = mod(ch.cfg.world ?? 0, WORLDS.length), col = mod(ch.cfg.color ?? 0, COLORS.length);
  let lastT = st().target, lastClicks = st().clicks, armed = false, fire = false;

  const hud = () => {
    el.querySelectorAll('[data-w]').forEach((b) => { const s = +b.dataset.w === sel; b.classList.toggle('on', s); b.setAttribute('aria-pressed', s); });
    el.querySelectorAll('[data-c]').forEach((b) => { const s = +b.dataset.c === col; b.classList.toggle('on', s); b.setAttribute('aria-pressed', s); });
    q('.wh-cname').textContent = COLORS[col].name;
    q('.wh-ev').textContent = WORLDS[sel].event.toLowerCase();
    ch.extra.world = WORLDS[sel].name;
    ch.cfg.world = sel; ch.cfg.color = col;
    save?.();
  };
  const setWorld = (i) => { sel = mod(i, WORLDS.length); hud(); };
  const setColor = (i) => { col = mod(i, COLORS.length); hud(); };
  hud();

  const stop = () => {
    if (closed) return;
    closed = true; if (open === stop) open = null;
    cancelAnimationFrame(raf); ac.abort(); W?.dispose();
    el.remove();
  };
  on(q('.world-hud'), 'click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.w) setWorld(+b.dataset.w); else setColor(+b.dataset.c);
    b.blur(); // così lo spazio resta il clic dell'encoder
  });
  open = stop;
  on(window, 'hashchange', stop);
  // ← → e spazio passano già dal Playbook come rotazione e clic dell'encoder
  on(document, 'keydown', (e) => {
    if (e.target.matches?.('input, select, textarea')) return;
    if (e.key === 'ArrowUp') setColor(col - 1);
    else if (e.key === 'ArrowDown') setColor(col + 1);
    else return;
    e.preventDefault();
  });
  // mouse: trascina per guardare intorno, clic per l'evento
  let view = 0, drag = 0;
  on(q('canvas'), 'pointerdown', () => { drag = 0; });
  on(q('canvas'), 'pointermove', (e) => { if (e.buttons) { drag += Math.abs(e.movementX); view -= e.movementX * 0.004; } });
  on(q('canvas'), 'click', () => { if (drag < 5) fire = true; });
  let renderer;
  try {
    T ??= await import(THREE_URL);
    await new Promise((r) => setTimeout(r, 30)); // lascia comparire il messaggio
    if (closed) return true;
    renderer = new T.WebGLRenderer({ canvas: q('canvas'), powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    W = build(renderer);
  } catch (err) {
    console.error(err);
    stop();
    ch.extra.world = null;
    return false;
  }
  q('.scene-msg').textContent = '';

  const U = W.U, C = (c) => new T.Color(c);
  let cur = sel, tr = null, evKind = sel, ev = 0, evT = 99, energy = 0.5, spin = 0, roty = 0, turn = null;
  // palette: da A a B con un'onda di rumore
  const palOf = (w, c) => (c === 0 ? WORLDS[w].pal : COLORS[c]);
  let pal = palOf(cur, col), from = pal, pm = 1;
  const load = (arr, p) => p.r.forEach((c, i) => arr[i].set(c));
  load(U.uPA.value, pal); load(U.uPB.value, pal);
  const setPal = (p) => { if (p === pal) return; from = pm > 0.5 ? pal : from; pal = p; pm = 0; load(U.uPA.value, from); load(U.uPB.value, pal); };
  const show = (k) => W.list.forEach((w, i) => { w.g.visible = i === k; });
  show(cur); W.setCloud(cur, cur); U.uK.value = cur;

  let last = performance.now(), time = 0, w = 0, h = 0, dpr = Math.min(1.5, devicePixelRatio || 1), slow = 0, viewNow = 0;
  const a = new T.Color(), b = new T.Color();
  const loop = (now) => {
    if (closed) return;
    raf = requestAnimationFrame(loop);
    if (!el.clientWidth || !el.clientHeight) return;
    const dt = Math.min(0.12, Math.max(0.001, (now - last) / 1000));
    last = now; time += dt;
    if (el.clientWidth !== w || el.clientHeight !== h) { w = el.clientWidth; h = el.clientHeight; W.resize(w, h, dpr); }
    slow = dt > 0.04 && dt < 0.12 ? slow + dt : Math.max(0, slow - dt);
    if (slow > 1.5 && dpr > 0.75 && time > 3) { dpr = Math.max(0.75, dpr - 0.25); slow = 0; W.resize(w, h, dpr); }

    // --- encoder: il clic vale al rilascio, se nel frattempo non si è girato
    const s = st(), btn = !!ch.extra.btn, d = s.target - lastT;
    lastT = s.target;
    if (s.clicks !== lastClicks) { lastClicks = s.clicks; armed = true; }
    if (d) { if (btn) { armed = false; setColor(col + d); } else setWorld(sel + d); }
    if (armed && !btn) { armed = false; fire = true; }

    // --- cambio di mondo: si dissolve in punti, i punti migrano, si ricompone
    if (!tr && sel !== cur) { tr = { t: 0, to: sel, done: false }; W.setCloud(cur, sel); }
    let D = 0;
    if (tr) {
      if (!tr.done && sel !== tr.to) { tr.to = sel; W.setCloud(cur, sel); } // si continua a girare: cambia destinazione
      tr.t += dt / 1.9;
      D = sstep(0, 0.38, tr.t) * (1 - sstep(0.62, 1, tr.t));
      W.uMorph.value = sstep(0.28, 0.74, tr.t);
      if (tr.t >= 0.5 && !tr.done) { tr.done = true; show(tr.to); U.uK.value = evKind = tr.to; ev = 0; evT = 99; }
      if (tr.t >= 1) { cur = tr.to; tr = null; D = 0; W.setCloud(cur, cur); W.uMorph.value = 0; energy = Math.max(energy, 0.25); }
    }
    setPal(palOf(tr && !tr.done ? cur : tr ? tr.to : cur, col));
    if (pm < 1) { pm = Math.min(1, pm + dt / 1.4); energy = Math.max(energy, 0.35 * Math.sin(pm * Math.PI)); }

    // --- clic: la sfera parte e il mondo reagisce
    if (fire) {
      fire = false;
      if (!tr) {
        if (evT > 2.5) evT = 0;
        spin = Math.min(16, spin + 10);
        energy = Math.max(energy, 0.45);
        if (evKind !== 2) turn ??= { t: 0, from: roty }; // il vulcano resta in vista mentre erutta
      }
    }
    evT += dt;
    const goal = evT < 3 ? 1 : evT < 90 ? Math.exp(-(evT - 3) / 1.6) : 0;
    ev += (goal - ev) * (1 - Math.exp(-dt / 0.45)); // sale in modo morbido: niente lampi
    spin *= Math.exp(-dt / 1.9);
    energy *= Math.exp(-dt / 1.3);
    W.orb.rotation.y += (0.18 + spin) * dt;
    if (turn) { turn.t += dt / 7; roty = turn.from + TAU * sstep(0, 1, turn.t); if (turn.t >= 1) { roty = turn.from; turn = null; } }
    W.worlds.rotation.y = roty;

    // --- cielo, luci e nebbia
    const k = sstep(0, 1, pm);
    for (const [u, key] of [['uTop', 'top'], ['uHor', 'hor'], ['uSun', 'sun']]) U[u].value.copy(a.set(from[key])).lerp(b.set(pal[key]), k);
    W.scene.fog.color.copy(U.uHor.value);
    const storm = evKind === 1 ? ev : 0;
    if (storm) W.scene.fog.color.lerp(a.set(pal.r[1]), storm * 0.8);
    W.scene.fog.density = 0.013 + storm * 0.035;
    W.hemi.color.copy(U.uTop.value).lerp(a.set('#ffffff'), 0.45);
    W.hemi.groundColor.copy(U.uPB.value[0]);
    W.rim.color.copy(U.uSun.value);
    W.rim.intensity = 2.6 + (evKind === 0 ? ev * 4 : 0);
    W.boom.color.set(pal.r[5]);
    if (evKind === 2) { W.boom.position.set(VOLCANO[0], 11, VOLCANO[1]).applyAxisAngle(a3, roty); W.boom.intensity = 60 + ev * 700 * (0.8 + 0.2 * Math.sin(time * 5)); } else { W.boom.position.set(0, 1.2, 0); W.boom.intensity = ev * 25; }

    const y = W.SY + Math.sin(time * 0.8) * 0.12 + ev * 0.25;
    W.orb.position.set(0, y, 0);
    W.shell.position.set(0, y, 0);
    W.shell.rotation.y = W.orb.rotation.y;

    viewNow += (view - viewNow) * (1 - Math.exp(-dt * 6));
    const shake = evKind === 2 ? ev * 0.06 : evKind === 4 ? ev * 0.03 : 0;
    const az = viewNow + Math.sin(time * 0.13) * 0.06, R = 13.4 - ev * 0.8 + Math.max(0, 1.2 - w / h) * 9;
    W.camera.position.set(Math.sin(az) * R + Math.sin(time * 31) * shake, 3 + Math.sin(time * 0.2) * 0.15 + Math.sin(time * 37) * shake + (evKind === 4 ? ev * 0.9 : 0), Math.cos(az) * R);
    W.camera.lookAt(0, 3.55, 0);

    U.uTime.value = time; U.uE.value = energy; U.uD.value = D; U.uEv.value = ev; U.uEvT.value = evT; U.uPM.value = pm;
    W.render();
  };
  const a3 = new T.Vector3(0, 1, 0);
  raf = requestAnimationFrame(loop);
  return true;
}
