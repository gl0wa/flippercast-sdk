// Activities are part of the receiver. A package selects one by its validated
// enum value. Nothing in package data is interpreted as code or HTML.
const Workshop = (() => {
  const activities = new Map();
  function register(id,factory) {
    if (activities.has(id)) throw Error('Repeated activity ' + id);
    activities.set(id,factory);
  }
  function text(g,value,x,y,size=24,color='#f7f9fb',weight=600,align='left',maxWidth) {
    g.font = weight+' '+size+'px system-ui, sans-serif';
    g.textAlign=align;
    g.textBaseline='middle';
    g.fillStyle=color;
    if (maxWidth === undefined) g.fillText(String(value),x,y);
    else g.fillText(String(value),x,y,maxWidth);
  }
  function rect(g,x,y,w,h,fill,radius=14) {
    g.fillStyle=fill;
    if (!radius || !g.roundRect) return g.fillRect(x,y,w,h);
    g.beginPath(); g.roundRect(x,y,w,h,radius); g.fill();
  }
  function dot(g,x,y,radius,fill) {
    g.fillStyle=fill;g.beginPath();g.arc(x,y,radius,0,Math.PI*2);g.fill();
  }
  function line(g,x1,y1,x2,y2,stroke,width=3) {
    g.strokeStyle=stroke;g.lineWidth=width;g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();
  }
  function mount(canvas,id) {
    const make=activities.get(id);
    if (!make) throw Error('This activity needs a newer receiver.');
    const app=make();
    const scale=canvas.clientWidth > 1300 ? 1.5 : 1;
    canvas.width=1120*scale;
    canvas.height=452*scale;
    const g=canvas.getContext('2d',{alpha:false});
    let frame=0, last=-Infinity, closed=false;
    const draw=now=>{
      if (closed) return;
      last=now;
      g.save();
      g.scale(scale,scale);
      g.fillStyle='#141e2b';
      g.fillRect(0,0,1120,452);
      app.draw(g,now);
      g.restore();
    };
    function tick(now) {
      if (closed || !canvas.isConnected) return;
      if (now-last >= 32) draw(now);
      frame=requestAnimationFrame(tick);
    }
    draw(performance.now());
    if (!app.static) frame=requestAnimationFrame(tick);
    return {
      input(key) {
        if (closed || !['left','right','up','down','ok'].includes(key)) return false;
        const now=performance.now();
        app.key(key,now); draw(now); return true;
      },
      close(){ closed=true;cancelAnimationFrame(frame); }
    };
  }
  return Object.freeze({register,text,rect,dot,line,mount,ids:()=>Array.from(activities.keys())});
})();

