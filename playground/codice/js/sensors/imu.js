import { background, label, mono, ACCENT_RGB, centerMessage, caption } from './common.js';

// IMU MPU6050: l'oggetto a schermo segue l'inclinazione della breadboard.
// Il firmware invia roll, pitch e yaw in gradi (filtro complementare).

const D2R = Math.PI / 180;

// scheda: x = lunghezza, y = spessore, z = profondità
const BOX = { x: 1.6, y: 0.12, z: 1.2 };
const V = [];
for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) V.push([sx * BOX.x, sy * BOX.y, sz * BOX.z]);
const idx = (sx, sy, sz) => ((sx > 0) << 2) | ((sy > 0) << 1) | (sz > 0);
const FACES = [
  { v: [idx(-1, 1, -1), idx(1, 1, -1), idx(1, 1, 1), idx(-1, 1, 1)], n: [0, 1, 0], top: true },
  { v: [idx(-1, -1, 1), idx(1, -1, 1), idx(1, -1, -1), idx(-1, -1, -1)], n: [0, -1, 0] },
  { v: [idx(-1, -1, 1), idx(-1, 1, 1), idx(1, 1, 1), idx(1, -1, 1)], n: [0, 0, 1] },
  { v: [idx(1, -1, -1), idx(1, 1, -1), idx(-1, 1, -1), idx(-1, -1, -1)], n: [0, 0, -1] },
  { v: [idx(1, -1, 1), idx(1, 1, 1), idx(1, 1, -1), idx(1, -1, -1)], n: [1, 0, 0] },
  { v: [idx(-1, -1, -1), idx(-1, 1, -1), idx(-1, 1, 1), idx(-1, -1, 1)], n: [-1, 0, 0] },
];

// Posizione zero = quella dello schema: pin verso chi guarda, "avanti" = -z (dentro lo schermo).
// mount = di quanto sono girati gli assi del sensore rispetto allo schema.
// Tutto in quaternioni [w,x,y,z] negli assi del sensore (X destra, Y avanti, Z su).
const qmul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
const qconj = (q) => [q[0], -q[1], -q[2], -q[3]];
const qaxis = (deg, i) => { const q = [Math.cos(deg * D2R / 2), 0, 0, 0]; q[i] = Math.sin(deg * D2R / 2); return q; };
const qeuler = (a) => qmul(qaxis(a.yaw, 3), qmul(qaxis(a.pitch, 2), qaxis(a.roll, 1)));

// Rotazione compiuta dalla breadboard rispetto alla posizione zero, vista da chi la guarda.
function relative(a, off, mount) {
  const H = qaxis(mount - off.yaw, 3);
  return qmul(H, qmul(qmul(qeuler(a), qconj(qeuler(off))), qconj(H)));
}
// matrice a schermo: x destra, y su, z verso chi guarda
function screenMatrix(q) {
  const w = q[0], x = q[1], y = q[3], z = -q[2];
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}
const TILT = 0.5; // quanto la vista è dall'alto
const VIEW = [[1, 0, 0], [0, Math.cos(TILT), -Math.sin(TILT)], [0, Math.sin(TILT), Math.cos(TILT)]];

// Angoli riferiti alla freccia: pitch = muso su/giù, roll = inclinazione di lato, yaw = svolta.
function headingAngles(R) {
  const fwd = apply(R, [0, 0, -1]), right = apply(R, [1, 0, 0]), up = apply(R, [0, 1, 0]);
  return {
    roll: Math.atan2(-right[1], up[1]) / D2R,
    pitch: Math.asin(Math.max(-1, Math.min(1, fwd[1]))) / D2R,
    yaw: Math.atan2(-fwd[0], -fwd[2]) / D2R,
  };
}
function mul(A, B) {
  return A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
}
const apply = (M, p) => [0, 1, 2].map((i) => M[i][0] * p[0] + M[i][1] * p[1] + M[i][2] * p[2]);

