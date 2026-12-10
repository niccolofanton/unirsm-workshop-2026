import { background, label, mono, ACCENT_RGB, centerMessage } from './common.js';

// Camera: webcam + MediaPipe Gesture Recognizer (21 punti per mano + gesto riconosciuto).
const MP_VERSION = '0.10.14';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

const GESTURES = {
  None: '—', Closed_Fist: 'PUGNO', Open_Palm: 'MANO APERTA', Pointing_Up: 'INDICE SU',
  Thumb_Down: 'POLLICE GIÙ', Thumb_Up: 'POLLICE SU', Victory: 'VITTORIA',
  Rock: 'ROCK AND ROLL', ILoveYou: 'ROCK AND ROLL', // per MediaPipe "ILoveYou" sono le corna col pollice fuori
  Middle: 'FUCK YOU', Heart: 'I LOVE YOU',
  Italian: 'PIZZA MAFIA E MANDOLINO',
};
const SPECIAL = new Set(['Rock', 'ILoveYou', 'Middle', 'Heart', 'Italian']);

// Gesti che MediaPipe non conosce, ricavati dai 21 punti in 3D (quindi valgono anche a mano ruotata).
export function customGesture(p) {
  const d = (a, b) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y, p[a].z - p[b].z);
  const palm = d(0, 9) || 1;
  // m = nocca del dito; quanto è dritto (1 = teso) e quanto la punta supera la seconda falange
  const straight = (m) => d(m, m + 3) / (d(m, m + 1) + d(m + 1, m + 2) + d(m + 2, m + 3) || 1);
  const reach = (m) => d(0, m + 3) / (d(0, m + 1) || 1);
  const up = (m) => straight(m) > 0.85 && reach(m) > 1.12;
  const down = (m) => reach(m) < 1.05 || straight(m) < 0.7;
  const I = 5, MID = 9, R = 13, L = 17;
  // mano a carciofo: le cinque punte si toccano, lontano dal palmo (nel pugno invece ci stanno dentro)
  const tips = [4, 8, 12, 16, 20], mid = (k) => tips.reduce((t, i) => t + p[i][k], 0) / 5, C = { x: mid('x'), y: mid('y'), z: mid('z') };
  const off = tips.map((i) => Math.hypot(p[i].x - C.x, p[i].y - C.y, p[i].z - C.z));
  if (off.reduce((a, b) => a + b) / 5 < palm * 0.3 && Math.max(...off) < palm * 0.48
    && [I, MID, R, L].every((m) => straight(m) > 0.75 && reach(m) > 1) && d(0, 12) > palm * 1.2) return 'Italian';
  if (up(I) && up(L) && down(MID) && down(R)) return 'Rock';
  if (up(MID) && down(I) && down(R) && down(L)) return 'Middle';
  // cuoricino coreano: tre dita chiuse, pollice e indice che si incrociano fuori dal pugno
  if (down(MID) && down(R) && down(L) && reach(I) > 0.98 && d(0, 8) > 1.12 * Math.max(d(0, 12), d(0, 16)) && d(0, 4) > d(0, 5) * 0.9) {
    let near = Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      const a = i / 4, b = j / 4, q = (k) => p[3][k] + (p[4][k] - p[3][k]) * (0.5 + a / 2) - p[7][k] - (p[8][k] - p[7][k]) * b;
      near = Math.min(near, Math.hypot(q('x'), q('y'), q('z')));
    }
    if (near < palm * 0.28) return 'Heart';
  }
  return null;
}
// un gesto vale solo se resta uguale per qualche fotogramma: niente scritte che sfarfallano
function steady(key, name) {
  const h = (engine.hold[key] ??= { shown: name, next: name, n: 0 });
  if (name === h.shown) h.n = 0;
  else if (name === h.next) { if (++h.n >= 4) { h.shown = name; h.n = 0; } } else h.n = 1;
  h.next = name;
  return h.shown;
}

const engine = {
  state: 'off', // off | loading | on | error
  error: '',
  video: null, stream: null, recognizer: null, connections: null,
  hold: {},
  hands: [], // { landmarks, gesture, score, side, pinch }
  lastVideoTime: -1, fps: 0, frames: 0, fpsT: 0,
};

