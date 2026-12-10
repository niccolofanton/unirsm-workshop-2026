export const ACCENT = '#3a3dff';
export const ACCENT_RGB = '58,61,255';
export const MONO = '500 12px "JetBrains Mono", ui-monospace, Menlo, monospace';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hash = (i) => { const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

export function mono(size, weight = 500) {
  return `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
}

// Sfondo con griglia di punti, comune a tutte le scene.
export function background(ctx, w, h, step = 28) {
  ctx.fillStyle = '#050506';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  const ox = (w % step) / 2, oy = (h % step) / 2;
  for (let x = ox; x < w; x += step) {
    for (let y = oy; y < h; y += step) ctx.fillRect(x, y, 1, 1);
  }
}

export function label(ctx, text, x, y, { size = 11, color = 'rgba(255,255,255,0.5)', align = 'left', base = 'alphabetic' } = {}) {
  ctx.font = mono(size);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.fillText(text, x, y);
}

export function centerMessage(ctx, w, h, title, sub) {
  label(ctx, title, w / 2, h / 2 - 4, { size: 13, color: 'rgba(255,255,255,0.75)', align: 'center' });
  if (sub) label(ctx, sub, w / 2, h / 2 + 16, { size: 11, color: 'rgba(255,255,255,0.4)', align: 'center' });
}

// ---------------------------------------------------------------- viste che spiegano i sensori
// Piccolo spazio 3D: x destra, y su, z verso chi guarda. Restituisce [x, y, ingrandimento] a schermo.
export function space(cx, cy, scale, { yaw = 0, tilt = 0.5, cam = 10 } = {}) {
  const ct = Math.cos(tilt), st = Math.sin(tilt), cw = Math.cos(yaw), sw = Math.sin(yaw);
  return (x, y, z) => {
    const X = x * cw - z * sw, Z0 = x * sw + z * cw;
    const Y = y * ct - Z0 * st, Z = y * st + Z0 * ct, k = (scale * cam) / (cam - Z);
    return [cx + X * k, cy - Y * k, k];
  };
}
export function path(ctx, pts, close = false) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  if (close) ctx.closePath();
}
// pavimento a griglia, come nell'IMU
export function floorGrid(ctx, P, n = 4, step = 0.9) {
  ctx.lineWidth = 1;
  for (let i = -n; i <= n; i++) {
    ctx.strokeStyle = `rgba(${ACCENT_RGB},${0.5 - (Math.abs(i) / n) * 0.38})`;
    path(ctx, [P(i * step, 0, -n * step), P(i * step, 0, n * step)]); ctx.stroke();
    path(ctx, [P(-n * step, 0, i * step), P(n * step, 0, i * step)]); ctx.stroke();
  }
}
export const ring = (P, r, y, a0 = 0, a1 = Math.PI * 2, n = 48, x = 0, z = 0) =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return P(x + r * Math.cos(a), y, z + r * Math.sin(a)); });
export function fillStroke(ctx, pts, fill, stroke = 'rgba(255,255,255,0.35)') {
  path(ctx, pts, true);
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}
// cilindro in piedi
export function cylinder(ctx, P, r, y0, y1, side, top, x = 0, z = 0) {
  fillStroke(ctx, [...ring(P, r, y0, 0, Math.PI, 30, x, z), ...ring(P, r, y1, Math.PI, 0, 30, x, z)], side);
  fillStroke(ctx, ring(P, r, y1, 0, Math.PI * 2, 48, x, z), top);
}
// scatola: si vedono sopra, davanti e il lato destro
export function box(ctx, P, [x0, x1], [y0, y1], [z0, z1], front, right, top) {
  fillStroke(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], front);
  fillStroke(ctx, [P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1)], right);
  fillStroke(ctx, [P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)], top);
}
// Titolo e spiegazione in basso. Restituisce la y sopra cui c'è spazio libero.
export function caption(ctx, w, h, title, sub) {
  const max = Math.min(w - 40, 560), lines = [];
  ctx.font = mono(12);
  let cur = '';
  for (const word of sub.split(' ')) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > max) { lines.push(cur); cur = word; } else cur = next;
  }
  lines.push(cur);
  const bottom = h - (document.body.classList.contains('full') ? 36 : 96);
  // posto fisso per almeno tre righe: il disegno non salta quando cambia il testo
  const y = bottom - Math.max(3, lines.length) * 18;
  label(ctx, title, w / 2, y - 8, { size: 26, color: '#fff', align: 'center' });
  lines.forEach((l, i) => label(ctx, l, w / 2, y + 16 + i * 18, { size: 12, color: 'rgba(255,255,255,0.65)', align: 'center' }));
  return y - 44;
}
