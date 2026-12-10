import { background, label, mono, ACCENT_RGB, centerMessage } from './common.js';

// Audio: microfono del computer o brano caricato, stessa analisi per entrambi.
// Estrae waveform, spettro FFT, bande bassi/medi/alti, volume (RMS) e beat.

const engine = {
  ctx: null, analyser: null, sink: null,
  source: 'off', // 'off' | 'mic' | 'track'
  micStream: null, micNode: null,
  el: null, elNode: null, trackName: '',
  wave: null, freq: null,
  bands: { bass: 0, mid: 0, high: 0 }, rms: 0,
  beat: 0, lastBeat: 0, beats: [], bpm: 0, bassAvg: 0,
  preset: 'radial',
  error: '',
};

function ensureCtx() {
  if (engine.ctx) return;
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.75;
  // l'analyser va "tirato" verso l'uscita, ma a volume zero (niente rientro del microfono)
  const sink = ctx.createGain();
  sink.gain.value = 0;
  analyser.connect(sink).connect(ctx.destination);
  Object.assign(engine, {
    ctx, analyser, sink,
    wave: new Uint8Array(analyser.fftSize),
    freq: new Uint8Array(analyser.frequencyBinCount),
  });
}

function stopSources() {
  if (engine.micNode) { engine.micNode.disconnect(); engine.micNode = null; }
  if (engine.micStream) { engine.micStream.getTracks().forEach((t) => t.stop()); engine.micStream = null; }
  if (engine.el) engine.el.pause();
  engine.source = 'off';
}

export async function startMic() {
  ensureCtx();
  stopSources();
  await engine.ctx.resume();
  try {
    engine.micStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    engine.error = 'Permesso microfono negato o nessun microfono disponibile.';
    throw e;
  }
  engine.micNode = engine.ctx.createMediaStreamSource(engine.micStream);
  engine.micNode.connect(engine.analyser);
  engine.source = 'mic';
  engine.error = '';
}

export async function loadTrack(file) {
  ensureCtx();
  stopSources();
  await engine.ctx.resume();
  if (!engine.el) {
    engine.el = new Audio();
    engine.el.loop = true;
    engine.elNode = engine.ctx.createMediaElementSource(engine.el);
    engine.elNode.connect(engine.analyser);
    engine.elNode.connect(engine.ctx.destination); // il brano si sente dagli speaker
  }
  if (engine.el.src) URL.revokeObjectURL(engine.el.src);
  engine.el.src = URL.createObjectURL(file);
  engine.trackName = file.name;
  await engine.el.play();
  engine.source = 'track';
  engine.error = '';
}

export function togglePlay() {
  if (!engine.el || engine.source !== 'track') return;
  if (engine.el.paused) engine.el.play(); else engine.el.pause();
}

function bandAvg(lo, hi) {
  const binHz = engine.ctx.sampleRate / engine.analyser.fftSize;
  const a = Math.max(1, Math.floor(lo / binHz)), b = Math.min(engine.freq.length - 1, Math.ceil(hi / binHz));
  let s = 0;
  for (let i = a; i <= b; i++) s += engine.freq[i];
  return s / ((b - a + 1) * 255);
}

function analyse(now) {
  if (engine.source === 'off' || !engine.analyser) {
    engine.bands = { bass: 0, mid: 0, high: 0 };
    engine.rms = 0;
    return;
  }
  engine.analyser.getByteTimeDomainData(engine.wave);
  engine.analyser.getByteFrequencyData(engine.freq);
  let sq = 0;
  for (let i = 0; i < engine.wave.length; i++) { const v = (engine.wave[i] - 128) / 128; sq += v * v; }
  engine.rms = Math.sqrt(sq / engine.wave.length);
  engine.bands = { bass: bandAvg(20, 250), mid: bandAvg(250, 2000), high: bandAvg(2000, 10000) };

  // beat: picco dei bassi rispetto alla media recente
  const b = engine.bands.bass;
  engine.bassAvg = engine.bassAvg * 0.95 + b * 0.05;
  if (b > engine.bassAvg * 1.25 && b > 0.25 && now - engine.lastBeat > 280) {
    if (engine.lastBeat) engine.beats.push(now - engine.lastBeat);
    if (engine.beats.length > 12) engine.beats.shift();
    engine.lastBeat = now;
    engine.beat = 1;
    const ok = engine.beats.filter((d) => d > 280 && d < 1500).sort((p, q) => p - q);
    if (ok.length >= 4) engine.bpm = Math.round(60000 / ok[Math.floor(ok.length / 2)]);
  }
  engine.beat *= 0.9;
}

let lastAnalyse = 0;