;
(() => {
  'use strict';

  const { text, rect, dot, line } = Workshop;
  const white = '#f7f9fb', muted = '#b6c7d9', panel = '#243347', ink = '#101b28';
  const orange = '#ffac63', mint = '#8bedcf', cyan = '#77d9ff', lilac = '#c9afff';
  const wrap = (n, length) => (n + length) % length;
  const step = k => k === 'up' ? 1 : k === 'down' ? -1 : 0;
  const move = (position, k, count) =>
    wrap(position + (k === 'right' ? 1 : k === 'left' ? -1 : 0), count);
  const hex = byte => '0x' + byte.toString(16).padStart(2, '0').toUpperCase();

  function center(g, label, x, y, size, color = white, width, weight = 700) {
    text(g, label, x, y, size, color, weight, 'center', width);
  }

  function controls(g, select, adjust, action) {
    line(g, 14, 397, 1106, 397, '#34485e', 2);
    center(g, '← →  ' + select, 174, 425, 22, muted, 310);
    center(g, '↑ ↓  ' + adjust, 536, 425, 22, white, 380);
    center(g, 'OK  ' + action, 918, 425, 22, orange, 360);
  }

  function field(g, x, y, width, title, value, active, accent) {
    rect(g, x, y, width, 86, active ? accent : panel, 14);
    center(g, title, x + width / 2, y + 23, 18, active ? ink : muted, width - 18);
    center(g, value, x + width / 2, y + 57, 30, active ? ink : white, width - 18);
  }

  function ohms(value) {
    const index = value >= 1e9 ? 3 : value >= 1e6 ? 2 : value >= 1e3 ? 1 : 0;
    return Number((value / 1000 ** index).toFixed(7)) + ' ' + ['', 'k', 'M', 'G'][index] + 'Ω';
  }

  Workshop.register('resistor', () => {
    const colors = [
      ['Black', '#18191c'], ['Brown', '#793d20'], ['Red', '#dc3036'],
      ['Orange', '#fb7917'], ['Yellow', '#ffdb26'], ['Green', '#109859'],
      ['Blue', '#175dde'], ['Violet', '#8e46cc'], ['Gray', '#82878d'],
      ['White', '#fffef6'], ['Gold', '#d6a52b'], ['Silver', '#c4ccd6']
    ];
    // Digit color numbers match their powers of ten. Gold and silver extend below zero.
    const multiplier = ['×0.01', '×0.1', '×1', '×10', '×100', '×1k', '×10k', '×100k', '×1M', '×10M', '×100M', '×1G'];
    const tolerances = [[10, 5], [11, 10], [8, 0.05], [7, 0.1], [6, 0.25], [5, 0.5], [1, 1], [2, 2]];
    const titles = ['First digit', 'Second digit', 'Multiplier', 'Tolerance'];
    const examples = [[4, 7, 2, 0], [2, 2, 1, 0], [3, 3, 1, 0], [1, 0, 2, 0], [1, 0, 3, 0], [1, 0, 4, 0], [1, 0, 5, 0]];
    let example = 0, cursor = 0, bands = examples[0].slice();

    return {
      static: true,
      key(k, now) {
        cursor = move(cursor, k, 4);
        if (k === 'ok') {
          example = wrap(example + 1, examples.length);
          bands = examples[example].slice();
        } else if (step(k)) {
          const min = [1, 0, -2, 0][cursor];
          const count = [9, 10, 12, tolerances.length][cursor];
          bands[cursor] = min + wrap(bands[cursor] - min + step(k), count);
        }
      },
      draw(g, now) {
        const [a, b, m, t] = bands;
        const [tolColor, tolerance] = tolerances[t];
        const resistance = (10 * a + b) * 10 ** m;
        const delta = resistance * tolerance / 100;
        center(g, ohms(resistance), 204, 48, 52, mint, 370);
        center(g, '±' + tolerance + '%', 466, 48, 34, white, 167);
        line(g, 572, 14, 572, 80, '#415165', 2);
        center(g, 'TOLERANCE RANGE', 841, 24, 18, muted);
        center(g, ohms(resistance - delta) + '  –  ' + ohms(resistance + delta), 841, 59, 28, white, 514);

        const positions = [213, 400, 587, 906];
        const values = [a, b, multiplier[m + 2], '±' + tolerance + '%'];
        const palette = [a, b, m < 0 ? 9 - m : m, tolColor];
        rect(g, 21, 166, 1078, 16, '#7f92a7', 8);
        rect(g, 23, 168, 1074, 5, '#d3e2ef', 2);
        rect(g, 114, 118, 892, 112, '#ddb688', 45);
        for (const x of [114, 828]) rect(g, x, 106, 178, 136, '#ddb688', 45);
        positions.forEach((x, i) => {
          const end = i === 0 || i === 3;
          const y = end ? 106 : 118, h = end ? 136 : 112;
          const [name, swatch] = colors[palette[i]];
          const selected = i === cursor;
          const cardX = 12 + i * 277, mid = cardX + 132;
          const guide = selected ? orange : '#57718b';
          line(g, x, y + h, mid, 266, guide, selected ? 5 : 2);
          rect(g, x - 30, y, 60, h, swatch, 1);
          if (selected) {
            rect(g, x - 34, y - 10, 68, 6, orange, 3);
            dot(g, mid, 265, 7, orange);
          }
          rect(g, cardX, 269, 264, 113, selected ? orange : panel, 15);
          if (selected) rect(g, cardX + 3, 272, 258, 107, '#354050', 12);
          rect(g, cardX + 15, 285, 20, 81, swatch, 5);
          center(g, titles[i], mid + 12, 292, 19, selected ? orange : muted);
          center(g, name, mid + 12, 324, 27);
          center(g, values[i], mid + 12, 358, 24, mint);
        });
        rect(g, 139, 133, 842, 12, 'rgba(255,255,255,0.22)', 6);
        rect(g, 140, 205, 840, 13, 'rgba(48,22,6,0.15)', 6);
        controls(g, 'Choose band', 'Change ' + titles[cursor].toLowerCase(), 'Next example');
      }
    };
  });

  // Inputs are in mV and mA. Compare integers so an exact E12 match never rounds up.
  function chooseE12(drop, target, tolerance) {
    for (let scale = 1; ; scale *= 10) {
      for (const base of [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82]) {
        const tenths = base * scale;
        if (tenths * (100 - tolerance) * target >= drop * 1000) return tenths / 10;
      }
    }
  }

  function circuit(g, active, current) {
    const wire = active ? mint : muted;
    center(g, '+', 43, 82, 32, wire);
    dot(g, 75, 82, 8, wire);
    line(g, 75, 82, 162, 82, wire, 5);
    let lastY = 82;
    for (let i = 1; i <= 8; i++) {
      const y = i === 8 ? 82 : 82 + (i % 2 ? -20 : 20);
      line(g, 162 + (i - 1) * 22, lastY, 162 + i * 22, y, wire, 5);
      lastY = y;
    }
    line(g, 338, 82, 453, 82, wire, 5);
    if (active) {
      const glow = g.createRadialGradient(481, 82, 6, 481, 82, 74);
      glow.addColorStop(0, 'rgba(255,162,63,' + (0.32 + current / 40) + ')');
      glow.addColorStop(1, 'rgba(255,162,63,0)');
      dot(g, 481, 82, 74, glow);
    }
    g.save();
    g.fillStyle = active ? orange : muted;
    g.beginPath();
    g.moveTo(453, 51);
    g.lineTo(453, 113);
    g.lineTo(510, 82);
    g.closePath();
    g.fill();
    g.restore();
    line(g, 510, 51, 510, 113, wire, 5);
    line(g, 510, 82, 655, 82, wire, 5);
    for (const x of [484, 511]) {
      const color = active ? orange : '#526375';
      line(g, x, 45, x + 24, 21, color, 3);
      line(g, x + 24, 21, x + 11, 22, color, 3);
      line(g, x + 24, 21, x + 23, 34, color, 3);
    }
    dot(g, 655, 82, 8, wire);
    center(g, '0 V', 655, 119, 20, muted);
    center(g, 'Series R', 250, 133, 22, muted);
    center(g, 'LED', 481, 133, 22, active ? orange : muted);
  }

  Workshop.register('led', () => {
    const supplies = [18, 30, 33, 37, 42, 50, 90, 120, 240];
    const tolerances = [0, 1, 5, 10];
    const titles = ['Supply', 'LED forward', 'Target', 'R tolerance'];
    const settings = [50, 20, 10, 0]; // tenths of a volt, tenths of a volt, mA, tolerance index
    let cursor = 0;

    return {
      static: true,
      key(k, now) {
        cursor = move(cursor, k, 4);
        if (k === 'ok') {
          settings[0] = supplies.find(v => v > settings[0]) || supplies[0];
        } else if (step(k)) {
          const min = [10, 10, 1, 0][cursor], max = [240, 40, 20, 3][cursor];
          settings[cursor] = Math.min(max, Math.max(min, settings[cursor] + step(k)));
        }
      },
      draw(g, now) {
        const [supply, forward, target, index] = settings;
        const tolerance = tolerances[index];
        const drop = (supply - forward) * 100;
        const resistance = drop > 0 ? chooseE12(drop, target, tolerance) : 0;
        const current = resistance ? drop / resistance : 0;
        circuit(g, drop > 0, current);
        rect(g, 715, 8, 391, 145, panel, 18);
        if (resistance) {
          center(g, 'E12  ·  ROUND UP', 910, 34, 19, muted);
          center(g, ohms(resistance), 910, 82, 48, mint, 360);
          center(g, 'Ideal R  ' + Number((drop / target).toFixed(2)) + ' Ω', 910, 130, 21, white);
          const peak = current / (1 - tolerance / 100);
          const results = [
            ['Voltage across R', (drop / 1000).toFixed(1) + ' V'],
            ['LED current', current.toFixed(2) + ' mA'],
            ['Power in R', (current * drop / 1000).toFixed(2) + ' mW'],
            ['At minimum R', peak.toFixed(2) + ' mA']
          ];
          results.forEach(([label, value], i) => {
            const x = 145 + i * 277;
            center(g, label, x, 183, 20, muted, 262);
            center(g, value, x, 219, 30, i === 1 ? mint : white, 262);
          });
          center(g, 'Nominal values  ·  Only R tolerance is modeled. Check LED and source limits.', 560, 264, 20, muted, 1080);
        } else {
          center(g, 'No voltage headroom', 910, 61, 29, orange, 365);
          center(g, 'Supply ≤ LED forward voltage', 910, 105, 22, white, 365);
          center(g, 'A series resistor cannot set this current.', 560, 201, 30, orange, 1070);
          center(g, 'Raise the supply or choose an LED with a lower forward voltage.', 560, 249, 23, white, 1070);
        }
        const values = [(supply / 10).toFixed(1) + ' V', (forward / 10).toFixed(1) + ' V',
          target + ' mA', tolerance ? '±' + tolerance + '%' : 'Nominal'];
        values.forEach((value, i) => field(g, 12 + i * 277, 297, 264, titles[i], value, i === cursor, mint));
        const next = supplies.find(v => v > supply) || supplies[0];
        controls(g, 'Choose input', 'Adjust ' + titles[cursor].toLowerCase(), 'Supply → ' + next / 10 + ' V');
      }
    };
  });

  function ascii(byte) {
    if (byte > 127) return 'Non-ASCII';
    if (byte === 127) return 'DEL';
    if (byte === 32) return 'Space';
    if (byte < 32) {
      return ['NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL',
        'BS', 'HT', 'LF', 'VT', 'FF', 'CR', 'SO', 'SI',
        'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB',
        'CAN', 'EM', 'SUB', 'ESC', 'FS', 'GS', 'RS', 'US'][byte];
    }
    return String.fromCharCode(byte);
  }

  Workshop.register('bits', () => {
    const presets = [0x41, 0x55, 0xaa, 0xff, 0, 0x7f, 0x80, 0x0f, 0xf0];
    let preset = 0, byte = presets[0], cursor = 7;

    return {
      static: true,
      key(k, now) {
        cursor = move(cursor, k, 8);
        if (k === 'ok') byte ^= 1 << (7 - cursor);
        if (step(k)) {
          preset = wrap(preset + step(k), presets.length);
          byte = presets[preset];
        }
      },
      draw(g, now) {
        const readings = [
          ['Unsigned', byte, 166], ['Hex', hex(byte), 172], ['Signed', byte < 128 ? byte : byte - 256, 169],
          ['Binary', byte.toString(2).padStart(8, '0'), 300], ['ASCII', ascii(byte), 237]
        ];
        let left = 14;
        for (const [label, value, width] of readings) {
          rect(g, left, 7, width, 87, panel, 14);
          center(g, label, left + width / 2, 29, 19, muted, width - 18);
          center(g, value, left + width / 2, 64, 34, label === 'Binary' ? cyan : white, width - 18);
          left += width + 12;
        }

        rect(g, 14, 122, 1092, 203, '#214a65', 22);
        for (let i = 0; i < 8; i++) {
          const bit = 7 - i, mask = 1 << bit, on = !!(byte & mask);
          const x = 102 + 128 * i + (i >= 4 ? 20 : 0);
          const selected = cursor === i;
          for (const y of [106, 316]) rect(g, x - 16, y, 32, 25, '#91a5b6', 4);
          rect(g, x - 54, 129, 108, 189, selected ? orange : '#1a3b52', 13);
          center(g, 'D' + bit, x, 151, 21, selected ? ink : muted);
          rect(g, x - 36, 171, 72, 103, ink, 11);
          const y = on ? 176 : 219;
          rect(g, x - 31, y, 62, 50, on ? cyan : '#596f87', 8);
          rect(g, x - 24, y + 4, 48, 4, 'rgba(255,255,255,0.42)', 2);
          center(g, on ? '1' : '0', x, y + 27, 28, on ? ink : white);
          center(g, mask, x, 297, 23, selected ? ink : on ? cyan : muted);
        }
        const bit = 7 - cursor, mask = 1 << bit;
        center(g, 'D' + bit + '   ·   Mask ' + hex(mask) + '   ·   Weight ' + mask, 280, 368, 23, cyan, 524);
        center(g, 'After toggle   ' + hex(byte ^ mask) + '   /   ' + (byte ^ mask) + ' unsigned', 833, 368, 23, white, 522);
        controls(g, 'Select bit', 'Cycle presets', 'Toggle D' + bit);
      }
    };
  });

  function waveform(g, byte, parity) {
    const cells = [['Start', 0, orange]];
    let odd = 0;
    for (let i = 0; i < 8; i++) {
      const bit = (byte >>> i) & 1;
      odd ^= bit;
      cells.push(['D' + i, bit, cyan]);
    }
    if (parity !== 'None') cells.push(['Parity', parity === 'Even' ? odd : 1 - odd, lilac]);
    cells.push(['Stop', 1, mint]);

    const start = 92, end = 1028, width = (end - start) / cells.length;
    const high = 184, low = 255;
    rect(g, 12, 108, 1096, 212, '#0c1826', 16);
    for (const x of [51, 1069]) center(g, 'Idle', x, 135, 18, muted);
    line(g, 30, high, start, high, muted, 5);
    line(g, end, high, 1090, high, muted, 5);
    let previous = high;
    cells.forEach(([label, level, color], i) => {
      const x = start + i * width, mid = x + width / 2;
      const y = level ? high : low;
      rect(g, x + 1, 115, width - 2, 198, i % 2 ? '#16283b' : '#102132', 4);
      line(g, x, 117, x, 312, '#3e5368', 1);
      center(g, label, mid, 135, 20, color, width - 4);
      center(g, level, mid, 293, 24, color);
      if (previous !== y) line(g, x, previous, x, y, color, 5);
      line(g, x, y, x + width, y, color, 5);
      dot(g, mid, y, 6, color);
      previous = y;
    });
    return cells.length;
  }

  Workshop.register('uart', () => {
    const rates = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600, 1000000];
    const parities = ['None', 'Even', 'Odd'];
    const examples = [0x53, 0x55, 0x00, 0xff, 0x41, 0x0a];
    let example = 0, byte = examples[0], rate = 4, parity = 0, cursor = 1;

    return {
      static: true,
      key(k, now) {
        cursor = move(cursor, k, 4);
        const delta = step(k);
        if (k === 'ok') {
          example = wrap(example + 1, examples.length);
          byte = examples[example];
        } else if (delta) {
          if (cursor === 0) byte = wrap(byte + 16 * delta, 256);
          if (cursor === 1) byte = (byte & 0xf0) | wrap((byte & 15) + delta, 16);
          if (cursor === 2) rate = wrap(rate + delta, rates.length);
          if (cursor === 3) parity = wrap(parity + delta, parities.length);
        }
      },
      draw(g, now) {
        const baud = rates[rate], mode = parities[parity];
        const digits = hex(byte);
        center(g, digits, 119, 39, 43, white);
        center(g, 'LSB first  ·  8' + mode[0] + '1', 119, 78, 20, cyan, 212);
        const labels = ['High hex digit', 'Low hex digit', 'Baud', 'Parity'];
        const values = [digits[2], digits[3], baud, mode];
        values.forEach((value, i) => field(g, 238 + 220 * i, 8, 208, labels[i], value, i === cursor, lilac));
        const count = waveform(g, byte, mode);
        const us = bits => Number((bits * 1e6 / baud).toFixed(3)) + ' µs';
        center(g, 'Bit time   ' + us(1), 182, 356, 23, cyan, 340);
        center(g, 'Frame   ' + us(count), 559, 356, 23, white, 375);
        center(g, count + ' bits  ·  1 stop bit', 931, 356, 23, muted, 344);
        controls(g, 'Choose field', 'Change ' + labels[cursor].toLowerCase(), 'Sample → ' + hex(examples[(example + 1) % examples.length]));
      }
    };
  });
})();