export default {
  id: 'imu',
  name: 'IMU',
  icon: '◇',
  group: 'serial',
  tag: 'I2C · A4/A5',
  keys: ['roll', 'pitch', 'yaw'],
  calib: false,
  defaults: { smooth: 0.5, mount: 0 },
  desc: 'L\'MPU6050 combina accelerometro (dove sta il "basso") e giroscopio (quanto velocemente ruota). Il firmware li fonde in tre angoli: roll, pitch e yaw. Inclina la breadboard e l\'oggetto la segue.',
  pins: [['VCC', '5V'], ['GND', 'GND'], ['SCL', 'A5'], ['SDA', 'A4']],
  notes: 'Lo yaw (rotazione sul piano) non ha un riferimento assoluto e deriva lentamente: usa "Azzera" per riportarlo a zero.',

  ingest(values, ch, now) {
    if (!('roll' in values)) return false;
    const a = { roll: values.roll, pitch: values.pitch ?? 0, yaw: values.yaw ?? 0 };
    ch.raw = a;
    // all'avvio dei dati la posizione attuale diventa lo zero
    if (!ch.extra.lastValid || now - ch.extra.lastValid > 1500) this.zero(ch);
    ch.lastSeen = now;
    ch.extra.lastValid = now;
    if (ch.extra.angles) ch.norm = Math.min(1, Math.max(0, (ch.extra.angles.roll + 90) / 180));
    return true;
  },
  present: (ch) => ch.extra.lastValid && performance.now() - ch.extra.lastValid < 1500,

  // interpolazione per frame, sul percorso più breve
  frame(ch) {
    if (!ch.raw) return;
    const k = 1 - ch.cfg.smooth * 0.9;
    const tg = relative(ch.raw, ch.extra.off, ch.cfg.mount ?? 0);
    const cur = ch.extra.q ?? tg;
    const sign = cur.reduce((n, v, i) => n + v * tg[i], 0) < 0 ? -1 : 1;
    const q = cur.map((v, i) => v + (sign * tg[i] - v) * k);
    const len = Math.hypot(...q) || 1;
    ch.extra.q = q.map((v) => v / len);
    ch.extra.R = screenMatrix(ch.extra.q);
    ch.extra.angles = headingAngles(ch.extra.R);
  },

  zero(ch) {
    if (ch.raw) ch.extra.off = { ...ch.raw };
    ch.extra.q = [1, 0, 0, 0];
  },

  readouts: (ch) => {
    const a = ch.extra.angles;
    return a
      ? [['Roll', `${a.roll.toFixed(1)}°`], ['Pitch', `${a.pitch.toFixed(1)}°`], ['Yaw', `${a.yaw.toFixed(1)}°`, true]]
      : [['Roll', '—'], ['Pitch', '—'], ['Yaw', '—', true]];
  },
  cardValue: (ch) => {
    const a = ch.extra.angles;
    return a ? `R ${a.roll.toFixed(0)}° · P ${a.pitch.toFixed(0)}° · Y ${a.yaw.toFixed(0)}°` : '—';
  },

  draw(ctx, w, h, t, ch, mode) {
    background(ctx, w, h);
    const full = mode === 'full';
    const a = ch.extra.angles;
    if (!a) {
      centerMessage(ctx, w, h, 'Nessun dato', 'collega l\'MPU6050 o attiva la simulazione');
      return;
    }
    const big = [[Math.abs(a.pitch), a.pitch > 0 ? 'FRECCIA SU' : 'FRECCIA GIÙ'], [Math.abs(a.roll), a.roll > 0 ? 'PIEGATA A DESTRA' : 'PIEGATA A SINISTRA'], [Math.abs(a.yaw), a.yaw > 0 ? 'GIRATA A SINISTRA' : 'GIRATA A DESTRA']].sort((x, y) => y[0] - x[0])[0];
    const room = full
      ? caption(ctx, w, h, big[0] < 6 ? 'IN PIANO' : big[1], 'L\'accelerometro sente dov\'è il basso, il giroscopio quanto veloce ruoti. Insieme danno tre angoli: su e giù (pitch), di lato (roll), girata (yaw).')
      : h - 24;
    const cx = w / 2, cy = room * (full ? 0.54 : 0.5);
    const scale = full ? Math.min(w * 0.2, room * 0.24) : Math.min(w, h) * 0.17;
    const M = mul(VIEW, ch.extra.R);
    const P = V.map((p) => apply(M, p));
    const camD = 7;
    const proj = (p) => [cx + (p[0] * scale * camD) / (camD - p[2]), cy - (p[1] * scale * camD) / (camD - p[2])];

    // piano orizzontale di riferimento
    for (let n = -4; n <= 4; n++) {
      for (const seg of [[[n, -4], [n, 4]], [[-4, n], [4, n]]]) {
        const [p, q] = seg.map(([x, z]) => proj(apply(VIEW, [x * 0.8, -BOX.y, z * 0.8])));
        ctx.strokeStyle = `rgba(${ACCENT_RGB},${0.5 - Math.abs(n) * 0.09})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(...p);
        ctx.lineTo(...q);
        ctx.stroke();
      }
    }

    const light = [0.35, 0.85, 0.4];
    const faces = FACES.map((f) => {
      const n = apply(M, f.n);
      const z = f.v.reduce((s, i) => s + P[i][2], 0) / 4;
      return { ...f, nz: n[2], z, shade: Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) };
    }).filter((f) => f.nz > 0.001).sort((p, q) => p.z - q.z);

    for (const f of faces) {
      const pts = f.v.map((i) => proj(P[i]));
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      const l = 0.25 + 0.75 * f.shade;
      ctx.fillStyle = f.top
        ? `rgba(${Math.round(58 * l)},${Math.round(61 * l)},${Math.round(255 * l)},1)`
        : `rgb(${Math.round(40 * l + 10)},${Math.round(40 * l + 10)},${Math.round(46 * l + 12)})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      if (f.top) {
        const onTop = (pts) => pts.map(([x, z]) => proj(apply(M, [x, BOX.y + 0.001, z])));
        const path = (pts) => { ctx.beginPath(); pts.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); };
        // fila di pin sul bordo verso chi guarda, VCC a sinistra come nello schema
        for (let n = 0; n < 8; n++) {
          const x = -1.33 + n * 0.38;
          path(onTop([[x - 0.09, 0.91], [x + 0.09, 0.91], [x + 0.09, 1.09], [x - 0.09, 1.09]]));
          ctx.fillStyle = 'rgba(230,190,90,0.95)';
          ctx.fill();
        }
        path(onTop([[-0.4, 0], [0.4, 0], [0.4, 0.65], [-0.4, 0.65]]));
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fill();
        // freccia "avanti": esce dal bordo opposto ai pin
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = full ? 4 : 2;
        ctx.lineJoin = ctx.lineCap = 'round';
        path(onTop([[0, -0.15], [0, -1.75]]));
        ctx.stroke();
        path(onTop([[-0.35, -1.35], [0, -1.75], [0.35, -1.35]]));
        ctx.stroke();
      }
    }

    // gizmo assi
    const gx = full ? w - 70 : 34, gy = full ? 78 : h - 56, gl = full ? 36 : 18;
    const axes = [[[1, 0, 0], '#ff5a5a', 'X'], [[0, 1, 0], '#2bd46b', 'Y'], [[0, 0, 1], `rgb(${ACCENT_RGB})`, 'Z']];
    for (const [v, col, name] of axes) {
      const p = apply(M, v);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + p[0] * gl, gy - p[1] * gl);
      ctx.stroke();
      if (full) label(ctx, name, gx + p[0] * (gl + 10), gy - p[1] * (gl + 10) + 4, { size: 10, color: col, align: 'center' });
    }

    if (full) {
      ctx.font = mono(15);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      const rows = [['ROLL', a.roll], ['PITCH', a.pitch], ['YAW', a.yaw]];
      rows.forEach(([k, v], i) => {
        label(ctx, k, 24, 36 + i * 24, { size: 11 });
        label(ctx, `${v >= 0 ? ' ' : ''}${v.toFixed(1)}°`, 84, 36 + i * 24, { size: 15, color: '#fff' });
      });
    }
  },
};
