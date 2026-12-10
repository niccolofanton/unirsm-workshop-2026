import { background, label, ACCENT_RGB, centerMessage, space, floorGrid, path, box, caption } from './common.js';

// PIR HC-SR501: sensore digitale a eventi (movimento sì / no).
// Questa è la vista che spiega come funziona; la scena 3D è in scenes/shoal.js.
const WINDOW = 60000; // timeline degli ultimi 60 s

export default {
  id: 'pir',
  name: 'Movimento',
  icon: '◉',
  group: 'serial',
  tag: 'DIGITAL · D4',
  keys: ['pir'],
  calib: false,
  defaults: { smooth: 0 },
  desc: 'Il PIR rileva la variazione di calore (infrarossi) quando qualcosa si muove davanti alla lente. È digitale: restituisce solo 0 (fermo) o 1 (movimento). Nella scena immersiva il branco scappa se ti muovi e torna insieme se resti fermo.',
  pins: [['VCC', '5V'], ['OUT', 'D4'], ['GND', 'GND']],
  notes: 'Dopo l\'accensione serve 30–60 s di riscaldamento. Regola i trimmer prima di montarlo: ritardo al minimo, jumper su H (retrigger).',

  ingest(values, ch, now) {
    if (!('pir' in values)) return false;
    const v = values.pir ? 1 : 0;
    const e = ch.extra;
    e.segments ??= [];
    e.count ??= 0;
    if (v && !ch.raw) {
      e.count++;
      e.lastEvent = now;
      e.segments.push({ start: now, end: null });
    } else if (!v && ch.raw) {
      const s = e.segments[e.segments.length - 1];
      if (s) s.end = now;
    }
    while (e.segments.length && e.segments[0].end && now - e.segments[0].end > WINDOW) e.segments.shift();
    ch.raw = v;
    ch.norm = v;
    ch.lastSeen = now;
    return true;
  },

  readouts: (ch) => [
    ['Stato', ch.raw == null ? '—' : ch.raw ? 'MOTION' : 'IDLE'],
    ['Eventi', `${ch.extra.count ?? 0}`],
    ['Ultimo', ch.extra.lastEvent ? `${((performance.now() - ch.extra.lastEvent) / 1000).toFixed(0)} s fa` : '—', true],
  ],
  cardValue: (ch) => (ch.raw == null ? '—' : `${ch.raw ? 'MOTION' : 'IDLE'} · ${ch.extra.count ?? 0} eventi`),

  draw(ctx, w, h, t, ch, mode) {
    background(ctx, w, h);
    const full = mode === 'full';
    if (ch.raw == null) {
      centerMessage(ctx, w, h, 'Nessun dato', 'collega il PIR o attiva la simulazione');
      return;
    }
    const on = ch.raw === 1, now = performance.now();
    // la figura è solo un esempio: cammina quando il sensore scatta, si ferma quando torna a 0
    const v = (ch.extra.fig ??= { heat: 0, ph: 0, t });
    const dt = Math.min(0.1, Math.max(0, t - v.t));
    v.t = t;
    v.heat += ((on ? 1 : 0) - v.heat) * (1 - Math.exp(-dt / (on ? 0.2 : 0.5)));
    v.ph += dt * 1.3 * v.heat;

    const top = full
      ? caption(ctx, w, h, on ? 'MOVIMENTO' : 'FERMO', on
        ? 'Qualcosa di caldo è passato da uno spicchio all\'altro: il sensore manda 1. Non sa dove sei né quanto sei lontano, solo che ti muovi.'
        : 'Il sensore guarda il calore a spicchi e si accorge solo quando cambia. Se resti immobile, per lui non ci sei: manda 0.')
      : h - 40;
    const line = full && top > 280 ? 74 : 0;
    const room = top - line, S = Math.min(w / 8, room / 4.4), P = space(w / 2, room * 0.5, S, { cam: 12 });
    floorGrid(ctx, P, 4);

    // il campo visivo, diviso in spicchi dalla lente
    const Z = 2.1, R = 4.5, SP = 0.95, NW = 8, fig = SP * 0.8 * Math.sin(v.ph), here = Math.floor(((fig + SP) / (2 * SP)) * NW);
    const at = (a, r, y = 0) => P(Math.sin(a) * r, y, Z - Math.cos(a) * r);
    for (let i = 0; i < NW; i++) {
      const a0 = -SP + (2 * SP * i) / NW, a1 = a0 + (2 * SP) / NW;
      const pts = [at(a0, 0.3), ...Array.from({ length: 9 }, (_, k) => at(a0 + ((a1 - a0) * k) / 8, R)), at(a1, 0.3)];
      path(ctx, pts, true);
      ctx.fillStyle = `rgba(${ACCENT_RGB},${(i % 2 ? 0.13 : 0.26) + 0.22 * v.heat})`;
      ctx.fill();
      if (i === here) { ctx.fillStyle = `rgba(245,181,46,${0.45 * v.heat})`; ctx.fill(); }
      ctx.strokeStyle = `rgba(255,255,255,${0.16 + 0.2 * v.heat})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // il calore che arriva al sensore
    if (v.heat > 0.02) for (let k = 0; k < 4; k++) {
      const q = 1 - ((t * 0.7 + k / 4) % 1), r = 0.5 + q * 2.2;
      ctx.strokeStyle = `rgba(245,181,46,${0.9 * v.heat * Math.sin(Math.PI * q)})`;
      ctx.lineWidth = full ? 2.5 : 1.5;
      path(ctx, Array.from({ length: 9 }, (_, i) => at(fig - 0.16 + 0.04 * i, r))); ctx.stroke();
    }

    // la persona
    const [fx, fy, k] = at(fig, 3), hh = k * 1.55;
    if (v.heat > 0.02) {
      const g = ctx.createRadialGradient(fx, fy - hh * 0.5, 0, fx, fy - hh * 0.5, hh * 0.95);
      g.addColorStop(0, `rgba(245,181,46,${0.6 * v.heat})`);
      g.addColorStop(1, 'rgba(245,181,46,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(fx, fy - hh * 0.5, hh * 0.95, 0, Math.PI * 2); ctx.fill();
    }
    const mix = (a, b) => Math.round(a + (b - a) * v.heat), skin = `rgb(${mix(125, 245)},${mix(128, 181)},${mix(140, 46)})`;
    const sw = Math.sin(v.ph * 7) * 0.13 * hh * v.heat;
    ctx.strokeStyle = ctx.fillStyle = skin;
    ctx.lineCap = 'round';
    ctx.lineWidth = hh * 0.13;
    for (const s of [-1, 1]) { path(ctx, [[fx + s * hh * 0.06, fy - hh * 0.4], [fx + s * (hh * 0.07 + sw * 0.8), fy - hh * 0.06]]); ctx.stroke(); }
    ctx.lineWidth = hh * 0.09;
    for (const s of [-1, 1]) { path(ctx, [[fx + s * hh * 0.14, fy - hh * 0.67], [fx + s * hh * 0.21 - sw * 0.7 * s, fy - hh * 0.4]]); ctx.stroke(); }
    ctx.lineWidth = hh * 0.26;
    path(ctx, [[fx, fy - hh * 0.62], [fx, fy - hh * 0.45]]); ctx.stroke();
    ctx.beginPath(); ctx.arc(fx, fy - hh * 0.88, hh * 0.12, 0, Math.PI * 2); ctx.fill();

    // il sensore, con la cupola bianca
    box(ctx, P, [-0.55, 0.55], [0, 0.18], [Z - 0.35, Z + 0.35], 'rgb(24,26,90)', 'rgb(30,32,120)', 'rgb(58,61,255)');
    const [dx, dy, dk] = P(0, 0.18, Z);
    ctx.beginPath();
    ctx.ellipse(dx, dy, dk * 0.33, dk * 0.15, 0, 0, Math.PI);
    ctx.ellipse(dx, dy, dk * 0.33, dk * 0.4, 0, Math.PI, Math.PI * 2);
    ctx.fillStyle = on ? '#fff' : 'rgb(190,192,202)';
    ctx.fill();

    // quello che arriva ad Arduino negli ultimi 60 s: solo 0 o 1
    if (!line) return;
    const W = Math.min(w - 90, 460), x0 = (w - W) / 2, y0 = room + 58, H = 34, X = (time) => x0 + W * Math.max(0, 1 - (now - time) / WINDOW);
    const pts = [[x0, y0]];
    for (const s of ch.extra.segments ?? []) {
      const a = X(s.start), b = Math.max(X(s.end ?? now), a + 2);
      if (b <= x0) continue;
      pts.push([a, y0], [a, y0 - H], [b, y0 - H], [b, y0]);
    }
    if (!on) pts.push([x0 + W, y0]);
    else pts.pop();
    ctx.strokeStyle = '#f5b52e';
    ctx.lineWidth = 2;
    ctx.lineCap = 'butt';
    path(ctx, pts); ctx.stroke();
    label(ctx, '1', x0 - 14, y0 - H + 4, { align: 'center' });
    label(ctx, '0', x0 - 14, y0 + 4, { align: 'center' });
    label(ctx, '-60 s', x0, y0 + 18, { size: 10 });
    label(ctx, 'ORA', x0 + W, y0 + 18, { size: 10, align: 'right' });
  },
};
