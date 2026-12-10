import { background, label, ACCENT_RGB, clamp, mono } from './common.js';

// Encoder + HC-SR04 insieme: c'è una persona davanti al sensore?
// La distanza decide la presenza; l'encoder va per conto suo (scatti, verso, clic) e non tocca la soglia,
// che si regola solo dal pannello.
// In una stanza l'eco torna sempre dalla parete: se manca, l'onda è finita su vestiti morbidi
// che la assorbono, quindi davanti c'è qualcuno.

const TAU = Math.PI * 2;
const HYST = 15;           // cm: si esce oltre soglia + 15, così al limite non lampeggia
const T_IN = 300, T_OUT = 1000; // ms di conferma per entrare e per uscire
const N = 20; // scatti in un giro
const GREEN = '43,212,107', AMBER = '245,181,46';

const st = (ch) => (ch.extra.st ??= {
  state: null, cand: null, candSince: 0, since: 0, count: 0, why: null,
  d: null, lastValid: null, wall: null, noEchoSince: 0, lastDistAt: 0,
  enc: null, clk: null, turnAt: -1e9, dir: 0, clickAt: -1e9, clicks: 0, encView: 0, encTarget: 0,
});

function turn(ch, d) {
  const s = st(ch);
  s.dir = Math.sign(d);
  s.turnAt = performance.now();
  s.encTarget += d;
}
function click(ch) {
  const s = st(ch);
  s.clicks++;
  s.clickAt = performance.now();
}
export function resetCount(ch) { st(ch).count = 0; }

function decide(ch, now) {
  const s = st(ch), thr = ch.cfg.thr, d = s.d;
  const want = d == null ? (ch.cfg.noEcho ? 'in' : 'out')
    : d < thr ? 'in' : d > thr + HYST ? 'out' : s.state; // nella fascia intermedia resta com'è
  if (want == null || want === s.state) { s.cand = null; return; }
  if (want !== s.cand) { s.cand = want; s.candSince = now; return; }
  if (now - s.candSince < (want === 'in' ? T_IN : T_OUT)) return;
  if (want === 'in') s.count++;
  s.state = want; s.since = now; s.cand = null;
}

