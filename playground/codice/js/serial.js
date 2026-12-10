// Collegamento seriale via Web Serial API (Chrome / Edge) + simulatore.
// Entrambi emettono lo stesso evento 'data' con { values, line }.
// Protocollo: una riga per lettura, coppie chiave:valore separate da virgola.
//   enc:12,btn:0,clk:3,dist:34.2,pir:0,roll:1.2,pitch:-3.4,yaw:12.0

export function parseLine(line) {
  const out = {};
  for (const part of line.split(',')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const n = parseFloat(part.slice(i + 1));
    if (k && Number.isFinite(n)) out[k] = n;
  }
  return out;
}

export class SerialLink extends EventTarget {
  constructor() {
    super();
    this.port = null;
    this.reader = null;
    this.connected = false;
    if ('serial' in navigator) {
      navigator.serial.addEventListener('disconnect', (e) => {
        if (e.target === this.port) this.#closed('Scheda scollegata');
      });
    }
  }

  get supported() { return 'serial' in navigator; }

  async connect(baudRate = 115200) {
    if (!this.supported) throw new Error('Web Serial non è supportata da questo browser: apri la pagina in Chrome o Edge.');
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate });
    this.port = port;
    this.connected = true;
    this.#status();
    this.#readLoop();
  }

  async #readLoop() {
    const decoder = new TextDecoderStream();
    this.pipe = this.port.readable.pipeTo(decoder.writable).catch(() => {});
    this.reader = decoder.readable.getReader();
    let buf = '';
    try {
      while (true) {
        const { value, done } = await this.reader.read();
        if (done) break;
        buf += value;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (line) this.#emit(line);
        }
        if (buf.length > 4096) buf = '';
      }
    } catch (_) {
      // porta chiusa o errore di lettura
    } finally {
      try { this.reader.releaseLock(); } catch (_) {}
    }
  }

  #emit(line) {
    const values = parseLine(line);
    this.dispatchEvent(new CustomEvent('data', { detail: { values, line } }));
  }

  async disconnect() {
    try { await this.reader?.cancel(); } catch (_) {}
    try { await this.pipe; } catch (_) {}
    try { await this.port?.close(); } catch (_) {}
    this.#closed();
  }

  #closed(reason) {
    this.port = null;
    this.reader = null;
    this.connected = false;
    this.#status(reason);
  }

  #status(reason) {
    this.dispatchEvent(new CustomEvent('status', { detail: { connected: this.connected, reason } }));
  }
}

// Genera dati finti con lo stesso formato del firmware, per provare senza hardware.
export class SimLink extends EventTarget {
  constructor() {
    super();
    this.timer = null;
    this.t = 0;
    this.dist = 80;
    this.pir = 0;
    this.pirUntil = 0;
  }
  get running() { return this.timer !== null; }

  start() {
    if (this.timer) return;
    const t0 = performance.now();
    this.timer = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      const enc = Math.round(6 * Math.sin(t * 0.25) + t * 0.4); // avanti e indietro, scorrendo piano
      const clk = Math.floor(t / 7), btn = clk > 0 && t % 7 < 0.2 ? 1 : 0;
      this.dist += (Math.sin(t * 0.5) * 70 + 85 - this.dist) * 0.05 + (Math.random() - 0.5) * 3;
      const dist = Math.random() < 0.01 ? -1 : Math.max(3, this.dist);
      if (t > this.pirUntil && Math.random() < 0.004) this.pirUntil = t + 2 + Math.random() * 2;
      const pir = t < this.pirUntil ? 1 : 0;
      const roll = 35 * Math.sin(t * 0.7);
      const pitch = 25 * Math.sin(t * 0.45 + 1);
      const yaw = (t * 20) % 360 - 180;
      const line = `enc:${enc},btn:${btn},clk:${clk},dist:${dist.toFixed(1)},pir:${pir},roll:${roll.toFixed(1)},pitch:${pitch.toFixed(1)},yaw:${yaw.toFixed(1)}`;
      this.dispatchEvent(new CustomEvent('data', { detail: { values: parseLine(line), line } }));
    }, 33);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }
}
