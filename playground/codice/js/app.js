import { SerialLink, SimLink } from './serial.js';
import enc from './sensors/encoder.js';
import dist from './sensors/dist.js';
import combo, { resetCount } from './sensors/combo.js';
import imu from './sensors/imu.js';
import pir from './sensors/pir.js';
import audio, { startMic, loadTrack, togglePlay } from './sensors/audio.js';
import camera, { startCamera, stopCamera } from './sensors/camera.js';
import { background, centerMessage } from './sensors/common.js';
import { WIRING, wiringSVG, wireTable, bindHighlight, wiringGuideHTML } from './wiring.js';

const SENSORS = [enc, dist, combo, imu, pir, audio, camera];
const byId = Object.fromEntries(SENSORS.map((s) => [s.id, s]));
const HIST = 300;
const $ = (sel, el = document) => el.querySelector(sel);

// ---------------------------------------------------------------- stato canali
const saved = JSON.parse(localStorage.getItem('playbook.cfg') || '{}');
const channels = {};
for (const s of SENSORS) {
  channels[s.id] = {
    raw: null, smooth: null, norm: 0, view: 0,
    hist: new Float32Array(HIST), hi: 0,
    lastSeen: 0, extra: {},
    cfg: { ...(s.defaults || {}), ...(saved[s.id] || {}) },
  };
}
const saveCfg = () => {
  const out = {};
  for (const s of SENSORS) out[s.id] = channels[s.id].cfg;
  localStorage.setItem('playbook.cfg', JSON.stringify(out));
};

function defaultIngest(s, values, ch, now) {
  const v = values[s.keys[0]];
  if (v === undefined) return false;
  ch.lastSeen = now;
  if (s.accept && !s.accept(v)) return true;
  ch.extra.lastValid = now;
  ch.raw = v;
  const k = 1 - Math.min(0.97, ch.cfg.smooth ?? 0);
  ch.smooth = ch.smooth == null ? v : ch.smooth + (v - ch.smooth) * k;
  updateNorm(ch);
  return true;
}
function updateNorm(ch) {
  if (ch.smooth == null) return;
  const { min, max, invert } = ch.cfg;
  let n = (ch.smooth - min) / ((max - min) || 1);
  n = Math.min(1, Math.max(0, n));
  ch.norm = invert ? 1 - n : n;
}

const isLive = (s) => {
  const ch = channels[s.id];
  if (s.live) return s.live(ch);
  if (s.present) return !!s.present(ch);
  return ch.lastSeen > 0 && performance.now() - ch.lastSeen < 1500;
};

// ---------------------------------------------------------------- sorgenti dati
const serial = new SerialLink();
const sim = new SimLink();
const monitor = [];
let lineCount = 0, rate = 0;

function onData(e) {
  const { values, line } = e.detail;
  const now = performance.now();
  lineCount++;
  monitor.push(line);
  if (monitor.length > 9) monitor.shift();
  for (const s of SENSORS) {
    if (s.group !== 'serial') continue;
    const ch = channels[s.id];
    (s.ingest ? s.ingest(values, ch, now) : defaultIngest(s, values, ch, now));
  }
}
serial.addEventListener('data', onData);
sim.addEventListener('data', onData);
serial.addEventListener('status', (e) => {
  if (!e.detail.connected && e.detail.reason) toast(e.detail.reason);
  renderConn();
});
setInterval(() => { rate = lineCount; lineCount = 0; renderConn(); }, 1000);

// c'è una sorgente per i sensori del microcontrollore?
const linked = () => serial.connected || sim.running;

function renderConn() {
  if (!linked()) closeScene?.(); // scheda scollegata: si torna al Playbook
  const dot = $('#conn-dot');
  dot.className = 'dot' + (serial.connected ? ' on' : sim.running ? ' sim' : '');
  $('#conn-label').textContent = serial.connected ? 'Scheda connessa' : sim.running ? 'Simulazione' : 'Non connesso';
  $('#conn-rate').textContent = serial.connected || sim.running ? `${rate} Hz` : '— Hz';
  $('#btn-connect').textContent = serial.connected ? 'Disconnetti' : 'Connetti scheda';
  $('#sim').checked = sim.running;
  $('#last-line').textContent = monitor.at(-1) ?? 'in attesa di dati…';
  for (const s of SENSORS) {
    const cls = 'dot live' + (isLive(s) ? (s.group === 'browser' ? ' accent' : ' on') : '');
    document.querySelectorAll(`[data-live="${s.id}"]`).forEach((d) => { d.className = cls; });
  }
}