export default {
  id: 'combo',
  name: 'Encoder + Distanza',
  icon: '⊕',
  group: 'serial',
  tag: 'PRESENZA · D2/D3 + D5/D6/A0',
  keys: ['dist', 'enc'],
  calib: false,
  defaults: { thr: 100, noEcho: true },
  desc: 'I due sensori lavorano insieme. L\'HC-SR04 misura quanto è lontano ciò che ha davanti: se è più vicino della soglia, c\'è una persona. In una stanza vuota l\'eco torna dalla parete; se non torna, l\'onda è finita sui vestiti, che la assorbono, e quindi c\'è qualcuno. L\'encoder lavora per conto suo: conta gli scatti, riconosce il verso e i clic, senza toccare la soglia.',
  pins: [['Encoder A / B', 'D5 / D6'], ['Encoder C', 'GND'], ['Pulsante', 'A0 e linea −'], ['HC-SR04 VCC / GND', 'linea + / linea −'], ['Trig / Echo', 'D2 / D3']],
  notes: 'La parete di fronte deve stare oltre la soglia + 15 cm e entro 3–4 m. La soglia si regola dal pannello. Con la simulazione: frecce ← → per girare l\'encoder, spazio per il clic.',

  ingest(values, ch, now) {
    if (!('dist' in values) && !('enc' in values)) return false;
    const s = st(ch);
    ch.lastSeen = now;
    if ('enc' in values) {
      const clk = values.clk ?? 0;
      // prima lettura o Nano riavviato: si riparte da qui, senza salti
      if (s.enc != null && clk >= s.clk && Math.abs(values.enc - s.enc) <= 50) {
        if (values.enc !== s.enc) turn(ch, values.enc - s.enc);
        if (clk > s.clk) click(ch);
      }
      s.enc = values.enc; s.clk = clk;
      ch.extra.btn = values.btn ? 1 : 0;
    }
    if ('dist' in values) {
      const v = values.dist;
      s.lastDistAt = now;
      if (v >= 0) {
        s.d = v; s.lastValid = now; s.noEchoSince = 0;
        // la parete: le letture lontane, oltre la fascia della soglia
        if (v > ch.cfg.thr + HYST) s.wall = s.wall == null ? v : s.wall + (v - s.wall) * 0.1;
      } else { s.d = null; s.noEchoSince ||= now; }
      ch.raw = s.d;
      decide(ch, now);
    }
    ch.norm = s.state === 'in' ? 1 : 0;
    return true;
  },

  present: (ch) => performance.now() - st(ch).lastDistAt < 1500,

  key(k, ch) {
    if (k === 'ArrowRight') turn(ch, 1);
    else if (k === 'ArrowLeft') turn(ch, -1);
    else if (k === ' ') click(ch);
    else return false;
    return true;
  },

  frame(ch) {
    const s = st(ch);
    s.encView += (s.encTarget - s.encView) * 0.18;
  },

  readouts(ch) {
    const s = st(ch), now = performance.now();
    return [
      ['Stato', s.state == null ? '—' : s.state === 'in' ? 'PRESENTE' : 'NESSUNO'],
      ['Da', s.state == null ? '—' : `${((now - s.since) / 1000).toFixed(1)} s`],
      ['Distanza', s.d == null ? (s.lastDistAt ? 'no eco' : '—') : `${s.d.toFixed(1)} cm`],
      ['Soglia', `${ch.cfg.thr} cm`],
      ['Passaggi', `${s.count}`],
      ['Parete', s.wall == null ? '—' : `${s.wall.toFixed(0)} cm`],
      ['Encoder', `${s.encTarget} scatti · ${s.clicks} clic`, true],
    ];
  },
  cardValue: (ch) => {
    const s = st(ch);
    if (s.state == null) return '—';
    return `${s.state === 'in' ? 'presente' : 'nessuno'} · ${s.d == null ? 'no eco' : s.d.toFixed(0) + ' cm'}`;
  },

  draw(ctx, w, h, t, ch, mode) {
    background(ctx, w, h);
    const s = st(ch), now = performance.now(), full = mode === 'full';
    const thr = ch.cfg.thr, yes = s.state === 'in', noEcho = s.d == null && s.lastDistAt > 0;
    const absorbed = noEcho && ch.cfg.noEcho;
    const it = (n) => n.toFixed(0);

    // ---------------------------------------------------------- testo in basso
    let top = h - 40;
    if (full) {
      const title = s.state == null ? 'IN ATTESA' : yes ? 'PERSONA PRESENTE' : 'NESSUNO';
      const sub = s.state == null ? 'Il sensore lancia un suono che non sentiamo e aspetta l\'eco. Tra poco decide se davanti c\'è qualcuno.'
        : absorbed ? 'L\'eco non torna: l\'onda è finita sui vestiti, che la assorbono. In una stanza vuota rimbalzerebbe sulla parete, quindi davanti c\'è qualcuno.'
        : noEcho ? 'L\'eco non torna e la regola "no eco = presente" è spenta: la stanza risulta vuota.'
        : yes && s.d >= thr ? `L'eco torna da ${it(s.d)} cm, oltre la soglia di ${thr} cm: se resta oltre ${thr + HYST} cm per 1 s, la stanza risulta vuota.`
        : !yes && s.d < thr ? `L'eco torna da ${it(s.d)} cm, più vicino della soglia di ${thr} cm: se resta così per 0,3 s, c'è qualcuno.`
        : yes ? `L'eco torna da ${it(s.d)} cm: più vicino della soglia di ${thr} cm, quindi c'è qualcuno.`
        : `L'eco torna da ${it(s.d)} cm, oltre la soglia di ${thr} cm: è la parete, la stanza è vuota.`;
      top = captionAt(ctx, w, h, title, sub, yes ? `rgb(${GREEN})` : '#fff');
    }

    // ---------------------------------------------------------- la stanza vista di lato
    const pad = full ? Math.max(40, w * 0.07) : 18;
    const floorY = top - (full ? 34 : 22);
    const roomTop = full ? 108 : 14; // sopra c'è posto per stato ed encoder
    const H = floorY - roomTop;
    const wallCm = s.wall ?? Math.max(220, thr + 80);
    const maxCm = Math.max(200, thr + HYST + 40, wallCm + 25);
    const x0 = pad + (full ? 56 : 26), x1 = w - pad;
    const X = (cm) => x0 + (clamp(cm, 0, maxCm) / maxCm) * (x1 - x0);
    const sensorY = floorY - H * 0.55;
    const k = full ? 1 : 0.6;

    // zona "presente" e fascia di isteresi
    const zoneA = yes ? 0.16 : 0.07;
    ctx.fillStyle = `rgba(${GREEN},${zoneA})`;
    ctx.fillRect(x0, roomTop, X(thr) - x0, floorY - roomTop);
    ctx.fillStyle = `rgba(${GREEN},${zoneA * 0.4})`;
    ctx.fillRect(X(thr), roomTop, X(thr + HYST) - X(thr), floorY - roomTop);
    ctx.strokeStyle = `rgba(${GREEN},0.8)`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(X(thr), roomTop); ctx.lineTo(X(thr), floorY); ctx.stroke();
    ctx.setLineDash([]);
    label(ctx, `SOGLIA ${thr} cm`, X(thr) + 6, floorY - 8 * k, { size: full ? 12 : 9, color: `rgba(${GREEN},0.9)` });

    // pavimento e righello
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0 - 30 * k, floorY); ctx.lineTo(x1, floorY); ctx.stroke();
    if (full) {
      for (let cm = 0; cm <= maxCm; cm += 50) {
        ctx.beginPath(); ctx.moveTo(X(cm), floorY); ctx.lineTo(X(cm), floorY + 6); ctx.stroke();
        label(ctx, `${cm}`, X(cm), floorY + 20, { size: 10, color: 'rgba(255,255,255,0.4)', align: 'center' });
      }
    }

    // parete in fondo
    const wx = X(wallCm);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(wx, roomTop, Math.max(8, x1 - wx), floorY - roomTop);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.moveTo(wx, roomTop); ctx.lineTo(wx, floorY); ctx.stroke();
    if (full) label(ctx, s.wall == null ? 'PARETE' : `PARETE ${it(s.wall)} cm`, Math.min(wx + 8, x1 - 4), roomTop + 16, { size: 11, color: 'rgba(255,255,255,0.45)', align: wx + 110 > x1 ? 'right' : 'left' });

    // persona: alla distanza misurata, oppure "assorbente" se l'eco non torna
    const personCm = s.d != null && s.d < wallCm - 10 ? s.d : absorbed ? Math.min(thr * 0.6, wallCm - 30) : null;
    const showPerson = personCm != null && (s.d != null ? s.d < thr + HYST + 25 : yes);
    if (showPerson) drawPerson(ctx, X(personCm), floorY, H * 0.72, yes, absorbed, t);

    // HC-SR04 sul muro di sinistra
    drawSensor(ctx, x0, sensorY, k);

    // onda: va, e torna se c'è eco
    const target = s.d != null ? X(s.d) : showPerson ? X(personCm) - 8 : wx;
    const span = target - x0, period = 1.1, p = (t % period) / period;
    const arc = (x, a, r = H * 0.16) => {
      ctx.strokeStyle = `rgba(${ACCENT_RGB},${a})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x - r, sensorY, r, -0.5, 0.5); ctx.stroke();
    };
    const back = (x, a, r = H * 0.16) => {
      ctx.strokeStyle = `rgba(255,255,255,${a})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x + r, sensorY, r, Math.PI - 0.45, Math.PI + 0.45); ctx.stroke();
    };
    if (s.lastDistAt) {
      if (p < 0.5) arc(x0 + 14 + (span - 14) * (p / 0.5), 0.9);
      else if (s.d != null) back(target - (span - 14) * ((p - 0.5) / 0.5), 0.75);
      else { // l'onda si spegne contro i vestiti
        const q = (p - 0.5) / 0.5;
        ctx.fillStyle = `rgba(${ACCENT_RGB},${0.5 * (1 - q)})`;
        for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + t; ctx.beginPath(); ctx.arc(target + Math.cos(a) * q * 18, sensorY + Math.sin(a) * q * 18, 2.5, 0, TAU); ctx.fill(); }
      }
    }
    if (full && s.d != null) label(ctx, `${s.d.toFixed(1)} cm · eco dopo ${(s.d * 2 / 34.3).toFixed(2).replace('.', ',')} ms`, (x0 + target) / 2, roomTop + 16, { size: 11, color: 'rgba(255,255,255,0.7)', align: 'center' });
    if (full && absorbed) label(ctx, 'NESSUNA ECO · vestiti', (x0 + target) / 2, roomTop + 16, { size: 11, color: `rgba(${AMBER},0.9)`, align: 'center' });

    // ---------------------------------------------------------- encoder (in alto a destra)
    if (full) {
      const R = 30, cx = w - pad - R, cy = 22 + R;
      drawKnob(ctx, cx, cy, R, s, ch, now);
      label(ctx, 'ENCODER', cx - R - 14, cy - 6, { size: 11, color: 'rgba(255,255,255,0.45)', align: 'right' });
      const turning = now - s.turnAt < 600, clicked = now - s.clickAt < 600;
      const verso = turning ? (s.dir > 0 ? ' · ↻ destra' : ' · ↺ sinistra') : '';
      label(ctx, `${s.encTarget} scatti${verso}`, cx - R - 14, cy + 10, { size: 12, color: turning ? `rgb(${AMBER})` : '#fff', align: 'right' });
      label(ctx, `clic ${s.clicks}${ch.extra.btn ? ' · premuto' : ''}`, cx - R - 14, cy + 26, { size: 11, color: clicked || ch.extra.btn ? `rgb(${AMBER})` : 'rgba(255,255,255,0.5)', align: 'right' });
      // stato grande in alto a sinistra
      const dur = s.state == null ? '' : `da ${((now - s.since) / 1000).toFixed(1).replace('.', ',')} s`;
      ctx.fillStyle = yes ? `rgb(${GREEN})` : 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(pad + 8, 40, 7, 0, TAU); ctx.fill();
      label(ctx, s.state == null ? 'in attesa' : yes ? 'presente' : 'nessuno', pad + 24, 45, { size: 15, color: yes ? `rgb(${GREEN})` : '#fff' });
      label(ctx, dur, pad + 24, 62, { size: 11, color: 'rgba(255,255,255,0.45)' });
      if (ch.cfg.noEcho && s.noEchoSince && now - s.noEchoSince > 10000) {
        label(ctx, 'Nessuna eco da più di 10 s: se davanti non c\'è nessuno, controlla i fili o punta il sensore verso una parete.', w / 2, roomTop - 12, { size: 11, color: `rgb(${AMBER})`, align: 'center' });
      }
    } else {
      label(ctx, s.state == null ? '' : yes ? 'PRESENTE' : 'NESSUNO', w - 14, 22, { size: 11, color: yes ? `rgb(${GREEN})` : 'rgba(255,255,255,0.5)', align: 'right' });
    }
  },
};

