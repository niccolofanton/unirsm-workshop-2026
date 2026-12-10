import { background, label, ACCENT_RGB, centerMessage, clamp, space, floorGrid, path, box, caption } from './common.js';

// Ultrasuoni HC-SR04. Questa è la vista che spiega come funziona; la scena 3D è in scenes/prism.js.
export default {
  id: 'dist',
  name: 'Distanza',
  icon: '◎',
  group: 'serial',
  tag: 'ULTRASUONI · D2/D3',
  keys: ['dist'],
  unit: 'cm',
  calib: true,
  defaults: { min: 5, max: 150, invert: true, smooth: 0.35 },
  desc: 'L\'HC-SR04 emette un impulso a ultrasuoni e misura quanto tempo impiega l\'eco a tornare. Il tempo diventa una distanza in centimetri. Nella scena immersiva, più sei vicino più la luce esplode.',
  pins: [['VCC', '5V'], ['Trig', 'D2'], ['Echo', 'D3'], ['GND', 'GND']],
  notes: 'Range utile 5–200 cm. Superfici morbide o inclinate riflettono male l\'eco: punta il sensore verso una mano o un cartoncino.',

  // -1 = nessuna eco (sensore assente o oggetto fuori portata)
  accept: (v) => v >= 0,
  present: (ch) => ch.extra.lastValid && performance.now() - ch.extra.lastValid < 1500,
  cardValue: (ch) => (ch.raw == null ? '—' : `${ch.raw.toFixed(1)} cm`),

  draw(ctx, w, h, t, ch, mode) {
    background(ctx, w, h);
    const full = mode === 'full';
    if (ch.raw == null) {
      centerMessage(ctx, w, h, 'Nessuna eco', 'metti un oggetto davanti al sensore');
      return;
    }
    const out = !this.present(ch), cm = ch.smooth, ms = (cm * 2) / 34.3;
    const it = (n, d) => n.toFixed(d).replace('.', ',');
    const room = full
      ? caption(ctx, w, h, out ? 'NESSUNA ECO' : `${it(cm, 1)} cm`, out
        ? 'Il suono non torna indietro: l\'oggetto è troppo lontano, morbido o inclinato.'
        : `Il sensore lancia un suono che non sentiamo e aspetta l'eco: è tornata dopo ${it(ms, 2)} millesimi di secondo. Tempo × velocità del suono ÷ 2 = distanza.`)
      : h - 40;
    const S = Math.min(w / 8.6, room / 4.4), P = space(w / 2 - S * 0.1, room * 0.55, S, { yaw: 0.42, cam: 13 });
    const max = Math.max(20, ch.cfg.max), X0 = -2.75, X1 = 3.3, Y = 0.55, ZT = 0.45, ZR = -0.45;
    const xo = X0 + 0.25 + (X1 - X0 - 0.25) * clamp(cm / max);

    floorGrid(ctx, P, 4);

    // righello sul pavimento
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1;
    path(ctx, [P(X0, 0, 1.35), P(X1, 0, 1.35)]); ctx.stroke();
    for (let i = 0; i <= 5; i++) {
      const x = X0 + ((X1 - X0) * i) / 5, p = P(x, 0, 1.62);
      path(ctx, [P(x, 0, 1.35), P(x, 0, 1.47)]); ctx.stroke();
      if (full) label(ctx, `${Math.round((max * i) / 5)}`, p[0], p[1] + 6, { size: 10, align: 'center' });
    }
    if (!out) {
      ctx.strokeStyle = '#f5b52e';
      ctx.lineWidth = full ? 4 : 2;
      path(ctx, [P(X0, 0, 1.35), P(xo, 0, 1.35)]); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      path(ctx, [P(xo, 0, 1.35), P(xo, 0, 0.8)]); ctx.stroke();
      ctx.setLineDash([]);
    }

    // sensore: due "occhi", uno parla (T) e uno ascolta (R)
    box(ctx, P, [X0 - 0.5, X0 - 0.38], [0, 1.1], [-1, 1], 'rgb(24,26,90)', 'rgb(58,61,255)', 'rgb(44,46,190)');
    const disc = (x, z, rr) => Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * Math.PI * 2; return P(x, Y + rr * Math.sin(a), z + rr * Math.cos(a)); });
    for (const [z, name] of [[ZR, 'R'], [ZT, 'T']]) {
      for (let i = 0; i <= 8; i++) { path(ctx, disc(X0 - 0.38 + (0.38 * i) / 8, z, 0.36), true); ctx.fillStyle = i === 8 ? 'rgb(150,152,164)' : `rgb(${80 + i * 8},${82 + i * 8},${92 + i * 8})`; ctx.fill(); }
      path(ctx, disc(X0, z, 0.27), true); ctx.fillStyle = '#16171f'; ctx.fill();
      const p = P(X0, Y, z);
      if (full) label(ctx, name, p[0], p[1], { size: Math.max(9, S * 0.2), color: '#fff', align: 'center', base: 'middle' });
    }

    // l'impulso, al rallentatore: va (bianco) e torna (giallo)
    const u = (t * 0.5) % 1, far = X1 + 1 - X0, len = out ? far : xo - X0;
    const wave = (go, k, col) => {
      for (let i = 0; i < 4; i++) {
        const q = k - i * Math.min(0.2, 0.09 * (3 / Math.max(len, 1)));
        if (q <= 0.02 || q > 1) continue;
        const d = q * len, sp = go ? 0.42 : 0.5;
        const pts = Array.from({ length: 19 }, (_, j) => {
          const a = -sp + (2 * sp * j) / 18;
          return go ? P(X0 + d * Math.cos(a), Y, ZT * (1 - q) + d * Math.sin(a)) : P(xo - d * Math.cos(a), Y, ZR * q + d * Math.sin(a));
        });
        ctx.strokeStyle = `rgba(${col},${(1 - i * 0.22) * (out ? 1 - q : go ? 1 : 1 - q * 0.45)})`;
        ctx.lineWidth = full ? 3 : 1.6;
        ctx.lineCap = 'round';
        path(ctx, pts); ctx.stroke();
      }
    };
    if (out) wave(true, u * 1.2, '255,255,255');
    else if (u < 0.5) wave(true, u * 2.2, '255,255,255');
    else wave(false, (u - 0.5) * 2.2, '245,181,46');

    // l'oggetto
    if (!out) {
      const hit = clamp(1 - Math.abs(u - 0.5) / 0.1);
      box(ctx, P, [xo, xo + 0.14], [0, 1.4], [-0.85, 0.85], `rgba(150,152,166,0.95)`, `rgba(${Math.round(90 + 50 * hit)},${Math.round(92 + 40 * hit)},106,0.9)`, 'rgba(210,212,222,0.95)');
    }
  },
};