$('#btn-connect').addEventListener('click', async () => {
  if (serial.connected) { await serial.disconnect(); return; }
  try {
    sim.stop();
    await serial.connect(Number($('#baud').value));
    toast('Scheda connessa. I sensori collegati si accendono nella sidebar.');
  } catch (err) {
    if (err?.name !== 'NotFoundError') toast(err.message || String(err));
  }
  renderConn();
});
$('#sim').addEventListener('change', (e) => {
  if (e.target.checked) {
    if (serial.connected) { e.target.checked = false; toast('Disconnetti la scheda per usare la simulazione.'); return; }
    sim.start();
  } else sim.stop();
  renderConn();
});

// ---------------------------------------------------------------- routing
const navSerial = $('#nav-serial'), navBrowser = $('#nav-browser');
for (const s of SENSORS) {
  const a = document.createElement('a');
  a.className = 'nav-item';
  a.dataset.route = s.id;
  a.innerHTML = `<span class="ico">${s.icon}</span>${s.name}<span class="dot live" data-live="${s.id}"></span>`;
  (s.group === 'serial' ? navSerial : navBrowser).appendChild(a);
}
document.querySelectorAll('.nav-item').forEach((a) => a.addEventListener('click', () => { location.hash = a.dataset.route; }));
window.addEventListener('hashchange', route);

let surfaces = []; // canvas da disegnare: { canvas, sensor, mode }
let panelTick = null;

function route() {
  const id = location.hash.slice(1) || 'overview';
  document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.route === id));
  surfaces = [];
  panelTick = null;
  const view = $('#view');
  view.innerHTML = '';
  $('#btn-schema').hidden = !(byId[id] && WIRING[id]);
  $('#btn-schema').classList.remove('on');
  if (byId[id]) renderDetail(view, byId[id]);
  else if (id === 'wiring') renderWiring(view);
  else renderOverview(view);
}

// ---------------------------------------------------------------- collegamenti
function renderWiring(view) {
  $('#page-title').textContent = 'Collegamenti';
  document.body.classList.remove('has-panel');
  const page = document.createElement('div');
  page.className = 'page';
  page.innerHTML = wiringGuideHTML(SENSORS);
  view.appendChild(page);
}

// Mostra o nasconde lo schema grande sopra la scena del sensore.
function toggleSchema(force) {
  const stage = $('.detail .stage');
  const id = location.hash.slice(1);
  if (!stage || !WIRING[id]) return;
  let el = $('.schema', stage);
  const show = force ?? !el;
  if (!show) { el?.remove(); $('#btn-schema').classList.remove('on'); return; }
  if (el) return;
  const w = WIRING[id];
  el = document.createElement('div');
  el.className = 'schema';
  el.innerHTML = `
    <div class="schema-head"><div><b>Schema di collegamento</b><span class="mono dim">${w.model} · Arduino Nano · breadboard 400 punti</span></div>
      <button class="btn sm" data-a="close">Torna alla scena</button></div>
    <div class="schema-fig">${wiringSVG(id)}</div>
    <p class="schema-cap">${w.cap}</p>
    <ul class="tips">${w.notes.map((n) => `<li>${n}</li>`).join('')}</ul>`;
  $('[data-a="close"]', el).addEventListener('click', () => toggleSchema(false));
  stage.appendChild(el);
  $('#btn-schema').classList.add('on'); // l'evidenziazione dei fili è già legata alla tabella del pannello
}
$('#btn-schema').addEventListener('click', () => toggleSchema());

// ---------------------------------------------------------------- overview
function renderOverview(view) {
  $('#page-title').textContent = 'Overview';
  document.body.classList.remove('has-panel');
  const grid = document.createElement('div');
  grid.className = 'grid';
  for (const s of SENSORS) {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `<canvas></canvas><span class="tag">${s.tag}</span>
      <div class="meta"><span class="dot live" data-live="${s.id}"></span><span class="name">${s.name}</span><span class="val"></span></div>`;
    card.addEventListener('click', () => { location.hash = s.id; });
    grid.appendChild(card);
    surfaces.push({ canvas: $('canvas', card), sensor: s, mode: 'card', val: $('.val', card) });
  }
  view.appendChild(grid);
}