// Come caption() di common.js, con il colore del titolo.
function captionAt(ctx, w, h, title, sub, color) {
  const max = Math.min(w - 40, 600), lines = [];
  ctx.font = mono(12);
  let cur = '';
  for (const word of sub.split(' ')) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > max) { lines.push(cur); cur = word; } else cur = next;
  }
  lines.push(cur);
  const bottom = h - (document.body.classList.contains('full') ? 36 : 96);
  const y = bottom - Math.max(3, lines.length) * 18;
  label(ctx, title, w / 2, y - 8, { size: 26, color, align: 'center' });
  lines.forEach((l, i) => label(ctx, l, w / 2, y + 16 + i * 18, { size: 12, color: 'rgba(255,255,255,0.65)', align: 'center' }));
  return y - 44;
}

function drawSensor(ctx, x, y, k) {
  const bw = 16 * k, bh = 54 * k;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x - 30 * k, y - 70 * k, 10 * k, 140 * k); // supporto
  ctx.fillStyle = '#17509e';
  ctx.fillRect(x - bw, y - bh / 2, bw, bh);
  ctx.fillStyle = '#cfd3d8';
  for (const dy of [-bh / 4, bh / 4]) { ctx.beginPath(); ctx.roundRect(x, y + dy - 9 * k, 9 * k, 18 * k, 2); ctx.fill(); }
  label(ctx, 'HC-SR04', x - 25 * k, y + 70 * k + 14 * k, { size: k < 1 ? 8 : 10, color: 'rgba(255,255,255,0.5)', align: 'center' });
}