export default {
  id: 'audio',
  name: 'Audio',
  icon: '♫',
  group: 'browser',
  tag: 'WEB AUDIO · MIC / TRACK',
  calib: false,
  desc: 'Il microfono del computer (o un brano caricato) viene analizzato in tempo reale: forma d\'onda, spettro delle frequenze, bande bassi/medi/alti e battito. Nessun hardware da collegare.',
  pins: [['Sorgente', 'microfono / file'], ['Hardware', 'nessuno']],
  notes: 'Il browser chiede il permesso per il microfono. Con un brano: trascina un mp3/wav nel pannello.',
  engine,

  frame() {
    const now = performance.now();
    if (now !== lastAnalyse) { analyse(now); lastAnalyse = now; }
  },

  readouts: () => [
    ['Bass', engine.bands.bass.toFixed(2)],
    ['Mid', engine.bands.mid.toFixed(2)],
    ['High', engine.bands.high.toFixed(2)],
    ['BPM', engine.bpm ? `~${engine.bpm}` : '—'],
  ],
  cardValue: () => (engine.source === 'off' ? 'non avviato' : `${engine.source.toUpperCase()} · bass ${engine.bands.bass.toFixed(2)}`),
  live: () => engine.source !== 'off',

  draw(ctx, w, h, t, ch, mode) {
    background(ctx, w, h);
    const full = mode === 'full';
    if (engine.source === 'off') {
      centerMessage(ctx, w, h, full ? 'Scegli una sorgente nel pannello' : 'Audio non avviato', full ? 'Microfono oppure trascina un brano' : 'apri il pannello per avviarlo');
      return;
    }
    const { bass, mid, high } = engine.bands;
    const cx = w / 2, cy = h / 2 - (full ? 10 : 10);
    const base = Math.min(w, h);

    if (engine.beat > 0.05) {
      ctx.fillStyle = `rgba(${ACCENT_RGB},${0.22 * engine.beat})`;
      ctx.fillRect(0, 0, w, h);
    }

    const preset = full ? engine.preset : 'radial';
    if (preset === 'wave') {
      const amp = h * 0.32 * (0.6 + bass);
      for (const [lw, a] of [[6, 0.15], [2, 1]]) {
        ctx.strokeStyle = lw > 2 ? `rgba(${ACCENT_RGB},${a})` : '#fff';
        ctx.lineWidth = lw;
        ctx.beginPath();
        const n = engine.wave.length;
        for (let i = 0; i < n; i += 2) {
          const x = (i / (n - 1)) * w;
          const y = cy + ((engine.wave[i] - 128) / 128) * amp;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
    } else if (preset === 'bars') {
      const N = 64, gap = 3;
      const bw = (w * 0.86) / N, x0 = w * 0.07;
      const maxH = h * 0.6;
      for (let i = 0; i < N; i++) {
        // scala logaritmica: più barre sulle basse frequenze
        const f0 = Math.floor(Math.pow(engine.freq.length, i / N));
        const f1 = Math.max(f0 + 1, Math.floor(Math.pow(engine.freq.length, (i + 1) / N)));
        let s = 0; for (let k = f0; k < f1; k++) s += engine.freq[k];
        const v = s / ((f1 - f0) * 255);
        const bh = Math.max(2, v * maxH);
        ctx.fillStyle = i < N * 0.25 ? `rgb(${ACCENT_RGB})` : `rgba(255,255,255,${0.35 + v * 0.65})`;
        ctx.fillRect(x0 + i * bw, cy + maxH / 2 - bh, bw - gap, bh);
      }
    } else {
      // radiale: anello che pulsa coi bassi, raggi dallo spettro
      const R = base * (0.16 + bass * 0.12);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.5);
      g.addColorStop(0, `rgba(${ACCENT_RGB},${0.25 + bass * 0.6})`);
      g.addColorStop(1, `rgba(${ACCENT_RGB},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, R * 1.5, 0, Math.PI * 2); ctx.fill();
      const N = full ? 180 : 96;
      ctx.lineWidth = full ? 2 : 1.5;
      for (let i = 0; i < N; i++) {
        const idx = Math.floor(Math.pow(i / N, 1.8) * engine.freq.length * 0.7);
        const v = engine.freq[idx] / 255;
        const ang = (i / N) * Math.PI * 2 - Math.PI / 2 + t * 0.1;
        const r0 = R, r1 = R + v * base * (full ? 0.22 : 0.18);
        ctx.strokeStyle = v > 0.6 ? '#fff' : `rgba(${ACCENT_RGB},${0.4 + v * 0.6})`;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
      // particelle sugli alti
      const P = Math.floor(high * (full ? 60 : 24));
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < P; i++) {
        const a = Math.random() * Math.PI * 2, d = R * (1.3 + Math.random() * 1.2);
        ctx.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2, 2);
      }
    }

    if (full) {
      const y = h - 128;
      const txt = `bass ${bass.toFixed(2)} · mid ${mid.toFixed(2)} · high ${high.toFixed(2)} · rms ${engine.rms.toFixed(2)} · bpm ${engine.bpm ? '~' + engine.bpm : '—'}`;
      label(ctx, txt, w / 2, y, { align: 'center' });
      if (engine.source === 'track') label(ctx, `▶ ${engine.trackName}`, 24, 34, { size: 11 });
      else label(ctx, '● MIC LIVE', 24, 34, { size: 11, color: '#ff5a5a' });
      ctx.font = mono(11);
    }
  },
};
