import { background, label, ACCENT_RGB, clamp, space, floorGrid, path, ring, cylinder, caption } from './common.js';

// Encoder rotativo. Questa è la vista che spiega come funziona; la scena 3D è in scenes/worlds.js.
// Il firmware invia enc (scatti, con segno), btn (0/1) e clk (numero di clic).

const TAU = Math.PI * 2;

const N = 20; // scatti in un giro
const mod = (a, n) => ((a % n) + n) % n;

const state = (ch) => (ch.extra.st ??= {
  target: 0, view: 0, dir: 0, moved: -1e9, clicks: 0, clickAt: -1e9, flashAt: -1e9, active: null, prev: null,
});
const selected = (st) => mod(st.target, N);

function step(ch, d) {
  const st = state(ch);
  const s = ch.cfg.invert ? -d : d;
  st.target += s;
  st.dir = Math.sign(s);
  st.moved = performance.now();
  ch.norm = selected(st) / (N - 1);
}

function click(ch) {
  const st = state(ch), now = performance.now();
  st.prev = st.active;
  st.active = selected(st);
  st.clicks++;
  // niente lampi ravvicinati se si clicca a raffica
  if (now - st.flashAt > 500) st.flashAt = now;
  st.clickAt = now;
}

export default {
  id: 'enc',
  name: 'Encoder',
  icon: '↻',
  group: 'serial',
  tag: 'ROTARY · D5/D6/A0',
  keys: ['enc', 'btn', 'clk'],
  calib: false,
  defaults: { invert: false },
  desc: 'L\'encoder gira all\'infinito e non sa dove si trova: segnala solo di quanti scatti si è mosso e in che verso. In più è un pulsante. Nella scena immersiva: gira per scegliere un mondo, clicca per animarlo, tieni premuto e gira per cambiare colori.',
  pins: [['A', 'D5'], ['B', 'D6'], ['C (centrale)', 'GND'], ['Pulsante', 'A0 e GND']],
  notes: 'Con la simulazione: frecce ← → per girare, ↑ ↓ per i colori, spazio per cliccare. Il pallino diventa verde al primo scatto o clic.',

  ingest(values, ch, now) {
    if (!('enc' in values)) return false;
    const e = ch.extra, clk = values.clk ?? 0;
    const prev = e.prev;
    e.prev = { enc: values.enc, clk };
    ch.raw = values.enc;
    ch.lastSeen = now;
    e.btn = values.btn ? 1 : 0;
    // prima lettura o scheda riavviata: si riparte da qui, senza salti
    if (!prev || clk < prev.clk || Math.abs(values.enc - prev.enc) > 50) return true;
    if (values.enc !== prev.enc) { step(ch, values.enc - prev.enc); e.used = true; }
    if (clk > prev.clk) { click(ch); e.used = true; }
    return true;
  },
  // da fermo un encoder assente è identico a uno collegato: lo si riconosce quando si muove
  present: (ch) => ch.extra.used && performance.now() - ch.lastSeen < 1500,

  key(k, ch) {
    if (k === 'ArrowRight') step(ch, 1);
    else if (k === 'ArrowLeft') step(ch, -1);
    else if (k === ' ') click(ch);
    else return false;
    return true;
  },

  frame(ch) {
    const st = state(ch);
    st.view += (st.target - st.view) * 0.16;
  },

  readouts(ch) {
    const st = state(ch);
    const turning = performance.now() - st.moved < 400;
    return [
      ['Scatti', `${st.target}`],
      ['Verso', turning ? (st.dir > 0 ? '↻ DX' : '↺ SX') : '—'],
      ['Angolo', `${mod(st.target, N) * (360 / N)}°`, true],
      ['Clic', `${st.clicks}`],
      ['Pulsante', ch.extra.btn ? 'GIÙ' : 'SU'],
    ];
  },
  cardValue: (ch) => { const st = state(ch); return `${st.target} scatti · ${st.clicks} clic`; },

  draw(ctx, w, h, t, ch, mode) {
    background(ctx, w, h);
    const full = mode === 'full', st = state(ch), now = performance.now();
    const turning = clamp(1 - (now - st.moved) / 700), clicked = (now - st.clickAt) / 1000;
    const down = ch.extra.btn || clicked < 0.18;
    const press = (ch.extra.press = (ch.extra.press ?? 0) + ((down ? 1 : 0) - (ch.extra.press ?? 0)) * 0.3);
    const top = full
      ? caption(ctx, w, h, down ? 'PREMUTO' : turning > 0 ? (st.dir > 0 ? '↻ DESTRA' : '↺ SINISTRA') : `${st.target} SCATTI`,
        'A ogni scatto l\'encoder manda due impulsi sfalsati: se parte prima A stai girando a destra, se parte prima B a sinistra. Premuto, fa da pulsante.')
      : h - 40;
    const waves = full && top > 300 ? 92 : 0;
    const room = top - waves, S = Math.min(w / 5.2, room / 4.6), cx = w / 2, cy = room * 0.56;
    const P = space(cx, cy, S), rot = st.view * (TAU / N), at = (a, r, y) => P(r * Math.sin(a), y, -r * Math.cos(a));

    floorGrid(ctx, P, 3);

    // onda del clic
    if (clicked < 1) {
      ctx.strokeStyle = `rgba(245,181,46,${0.8 * (1 - clicked)})`;
      ctx.lineWidth = 2;
      path(ctx, ring(P, 1.2 + clicked * 1.5, 0)); ctx.stroke();
    }
    // tacche: una per scatto, quella attuale è accesa
    const cur = mod(st.target, N);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, on = i === cur;
      ctx.strokeStyle = on ? '#f5b52e' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = on ? 4 : 1.5;
      path(ctx, [at(a, 1.5, 0), at(a, on ? 1.85 : 1.68, 0)]); ctx.stroke();
    }
    // freccia del verso
    if (turning > 0) {
      const d = st.dir, a0 = rot - d * 0.2, a1 = rot + d * 0.9, R = 2.1;
      ctx.strokeStyle = `rgba(255,255,255,${turning})`;
      ctx.lineWidth = full ? 4 : 2;
      ctx.lineCap = ctx.lineJoin = 'round';
      path(ctx, Array.from({ length: 25 }, (_, i) => at(a0 + ((a1 - a0) * i) / 24, R, 0))); ctx.stroke();
      path(ctx, [at(a1 - d * 0.16, R + 0.17, 0), at(a1, R, 0), at(a1 - d * 0.16, R - 0.17, 0)]); ctx.stroke();
    }
    // corpo e manopola (che scende quando la premi)
    const y = 0.3 - press * 0.2;
    cylinder(ctx, P, 1.2, 0, 0.16, 'rgb(22,22,27)', 'rgb(34,34,40)');
    cylinder(ctx, P, 0.4, 0.16, 0.4, 'rgb(90,90,98)', 'rgb(110,110,118)');
    cylinder(ctx, P, 1, y, y + 0.8, 'rgb(30,31,62)', 'rgb(58,61,255)');
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 40; i++) {
      const a = rot + (i / 40) * TAU;
      if (-Math.cos(a) < 0.06) continue;
      path(ctx, [at(a, 1, y + 0.08), at(a, 1, y + 0.74)]); ctx.stroke();
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = full ? 5 : 3;
    ctx.lineCap = 'round';
    path(ctx, [at(rot, 0.4, y + 0.8), at(rot, 0.86, y + 0.8)]); ctx.stroke();

    // i due canali: scorrono con la rotazione, al centro c'è "adesso"
    if (!waves) return;
    const W = Math.min(w - 80, 420), x0 = cx - W / 2, pp = 64;
    [['A', 0, '255,255,255'], ['B', 0.25, '245,181,46']].forEach(([name, ph, col], k) => {
      const y0 = room + 28 + k * 38, lev = (x) => mod(st.view + (x - cx) / pp - ph, 1);
      const hi = (x) => (lev(x) >= 0.25 && lev(x) < 0.75 ? 1 : 0);
      for (const [a, b, al] of [[x0, cx, 0.9], [cx, x0 + W, 0.22]]) {
        ctx.strokeStyle = `rgba(${col},${al})`;
        ctx.lineWidth = 2;
        ctx.lineJoin = 'miter';
        ctx.beginPath();
        let last = hi(a);
        ctx.moveTo(a, y0 - last * 22);
        for (let x = a; x <= b; x++) { const v = hi(x); if (v !== last) { ctx.lineTo(x, y0 - last * 22); ctx.lineTo(x, y0 - v * 22); last = v; } }
        ctx.lineTo(b, y0 - last * 22);
        ctx.stroke();
      }
      label(ctx, name, x0 - 18, y0 - 6, { size: 13, color: `rgb(${col})`, align: 'center' });
      ctx.fillStyle = `rgb(${col})`;
      ctx.beginPath(); ctx.arc(cx, y0 - hi(cx) * 22, 4, 0, TAU); ctx.fill();
    });
    ctx.strokeStyle = `rgba(${ACCENT_RGB},0.9)`;
    ctx.lineWidth = 1;
    path(ctx, [[cx, room - 2], [cx, room + 72]]); ctx.stroke();
  },
};