// ---------------------------------------------------------------- dettaglio
function renderDetail(view, s) {
  $('#page-title').textContent = s.name;
  document.body.classList.add('has-panel');
  const ch = channels[s.id];
  const wrap = document.createElement('div');
  wrap.className = 'detail';
  wrap.innerHTML = `
    <div class="stage"><canvas></canvas></div>
    <aside class="panel">
      <h2><span class="dot live" data-live="${s.id}"></span>${s.name}</h2>
      <div class="src">${s.tag}</div>
      <p class="desc">${s.desc}</p>
      <div class="section" data-sec="source" hidden></div>
      ${SCENES3D[s.id] ? `<div class="section"><div class="section-title">Scena immersiva</div><button class="btn primary" data-a="scene3d" style="width:100%">${SCENES3D[s.id][0]}</button></div>` : ''}
      <div class="section">
        <div class="section-title">Valori live</div>
        <div class="readouts"></div>
        ${s.group === 'serial' ? '<canvas class="spark"></canvas>' : ''}
      </div>
      <div class="section" data-sec="calib" hidden></div>
      <div class="section">
        <div class="section-title">Collegamento ${WIRING[s.id] ? '<button class="btn sm" data-a="schema">Schema grande</button>' : ''}</div>
        ${WIRING[s.id]
          ? `<button class="wire-thumb" data-a="schema" title="Apri lo schema grande (S)">${wiringSVG(s.id)}</button>${wireTable(s.id)}`
          : `<table class="pins">${s.pins.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`}
        <div class="note">${s.notes}</div>
      </div>
      ${s.group === 'serial' ? '<div class="section"><div class="section-title">Monitor seriale</div><div class="monitor"></div></div>' : ''}
    </aside>`;
  view.appendChild(wrap);
  surfaces.push({ canvas: $('.stage canvas', wrap), sensor: s, mode: 'full' });

  const panel = $('.panel', wrap);
  panel.querySelectorAll('[data-a="schema"]').forEach((b) => b.addEventListener('click', () => toggleSchema()));
  bindHighlight(wrap);
  $('[data-a="scene3d"]', panel)?.addEventListener('click', (e) => { e.currentTarget.blur(); openScene(s.id); });
  if (s.calib) buildCalib($('[data-sec="calib"]', panel), s, ch);
  if (s.id === 'enc') buildEncTools($('[data-sec="calib"]', panel), ch);
  if (s.id === 'combo') buildComboTools($('[data-sec="calib"]', panel), s, ch);
  if (s.id === 'imu') buildImuTools($('[data-sec="calib"]', panel), s, ch);
  if (s.id === 'audio') buildAudioSource($('[data-sec="source"]', panel));
  if (s.id === 'camera') buildCameraSource($('[data-sec="source"]', panel));

  const readEl = $('.readouts', panel);
  const spark = $('.spark', panel);
  const mon = $('.monitor', panel);
  let last = 0;
  panelTick = (now) => {
    if (now - last < 66) return;
    last = now;
    const rows = s.readouts ? s.readouts(ch) : [
      ['Raw', ch.raw == null ? '—' : `${(+ch.raw).toFixed(s.unit === 'cm' ? 1 : 0)}${s.unit ? ' ' + s.unit : ''}`],
      ['Norm', ch.raw == null ? '—' : ch.norm.toFixed(3)],
    ];
    readEl.innerHTML = rows.map(([k, v, wide]) => `<div class="readout${wide ? ' wide' : ''}"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');
    if (spark) drawSpark(spark, ch);
    if (mon) mon.textContent = monitor.length ? monitor.join('\n') : 'nessun dato: connetti la scheda o attiva la simulazione';
  };
}

function buildCalib(sec, s, ch) {
  sec.hidden = false;
  const c = ch.cfg;
  sec.innerHTML = `
    <div class="section-title">Calibrazione <button class="btn sm" data-a="reset">Reset</button></div>
    <div class="row"><label>Min</label><input type="number" data-k="min" value="${c.min}"><button class="btn sm" data-a="min">← attuale</button></div>
    <div class="row"><label>Max</label><input type="number" data-k="max" value="${c.max}"><button class="btn sm" data-a="max">← attuale</button></div>
    <div class="row"><label>Smoothing</label><input type="range" min="0" max="0.95" step="0.05" data-k="smooth" value="${c.smooth}"><span class="mono dim" data-o="smooth">${c.smooth}</span></div>
    <div class="row"><label>Inverti</label><input type="checkbox" data-k="invert" ${c.invert ? 'checked' : ''}></div>
    <div class="note">Porta il sensore all'estremo e premi "← attuale" per fissare minimo e massimo.</div>`;
  const sync = () => {
    sec.querySelector('[data-k="min"]').value = c.min;
    sec.querySelector('[data-k="max"]').value = c.max;
    sec.querySelector('[data-k="smooth"]').value = c.smooth;
    sec.querySelector('[data-o="smooth"]').textContent = c.smooth;
    sec.querySelector('[data-k="invert"]').checked = !!c.invert;
    updateNorm(ch); saveCfg();
  };
  sec.addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    c[k] = e.target.type === 'checkbox' ? e.target.checked : parseFloat(e.target.value);
    sec.querySelector('[data-o="smooth"]').textContent = c.smooth;
    updateNorm(ch); saveCfg();
  });
  sec.addEventListener('click', (e) => {
    const a = e.target.dataset.a;
    if (!a) return;
    if (a === 'reset') Object.assign(c, s.defaults);
    else if (ch.smooth != null) c[a] = Math.round(ch.smooth * 10) / 10;
    sync();
  });
}

// Ogni sensore si apre sulla vista 2D che spiega come funziona; la scena 3D si apre a tutto schermo dal pannello.
const SCENES3D = {
  enc: ['◍ Mondi 3D', () => import('./scenes/worlds.js')],
  dist: ['✺ Esplosione di luce', () => import('./scenes/prism.js')],
  pir: ['≈ Il branco', () => import('./scenes/shoal.js')],
};
let closeScene = null;
async function openScene(id) {
  if (closeScene) return;
  if (!linked()) { toast('Collega la scheda o attiva la simulazione per aprire la scena.'); return; }
  const el = document.createElement('div');
  el.className = 'scene3d shell';
  el.innerHTML = `<div class="scene-top"><button class="btn" data-a="close">← Playbook</button><span></span><button class="btn" data-a="full">⛶ Fullscreen</button></div>`;
  document.body.appendChild(el);
  const ac = new AbortController(), opt = { signal: ac.signal };
  const flat = surfaces.find((x) => x.mode === 'full');
  if (flat) flat.covered = true; // inutile disegnare il 2D sotto la scena
  let mod = null, hideT;
  const close = closeScene = () => {
    if (closeScene !== close) return;
    closeScene = null;
    ac.abort();
    clearTimeout(hideT);
    mod?.close();
    if (flat) flat.covered = false;
    if (document.fullscreenElement === el) document.exitFullscreen();
    el.remove();
  };
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.().catch(() => {}));
  const wake = () => { el.classList.remove('idle'); clearTimeout(hideT); hideT = setTimeout(() => el.classList.add('idle'), 3000); };
  $('[data-a="close"]', el).addEventListener('click', close);
  $('[data-a="full"]', el).addEventListener('click', (e) => { e.currentTarget.blur(); full(); });
  el.addEventListener('pointermove', wake);
  wake();
  window.addEventListener('hashchange', close, opt);
  window.addEventListener('keydown', (e) => { // frecce e spazio passano: sono l'encoder simulato
    const k = e.key.toLowerCase();
    if (k === 'escape') close(); else if (k === 'f') full(); else if (k !== 's') return;
    e.stopPropagation();
  }, { ...opt, capture: true });
  let ok = false;
  try {
    const m = await SCENES3D[id][1]();
    if (closeScene !== close) return;
    mod = m;
    ok = await m.start(el, channels[id], saveCfg, byId[id]);
  } catch (err) { console.error(err); }
  if (!ok && closeScene === close) {
    close();
    toast('Scena 3D non disponibile: controlla la connessione a internet.');
  }
}