;
(() => {
  'use strict';
  const { text, rect, dot, line } = Workshop;
  const ink = '#141e2b', panel = '#243347', slate = '#354b65', grey = '#b6c7d9';
  const white = '#f7f9fb', mint = '#8bedcf', orange = '#ffac63', blue = '#81cdff';
  const wrap = (i, n) => (i + n) % n;
  const direction = k => k === 'left' || k === 'up' ? -1 : 1;
  function center(g, label, x, y, size, color = white, width) {
    text(g, label, x, y, size, color, 700, 'center', width);
  }
  function hints(g, ...items) {
    const w = 1104 / items.length;
    items.forEach((s, i) => {
      rect(g, 11 + i*w, 397, w-6, 48, panel, 12);
      center(g, s, 8 + (i+0.5)*w, 421, 22, white, w-24);
    });
  }
  function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i+1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  Workshop.register('morse', () => {
    const symbols = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const codes = [
      '.-', '-...', '-.-.', '-..', '.', '..-.', '--.', '....', '..', '.---',
      '-.-', '.-..', '--', '-.', '---', '.--.', '--.-', '.-.', '...', '-',
      '..-', '...-', '.--',
      '-..-', '-.--', '--..',
      '-----', '.----', '..---', '...--', '....-', '.....', '-....', '--...', '---..', '----.'
    ];
    let index = 0, start = null, quiz = false, deck, choices, selected, solved, missed;
    let round = 0, score = 0;
    function ask() {
      const target = deck[round];
      const others = shuffle(deck.filter(i => i !== target));
      choices = shuffle([target, ...others.slice(0, 2)]);
      selected = 1;
      solved = missed = false;
    }
    function begin() {
      deck = shuffle(codes.map((_, i) => i));
      round = score = 0;
      ask();
    }
    // A unit is both the duration of a dot and the gap between marks.
    function track(g, code, now) {
      const marks = [...code].map(c => c === '.' ? 1 : 3);
      const units = marks.reduce((n, m) => n + m + 1, -1);
      const step = Math.min(51, 602 / units);
      const x = 349 - units * step/2;
      for (let i = 0; i <= units; i++)
        line(g, x+i*step, 203, x+i*step, 263, slate, 2);
      let offset = 0;
      for (const length of marks) {
        rect(g, x+offset*step, 212, length*step, 42, mint, 12);
        offset += length + 1;
      }
      if (start !== null) {
        const elapsed = (now - start) / 280;
        const pos = x + Math.min(units, Math.max(0, elapsed))*step;
        line(g, pos, 196, pos, 270, orange, 5);
        dot(g, pos, 270, 6, orange);
        if (elapsed < units) center(g, 'Tracing', 612, 175, 19, orange);
      }
    }
    function guide(g) {
      rect(g, 704, 8, 408, 377, panel);
      text(g, 'INTERNATIONAL MORSE', 728, 42, 22, blue, 800);
      text(g, 'Dot = 1 unit', 728, 91, 23);
      text(g, 'Dash = 3 units', 728, 131, 23);
      rect(g, 923, 81, 24, 20, mint, 8);
      rect(g, 923, 121, 72, 20, mint, 8);
      line(g, 728, 165, 1088, 165, slate, 2);
      text(g, 'SILENT GAPS IN UNITS', 728, 194, 19, blue);
      ['Marks', 'Letters', 'Words'].forEach((label, i) => {
        const n = [1, 3, 7][i], y = 234 + i*55;
        text(g, label, 728, y, 22);
        center(g, String(n), 838, y, 24, orange);
        for (let j = 0; j < n+2; j++)
          rect(g, 875 + j*24, y-10, 21, 20, j === 0 || j === n+1 ? mint : ink, 5);
      });
    }
    return {
      key(k, now) {
        if (k === 'up' || k === 'down') {
          quiz = k === 'down';
          if (quiz && !deck) begin();
          start = null;
        } else if (!quiz) {
          if (k === 'ok') start = now;
          else { index = wrap(index + direction(k), codes.length); start = null; }
        } else if (round === deck.length) {
          if (k === 'ok') begin();
        } else if (solved) {
          if (k === 'ok') {
            round++;
            if (round < deck.length) ask();
          }
        } else if (k !== 'ok') selected = wrap(selected + direction(k), 3);
        else if (choices[selected] === deck[round]) {
          solved = true;
          if (!missed) score++;
        } else missed = true;
      },
      draw(g, now) {
        rect(g, 8, 8, 682, 377, panel);
        guide(g);
        if (quiz && round === deck.length) {
          center(g, 'All 36 decoded', 349, 142, 50, mint);
          center(g, score + ' correct on first try', 349, 225, 30);
          hints(g, 'Up   Study', 'OK   New round');
          return;
        }
        const target = quiz ? deck[round] : index;
        text(g, quiz ? 'DECODE' : 'STUDY', 32, 42, 22, orange, 800);
        text(g, (quiz ? round+1 : index+1) + ' / 36', 662, 42, 22, grey, 700, 'right');
        const code = codes[target];
        center(g, quiz && !solved ? 'Which character?' : symbols[target], 349, 103,
          quiz && !solved ? 36 : 86, white);
        center(g, code, 349, 167, 36, blue);
        track(g, code, now);
        if (quiz) {
          choices.forEach((i, j) => {
            rect(g, 105+j*166, 283, 156, 53, j === selected ? solved ? mint : orange : slate, 12);
            center(g, symbols[i], 183+j*166, 310, 31, j === selected ? ink : white);
          });
          center(g, solved ? 'Correct!' : missed ? 'Try another character' : 'Read the marks above',
            349, 361, 22, solved ? mint : grey);
          if (solved) hints(g, 'Up   Study', round === 35 ? 'OK   Results' : 'OK   Next');
          else hints(g, 'Left / Right   Choose', 'OK   Check', 'Up   Study');
        } else {
          for (let d = -4; d <= 4; d++) {
            rect(g, 317+d*71, 297, 64, 62, d ? slate : orange, 12);
            center(g, symbols[wrap(index+d, 36)], 349+d*71, 329, 30, d ? grey : ink);
          }
          hints(g, 'Left / Right   Browse A–Z, 0–9', 'OK   Trace timing', 'Down   Decode');
        }
      }
    };
  });

  Workshop.register('antenna', () => {
    // Integer kHz keep small adjustments exact, even after many steps.
    const presets = [
      [1000, 'AM broadcast'], [7100, 'Shortwave'], [100000, 'FM broadcast'],
      [162550, 'Weather radio'], [433920, 'UHF'], [1090000, 'Aircraft ADS-B'],
      [1575420, 'GPS L1'], [2400000, '2.4 GHz band'], [5800000, '5.8 GHz band']
    ];
    const steps = [1, 10, 100, 1000, 10000, 100000];
    let preset = 2, step = 2, frequency = presets[preset][0];
    const mhz = n => (n/1000).toFixed(3) + ' MHz';
    const length = metres => metres >= 1 ? metres.toFixed(4) + ' m' : (metres*100).toFixed(3) + ' cm';
    function sky(g) {
      const gradient = g.createLinearGradient(0, 10, 0, 305);
      gradient.addColorStop(0, '#172e56');
      gradient.addColorStop(1, '#505190');
      rect(g, 8, 8, 455, 299, gradient);
      for (let i = 0; i < 40; i++) dot(g, 22 + (i*149)%425, 131 + (i*i*11)%155, i%3 ? 1 : 2, grey);
      dot(g, 385, 180, 34, '#ffce8b');
      // Receiving element on a mast with a single incoming wave.
      line(g, 127, 296, 127, 198, ink, 9);
      line(g, 48, 198, 206, 198, white, 8);
      for (const x of [48, 127, 206]) dot(g, x, 198, 8, orange);
      for (let i = 1; i <= 160; i++) {
        const y = t => 246 + 23*Math.sin(t*Math.PI/80);
        line(g, 201+i, y(i-1), 202+i, y(i), mint, 4);
      }
      line(g, 202, 246, 219, 242, mint, 4);
      line(g, 202, 246, 207, 262, mint, 4);
      for (let i = 0; i < 15; i++) {
        const h = 12+(i*19)%28;
        rect(g, 17+i*29, 305-h, 30, h, ink, 2);
      }
    }
    return {
      static: true,
      key(k) {
        if (k === 'ok') step = (step+1) % steps.length;
        else if (k === 'up' || k === 'down') {
          preset = wrap(preset+direction(k), presets.length);
          frequency = presets[preset][0];
        } else frequency = Math.min(6000000, Math.max(100, frequency + direction(k)*steps[step]));
      },
      draw(g) {
        sky(g);
        const match = presets.find(p => p[0] === frequency);
        text(g, 'MODEL · NO RADIO', 30, 39, 20, mint, 800);
        center(g, mhz(frequency), 235, 91, 52, white, 420);
        center(g, match ? match[1] : frequency === 100 ? 'Lower limit' : frequency === 6000000 ? 'Upper limit' : 'Fine tune',
          235, 143, 24, orange);
        rect(g, 8, 316, 455, 69, panel);
        text(g, 'TUNING STEP', 30, 351, 19, grey);
        text(g, mhz(steps[step]), 439, 351, 29, blue, 700, 'right');
        rect(g, 476, 8, 636, 377, panel);
        text(g, 'FREE SPACE', 502, 39, 21, mint, 800);
        text(g, 'λ = c / f', 1086, 39, 25, grey, 700, 'right');
        const wavelength = 299792458/(frequency*1000);
        ['Full wave', 'Half wave', 'Quarter wave'].forEach((name, i) => {
          const y = 83 + i*83, end = 504 + 576/(2**i);
          text(g, name, 502, y, 24);
          text(g, length(wavelength/(2**i)), 1086, y, 30, [mint, blue, orange][i], 700, 'right');
          line(g, 504, y+31, 1080, y+31, slate, 3);
          line(g, 504, y+31, end, y+31, [mint, blue, orange][i], 7);
          for (const x of [504, end]) line(g, x, y+22, x, y+40, white, 3);
        });
        text(g, 'Reference lengths only. Materials, end effects', 502, 325, 22, grey);
        text(g, 'and surroundings change practical lengths.', 502, 356, 22, grey);
        hints(g, 'Up / Down   Preset', 'Left / Right   Tune', 'OK   Change step');
      }
    };
  });

  Workshop.register('logic', () => {
    const gates = [
      ['AND', 'Both inputs are 1', (a,b) => a & b],
      ['OR', 'At least one input is 1', (a,b) => a | b],
      ['XOR', 'The inputs differ', (a,b) => a ^ b],
      ['NOT', 'Input A is 0', a => 1-a],
      ['NAND', 'At least one input is 0', (a,b) => 1-(a & b)],
      ['NOR', 'Both inputs are 0', (a,b) => 1-(a | b)],
      ['XNOR', 'The inputs match', (a,b) => 1-(a ^ b)]
    ];
    const rows = i => gates[i][0] === 'NOT' ? [0, 1] : [0, 1, 2, 3];
    let gate = 0, a = 1, b = 0, deck = null, turn, guess, feedback, score;
    function ask() {
      const [i, row] = deck[turn];
      gate = i;
      a = row >> 1;
      b = row & 1;
      if (rows(i).length === 2) a = row;
      guess = 0;
      feedback = '';
    }
    const signal = value => value === null ? orange : value ? mint : '#899eba';
    function terminal(g, x, y, label, value) {
      dot(g, x, y, 39, signal(value));
      dot(g, x, y, 34, ink);
      center(g, value === null ? '?' : String(value), x, y, 38, signal(value));
      center(g, label, x, y-58, 21, grey);
    }
    function circuit(g, name, output) {
      const unary = name === 'NOT', invert = ['NOT', 'NAND', 'NOR', 'XNOR'].includes(name);
      const xor = name.includes('XOR');
      line(g, 106, unary ? 212 : 154, 335, unary ? 212 : 154, signal(a), 7);
      terminal(g, 106, unary ? 212 : 154, 'A', a);
      if (!unary) {
        line(g, 106, 270, 335, 270, signal(b), 7);
        terminal(g, 106, 270, 'B', b);
      }
      line(g, 464, 212, 627, 212, signal(output), 7);
      terminal(g, 627, 212, 'OUT', output);
      g.save();
      g.fillStyle = '#293f6b';
      g.strokeStyle = blue;
      g.lineWidth = 6;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(258, 113);
      if (unary) {
        g.lineTo(464, 212);
        g.lineTo(258, 311);
      } else if (name.endsWith('AND')) {
        g.lineTo(365, 113);
        g.arc(365, 212, 99, -Math.PI/2, Math.PI/2);
        g.lineTo(258, 311);
      } else {
        g.quadraticCurveTo(409, 113, 464, 212);
        g.quadraticCurveTo(409, 311, 258, 311);
        g.quadraticCurveTo(321, 212, 258, 113);
      }
      g.closePath();
      g.fill();
      g.stroke();
      if (xor) {
        g.beginPath();
        g.moveTo(236, 113);
        g.quadraticCurveTo(299, 212, 236, 311);
        g.stroke();
      }
      g.restore();
      if (invert) {
        dot(g, 480, 212, 17, blue);
        dot(g, 480, 212, 11, ink);
      }
      center(g, name, unary ? 325 : 362, 213, 30, white, unary ? 88 : 130);
    }
    return {
      static: true,
      key(k) {
        if (!deck) {
          if (k === 'ok') {
            deck = shuffle(gates.flatMap((_, i) => rows(i).map(r => [i, r])));
            turn = score = 0;
            ask();
          } else if (k === 'up') a ^= 1;
          else if (k === 'down') { if (rows(gate).length > 2) b ^= 1; }
          else gate = wrap(gate+direction(k), gates.length);
        } else if (k === 'up') deck = null;
        else if (k === 'ok') {
          if (turn === deck.length) deck = null;
          else if (feedback) {
            if (++turn < deck.length) ask();
          } else if (guess === gates[gate][2](a,b)) {
            score++;
            feedback = 'Correct';
          } else feedback = 'Incorrect';
        } else if (!feedback && (k === 'left' || k === 'right')) guess = Number(k === 'right');
      },
      draw(g) {
        if (deck && turn === deck.length) {
          rect(g, 8, 8, 1104, 377, panel);
          center(g, 'Truth tables complete', 560, 121, 46, blue);
          center(g, score + ' / 26 correct', 560, 222, 62, mint);
          hints(g, 'OK   Return to gates');
          return;
        }
        const [name, rule, run] = gates[gate];
        const hidden = deck && !feedback, unary = name === 'NOT';
        rect(g, 8, 8, 712, 377, panel);
        center(g, deck ? 'PRACTICE   ' + (turn+1) + ' / 26' : 'GATE   ' + (gate+1) + ' / 7', 364, 46, 23, orange);
        circuit(g, name, hidden ? null : run(a,b));
        center(g, hidden ? 'Predict the output' : 'Output is 1 when ' + rule.toLowerCase(), 364, 351, 24, white, 680);
        rect(g, 732, 8, 380, 377, panel);
        if (hidden) {
          center(g, 'YOUR ANSWER', 922, 88, 23, grey);
          for (const n of [0, 1]) {
            rect(g, 776+156*n, 138, 136, 124, guess === n ? orange : slate);
            center(g, String(n), 844+156*n, 200, 66, guess === n ? ink : white);
          }
          center(g, 'OK to reveal table', 922, 318, 23);
        } else {
          center(g, deck ? feedback + '   ·   You chose ' + guess : 'TRUTH TABLE', 922, 46, 23,
            deck && feedback === 'Incorrect' ? orange : mint);
          const columns = unary ? [852, 992] : [815, 922, 1029];
          (unary ? ['A', 'OUT'] : ['A', 'B', 'OUT']).forEach((label,i) => center(g, label, columns[i], 100, 21, grey));
          rows(gate).forEach(r => {
            const x = unary ? r : r >> 1, y = r & 1;
            const active = x === a && (unary || y === b);
            const cy = 156 + r*60;
            rect(g, 751, cy-25, 342, 50, active ? mint : ink, 10);
            (unary ? [x,run(x)] : [x,y,run(x,y)]).forEach((v,i) =>
              center(g, String(v), columns[i], cy, 27, active ? ink : white));
          });
          if (unary) center(g, 'One input only', 922, 302, 22, grey);
        }
        if (!deck) hints(g, 'Left / Right   Gate', unary ? 'Up   Toggle A' : 'Up   Toggle A    Down   Toggle B', 'OK   Practice');
        else if (hidden) hints(g, 'Left   0     Right   1', 'OK   Check', 'Up   Exit practice');
        else hints(g, turn === 25 ? 'OK   Results' : 'OK   Next', 'Up   Exit practice');
      }
    };
  });

  Workshop.register('pixel', () => {
    const stamps = [
      ['Heart', [0x00,0x66,0xff,0xff,0x7e,0x3c,0x18,0x00]],
      ['Rocket', [0x03,0x07,0x0d,0x3f,0x1e,0x3a,0x52,0x80]],
      ['Cat', [0x81,0xc3,0xff,0xff,0x99,0xff,0xe7,0x7e]],
      ['Skull', [0x3c,0x7e,0xff,0x99,0x99,0xff,0x5a,0x5a]]
    ];
    const tools = ['Undo', 'Clear', ...stamps.map(s => s[0])];
    let pixels = stamps[0][1].slice(), x = 3, y = 3, tool = 0, inTools = false;
    const history = [];
    const lit = (row, col) => row & (128 >> col);
    const hex = n => '0x' + n.toString(16).toUpperCase().padStart(2, '0');
    const pink = '#ff94bf';
    function sprite(g, rows, left, top, size, color) {
      rows.forEach((row, i) => {
        for (let j = 0; j < 8; j++)
          if (lit(row,j)) rect(g, left+j*size, top+i*size, size, size, color, 0);
      });
    }
    function edit(next) {
      if (next.every((v,i) => v === pixels[i])) return;
      history.push(pixels);
      if (history.length > 128) history.shift();
      pixels = next;
    }
    return {
      static: true,
      key(k) {
        if (inTools) {
          if (k === 'left' || k === 'right') {
            inTools = false;
            x = k === 'left' ? 7 : 0;
          } else if (k !== 'ok') tool = wrap(tool+direction(k), tools.length);
          else if (tool === 0) pixels = history.pop() || pixels;
          else edit(tool === 1 ? Array(8).fill(0) : stamps[tool-2][1].slice());
        } else if (k === 'up' || k === 'down') y = wrap(y+direction(k), 8);
        else if (k === 'ok') {
          const next = pixels.slice();
          next[y] ^= 128 >> x;
          edit(next);
        } else {
          const next = x + direction(k);
          if (next < 0 || next > 7) inTools = true;
          else x = next;
        }
      },
      draw(g) {
        rect(g, 8, 8, 377, 377, panel);
        pixels.forEach((row, i) => {
          for (let j = 0; j < 8; j++) {
            const left = 22 + j*44, top = 22 + i*44;
            const active = !inTools && x === j && y === i;
            if (active) rect(g, left-3, top-3, 46, 46, orange, 8);
            rect(g, left, top, 40, 40, active ? white : lit(row,j) ? pink : ink, 5);
            if (active) {
              rect(g, left+3, top+3, 34, 34, ink, 4);
              if (lit(row,j)) rect(g, left+6, top+6, 28, 28, pink, 3);
            }
          }
        });
        rect(g, 397, 8, 267, 377, panel);
        center(g, 'TOOLS + STAMPS', 530, 39, 21, orange);
        tools.forEach((label, i) => {
          const top = 62 + i*52, active = inTools && tool === i;
          rect(g, 410, top, 241, 46, active ? orange : ink, 9);
          text(g, label, 428, top+23, 23, active ? ink : white);
          if (i >= 2) sprite(g, stamps[i-2][1], 601, top+7, 4, active ? ink : pink);
          if (i === 0) center(g, String(history.length), 618, top+23, 21, active ? ink : grey);
        });
        rect(g, 676, 8, 436, 377, panel);
        center(g, 'PREVIEW', 790, 39, 21, mint);
        rect(g, 698, 68, 184, 184, ink);
        sprite(g, pixels, 710, 80, 20, pink);
        center(g, 'ROW HEX', 991, 39, 21, mint);
        pixels.forEach((row,i) => {
          const cy = 81 + i*35;
          if (i === y && !inTools) rect(g, 910, cy-16, 177, 32, slate, 8);
          center(g, String(i+1), 941, cy, 19, grey);
          center(g, hex(row), 1024, cy, 24, white);
        });
        center(g, inTools ? tools[tool] : 'X ' + (x+1) + '    Y ' + (y+1), 790, 291, 23, orange);
        center(g, 'Top row first   ·   Left pixel = bit 7', 894, 351, 22, grey, 408);
        if (inTools) hints(g, 'Up / Down   Choose', 'OK   ' + (tool > 1 ? 'Load stamp' : tools[tool]), 'Left / Right   Edit grid');
        else hints(g, 'D-pad   Move', 'OK   Toggle pixel', 'Past left / right edge   Tools');
      }
    };
  });
})();