export async function startCamera() {
  if (engine.state === 'on' || engine.state === 'loading') return;
  engine.state = 'loading';
  engine.error = '';
  try {
    const video = document.createElement('video');
    video.playsInline = true;
    video.muted = true;
    engine.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
    video.srcObject = engine.stream;
    await video.play();
    engine.video = video;

    const { FilesetResolver, GestureRecognizer } = await import(`${MP_URL}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 2 });
    try {
      engine.recognizer = await GestureRecognizer.createFromOptions(files, opts('GPU'));
    } catch (_) {
      engine.recognizer = await GestureRecognizer.createFromOptions(files, opts('CPU'));
    }
    engine.connections = GestureRecognizer.HAND_CONNECTIONS;
    engine.state = 'on';
  } catch (e) {
    console.error(e);
    engine.state = 'error';
    engine.error = e?.name === 'NotAllowedError'
      ? 'Permesso camera negato.'
      : 'Impossibile avviare camera o MediaPipe (serve connessione internet per scaricare il modello).';
    stopCamera(true);
  }
}

export function stopCamera(keepError = false) {
  engine.stream?.getTracks().forEach((t) => t.stop());
  engine.stream = null;
  engine.video = null;
  engine.hands = [];
  if (!keepError) engine.state = 'off';
}

function track(now) {
  const v = engine.video;
  if (engine.state !== 'on' || !v || v.readyState < 2 || v.currentTime === engine.lastVideoTime) return;
  engine.lastVideoTime = v.currentTime;
  const res = engine.recognizer.recognizeForVideo(v, now);
  engine.hands = res.landmarks.map((lm, i) => {
    const g = res.gestures[i]?.[0];
    const side = res.handednesses[i]?.[0]?.categoryName === 'Left' ? 'SX' : 'DX';
    const twin = res.handednesses.slice(0, i).some((x) => x[0]?.categoryName === res.handednesses[i]?.[0]?.categoryName);
    const found = (res.worldLandmarks?.[i] && customGesture(res.worldLandmarks[i])) || g?.categoryName || 'None';
    // pinch: distanza pollice-indice relativa alla grandezza della mano
    const d = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);
    const pinch = Math.max(0, Math.min(1, (d(4, 8) / (d(0, 9) || 1) - 0.15) / 0.9));
    return {
      landmarks: lm,
      gesture: steady(side + (twin ? 2 : ''), found),
      score: g?.score ?? 0,
      side,
      pinch,
    };
  });
  // mano uscita dall'inquadratura: si riparte da zero
  for (const k in engine.hold) if (!engine.hands.some((h) => k.startsWith(h.side))) delete engine.hold[k];
  engine.frames++;
  if (now - engine.fpsT > 1000) { engine.fps = engine.frames; engine.frames = 0; engine.fpsT = now; }
}

export default {
  id: 'camera',
  name: 'Camera',
  icon: '◫',
  group: 'browser',
  tag: 'MEDIAPIPE · HANDS',
  calib: false,
  desc: 'La webcam riprende le mani; MediaPipe trova 21 punti per mano e riconosce gesti come pugno, mano aperta, pollice su o vittoria. Prova anche le corna, il dito medio, il cuoricino coreano e la mano a carciofo. Avvicina pollice e indice per controllare l\'alone (pinch).',
  pins: [['Sorgente', 'webcam'], ['Hardware', 'nessuno'], ['Modello', 'Gesture Recognizer']],
  notes: 'Il primo avvio scarica il modello (circa 8 MB): serve internet. Luce frontale e sfondo semplice migliorano il tracciamento.',
  engine,

  frame() { track(performance.now()); },
  live: () => engine.state === 'on',

  readouts: () => {
    const h = engine.hands[0];
    return [
      ['Mani', `${engine.hands.length}`],
      ['FPS', engine.state === 'on' ? `${engine.fps}` : '—'],
      ['Gesto', h ? GESTURES[h.gesture] ?? h.gesture : '—', true],
      ['Pinch', h ? h.pinch.toFixed(2) : '—'],
      ['Mano', h ? h.side : '—'],
    ];
  },
  cardValue: () => {
    if (engine.state !== 'on') return engine.state === 'loading' ? 'caricamento…' : 'non avviata';
    const h = engine.hands[0];
    return h ? `${GESTURES[h.gesture] ?? h.gesture} · pinch ${h.pinch.toFixed(2)}` : 'nessuna mano';
  },

  draw(ctx, w, h, t, ch, mode) {
    background(ctx, w, h);
    const full = mode === 'full';
    if (engine.state === 'loading') { centerMessage(ctx, w, h, 'Avvio camera e MediaPipe…', 'il primo caricamento richiede qualche secondo'); return; }
    if (engine.state === 'error') { centerMessage(ctx, w, h, 'Camera non disponibile', engine.error); return; }
    if (engine.state !== 'on' || !engine.video) {
      centerMessage(ctx, w, h, full ? 'Avvia la camera dal pannello' : 'Camera non avviata', full ? '' : 'apri il pannello per avviarla');
      return;
    }

    // video in "cover", specchiato, leggermente scurito
    const v = engine.video, vw = v.videoWidth, vh = v.videoHeight;
    const s = Math.max(w / vw, h / vh), dw = vw * s, dh = vh * s, dx = (w - dw) / 2, dy = (h - dh) / 2;
    ctx.save();
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.globalAlpha = 0.55;
    ctx.drawImage(v, w - dx - dw, dy, dw, dh);
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 0, w, h);

    const P = (p) => [w - (dx + p.x * dw), dy + p.y * dh];

    for (const hand of engine.hands) {
      const lm = hand.landmarks;
      // alone sul pinch, tra pollice e indice
      const [ax, ay] = P(lm[4]), [bx, by] = P(lm[8]);
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      const R = Math.min(w, h) * (0.03 + 0.2 * hand.pinch);
      const g = ctx.createRadialGradient(mx, my, 0, mx, my, R);
      g.addColorStop(0, `rgba(${ACCENT_RGB},0.75)`);
      g.addColorStop(1, `rgba(${ACCENT_RGB},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(mx, my, R, 0, Math.PI * 2); ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = full ? 2 : 1.2;
      ctx.beginPath();
      for (const c of engine.connections) {
        const [x0, y0] = P(lm[c.start]), [x1, y1] = P(lm[c.end]);
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      }
      ctx.stroke();
      lm.forEach((p, i) => {
        const [x, y] = P(p);
        ctx.fillStyle = [4, 8, 12, 16, 20].includes(i) ? `rgb(${ACCENT_RGB})` : '#fff';
        ctx.beginPath(); ctx.arc(x, y, full ? 4 : 2.5, 0, Math.PI * 2); ctx.fill();
      });

      // etichetta del gesto sopra il polso
      const [wx, wy] = P(lm[0]);
      const name = GESTURES[hand.gesture] ?? hand.gesture;
      ctx.font = mono(full ? 14 : 10);
      const tw = ctx.measureText(name).width + 14;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(wx - tw / 2, wy + 12, tw, full ? 24 : 18);
      label(ctx, name, wx, wy + (full ? 28 : 25), { size: full ? 14 : 10, color: '#fff', align: 'center' });

      // i gesti speciali si prendono la scena: scritta grande sopra la mano
      if (SPECIAL.has(hand.gesture)) {
        let size = full ? Math.max(28, Math.min(72, w * 0.07)) : 18;
        ctx.font = mono(size);
        size *= Math.min(1, (w - 32) / ctx.measureText(name).width); // le scritte lunghe si stringono
        ctx.font = mono(size);
        const half = ctx.measureText(name).width / 2 + 12, pts = lm.map(P);
        const cx = half * 2 > w ? w / 2 : Math.max(half, Math.min(w - half, (Math.min(...pts.map((p) => p[0])) + Math.max(...pts.map((p) => p[0]))) / 2));
        const cy = Math.max(size + (full ? 30 : 6), Math.min(...pts.map((p) => p[1])) - size * 0.5);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.shadowColor = `rgb(${ACCENT_RGB})`;
        ctx.shadowBlur = size * 0.6;
        ctx.fillStyle = '#fff';
        ctx.fillText(name, cx, cy);
        ctx.restore();
      }
    }

    if (full) {
      label(ctx, `● TRACKING · ${engine.fps} FPS · ${engine.hands.length} MANI`, 24, 34, { size: 11, color: 'rgba(255,255,255,0.7)' });
    }
  },
};