function buildEncTools(sec, ch) {
  sec.hidden = false;
  sec.innerHTML = `
    <div class="section-title">Rotazione</div>
    <div class="row"><label>Inverti</label><input type="checkbox" ${ch.cfg.invert ? 'checked' : ''}></div>
    <div class="note">Attivalo se girando a destra i mondi scorrono al contrario.</div>`;
  sec.querySelector('input').addEventListener('change', (e) => { ch.cfg.invert = e.target.checked; e.target.blur(); saveCfg(); });
}

function buildComboTools(sec, s, ch) {
  sec.hidden = false;
  sec.innerHTML = `
    <div class="section-title">Presenza</div>
    <div class="row"><label>Soglia</label><input type="range" min="30" max="250" step="5" data-k="thr" value="${ch.cfg.thr}"><span class="mono dim" data-o="thr">${ch.cfg.thr} cm</span></div>
    <div class="row"><label>No eco = presente</label><input type="checkbox" data-k="noEcho" ${ch.cfg.noEcho ? 'checked' : ''}></div>
    <div class="row"><button class="btn" data-a="zero">Azzera passaggi</button></div>
    <div class="note">Si esce dalla presenza oltre soglia + 15 cm, dopo 1 s. "No eco = presente": in una stanza l'eco manca quando l'onda finisce sui vestiti. L'encoder non cambia la soglia: mostra solo scatti, verso e clic.</div>`;
  const range = $('[data-k="thr"]', sec), out = $('[data-o="thr"]', sec);
  range.addEventListener('input', () => { ch.cfg.thr = +range.value; out.textContent = `${ch.cfg.thr} cm`; saveCfg(); });
  $('[data-k="noEcho"]', sec).addEventListener('change', (e) => { ch.cfg.noEcho = e.target.checked; e.target.blur(); saveCfg(); });
  $('[data-a="zero"]', sec).addEventListener('click', (e) => { e.currentTarget.blur(); resetCount(ch); });
}