;
(() => {
  'use strict';
  const {text, rect, dot, line} = Workshop;
  const paper = '#f7f9fb', mist = '#b6c7d9', ink = '#141e2b', mint = '#8bedcf', peach = '#ffac63';
  const wrap = (i, n) => (i + n) % n;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const pad = n => String(n).padStart(2, '0');

  function polygon(g, color, ...points) {
    g.beginPath();
    g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i+1]);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }
  function oval(g, x, y, rx, ry, color, tilt = 0) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
  }
  function sky(g, height, top, bottom) {
    const fill = g.createLinearGradient(0, 0, 0, height);
    fill.addColorStop(0, top);
    fill.addColorStop(1, bottom);
    return fill;
  }

  Workshop.register('display', () => {
    const guides = [
      ['Shadow detail', 'Adjust black level until the dim steps just separate and the background stays black.'],
      ['Highlight detail', 'Lower contrast if the bright steps merge into the white background.'],
      ['Color bars', 'Look for distinct hues and a neutral gray row. Try a neutral picture preset first.'],
      ['Shape & crop', 'Check for round circles and four intact corners. Try Original or Screen Fit on the TV.']
    ];
    let page = 0, guide = true;

    function steps(g, h) {
      const levels = [0, 2, 4, 6, 8, 12, 16, 24, 32, 48];
      const base = page ? '#fff' : '#000';
      rect(g, 0, 0, 1120, h, base, 0);
      levels.forEach((offset, i) => {
        const value = page ? 255 - offset : offset;
        const x = 28 + i * 108;
        rect(g, x, 26, 92, h - (guide ? 87 : 52), 'rgb(' + [value, value, value].join(',') + ')', 0);
        if (guide) text(g, value, x+46, h-33, 22, page ? '#555' : '#aaa', 600, 'center');
      });
    }
    function bars(g, h) {
      const colors = ['#bfbfbf','#bfbf00','#00bfbf','#00bf00','#bf00bf','#bf0000','#0000bf','#000'];
      colors.forEach((color, i) => rect(g, i*140, 0, 140, h-80, color, 0));
      for (let i = 0; i < 16; i++) {
        const c = i * 17;
        rect(g, i*70, h-80, 70, 80, 'rgb(' + [c,c,c].join(',') + ')', 0);
      }
    }
    function geometry(g, h) {
      rect(g, 0, 0, 1120, h, '#242424', 0);
      for (let x = 0; x <= 1120; x += 56) line(g, x, 0, x, h, '#676767', 2);
      for (let y = h/2 % 56; y < h; y += 56) line(g, 0, y, 1120, y, '#676767', 2);
      for (const x of [168, 560, 952]) {
        g.save();
        g.strokeStyle = paper;
        g.lineWidth = 4;
        g.beginPath();
        g.arc(x, h/2, x === 560 ? h/2-12 : 86, 0, 2*Math.PI);
        g.stroke();
        g.restore();
        dot(g, x, h/2, 6, peach);
      }
      for (const x of [4,1116]) for (const y of [4,h-4]) {
        line(g, x, y, x + (x === 4 ? 72 : -72), y, mint, 6);
        line(g, x, y, x, y + (y === 4 ? 72 : -72), mint, 6);
      }
    }
    return {
      static: true,
      key(k) {
        if (k === 'ok') guide = !guide;
        else page = wrap(page + (k === 'right' || k === 'down' ? 1 : -1), guides.length);
      },
      draw(g) {
        const h = guide ? 308 : 452;
        [steps, steps, bars, geometry][page](g, h);
        if (!guide) return;
        text(g, '0' + (page+1) + ' / 04', 22, 339, 20, peach);
        text(g, guides[page][0], 128, 339, 28, paper, 750);
        text(g, '← →  Pattern      OK  Hide guide', 1096, 339, 22, mint, 650, 'right');
        text(g, guides[page][1], 22, 382, 23, paper, 500, 'left', 1070);
        text(g, 'Quick visual check only. Casting can shift tones, and this frame covers just the app area.', 22, 423, 20, mist, 500);
      }
    };
  });

  Workshop.register('focus', () => {
    const minutes = [25, 5];
    let phase = 0, sessions = 0, state = 'ready', elapsed = 0, since = 0;
    const length = () => minutes[phase] * 60000;

    function reset(next) {
      phase = next;
      state = 'ready';
      elapsed = 0;
    }
    function advance(now) {
      if (state !== 'running') return;
      elapsed += Math.max(0, now - since);
      since = now;
      // Wait at the boundary so an unattended screen never earns extra sessions.
      if (elapsed >= length()) {
        if (!phase) sessions++;
        reset(1-phase);
      }
    }

    function garden(g, now, progress) {
      const wave = Math.sin(now / 800);
      rect(g, 0, 0, 456, 372, sky(g, 372, '#183243', '#266353'), 30);
      dot(g, 228, 166, 134, '#285951');
      dot(g, 228, 166, 108, '#32675a');
      for (let i = 0; i < 20; i++) {
        const x = 32 + (i*149) % 395, y = 31 + (i*79) % 225;
        dot(g, x, y+5*Math.sin(i+now/1400), i%3+1, '#ffeab1');
      }
      oval(g, 228, 303, 206, 52, '#15393a');
      oval(g, 229, 290, 174, 37, '#488968');
      oval(g, 229, 301, 100, 17, '#24534a');
      for (const [x,y,r] of [[74,292,22],[106,309,14],[366,303,18]]) {
        rect(g,x-5,y-23,10,26,'#ffe7c0',5);
        oval(g,x,y-23,r,r*0.68,'#ff896c');
        dot(g,x-6,y-26,3,paper);
        dot(g,x+5,y-22,3,paper);
      }
      // The seed sprouts in each block and keeps its bloom during breaks.
      const growth = phase ? 1 : progress;
      const head = 183 + wave*3;
      const bud = head - 35 - growth*50;
      line(g, 228, head, 228, bud, '#b8ee94', 8);
      for (const d of [-1,1]) {
        oval(g, 228+d*18, bud+3, 24, 11, '#b8ee94', -d*0.52);
        oval(g, 228+d*45, 292, 27, 16, '#65c9af');
      }
      if (growth >= 0.75) {
        for (let i = 0; i < 6; i++) dot(g, 228+15*Math.cos(i*Math.PI/3), bud-14+15*Math.sin(i*Math.PI/3), 11, '#ff997c');
        dot(g, 228, bud-14, 11, '#ffe398');
      }
      const body = phase ? '#fed19a' : mint;
      rect(g, 148, head-12, 160, 306-head, body, 66);
      oval(g, 228, 267, 45, 22, phase ? '#ffe4be' : '#c9ffe1');
      for (const x of [198,258]) {
        if (phase) line(g, x-8, head+39, x+8, head+39, ink, 5);
        else dot(g, x, head+39, 7, ink);
        oval(g, x+(x<228?-13:13), head+56, 10, 5, '#ff9b8a');
      }
      oval(g, 228, head+52, 6, 4, ink);
      for (let i = 0; i < Math.min(7,sessions); i++) dot(g, 228+(i-(Math.min(7,sessions)-1)/2)*19, 269, 6, '#297a71');
    }
    return {
      key(k, now) {
        advance(now);
        if (k === 'ok') {
          state = state === 'running' ? 'paused' : 'running';
          since = now;
        } else if (state === 'ready') {
          const i = k === 'up' || k === 'down' ? 0 : 1;
          minutes[i] = clamp(minutes[i] + (k === 'up' || k === 'right' ? 1 : -1), 1, i ? 30 : 90);
        } else if (k === 'right') reset(1-phase);
        else if (k === 'left' && state === 'paused') reset(phase);
      },
      draw(g, now) {
        advance(now);
        const accent = phase ? peach : mint;
        const seconds = Math.ceil((length()-elapsed)/1000);
        const progress = elapsed/length();
        garden(g, now, progress);
        text(g, phase ? 'BREAK' : 'FOCUS', 506, 44, 26, accent, 800);
        text(g, state.toUpperCase(), 1084, 44, 22, mist, 700, 'right');
        text(g, pad(Math.floor(seconds/60))+':'+pad(seconds%60), 795, 147, 138, paper, 750, 'center', 580);
        rect(g, 508, 239, 576, 12, '#32475a', 6);
        if (progress) rect(g, 508, 239, 576*progress, 12, accent, 6);
        text(g, 'Focus  '+minutes[0]+' min', 508, 292, 25, mint);
        text(g, 'Break  '+minutes[1]+' min', 1084, 292, 25, peach, 600, 'right');
        text(g, 'Completed sessions  '+sessions, 508, 346, 24, mist);
        rect(g, 0, 388, 1120, 64, '#243347');
        const hint = state === 'ready' ? '↑ ↓  Focus minutes       ← →  Break minutes       OK  Start '+(phase ? 'break' : 'focus')
          : state === 'paused' ? '←  Reset       →  Skip       OK  Resume' : '→  Skip       OK  Pause';
        text(g, hint, 560, 420, 24, paper, 600, 'center');
      }
    };
  });

  Workshop.register('score', () => {
    const names = ['Otters','Geckos','Puffins','Moths','Badgers','Newts','Foxes','Owls','Mantas','Wombats','Frogs','Ravens'];
    const colors = [peach, mint, '#beafff', '#ff96ae', '#fee37a', '#8ccaff'];
    const colorNames = ['Apricot','Mint','Lilac','Rose','Lemon','Sky'];
    const teams = [0,1,2,3].map(i => ({name:i, color:i, score:0}));
    let count = 2, target = 11, active = 0, menu = -1;
    const history = [];
    // Lowering the target mid-game can put several teams over the finish line.
    function winner() {
      const scores = teams.slice(0,count).map(t => t.score);
      const best = Math.max(...scores);
      const leader = scores.indexOf(best);
      return best >= target && scores.lastIndexOf(best) === leader ? leader : -1;
    }
    const rows = ['Undo', 'Teams', 'Play to', 'Team name', 'Jersey color', 'New game', 'Resume'];
    function remember() {
      history.push({active, scores:teams.map(t => t.score)});
    }
    function edit(k) {
      const t = teams[active];
      if (k === 'up' || k === 'down') {
        menu = wrap(menu+(k === 'down' ? 1 : -1), rows.length);
      } else if (k === 'ok') {
        if (menu === 0 && history.length) {
          const last = history.pop();
          teams.forEach((team,i) => team.score = last.scores[i]);
          active = Math.min(count-1,last.active);
        } else if (menu === 5 && teams.some(team => team.score)) {
          remember();
          teams.forEach(team => team.score = 0);
          active = 0;
        }
        menu = -1;
      } else {
        const d = k === 'right' ? 1 : -1;
        if (menu === 1) {
          count = clamp(count+d, 2, 4);
          active = Math.min(count-1,active);
        }
        if (menu === 2) target = clamp(target+d, 1, 99);
        if (menu === 3 || menu === 4) {
          const field = menu === 3 ? 'name' : 'color';
          const n = menu === 3 ? names.length : colors.length;
          do { t[field] = wrap(t[field]+d,n); }
          while (teams.some(other => other !== t && other[field] === t[field]));
        }
      }
    }
    function jersey(g, x, y, size, color, num) {
      g.save();
      g.translate(x,y);
      g.scale(size,size);
      polygon(g,color, -15,-32, -40,-18, -30,1, -22,-4, -22,32, 22,32, 22,-4, 30,1, 40,-18, 15,-32);
      dot(g,0,-32,10,ink);
      text(g,pad(num),0,6,25,ink,800,'center');
      g.restore();
    }
    function settings(g) {
      const team = teams[active], color = colors[team.color];
      rect(g,0,0,410,382,'#243347',25);
      jersey(g,205,127,2.4,color,active+1);
      text(g,names[team.name],205,260,48,color,800,'center');
      text(g,'Team '+(active+1)+'   /   '+team.score+' pts',205,321,25,paper,600,'center');
      const values = [history.length ? 'Undo last change' : 'Nothing yet',count,target,names[team.name],'','Reset scores',''];
      rows.forEach((name,i) => {
        const y = 27 + i*54;
        const selected = menu === i;
        if (selected) rect(g,436,y-24,684,48,'#344a64',10);
        text(g,name,458,y,24,selected ? mint : paper);
        if (i === 4) {
          rect(g,946,y-17,122,34,color,8);
          text(g,colorNames[team.color],1007,y,21,ink,700,'center');
        }
        else text(g,values[i],i>=1 && i<=3 ? 1007 : 1092,y,23,mist,600,i>=1 && i<=3 ? 'center' : 'right');
        if (i>=1 && i<=4) {
          text(g,'‹',904,y,32,peach);
          text(g,'›',1090,y,32,peach);
        }
      });
      const action = menu === 0 && history.length ? 'Undo' : menu === 5 ? 'Reset scores' : 'Return';
      text(g,'↑ ↓  Choose       ← →  Adjust       OK  '+action,560,422,24,paper,600,'center');
    }
    return {
      static: true,
      key(k) {
        if (menu >= 0) return edit(k);
        if (k === 'ok') { menu = 0; return; }
        if (k === 'left' || k === 'right') {
          active = wrap(active+(k === 'right' ? 1 : -1),count);
          return;
        }
        const t = teams[active];
        if ((k === 'up' && winner() < 0) || (k === 'down' && t.score > 0)) {
          remember();
          t.score += k === 'up' ? 1 : -1;
        }
      },
      draw(g) {
        if (menu >= 0) return settings(g);
        const win = winner();
        text(g,'FIRST TO '+target,16,28,23,peach,800);
        text(g,win >= 0 ? names[teams[win].name]+' win!' : 'Selected   /   '+names[teams[active].name],
          1104,28,26,win >= 0 ? colors[teams[win].color] : paper,700,'right');
        const w = 1136/count-16;
        for (let i=0; i<count; i++) {
          const t = teams[i], x = i*(w+16), cx = x+w/2, c = colors[t.color];
          rect(g,x,60,w,318,i === active ? c : '#243347',24);
          rect(g,x+6,66,w-12,306,'#1c2a3c',19);
          rect(g,x+13,76,w-26,74,ink,14);
          jersey(g,cx-72,114,0.73,c,i+1);
          text(g,names[t.name],cx+26,115,29,c,750,'center',144);
          text(g,pad(t.score),cx,242,count === 4 ? 126 : 158,paper,800,'center',w-26);
          if (i===active || win===i) {
            rect(g,cx-88,329,176,35,c,10);
            text(g,win===i ? 'WINNER' : 'SELECTED',cx,347,19,ink,800,'center');
          }
        }
        text(g,'← →  Team      '+(win<0 ? '↑  Add      ' : '')+'↓  Subtract      OK  Undo / setup',560,420,24,paper,600,'center');
      }
    };
  });

  Workshop.register('lapse', () => {
    const choices = [
      [1,2,3,5,10,15,20,30,45,60,90,120,180,300,600,900,1800,3600],
      [1,2,5,10,15,20,30,45,60,90,120,180,240,360,480,720,1440,2880,4320,10080],
      [12,15,24,25,30,50,60],
      [0.5,1,2,3,4,5,6,8,10,12,16,20,24,30,40,50,60,80,100]
    ];
    const presets = [
      ['Clouds',5,60,24,5], ['Street',1,10,30,3], ['Night sky',30,360,25,24], ['Seedling',600,10080,24,2]
    ];
    let row = 0, preset = 0, values = presets[0].slice(1), custom = false;
    function landscape(g, interval) {
      rect(g,0,0,536,261,'#0c1421',18);
      const night = preset === 2, sunset = night ? '#b675a9' : '#ffae73';
      rect(g,12,29,512,203,sky(g,212,night ? '#282555' : '#7662ae',sunset),4);
      for (let i=0;i<18;i++) {
        rect(g,20+i*28,9,13,10,'#506078',2);
        rect(g,20+i*28,242,13,10,'#506078',2);
        dot(g,28+(i*137)%476,44+(i*31)%83,1.5,'#fff0d3');
      }
      const x = 363+Math.log10(interval)*26;
      dot(g,x,99,42,night ? '#e5e2ff' : '#ffe897');
      if (night) dot(g,x-14,87,36,'#544078');
      polygon(g,'#765288',12,174,116,95,176,143,246,79,340,155,416,128,524,172,524,232,12,232);
      polygon(g,'#fbd3c2',209,113,246,79,292,116,260,103,251,116,234,101);
      polygon(g,'#382f58',12,174,86,151,216,198,337,158,406,172,524,121,524,232,12,232);
      polygon(g,'#1b243b',12,185,158,210,293,222,427,193,524,162,524,232,12,232);
      for (const [px,py] of [[36,194],[73,202],[481,188],[507,182]]) {
        polygon(g,ink,px-17,py,px,py-62,px+17,py);
        polygon(g,ink,px-21,py+12,px,py-41,px+21,py+12);
      }
      line(g,129,160,103,209,ink,6);
      line(g,129,160,153,213,ink,6);
      rect(g,103,132,48,31,ink,5);
      rect(g,111,125,17,10,ink,2);
      rect(g,148,138,20,20,ink,2);
      dot(g,114,145,4,peach);
    }
    return {
      static: true,
      key(k) {
        if (k === 'ok') {
          preset = wrap(preset+1,presets.length);
          values = presets[preset].slice(1);
          custom = false;
        } else if (k === 'up' || k === 'down') row = wrap(row+(k === 'up' ? -1 : 1),4);
        else {
          const list = choices[row];
          values[row] = list[clamp(list.indexOf(values[row])+(k === 'right' ? 1 : -1),0,list.length-1)];
          custom = values.some((v,i) => v !== presets[preset][i+1]);
        }
      },
      draw(g) {
        const [interval,minutes,fps,mb] = values;
        // First exposure at t=0, stop before the shoot window closes.
        const frames = Math.ceil(minutes*60/interval), bytesMB = frames*mb;
        const storage = bytesMB >= 1000 ? (bytesMB/1000)+' GB' : bytesMB+' MB';
        const clip = (frames/fps).toFixed(2)+' s';
        landscape(g,interval);
        text(g,custom ? 'Custom' : presets[preset][0],574,28,30,peach,750);
        text(g,'Plan only · no camera control',1102,28,20,mist,500,'right');
        const duration = minutes%60 ? minutes+' min' : minutes/60+' h';
        const labels = ['Interval','Shoot time','Playback','File size'];
        const units = [interval+' s', duration, fps+' fps', mb+' MB / shot'];
        labels.forEach((label,i) => {
          const y = 85+i*50;
          if (i === row) rect(g,558,y-23,562,46,'#34435d',10);
          text(g,label,576,y,24,i === row ? mint : paper);
          text(g,units[i],945,y,24,paper,650,'center');
          if (i === row) {
            text(g,'‹',810,y,32,peach);
            text(g,'›',1082,y,32,peach);
          }
        });
        rect(g,0,276,1120,92,'#243347',16);
        const stats = [['FRAMES',frames],['CLIP LENGTH',clip],['EST. STORAGE',storage]];
        stats.forEach(([label,value],i) => {
          const x = 186+i*374;
          text(g,label,x,300,18,mist,700,'center');
          text(g,value,x,339,34,mint,750,'center');
        });
        text(g,frames === 1 ? 'Only one frame. Shorten the interval or extend the shoot.' : 'First shot at 0 s. Stop before the end time. Storage uses decimal MB and GB.',
          560,390,19,frames === 1 ? peach : mist,500,'center');
        text(g,'↑ ↓  Field       ← →  Adjust       OK  Next preset',560,429,24,paper,600,'center');
      }
    };
  });
})();

