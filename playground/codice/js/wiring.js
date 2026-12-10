// Schemi di collegamento: breadboard da 400 punti vista dall'alto,
// Arduino Nano a sinistra (colonne 1–15), sensore a destra (colonne 18–30).
// I pin seguono il firmware: firmware/playbook/playbook.ino

const P = 22;
const X = (c) => 70 + (c - 1) * P;
const Y = (u) => 60 + u * P;
const ROW = { a: 4, b: 5, c: 6, d: 7, e: 8, f: 11, g: 12, h: 13, i: 14, j: 15, 'T+': 1, 'T-': 2, 'B+': 17, 'B-': 18, P: 21 }; // P = pin di un modulo fuori dalla breadboard
const RAIL = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24, 26, 27, 28, 29, 30];

const RED = '#e5383b', BLK = '#1c1c1e', YEL = '#f2b705', ORG = '#ff7a1a', VIO = '#8e5be8', GRN = '#22a95a', TEAL = '#11a3b8';
const COLOR_NAME = { [RED]: 'rosso', [BLK]: 'nero', [YEL]: 'giallo', [ORG]: 'arancione', [VIO]: 'viola', [GRN]: 'verde', [TEAL]: 'azzurro' };

// Nano con la USB verso sinistra: pin digitali in alto (riga c), analogici in basso (riga g).
const TOP = ['D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'GND', 'RST', 'RX0', 'TX1'];
const BOT = ['D13', '3V3', 'REF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RST', 'GND', 'VIN'];

const parse = (id) => { const m = id.match(/^([a-jP]|[TB][+-])(\d+)$/); return [m[1], +m[2]]; };
const pos = (id) => { const [r, c] = parse(id); return [X(c), Y(ROW[r])]; };
export const holeName = (id) => {
  const [r, c] = parse(id);
  if (r === 'P') return 'sul modulo';
  return r.length > 1 ? `linea ${r[1] === '+' ? '+' : '−'} · col ${c}` : `${r}${c}`;
};

export const BASE = [
  { id: 'v5', f: 'h12', t: 'B+12', c: RED, a: 'Nano 5V', b: 'Linea + in basso' },
  { id: 'gnd', f: 'h14', t: 'B-14', c: BLK, a: 'Nano GND', b: 'Linea − in basso' },
];

function board() {
  let s = `<rect x="${X(0)}" y="${Y(0)}" width="${31 * P}" height="${19 * P}" rx="7" fill="#ecebe5"/>`;
  s += `<rect x="${X(0.5)}" y="${Y(9.15)}" width="${30 * P}" height="${0.7 * P}" rx="2" fill="#d7d5cc"/>`;
  for (const [u, c] of [[0.45, RED], [2.55, '#2d6cdf'], [16.45, RED], [18.55, '#2d6cdf']]) {
    s += `<line x1="${X(1.5)}" x2="${X(30.5)}" y1="${Y(u)}" y2="${Y(u)}" stroke="${c}" stroke-width="1.6"/>`;
  }
  for (const [t, u, c] of [['+', 1, RED], ['−', 2, '#2d6cdf'], ['+', 17, RED], ['−', 18, '#2d6cdf']]) {
    s += `<text x="${X(0.75)}" y="${Y(u) + 5}" fill="${c}" font-size="15" font-weight="700" text-anchor="middle">${t}</text>`;
  }
  const hole = (x, y) => `<rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" rx="1.5" fill="#43423c"/>`;
  for (let c = 1; c <= 30; c++) for (const r of 'abcdefghij') s += hole(X(c), Y(ROW[r]));
  for (const c of RAIL) for (const u of [1, 2, 17, 18]) s += hole(X(c), Y(u));
  for (const c of [1, 5, 10, 15, 20, 25, 30]) {
    s += `<text x="${X(c)}" y="${Y(3) + 4}" class="wl">${c}</text><text x="${X(c)}" y="${Y(16) + 4}" class="wl">${c}</text>`;
  }
  for (const r of 'abcdefghij') s += `<text x="${X(30.62)}" y="${Y(ROW[r]) + 4}" class="wl">${r}</text>`;
  return s;
}

// used: fori del Nano da evidenziare, come "c11" (riga c, colonna 11)
function nano(used) {
  let s = `<rect x="${X(-1.7)}" y="${Y(7.45)}" width="${2.1 * P}" height="${3.1 * P}" rx="2" fill="#c7c9cc" stroke="#8d9096"/>`;
  s += `<rect x="${X(-0.5)}" y="${Y(5.45)}" width="${17 * P}" height="${7.1 * P}" rx="4" fill="#17509e" stroke="#0e3570"/>`;
  s += `<rect x="${X(7)}" y="${Y(7.7)}" width="${3 * P}" height="${2.6 * P}" rx="2" fill="#141416" transform="rotate(45 ${X(8.5)} ${Y(9)})"/>`;
  s += `<text x="${X(13.6)}" y="${Y(9.2)}" fill="#ffffffaa" font-size="12" font-weight="600" text-anchor="middle">NANO</text>`;
  for (let c = 1; c <= 15; c++) {
    for (const [r, u, l, dy] of [['c', 6, TOP[c - 1], 16], ['g', 12, BOT[c - 1], -9]]) {
      const on = used.includes(`${r}${c}`);
      s += `<rect x="${X(c) - 4}" y="${Y(u) - 4}" width="8" height="8" rx="1.5" fill="${on ? '#ffd75e' : '#c9a64a'}"/>`;
      s += `<text x="${X(c)}" y="${Y(u) + dy}" class="wp" fill="${on ? '#fff' : '#ffffff70'}" font-weight="${on ? 700 : 500}">${l}</text>`;
    }
  }
  return s;
}

const pinRow = (cols, u, labels, dy) => cols.map((c, i) =>
  `<rect x="${X(c) - 3.5}" y="${Y(u) - 3.5}" width="7" height="7" rx="1" fill="#b8962f"/><text x="${X(c)}" y="${Y(u) + dy}" class="wp" fill="#1c1c1e" font-weight="700">${labels[i]}</text>`).join('');

// Chiavi = id dei sensori in js/sensors/*.js
export const WIRING = {
  enc: {
    model: 'Encoder EC11 · 3 pin + 2',
    used: ['c7', 'c8', 'c12', 'g4', 'g14'],
    base: ['gnd'], // l'encoder nudo non usa i 5V
    draw: () => {
      const txt = (c, y, t) => `<text x="${X(c)}" y="${y}" font-size="11" font-weight="700" fill="#1c1c1e" stroke="#ecebe5" stroke-width="4" paint-order="stroke" text-anchor="middle">${t}</text>`;
      const pin = (c, u) => `<rect x="${X(c) - 3}" y="${Y(u) - 5}" width="6" height="10" rx="1" fill="#ffd75e" stroke="#1c1c1e"/>`;
      return `<rect x="${X(22) - 2.35 * P}" y="${Y(6.65)}" width="${4.7 * P}" height="${4.7 * P}" rx="4" fill="#b9bdc3" stroke="#7c8189"/>
        <circle cx="${X(22)}" cy="${Y(9)}" r="${1.5 * P}" fill="#2a2a2d" stroke="#111"/>
        <path d="M${X(22) - 15} ${Y(9) + 6}A16 16 0 1 1 ${X(22) + 15} ${Y(9) + 6}" fill="none" stroke="#fff" stroke-width="2.5"/><path d="M${X(22) + 9} ${Y(9) + 4}l6 8l6 -8z" fill="#fff"/>`
        + [21, 22, 23].map((c) => pin(c, 6)).join('') + pin(21, 12) + pin(23, 12)
        + txt(20, Y(6) + 4, 'A') + txt(22.5, Y(7) - 4, 'C') + txt(24, Y(6) + 4, 'B') + txt(25.3, Y(12) + 4, 'pulsante');
    },
    wires: [
      { id: 'e1', f: 'a21', t: 'a8', c: YEL, a: 'A (lato da 3)', b: 'D5', d: `M${X(21)} ${Y(4)}C${X(20)} ${Y(1.4)} ${X(9)} ${Y(1.4)} ${X(8)} ${Y(4)}` },
      { id: 'e2', f: 'a23', t: 'a7', c: ORG, a: 'B (lato da 3)', b: 'D6', d: `M${X(23)} ${Y(4)}C${X(22)} ${Y(-1)} ${X(8)} ${Y(-1)} ${X(7)} ${Y(4)}` },
      { id: 'e3', f: 'b22', t: 'b12', c: BLK, a: 'C (centrale, lato da 3)', b: 'Nano GND', d: `M${X(22)} ${Y(5)}C${X(20)} ${Y(4.3)} ${X(14)} ${Y(4.3)} ${X(12)} ${Y(5)}` },
      { id: 'e4', f: 'i21', t: 'i4', c: GRN, a: 'Pulsante, sinistro', b: 'A0' },
      { id: 'e5', f: 'j23', t: 'B-23', c: BLK, a: 'Pulsante, destro', b: 'Linea −' },
    ],
    cap: 'A ponte sulla scanalatura: lato da 3 pin in alto (c21, c22, c23), lato da 2 in basso (g21 e g23). Nessun filo ai 5V.',
    notes: [
      'Togli prima il potenziometro e i suoi fili: con l\'encoder la linea + resta vuota.',
      'Le due linguette metalliche ai lati non si collegano: se impediscono di inserirlo, piegale verso l\'esterno.',
      'Se girando a destra le scene vanno al contrario, attiva "Inverti".',
      'Hai un modulo KY-040 (5 pin con le scritte)? CLK → D5, DT → D6, SW → A0, + → 5V, GND → GND.',
    ],
  },
  dist: {
    model: 'HC-SR04',
    used: ['g12', 'g14', 'c11', 'c10'],
    // Cilindri verso il basso = verso chi sta al computer. Guardandolo di fronte l'ordine è VCC, Trig, Echo, GND.
    draw: () => {
      let s = '';
      for (const c of [21.4, 31.6]) {
        s += `<rect x="${X(c - 3.15)}" y="${Y(15.2)}" width="${6.3 * P}" height="${4.6 * P}" rx="6" fill="#cfd3d8" stroke="#8c9198" opacity=".95"/>
          <rect x="${X(c - 2.4)}" y="${Y(16)}" width="${4.8 * P}" height="${3.4 * P}" rx="4" fill="#9aa0a8"/>
          <text x="${X(c)}" y="${Y(17.7) + 4}" fill="#2a2a2d" font-size="13" font-weight="700" text-anchor="middle">${c < 25 ? 'T' : 'R'}</text>`;
      }
      s += `<rect x="${X(17.6)}" y="${Y(15) - 4}" width="${17.8 * P}" height="8" rx="2" fill="#17509e" stroke="#0e3570"/>`;
      s += `<text x="${X(35.4)}" y="${Y(14) + 6}" class="wl" style="text-anchor:end">sporge</text>`;
      s += `<text x="${X(26.5)}" y="${Y(20.8) + 4}" fill="#ededee" font-size="13" font-weight="600" text-anchor="middle">↓ verso di te ↓</text>`;
      return s + pinRow([25, 26, 27, 28], 15, ['VCC', 'TRG', 'ECH', 'GND'], -9);
    },
    wires: [
      { id: 'u1', f: 'h25', t: 'B+17', c: RED, a: 'VCC', b: 'Linea +', d: `M${X(25)} ${Y(13)}Q${X(17)} ${Y(13)} ${X(17)} ${Y(17)}` },
      { id: 'u2', f: 'h28', t: 'B-16', c: BLK, a: 'GND', b: 'Linea −', d: `M${X(28)} ${Y(13)}C${X(24)} ${Y(11.6)} ${X(16)} ${Y(12.2)} ${X(16)} ${Y(18)}` },
      { id: 'u3', f: 'f26', t: 'b11', c: ORG, a: 'Trig', b: 'D2', d: `M${X(26)} ${Y(11)}C${X(25)} ${Y(3.2)} ${X(17)} ${Y(3.6)} ${X(11)} ${Y(5)}` },
      { id: 'u4', f: 'f27', t: 'a10', c: VIO, a: 'Echo', b: 'D3', d: `M${X(27)} ${Y(11)}C${X(26)} ${Y(0)} ${X(16)} ${Y(1)} ${X(10)} ${Y(4)}` },
    ],
    cap: 'Vista dall\'alto, con te in basso: la scheda sta in verticale nella riga j, colonne 25–28, con i cilindri rivolti verso di te.',
    notes: [
      'Prima di dare corrente leggi le scritte sul sensore: VCC deve stare in colonna 25 e GND in colonna 28. Invertirli può bruciarlo.',
      'I cilindri coprono le linee + e − da colonna 18 in poi: per queste usa le colonne 16 e 17.',
      'Distanza misurabile 2–400 cm. In demo conviene usare 5–200 cm.',
    ],
  },
  // Encoder sulla breadboard come da solo, HC-SR04 fuori (sotto) con jumper maschio-femmina.
  combo: {
    model: 'Encoder EC11 + HC-SR04',
    used: ['c7', 'c8', 'c12', 'g4', 'g14', 'g12', 'c11', 'c10'],
    height: 690,
    draw: () => {
      let s = WIRING.enc.draw();
      s += `<rect x="${X(19.6)}" y="${Y(20.6)}" width="${10.8 * P}" height="${5.2 * P}" rx="4" fill="#17509e" stroke="#0e3570"/>`;
      for (const c of [21.9, 28.1]) {
        s += `<circle cx="${X(c)}" cy="${Y(23.6)}" r="${2 * P}" fill="#cfd3d8" stroke="#8c9198"/><circle cx="${X(c)}" cy="${Y(23.6)}" r="${1.35 * P}" fill="#9aa0a8"/>
          <text x="${X(c)}" y="${Y(23.6) + 5}" fill="#2a2a2d" font-size="13" font-weight="700" text-anchor="middle">${c < 25 ? 'T' : 'R'}</text>`;
      }
      s += pinRow([24, 25, 26, 27], 21, ['VCC', 'TRG', 'ECH', 'GND'], 16).replaceAll('fill="#1c1c1e"', 'fill="#fff"');
      return s + `<text x="${X(25)}" y="${Y(27.1)}" class="wl">HC-SR04 fuori dalla breadboard · jumper maschio-femmina · ↓ verso di te ↓</text>`;
    },
    wires: [], // quelli dell'encoder più quelli del sensore: vedi sotto WIRING
    cap: 'L\'encoder resta sulla breadboard come da solo. L\'HC-SR04 sta fuori, con jumper maschio-femmina: femmina sul sensore, maschio nella breadboard. Serve anche il filo rosso dei 5V alla linea +.',
    notes: [
      'Prima di dare corrente controlla le scritte sul sensore: VCC alla linea +, GND alla linea −. Invertirli può bruciarlo.',
      'Trig ed Echo passano sopra l\'encoder: lascia i fili un po\' lunghi, così la manopola resta libera.',
      'Il firmware è lo stesso di sempre: non serve ricaricarlo.',
    ],
  },
  pir: {
    model: 'HC-SR501 · jumper maschio-femmina',
    used: ['g12', 'g14', 'c9'],
    height: 725, // il modulo sta fuori dalla breadboard, sotto
    draw: () => `<rect x="${X(17.7)}" y="${Y(20.5)}" width="${12.6 * P}" height="${9.2 * P}" rx="4" fill="#1f7a45" stroke="#0f4f2b"/>
      <circle cx="${X(24)}" cy="${Y(25.6)}" r="${3.6 * P}" fill="#f4f4f2" stroke="#c9c9c4"/>
      <circle cx="${X(24)}" cy="${Y(25.6)}" r="${2.4 * P}" fill="none" stroke="#d9d9d4"/>
      <text x="${X(24)}" y="${Y(25.6) + 4}" class="wl" fill="#55554f">lente</text>`
      + ['VCC*', 'OUT', 'GND*'].map((t, i) => `<text x="${X(22 + i * 2)}" y="${Y(21) + 18}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">${t}</text>`).join(''),
    wires: [
      { id: 'r1', f: 'P22', t: 'B+22', c: RED, a: 'VCC *', b: 'Linea +' },
      { id: 'r2', f: 'P26', t: 'B-26', c: BLK, a: 'GND *', b: 'Linea −' },
      { id: 'r3', f: 'P24', t: 'a9', c: GRN, a: 'OUT (al centro)', b: 'D4', d: `M${X(24)} ${Y(21)}C${X(24)} ${Y(6)} ${X(20)} ${Y(1)} ${X(9)} ${Y(4)}` },
    ],
    cap: 'Il PIR sta fuori dalla breadboard, dal tuo lato: i componenti sotto la scheda non lo lasciano inserire. Femmina sul PIR, maschio nella breadboard.',
    notes: [
      '* VCC e GND possono essere scambiati tra un clone e l\'altro: sfila la lente, leggi le scritte e, se serve, scambia il filo rosso con quello nero.',
      'Appoggialo su una superficie non metallica, con la lente libera. I pin sotto non devono toccare niente.',
      'Trimmer del ritardo tutto in senso antiorario (minimo, circa 3 s) e jumper, se c\'è, su H.',
      'Dopo l\'accensione serve 30–60 s di assestamento. In questo tempo può segnalare movimenti falsi.',
    ],
  },
  imu: {
    model: 'MPU6050 · GY-521',
    used: ['g12', 'g14', 'g8', 'g9'],
    draw: () => `<rect x="${X(19.35)}" y="${Y(5.1)}" width="${8.3 * P}" height="${6.3 * P}" rx="3" fill="#17509e" stroke="#0e3570"/>
      <rect x="${X(22.3)}" y="${Y(6.6)}" width="${2.4 * P}" height="${2.4 * P}" rx="2" fill="#141416"/>
      <text x="${X(23.5)}" y="${Y(10.2)}" fill="#ffffffaa" font-size="11" font-weight="600" text-anchor="middle">GY-521</text>`
      + pinRow([20, 21, 22, 23, 24, 25, 26, 27], 11, ['VCC', 'GND', 'SCL', 'SDA', 'XDA', 'XCL', 'AD0', 'INT'], 14),
    wires: [
      { id: 'm1', f: 'h20', t: 'B+20', c: RED, a: 'VCC', b: 'Linea +' },
      { id: 'm2', f: 'h21', t: 'B-21', c: BLK, a: 'GND', b: 'Linea −' },
      { id: 'm3', f: 'i22', t: 'i9', c: YEL, a: 'SCL', b: 'A5' },
      { id: 'm4', f: 'j23', t: 'j8', c: TEAL, a: 'SDA', b: 'A4' },
    ],
    cap: 'Pin nella riga f, colonne 20–27. La scheda resta in piano verso la scanalatura centrale.',
    notes: [
      'XDA, XCL, AD0 e INT restano scollegati.',
      'Se il connettore arriva sciolto, saldalo dritto con i pin verso il basso.',
      'Tieni ferma la breadboard per 1 s all\'accensione: il firmware calibra il giroscopio.',
    ],
  },
};

WIRING.combo.wires = [
  ...WIRING.enc.wires,
  { id: 'u1', f: 'P24', t: 'B+24', c: RED, a: 'HC-SR04 VCC', b: 'Linea +' },
  { id: 'u2', f: 'P27', t: 'B-27', c: BLK, a: 'HC-SR04 GND', b: 'Linea −' },
  { id: 'u3', f: 'P25', t: 'b11', c: TEAL, a: 'HC-SR04 Trig', b: 'D2', d: `M${X(25)} ${Y(21)}C${X(30)} ${Y(14)} ${X(30)} ${Y(5)} ${X(26)} ${Y(3.4)}S${X(15)} ${Y(3)} ${X(11)} ${Y(5)}` },
  { id: 'u4', f: 'P26', t: 'a10', c: VIO, a: 'HC-SR04 Echo', b: 'D3', d: `M${X(26)} ${Y(21)}C${X(31.2)} ${Y(14)} ${X(31.2)} ${Y(4)} ${X(27)} ${Y(2.2)}S${X(16)} ${Y(0.8)} ${X(10)} ${Y(4)}` },
];

function wirePath(w) {
  const [x1, y1] = pos(w.f), [x2, y2] = pos(w.t);
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
  let nx = -dy / L, ny = dx / L;
  if (ny > 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }
  const k = Math.min(46, L * 0.2);
  const d = w.d ?? `M${x1} ${y1}Q${(x1 + x2) / 2 + nx * k} ${(y1 + y2) / 2 + ny * k} ${x2} ${y2}`;
  const ends = [[x1, y1], [x2, y2]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.6" fill="${w.c}" stroke="#000" stroke-opacity=".5"/>`).join('');
  return `<g class="w" data-w="${w.id}"><path d="${d}" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="7.5" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${w.c}" stroke-width="4.6" stroke-linecap="round"/>${ends}</g>`;
}

const baseWires = (id) => BASE.filter((w) => !WIRING[id].base || WIRING[id].base.includes(w.id));
export const allWires = (id) => [...baseWires(id), ...WIRING[id].wires];

export function wiringSVG(id) {
  const s = WIRING[id];
  const wires = allWires(id);
  return `<svg class="wiring" viewBox="0 0 860 ${s.height ?? 530}" role="img" aria-label="Breadboard vista dall'alto: Arduino Nano a sinistra e ${s.model} a destra, ${wires.length} fili">${board()}${nano(s.used)}${s.draw()}${wires.map(wirePath).join('')}</svg>`;
}

export function wireTable(id) {
  const row = (w, base) => `<tr data-w="${w.id}"${base ? ' class="base"' : ''}>
    <td>${w.a}<div class="hole">${holeName(w.f)}</div></td>
    <td>${w.b}<div class="hole">${holeName(w.t)}</div></td>
    <td><span class="sw" style="background:${w.c}"></span>${COLOR_NAME[w.c]}</td></tr>`;
  return `<table class="wires"><thead><tr><th>Da</th><th>A</th><th>Filo</th></tr></thead><tbody>
    ${baseWires(id).map((w) => row(w, true)).join('')}${WIRING[id].wires.map((w) => row(w)).join('')}</tbody></table>`;
}

// Passando su una riga della tabella si evidenzia il filo in tutti gli schemi dentro root.
export function bindHighlight(root) {
  root.querySelectorAll('tr[data-w]').forEach((tr) => {
    tr.addEventListener('mouseenter', () => root.querySelectorAll('svg.wiring').forEach((svg) => {
      svg.classList.add('focus');
      svg.querySelector(`[data-w="${tr.dataset.w}"]`)?.classList.add('on');
    }));
    tr.addEventListener('mouseleave', () => root.querySelectorAll('svg.wiring').forEach((svg) => {
      svg.classList.remove('focus');
      svg.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
    }));
  });
}

// Pagina "Collegamenti": preparazione comune, mappa pin, combinazioni.
export function wiringGuideHTML(sensors) {
  const serial = sensors.filter((s) => WIRING[s.id]);
  return `<div class="guide">
    <h2>Preparazione della breadboard</h2>
    <p class="lead">Una breadboard da 400 punti per gruppo: Arduino Nano a sinistra, sensore a destra. L'alimentazione arriva sempre dalle linee + e − in basso.</p>
    <div class="steps">
      <div class="step"><b>1 · Nano</b><p>USB verso sinistra, pin nelle righe <span class="mono">c</span> e <span class="mono">g</span>, colonne 1–15. Restano liberi i fori <span class="mono">a–b</span> sopra e <span class="mono">h–j</span> sotto.</p></div>
      <div class="step"><b>2 · Alimentazione</b><p><span class="mono">5V</span> (colonna 12, in basso) → linea +. <span class="mono">GND</span> (colonna 14, in basso) → linea −. Filo rosso e filo nero.</p></div>
      <div class="step"><b>3 · Sensore</b><p>Nella zona libera, colonne 18–30. Segui sempre le scritte stampate su Nano e moduli: alcuni cloni cambiano l'ordine dei pin.</p></div>
    </div>

    <h2>Schemi per sensore</h2>
    <div class="guide-grid">
      ${serial.map((s) => `<a class="guide-card" href="#${s.id}">
        <div class="thumb">${wiringSVG(s.id)}</div>
        <div class="gc-meta"><span>${s.name}</span><span class="mono dim">${WIRING[s.id].model}</span></div></a>`).join('')}
    </div>

    <div class="guide-cols">
      <div>
        <h2>Mappa pin del firmware</h2>
        <table class="wires"><thead><tr><th>Sensore</th><th>Pin modulo</th><th>Pin Nano</th></tr></thead><tbody>
          <tr><td>Encoder</td><td class="mono">A / B / pulsante</td><td class="mono">D5 / D6 / A0</td></tr>
          <tr><td>HC-SR04</td><td class="mono">Trig / Echo</td><td class="mono">D2 / D3</td></tr>
          <tr><td>HC-SR501</td><td class="mono">OUT</td><td class="mono">D4</td></tr>
          <tr><td>MPU6050</td><td class="mono">SDA / SCL</td><td class="mono">A4 / A5</td></tr>
          <tr><td>Tutti tranne l'encoder (solo GND)</td><td class="mono">VCC / GND</td><td class="mono">linea + / linea −</td></tr>
        </tbody></table>
      </div>
      <div>
        <h2>Più sensori insieme</h2>
        <ul class="tips">
          <li>Encoder più un altro sensore: l'encoder resta sulla breadboard, l'altro va fuori, con jumper maschio-femmina. Aggiungi anche il filo dei 5V alla linea +.</li>
          <li>Encoder e HC-SR04 insieme hanno uno schema completo: <a href="#combo">Encoder + Distanza</a>.</li>
          <li>HC-SR04 e MPU6050 insieme: l'HC-SR04 sulla breadboard, l'MPU6050 fuori, con jumper maschio-femmina.</li>
          <li>PIR con qualsiasi altro sensore, o tutti e 4: PIR e HC-SR04 vanno fuori dalla breadboard, con jumper maschio-femmina negli stessi fori indicati negli schemi.</li>
          <li>Microfono, brano e camera usano il portatile: nessun cablaggio.</li>
        </ul>
      </div>
    </div>
  </div>`;
}