function drawPerson(ctx, x, floorY, H, on, absorbed, t) {
  const col = on ? `rgba(${GREEN},1)` : 'rgba(255,255,255,0.55)';
  const fill = on ? `rgba(${GREEN},0.16)` : 'rgba(255,255,255,0.06)';
  const head = H * 0.065, bodyTop = floorY - H + head * 2.3, bw = H * 0.13;
  ctx.lineWidth = 2;
  ctx.strokeStyle = col; ctx.fillStyle = fill;
  ctx.beginPath(); ctx.arc(x, floorY - H + head, head, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x - bw / 2, bodyTop, bw, H * 0.42, bw * 0.35); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - bw * 0.22, bodyTop + H * 0.42); ctx.lineTo(x - bw * 0.22, floorY); ctx.moveTo(x + bw * 0.22, bodyTop + H * 0.42); ctx.lineTo(x + bw * 0.22, floorY); ctx.stroke();
  if (absorbed) { // trama dei vestiti che "bevono" l'onda
    ctx.strokeStyle = `rgba(${AMBER},${0.35 + 0.2 * Math.sin(t * 4)})`;
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) { const yy = bodyTop + (H * 0.42 * i) / 6; ctx.beginPath(); ctx.moveTo(x - bw / 2 + 3, yy); ctx.lineTo(x + bw / 2 - 3, yy); ctx.stroke(); }
  }
}