function buildImuTools(sec, s, ch) {
  sec.hidden = false;
  sec.innerHTML = `
    <div class="section-title">Scene immersive</div>
    <div class="row"><button class="btn primary" data-a="scene" style="width:100%">✿ Campo di fiori</button></div>
    <div class="row"><button class="btn primary" data-a="city" style="width:100%">✈ Volo in città</button></div>
    <div class="section-title" style="margin-top:14px">Orientamento</div>
    <div class="row"><button class="btn" data-a="zero">Azzera posizione</button></div>
    <div class="row"><label>Smoothing</label><input type="range" min="0" max="0.95" step="0.05" data-k="smooth" value="${ch.cfg.smooth}"></div>
    <div class="note">Metti la breadboard come nello schema (pin dell'IMU verso di te) e premi "Azzera": la freccia punta in avanti.</div>
    <div class="row" style="margin-top:10px"><label>Assi sensore</label><div class="seg">${[0, 90, 180, 270].map((d) => `<button data-m="${d}" class="${(ch.cfg.mount ?? 0) === d ? 'on' : ''}">${d}°</button>`).join('')}</div></div>
    <div class="note">Se inclini in avanti e l'oggetto si piega di lato o al contrario, prova un altro valore.</div>`;
  sec.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
    ch.cfg.mount = +b.dataset.m;
    sec.querySelectorAll('[data-m]').forEach((o) => o.classList.toggle('on', o === b));
    saveCfg();
  }));
  sec.querySelector('[data-a="zero"]').addEventListener('click', () => s.zero(ch));
  sec.querySelectorAll('input[data-k]').forEach((i) => i.addEventListener('input', () => { ch.cfg[i.dataset.k] = parseFloat(i.value); saveCfg(); }));
  sec.querySelector('[data-a="scene"]').addEventListener('click', async (e) => {
    e.currentTarget.blur();
    (await import('./scenes/flowers.js')).openFlowers(ch, s);
  });
  sec.querySelector('[data-a="city"]').addEventListener('click', async (e) => {
    e.currentTarget.blur();
    (await import('./scenes/city.js')).openCity(ch, s, saveCfg);
  });
}

function buildAudioSource(sec) {
  const eng = audio.engine;
  sec.hidden = false;
  const render = () => {
    sec.innerHTML = `
      <div class="section-title">Sorgente</div>
      <div class="seg" style="margin-bottom:10px">
        <button data-a="mic" class="${eng.source === 'mic' ? 'on' : ''}">● Microfono</button>
        <button data-a="file" class="${eng.source === 'track' ? 'on' : ''}">♫ Brano</button>
      </div>
      <div class="drop">Trascina qui un mp3 / wav<br><span class="mono">${eng.source === 'track' ? eng.trackName : 'oppure clicca per sceglierlo'}</span></div>
      ${eng.source === 'track' ? '<div class="row" style="margin-top:10px"><button class="btn" data-a="play">⏯ Play / Pausa</button></div>' : ''}
      <div class="section-title" style="margin-top:14px">Preset visivo</div>
      <div class="seg">
        ${[['radial', 'Radiale'], ['wave', 'Waveform'], ['bars', 'Spettro']].map(([k, n]) => `<button data-p="${k}" class="${eng.preset === k ? 'on' : ''}">${n}</button>`).join('')}
      </div>
      <input type="file" accept="audio/*" hidden>`;
  };
  render();
  const pick = () => $('input[type=file]', sec).click();
  const useFile = async (f) => {
    if (!f) return;
    try { await loadTrack(f); } catch (err) { toast('Impossibile riprodurre il file: ' + err.message); }
    render();
  };
  sec.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-a],[data-p],.drop');
    if (!t) return;
    if (t.dataset.p) { eng.preset = t.dataset.p; render(); return; }
    if (t.dataset.a === 'mic') {
      try { await startMic(); } catch (_) { toast(eng.error); }
      render();
    } else if (t.dataset.a === 'file' || t.classList.contains('drop')) pick();
    else if (t.dataset.a === 'play') togglePlay();
  });
  sec.addEventListener('change', (e) => useFile(e.target.files?.[0]));
  sec.addEventListener('dragover', (e) => { e.preventDefault(); $('.drop', sec)?.classList.add('over'); });
  sec.addEventListener('dragleave', () => $('.drop', sec)?.classList.remove('over'));
  sec.addEventListener('drop', (e) => { e.preventDefault(); useFile(e.dataTransfer.files?.[0]); });
}