;
(() => {
  'use strict';
  const {text, rect, dot, line} = Workshop;
  const white = '#f7f9fb', mist = '#b6c7d9', ink = '#101b29', mint = '#8bedcf';
  const gold = '#ffda73', coral = '#ff927b', blue = '#7ddbff';
  const keys = ['up', 'right', 'down', 'left'];
  const dx = [0, 1, 0, -1], dy = [-1, 0, 1, 0];

  function polygon(g, color, ...points) {
    g.beginPath();
    g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i+1]);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }
  function panel(g, tag, title, accent) {
    rect(g, 701, 12, 405, 428, '#202f43', 22);
    rect(g, 726, 37, 10, 18, accent, 4);
    text(g, tag, 747, 47, 19, accent, 800, 'left', 330);
    text(g, title, 726, 91, 35, white, 800, 'left', 356);
  }
  function note(g, y, label, color = mist, size = 23) {
    text(g, label, 726, y, size, color, 600, 'left', 356);
  }
  function action(g, label, color) {
    rect(g, 724, 363, 359, 55, color, 13);
    text(g, label, 904, 391, 24, ink, 800, 'center', 335);
  }
  function meter(g, x, label, value, color) {
    rect(g, x, 127, 173, 79, ink, 12);
    text(g, label, x+15, 149, 18, mist, 700);
    text(g, value, x+15, 181, 27, color, 800, 'left', 145);
  }
  function advance(index, list, noun) {
    return index === list.length - 1 ? 'OK   Replay all' : 'OK   Next ' + noun;
  }

  Workshop.register('relay', () => {
    // Each tile has two ports. Bits run clockwise from north.
    const ports = {'└':3, '│':5, '┌':6, '┘':9, '─':10, '┐':12};
    const boards = [
      ['First spark', 1, 1, '└─┘┌┐ ─│─│─ ┌┐│└└ ─┘┌┐│', 6],
      ['Switchback', 2, 2, '└─┘┌┐ │└┌─┘ ─┐┘│─ ─┘┌┐│', 11],
      ['Deep dive', 0, 0, '─┌┘└│ ││└┐┘ ┌┘┐└└ ─┘┌┐│', 1],
      ['High wire', 3, 1, '└─│┌┐ ┘┌└│┌ └┐│┘┐ ┘┘┌┐│', 10],
      ['Night shift', 1, 1, '└─┌┌┐ ┐└──┌ ┌└┐└─ ─┘─│┐', 5]
    ];
    let stage = 0, tiles, x, y, turns, live, lit;
    function trace() {
      live = new Set();
      lit = false;
      let col = 0, row = boards[stage][1], entry = 8;
      while (col >= 0 && col < 5 && row >= 0 && row < 4) {
        const i = row*5 + col;
        if (!(tiles[i] & entry) || live.has(i)) return;
        live.add(i);
        const dir = Math.log2(tiles[i] ^ entry);
        col += dx[dir];
        row += dy[dir];
        entry = 1 << ((dir+2)%4);
      }
      lit = col === 5 && row === boards[stage][2];
    }
    function reset() {
      tiles = [...boards[stage][3].replaceAll(' ', '')].map(c => ports[c]);
      turns = 0;
      trace();
      const firstTurn = boards[stage][4];
      x = firstTurn%5;
      y = Math.floor(firstTurn/5);
    }
    reset();
    return {
      static: true,
      key(k) {
        if (lit) {
          if (k === 'ok') {
            stage = (stage+1)%boards.length;
            reset();
          }
        } else if (k === 'ok') {
          if (y === 4) return reset();
          const i = y*5 + x;
          tiles[i] = ((tiles[i]<<1) & 15) | (tiles[i]>>3);
          turns++;
          trace();
        } else {
          const d = keys.indexOf(k);
          if (y < 4) x = Math.max(0, Math.min(4, x+dx[d]));
          y = Math.max(0, Math.min(4, y+dy[d]));
        }
      },
      draw(g) {
        const [name, start, end] = boards[stage];
        const sy = 76 + 100*start, ey = 76 + 100*end;
        const lamp = lit ? gold : '#657991';
        rect(g, 96, 20, 512, 412, '#0a1422', 17);
        line(g, 50, sy, 105, sy, mint, 12);
        line(g, 599, ey, 652, ey, lamp, 12);
        dot(g, 51, sy, 32, mint);
        polygon(g, ink, 56,sy-23, 36,sy+3, 49,sy+3, 45,sy+23, 66,sy-4, 53,sy-4);
        dot(g, 651, ey-6, 25, lamp);
        rect(g, 638, ey+6, 26, 18, lamp, 5);
        for (const h of [25,32]) rect(g, 641, ey+h, 20, 4, white, 2);
        if (lit) for (let i = 0; i < 7; i++) {
          const a = i*Math.PI/6 + Math.PI;
          line(g, 651+31*Math.cos(a), ey-6+31*Math.sin(a),
            651+41*Math.cos(a), ey-6+41*Math.sin(a), gold, 4);
        }
        tiles.forEach((mask,i) => {
          const cx = 152+(i%5)*100, cy = 76+Math.floor(i/5)*100;
          const selected = !lit && i === y*5+x;
          const on = live.has(i), wire = on ? mint : '#889eb7';
          if (selected) rect(g, cx-50, cy-50, 100, 100, gold, 13);
          rect(g,cx-46,cy-46,92,92,selected ? '#59472a' : on ? '#1b4446' : '#253447',10);
          for (let d=0; d<4; d++) {
            if (!(mask & (1<<d))) {
              dot(g,cx+dx[d]*34,cy+dy[d]*34,3,'#101c2a');
              continue;
            }
            for (const [width,color] of [[23,ink],[12,wire],[4,on ? '#edfff8':'#afc1d6']]) {
              line(g,cx,cy,cx+dx[d]*48,cy+dy[d]*48,color,width);
            }
          }
          dot(g,cx,cy,17,ink);
          dot(g,cx,cy,12,selected ? gold : wire);
          dot(g,cx,cy,5,on ? white : ink);
        });
        panel(g, 'CIRCUIT   '+(stage+1)+' / '+boards.length, lit ? 'Lamp online!' : name, mint);
        meter(g, 726, 'LIVE TILES', live.size, mint);
        meter(g, 909, 'TURNS', turns, gold);
        if (lit) {
          note(g,256,'Power reached the lamp.',mint);
          note(g,301,stage === boards.length-1 ? 'All circuits live!' : 'Circuit complete.');
          action(g, advance(stage,boards,'circuit'),mint);
        } else if (y === 4) {
          note(g,255,'Reset this circuit?',gold);
          note(g,300,'Up   Return to the grid');
          action(g,'OK   Reset circuit',gold);
        } else {
          note(g,239,'Join the bolt to the bulb.',white);
          note(g,278,'D-pad   Move the frame');
          note(g,319,'Down past grid   Reset',mist,21);
          action(g,'OK   Turn clockwise',gold);
        }
      }
    };
  });

  Workshop.register('cargo', () => {
    const bays = [
      ['On the clock', [
        '#########',
        '#       #',
        '#  #    #',
        '# @ $ . #',
        '#    #  #',
        '#       #',
        '#########'
      ]],
      ['Split shipment', [
        '#########',
        '#   .   #',
        '#   $   #',
        '# @   # #',
        '#  $  . #',
        '#       #',
        '#########'
      ]],
      ['Fork lift', [
        '#########',
        '#   .   #',
        '# # $ # #',
        '# . $ @ #',
        '# # $ # #',
        '#   .   #',
        '#########'
      ]],
      ['Scenic route', [
        '#########',
        '#  #    #',
        '# .   $ #',
        '#  ##   #',
        '# $  .# #',
        '# @     #',
        '#########'
      ]],
      ['Last dispatch', [
        '#########',
        '#  .# . #',
        '#   $   #',
        '# $  #  #',
        '#   $   #',
        '# .   @ #',
        '#########'
      ]]
    ];
    const steps = [-9,1,9,-1];
    let level = 0, board, robot, crates, history, facing, menu, message;
    const docked = () => crates.filter(i => board[i] === '.').length;
    const shipped = () => docked() === crates.length;
    function load() {
      board = bays[level][1].join('');
      robot = board.indexOf('@');
      crates = [...board].flatMap((c,i) => c === '$' ? [i] : []);
      history = [];
      facing = 1;
      menu = -1;
      message = '';
    }
    load();
    function move(d) {
      facing = d;
      const next = robot+steps[d], box = crates.indexOf(next), dest = next+steps[d];
      if (board[next] === '#') {
        message = 'Wall ahead!';
        return;
      }
      if (box >= 0 && (board[dest] === '#' || crates.includes(dest))) {
        message = 'No room to push.';
        return;
      }
      history.push({robot, crates});
      message = '';
      if (box >= 0) {
        crates = crates.slice();
        crates[box] = dest;
        if (board[dest] === '.') message = 'Special delivery!';
        else if ([1,-1].some(h => board[dest+h] === '#') &&
                 [9,-9].some(v => board[dest+v] === '#')) message = 'Box stuck! OK to undo.';
      }
      robot = next;
    }
    function drawBot(g,x,y) {
      line(g,x,y-17,x+5,y-24,white,3);
      dot(g,x+5,y-24,4,coral);
      rect(g,x-25,y-9,50,16,'#e5933d',5);
      rect(g,x-19,y+10,38,15,ink,6);
      rect(g,x-21,y-18,42,38,gold,10);
      rect(g,x-17,y-12,34,21,ink,8);
      for (const offset of [-7,7]) rect(g,x+offset-3+dx[facing]*3,y-6+dy[facing]*3,6,9,mint,3);
      line(g,x-6,y+14,x+6,y+14,ink,3);
    }
    return {
      static: true,
      key(k) {
        if (shipped()) {
          if (k === 'ok') {
            level = (level+1)%bays.length;
            load();
          }
        } else if (menu >= 0) {
          if (k === 'left' || k === 'right') menu = 1-menu;
          else if (k === 'ok') {
            if (menu === 1) return load();
            const prior = history.pop();
            robot = prior.robot;
            crates = prior.crates;
            message = 'Move undone.';
            menu = -1;
          } else menu = -1;
        } else if (k === 'ok') {
          if (history.length) menu = 0;
          else message = 'No moves to undo.';
        } else move(keys.indexOf(k));
      },
      draw(g) {
        rect(g,72,11,550,430,'#101722',16);
        [...board].forEach((c,i) => {
          const x = 107+i%9*60, y = 46+Math.floor(i/9)*60;
          if (c === '#') {
            rect(g,x-29,y-29,58,58,'#314055',7);
            rect(g,x-29,y-29,58,50,'#54637a',7);
            line(g,x-20,y-23,x+20,y-23,'#758399',3);
            for (const a of [-16,0,16]) line(g,x+a-4,y+5,x+a+4,y-8,'#39495e',6);
            return;
          }
          rect(g,x-29,y-29,58,58,c === '.' ? '#224d4a' : '#263344',5);
          dot(g,x,y,3,'#465976');
          if (c === '.') {
            for (const a of [-1,1]) for (const b of [-1,1]) {
              line(g,x+a*26,y+b*26,x+a*13,y+b*26,mint,4);
              line(g,x+a*26,y+b*26,x+a*26,y+b*13,mint,4);
            }
            dot(g,x,y,14,mint);
            dot(g,x,y,8,ink);
          }
          if (i === robot) drawBot(g,x,y);
          if (!crates.includes(i)) return;
          const color = c === '.' ? mint : coral;
          rect(g,x-23,y-21,46,48,ink,7);
          rect(g,x-23,y-24,46,46,color,6);
          rect(g,x-18,y-19,36,36,c === '.' ? '#276462' : '#a34c3c',4);
          if (c === '.') {
            line(g,x-12,y,x-3,y+8,mint,6);
            line(g,x-3,y+8,x+12,y-10,mint,6);
          } else {
            for (const a of [-1,1]) line(g,x-17,y+a*16,x+17,y-a*16,color,6);
            rect(g,x+3,y-15,12,8,white,1);
          }
        });
        panel(g,'BAY   '+(level+1)+' / '+bays.length,shipped() ? 'Shipped!' : bays[level][0],coral);
        meter(g,726,'DOCKED',docked()+' / '+crates.length,mint);
        meter(g,909,'MOVES',history.length,gold);
        if (shipped()) {
          note(g,255,level === bays.length-1 ? 'Warehouse cleared!' : 'All crates on their pads.',mint);
          note(g,302,'Time for a battery break.');
          action(g,advance(level,bays,'bay'),mint);
        } else if (menu >= 0) {
          note(g,242,'Left / Right   Choose');
          note(g,278,'Up / Down   Cancel');
          note(g,322,menu ? 'Reset the whole bay?' : 'Take back one step?',white);
          action(g,menu ? 'OK   Reset bay' : 'OK   Undo move',gold);
        } else {
          note(g,241,'Push crates onto mint pads.',white);
          note(g,280,'D-pad   Walk or push');
          note(g,320,message || 'One crate at a time.',message ? gold : mist,21);
          action(g,'OK   Undo / reset',coral);
        }
      }
    };
  });

  Workshop.register('orbit', () => {
    // Launch column, altitude row, lateral velocity, left pad column, fuel.
    const sites = [
      ['Milk Sea',1,0,0,5,7],
      ['Plum Ridge',10,0,-1,2,6],
      ['Ion Basin',0,1,1,9,6],
      ['Far Horizon',11,1,-1,0,5]
    ];
    let stage = 0, x, y, vx, vy, pad, fuel, result, track;
    function launch() {
      [,x,y,vx,pad,fuel] = sites[stage];
      vy = 0;
      track = [];
      result = '';
    }
    launch();
    const px = n => 51+54*n, py = n => 40+39*n;
    const onPad = n => n === pad || n === pad+1;
    return {
      static: true,
      key(k) {
        if (result) {
          if (k === 'ok') {
            if (result === 'Touchdown!') stage = (stage+1)%sites.length;
            launch();
          }
          return;
        }
        if (k !== 'ok' && !fuel) return;
        track.push([x,y]);
        if (k !== 'ok') fuel--;
        if (k === 'left') vx--;
        if (k === 'right') vx++;
        if (k === 'down') vx = 0;
        vy += k === 'up' ? -1 : 1;
        x += vx;
        y += vy;
        if (x < 0 || x >= 12 || y < 0) result = 'Off course';
        else if (y >= 9) {
          if (!onPad(x)) result = 'Missed pad';
          else if (vx) result = 'Sideways skid';
          else if (vy > 2) result = 'Hard landing';
          else result = 'Touchdown!';
        }
      },
      draw(g) {
        const won = result === 'Touchdown!';
        const sky = g.createLinearGradient(0,12,0,440);
        sky.addColorStop(0,'#0c1027');
        sky.addColorStop(1,'#433968');
        rect(g,12,12,671,428,sky,21);
        for (let i=1;i<75;i++) dot(g,22+i*137%650,24+i*i*53%346,i%3 ? 1 : 2,'#acb7e5');
        dot(g,495,116,69,'#594e87');
        dot(g,512,102,57,'#847ab2');
        for (const [a,b,r] of [[504,78,10],[544,103,16],[481,123,6]]) dot(g,a,b,r,'#74689e');
        for (let i=0;i<12;i++) {
          const cx = px(i);
          if (onPad(i)) rect(g,cx-27,19,54,390,'#8bedcf17',0);
          for (let j=0;j<=9;j++) dot(g,cx,py(j),3,onPad(i) ? mint : '#8992b4');
          if (!onPad(i)) polygon(g,'#716684',cx-27,419,cx-27,408,cx,394+i*11%21,cx+27,409,cx+27,419);
        }
        rect(g,px(pad)-27,409,108,9,mint,4);
        for (const a of [-23,77]) rect(g,px(pad)+a,398,5,20,mint,2);
        for (const [a,b] of track) dot(g,px(a),py(b),5,'#c2afee');
        const cx = px(Math.max(0,Math.min(11,x))), cy = py(Math.max(0,Math.min(9,y)));
        if (!result && x+vx>=0 && x+vx<12 && y+vy+1>=0) {
          const tx = px(x+vx), ty = py(Math.min(9,y+vy+1));
          g.save();
          g.setLineDash([5,5]);
          line(g,cx,cy,tx,ty,gold,3);
          g.restore();
          dot(g,tx,ty,10,gold);
          dot(g,tx,ty,6,ink);
        }
        if (result && !won) {
          for (let i=0;i<12;i++) {
            const a = i*Math.PI/6;
            line(g,cx,cy,cx+22*Math.cos(a),cy+22*Math.sin(a),coral,6);
          }
          dot(g,cx,cy,12,gold);
        } else {
          for (const a of [-1,1]) {
            line(g,cx+a*8,cy+4,cx+a*18,cy+16,white,4);
            line(g,cx+a*13,cy+16,cx+a*23,cy+16,gold,4);
          }
          dot(g,cx,cy-4,14,white);
          dot(g,cx,cy-5,10,ink);
          dot(g,cx+2,cy-7,5,blue);
          rect(g,cx-17,cy+3,34,8,gold,3);
        }
        panel(g,'SITE   '+(stage+1)+' / '+sites.length,result || sites[stage][0],blue);
        const drift = vx ? Math.abs(vx)+(vx<0 ? ' left' : ' right') : '0';
        meter(g,726,'DRIFT',drift,vx ? gold : mint);
        meter(g,909,'FALL',vy,vy>2 ? coral : mint);
        note(g,229,'Fuel   '+fuel+' / '+sites[stage][5]+'     •     Turn '+(track.length+1),fuel ? blue : coral,21);
        if (result) {
          note(g,270,won ? 'Safe on the mint pad!' : 'Aim for the mint pad.',won ? mint : gold);
          note(g,313,won ? 'Fuel saved   '+fuel : 'Drift 0   •   Fall 1 or 2');
          action(g,won ? advance(stage,sites,'site') : 'OK   Retry site',won ? mint : coral);
        } else {
          note(g,266,'Mint pad: drift 0, fall 1 or 2',mint,22);
          note(g,299,fuel ? 'Left / Right   Drift −1 / +1' : 'Fuel empty. Coast only.',white,21);
          if (fuel) note(g,331,'Up   Fall −1     Down   Stop drift',white,21);
          action(g,'OK   Coast  •  Fall +1',gold);
          text(g,'Ring = coast  •  Gravity +1 except on Up  •  D-pad costs 1',346,433,18,white,600,'center',610);
        }
      }
    };
  });

  Workshop.register('duel', () => {
    const pearls = [2,4,10,24,30,32];
    const colors = [coral,blue];
    const offsets = [-7,1,7,-1];
    let cells, player, cursor, anchors, turns, finished, starter = 0;
    function neighbor(i,d) {
      const col = i%7 + dx[d], row = Math.floor(i/7) + dy[d];
      return col<0 || col>=7 || row<0 || row>=5 ? -1 : i+offsets[d];
    }
    const value = i => pearls.includes(i) ? 3 : 1;
    const score = p => cells.reduce((s,c,i) => s+(c === p ? value(i) : 0),0);
    function legal(i) {
      return cells[i] === -1 && offsets.some((_,d) => cells[neighbor(i,d)] === player);
    }
    // A one-space gap between two friendly colonies fills on the placing turn.
    function growth(i) {
      const claim = [i];
      for (let d=0;d<4;d++) {
        const gap = neighbor(i,d);
        if (cells[gap] === -1 && cells[neighbor(gap,d)] === player) claim.push(gap);
      }
      return claim;
    }
    function select() {
      const choices = cells.map((_,i)=>i).filter(legal);
      const distance = i => Math.abs(i%7-anchors[player]%7) +
        Math.abs(Math.floor(i/7)-Math.floor(anchors[player]/7));
      cursor = choices.sort((a,b)=>distance(a)-distance(b) || (player ? b-a : a-b))[0];
      return choices.length > 0;
    }
    function start() {
      cells = Array(35).fill(-1);
      anchors = [14,20];
      cells[14] = 0;
      cells[20] = 1;
      turns = 0;
      finished = false;
      player = starter;
      select();
    }
    start();
    function colony(g,x,y,p) {
      const color = colors[p];
      if (p === 0) {
        for (const a of [-1,1]) {
          line(g,x,y+9,x+a*17,y-1,color,8);
          line(g,x+a*17,y-1,x+a*17,y-13,color,8);
          dot(g,x+a*17,y-13,5,color);
        }
        line(g,x,y+20,x,y-19,color,8);
        dot(g,x,y-19,6,color);
        rect(g,x-14,y+15,28,8,color,4);
      } else {
        for (let i=0;i<6;i++) {
          const a = i*Math.PI/3;
          dot(g,x+14*Math.cos(a),y+14*Math.sin(a),10,color);
        }
        dot(g,x,y,10,ink);
        dot(g,x,y,5,white);
      }
    }
    return {
      static: true,
      key(k) {
        if (finished) {
          if (k === 'ok') {
            starter = 1-starter;
            start();
          }
        } else if (k !== 'ok') {
          const next = neighbor(cursor,keys.indexOf(k));
          if (next !== -1) cursor = next;
        } else if (legal(cursor)) {
          for (const i of growth(cursor)) cells[i] = player;
          anchors[player] = cursor;
          turns++;
          player = 1-player;
          if (turns === 20) finished = true;
          else if (!select()) {
            player = 1-player;
            if (!select()) finished = true;
          }
        }
      },
      draw(g) {
        const scores = [score(0),score(1)];
        const canPlay = !finished && legal(cursor);
        const claim = canPlay ? growth(cursor) : [];
        const color = colors[player];
        rect(g,42,8,610,436,'#0e2433',25);
        cells.forEach((p,i) => {
          const x = 95+84*(i%7), y = 58+84*Math.floor(i/7);
          const active = !finished && i === cursor;
          const ready = !finished && legal(i);
          if (active || claim.includes(i)) rect(g,x-41,y-41,82,82,active ? gold : color,16);
          rect(g,x-36,y-36,72,72,p === 0 ? '#59313a' : p === 1 ? '#194c6d' : '#1a3949',12);
          if (p !== -1) colony(g,x,y,p);
          else if (ready) {
            dot(g,x,y,12,color);
            dot(g,x,y,7,ink);
          } else {
            dot(g,x-12,y+7,4,'#325162');
            dot(g,x-5,y-3,2,'#325162');
          }
          if (pearls.includes(i)) {
            dot(g,x+22,y-22,11,ink);
            dot(g,x+22,y-22,8,gold);
            dot(g,x+20,y-25,3,white);
          }
        });
        if (finished) {
          const tie = scores[0] === scores[1], winner = scores[0]>scores[1] ? 0 : 1;
          panel(g,'REEF   /   FINAL SCORE',tie ? 'Shared reef!' : 'Player '+(winner+1)+' wins!',tie ? gold : colors[winner]);
          note(g,255,'Pass the controller.');
          note(g,301,'Player '+(2-starter)+' starts next.',white);
          action(g,'OK   Rematch',mint);
        } else {
          panel(g,'REEF   /   TURN '+(turns+1)+' OF 20','Player '+(player+1)+' to plant',color);
          note(g,235,'D-pad   Pick a ring by yours.',white,22);
          note(g,271,'Tile 1 pt   •   Gold pearl 3 pts',gold,21);
          note(g,306,'Bridge a gap of 1 for a free tile.',mist,21);
          note(g,337,'Pass after planting. High score wins.',mist,19);
          action(g,canPlay ? 'OK   Plant   +'+claim.reduce((s,i)=>s+value(i),0) : 'OK   Needs a ring',canPlay ? color : mist);
        }
        meter(g,726,'P1   CORAL',scores[0],coral);
        meter(g,909,'P2   BLOOM',scores[1],blue);
      }
    };
  });
})();

export { Workshop };