function drawKnob(ctx, cx, cy, R, s, ch, now) {
  // tacche: una per scatto, quella attuale è accesa
  const cur = ((s.encTarget % N) + N) % N;
  ctx.lineCap = 'round';
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU - Math.PI / 2, on = i === cur;
    ctx.strokeStyle = on ? `rgb(${AMBER})` : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = on ? 3 : 1.5;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (R + 5), cy + Math.sin(a) * (R + 5)); ctx.lineTo(cx + Math.cos(a) * (R + (on ? 12 : 9)), cy + Math.sin(a) * (R + (on ? 12 : 9))); ctx.stroke();
  }
  // onda del clic
  const c = (now - s.clickAt) / 600;
  if (c < 1) { ctx.strokeStyle = `rgba(${AMBER},${1 - c})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R + 12 + c * 14, 0, TAU); ctx.stroke(); }
  const pressed = ch.extra.btn || now - s.clickAt < 180;
  ctx.fillStyle = pressed ? 'rgb(40,42,120)' : 'rgb(58,61,255)';
  ctx.beginPath(); ctx.arc(cx, cy, pressed ? R - 3 : R, 0, TAU); ctx.fill();
  const a = s.encView * (TAU / N) - Math.PI / 2;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R * 0.3, cy + Math.sin(a) * R * 0.3); ctx.lineTo(cx + Math.cos(a) * R * 0.85, cy + Math.sin(a) * R * 0.85); ctx.stroke();
  ctx.lineCap = 'butt';
}