function buildCameraSource(sec) {
  const eng = camera.engine;
  sec.hidden = false;
  const render = () => {
    const on = eng.state === 'on' || eng.state === 'loading';
    sec.innerHTML = `
      <div class="section-title">Webcam</div>
      <div class="row"><button class="btn ${on ? '' : 'primary'}" data-a="cam">${on ? 'Ferma camera' : 'Avvia camera'}</button></div>
      ${eng.state === 'error' ? `<div class="note" style="color:var(--warn)">${eng.error}</div>` : ''}`;
  };
  render();
  sec.addEventListener('click', async (e) => {
    if (!e.target.dataset.a) return;
    if (eng.state === 'on' || eng.state === 'loading') stopCamera();
    else { const p = startCamera(); render(); await p; }
    render();
  });
}

function drawSpark(c, ch) {
  const dpr = devicePixelRatio || 1;
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
  ctx.strokeStyle = '#3a3dff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < HIST; i++) {
    const v = ch.hist[(ch.hi + i) % HIST];
    const x = (i / (HIST - 1)) * w, y = 4 + (1 - v) * (h - 8);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.stroke();
}

// ---------------------------------------------------------------- loop di rendering
const t0 = performance.now();
let lastCards = 0;
function loop(now) {
  const t = (now - t0) / 1000;
  for (const s of SENSORS) {
    const ch = channels[s.id];
    if (s.frame) s.frame(ch);
    ch.view += (ch.norm - ch.view) * 0.18;
    ch.hist[ch.hi] = ch.norm;
    ch.hi = (ch.hi + 1) % HIST;
  }
  const updateLabels = now - lastCards > 100;
  if (updateLabels) lastCards = now;
  for (const sf of surfaces) {
    if (sf.covered && linked()) continue;
    const c = sf.canvas;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) continue;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const off = sf.sensor.group === 'serial' && !linked();
    if (off) {
      background(ctx, w, h);
      centerMessage(ctx, w, h, 'Nessuna scheda', 'collega la scheda o attiva la simulazione');
    } else try { sf.sensor.draw(ctx, w, h, t, channels[sf.sensor.id], sf.mode); } catch (err) { console.error(err); }
    if (sf.val && updateLabels) sf.val.textContent = off ? '—' : sf.sensor.cardValue(channels[sf.sensor.id]);
  }
  if (panelTick) panelTick(now);
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- varie
let toastTimer;
function toast(msg) {
  let el = $('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 4000);
}

function toggleFull() {
  document.body.classList.toggle('full');
  if (document.body.classList.contains('full')) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen();
}
$('#btn-full').addEventListener('click', toggleFull);
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) document.body.classList.remove('full'); });
document.addEventListener('keydown', (e) => {
  if (e.target.matches?.('input, select, textarea')) return;
  const cur = byId[location.hash.slice(1)];
  if (cur?.key && !e.target.closest?.('button, a') && cur.key(e.key, channels[cur.id])) { e.preventDefault(); return; }
  if (e.key === 'f' || e.key === 'F') toggleFull();
  if (e.key === 'Escape') { document.body.classList.remove('full'); toggleSchema(false); }
  if (e.key === 's' || e.key === 'S') toggleSchema();
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= SENSORS.length) location.hash = SENSORS[n - 1].id;
  if (e.key === '0') location.hash = 'overview';
});

if (!serial.supported) {
  toast('Questo browser non supporta Web Serial: per la scheda usa Chrome o Edge. La simulazione funziona ovunque.');
}
route();
renderConn();
requestAnimationFrame(loop);
