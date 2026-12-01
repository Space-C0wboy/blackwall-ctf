/* BLACKWALL//0P3R4T0R client. Everything from the wire (paths, user agents, hosts) is attacker
   controlled, so it only ever reaches the DOM through textContent or canvas fillText. */
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ================= settings (persisted; the settings screen in fx.js edits these) =================
  const DEFAULTS = { sound: false, rain: true, packets: true, stamps: true, flares: true, edTalk: true, saver: true, hotPaths: true, rivalry: true, moods: true,
    boxDamage: true, wallFx: true, packetStyles: true, runners: true, crt: true, atmosphere: true, rainWords: true, doodles: true, popups: true, boot: true, timeline: true, health: true, stuck: true, ticker: true, news: true, scores: true,
    morale: true, edWindows: true, alerts: true, typos: true, afk: true, stains: true, stickies: true, shiftLog: true, wrongCalls: true, wallScars: true,
    desperate: true, resignation: true, ads: true, street: true, bank: true, tv: true, projector: false,
    breach: true, meters: true, syslog: true, memos: true, todo: true };
  const CALM_OFF = ['flares', 'saver', 'boxDamage', 'wallFx', 'runners', 'crt', 'atmosphere', 'rainWords', 'doodles', 'popups', 'boot', 'ads', 'tv'];
  const cfg = { ...DEFAULTS };
  if (calm) for (const k of CALM_OFF.concat('rain', 'packets')) cfg[k] = false; // reduced-motion starts quiet
  try {
    const saved = JSON.parse(localStorage.getItem('bw-cfg') || 'null');
    if (saved) for (const k of Object.keys(DEFAULTS)) if (typeof saved[k] === 'boolean') cfg[k] = saved[k];
  } catch { /* corrupt settings: keep defaults */ }
  const saveCfg = () => localStorage.setItem('bw-cfg', JSON.stringify(cfg));
  // tiny event bus so the effects layer (fx.js) can react without reaching into this file
  const subs = {};
  const on = (name, fn) => { (subs[name] ||= []).push(fn); };
  const fire = (name, data) => { for (const fn of subs[name] || []) fn(data); };
  const C = { green: '#39ff14', cyan: '#00e5ff', magenta: '#ff2bd6', amber: '#ffb000', red: '#ff2b3e', tomato: '#ff5a36', cream: '#ffe9b0', dark: '#07090a' };
  const KIND = { ok: '#1f8b4c', recon: '#2b8f9c', auth: C.cyan, scan: C.amber, exploit: C.magenta, pop: C.red, down: C.red };
  const STATUS = { ok: 'LURKING', recon: 'POKING', auth: 'KNOCKING', scan: 'SCANNING', exploit: 'EXPLOITING', pop: 'POPPED IT', down: 'BROKE IT' };
  const GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉ0123456789$#%&@ABCDEF'.split('');

  // ================= pixel critters (procedural, one per diver) =================
  const HUES = [C.green, C.cyan, C.magenta, C.amber, C.tomato, '#a06bff', '#7dffcf', '#ff7ab8'];
  const HEAD = ['..XXXXXXXX..', '.XXXXXXXXXX.', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', '.XXXXXXXXXX.', '..XXXXXXXX..', '...XX..XX...'];
  const EARS = [
    ['.X........X.', '.XX......XX.', '.XXX....XXX.'], // cat
    ['.....A......', '.....X......', '.....X......'], // antenna
    ['..XX....XX..', '..XX....XX..', '..XX....XX..'], // bunny
    ['X..........X', 'XX........XX', '.XX......XX.'], // horns
    ['............', '............', '..AAAAAAAA..'], // headphones
    ['..X..X..X...', '.XXXXXXXXX.X', '.XXXXXXXXXX.'], // Ed's mop
  ];
  function critter(seed, ed) {
    const h = hash(seed), bi = h % 8;
    const body = ed ? C.tomato : HUES[bi];
    const accent = ed ? C.amber : HUES[(bi + 1 + ((h >>> 3) % 7)) % 8];
    const ears = ed ? 5 : (h >>> 6) % 5, eyes = (h >>> 9) % 3, mouth = (h >>> 12) % 3;
    const c = document.createElement('canvas'); c.width = c.height = 12;
    const x = c.getContext('2d');
    const px = (col, row, color, w = 1, hh = 1) => { x.fillStyle = color; x.fillRect(col, row, w, hh); };
    EARS[ears].concat(HEAD).forEach((r, y) => [...r].forEach((ch, i) => { if (ch !== '.') px(i, y, ch === 'A' ? accent : body); }));
    px(0, 10, 'rgba(0,0,0,.28)', 12, 2);
    x.globalCompositeOperation = 'destination-in'; // keep the shade inside the silhouette
    const mask = document.createElement('canvas'); mask.width = mask.height = 12;
    const mx = mask.getContext('2d');
    EARS[ears].concat(HEAD).forEach((r, y) => [...r].forEach((ch, i) => { if (ch !== '.') mx.fillRect(i, y, 1, 1); }));
    x.drawImage(mask, 0, 0); x.globalCompositeOperation = 'source-over';
    if (ears === 4) { px(0, 6, accent, 1, 2); px(11, 6, accent, 1, 2); }
    if (ed) { // goggles pushed up, happy eyes, huge grin
      px(2, 4, C.amber, 8, 1); px(3, 4, C.cyan, 2, 1); px(7, 4, C.cyan, 2, 1);
      [[2, 7], [3, 6], [4, 7], [7, 7], [8, 6], [9, 7]].forEach(([a, b]) => px(a, b, C.dark));
      px(3, 8, C.dark, 6, 2); px(4, 8, '#fff', 4, 1);
    } else {
      if (eyes === 0) { px(3, 6, C.dark, 2, 2); px(7, 6, C.dark, 2, 2); px(3, 6, '#fff'); px(7, 6, '#fff'); }
      else if (eyes === 1) { px(1, 6, accent, 10, 2); px(3, 6, C.dark, 2, 1); px(7, 6, C.dark, 2, 1); }
      else { px(4, 5, '#fff', 4, 3); px(5, 6, C.dark, 2, 2); }
      if (mouth === 0) { px(4, 8, C.dark); px(7, 8, C.dark); px(5, 9, C.dark, 2, 1); }
      else if (mouth === 1) px(5, 9, C.dark, 2, 1);
      else { px(4, 9, C.dark, 4, 1); px(5, 10, '#fff'); }
      if (h & 0x8000 && bi !== 7) { px(1, 8, '#ff7ab8'); px(10, 8, '#ff7ab8'); }
    }
    return { canvas: c, color: body };
  }

  // ================= matrix rain (ported from the Bazaar's glitch.js, now mood-reactive) =================
  const rain = (() => {
    const cv = $('#matrix'), ctx = cv.getContext('2d'), fs = 14;
    let drops = [], tint = null, tintUntil = 0, last = 0, heat = 0;
    const words = new Map(); // column -> a word being written down the screen
    const resize = () => { cv.width = innerWidth; cv.height = innerHeight; drops = Array.from({ length: Math.floor(cv.width / fs) }, () => Math.floor(Math.random() * -40)); words.clear(); };
    resize(); addEventListener('resize', resize);
    function draw(now) {
      requestAnimationFrame(draw);
      if (!cfg.rain || now - last < 55 - heat * 25) return; // a busy net rains faster
      last = now;
      const hot = now < tintUntil;
      ctx.fillStyle = 'rgba(7,9,10,0.08)'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.font = fs + 'px monospace';
      for (let i = 0; i < drops.length; i++) {
        if (words.has(i)) continue;
        ctx.fillStyle = hot && Math.random() < 0.5 ? tint : Math.random() < 0.12 + heat * 0.2 ? '#aaffcc' : '#1f8b4c';
        ctx.fillText(GLYPHS[(Math.random() * GLYPHS.length) | 0], i * fs, drops[i] * fs);
        if (drops[i] * fs > cv.height && Math.random() > 0.975) drops[i] = 0;
        drops[i] += hot ? 2 : 1; // the rain speeds up when something lands
      }
      ctx.font = 'bold ' + fs + 'px monospace';
      for (const [col, w] of words) { // redraw the word so far each tick so it stays lit while it types
        w.i++;
        for (let j = 0; j < Math.min(w.i, w.text.length); j++) {
          ctx.fillStyle = C.dark; ctx.fillRect(col * fs, (w.row + j - 1) * fs + 3, fs, fs);
          ctx.fillStyle = j === w.i - 1 ? '#fff' : C.cream; ctx.fillText(w.text[j], col * fs, (w.row + j) * fs);
        }
        if (w.i > w.text.length + 14) { words.delete(col); drops[col] = w.row + w.text.length; }
      }
    }
    requestAnimationFrame(draw);
    return {
      surge(color, ms) { tint = color; tintUntil = performance.now() + ms; },
      sync() { if (!cfg.rain) ctx.clearRect(0, 0, cv.width, cv.height); },
      heat(h) { heat = h; },
      word(text) {
        if (!cfg.rain || !cfg.rainWords || words.size > 3 || !drops.length) return;
        const t = String(text).toUpperCase().slice(0, 22);
        words.set((Math.random() * drops.length) | 0, { text: t, i: 0, row: 3 + ((Math.random() * Math.max(1, cv.height / fs - t.length - 6)) | 0) });
      },
    };
  })();

  // ================= datamosh flare (Lamp's, lifted from the CTF and queued) =================
  const fireFlare = (() => {
    const CFG = { dens: 46, scale: 100, region: 40, aspect: 55, jit: 60, drag: 100, trail: 54, cglow: 53, tsplit: 24, ttear: 93, tjit: 100, fs: 4.8, dur: 2000 };
    const PAL = ['#39ff14', '#00eaff', '#7a3cff', '#c840ff', '#ff2f9e', '#ff1f5e', '#14ff5a'];
    const flare = el('div'); flare.id = 'flare';
    const mosh = el('canvas'); mosh.id = 'mosh';
    const wrap = el('div', 'fl-textwrap');
    const [tCyan, tRed, tTear1, tTear2, tBase] = ['fl-cyan', 'fl-red', 'fl-tear', 'fl-tear', 'fl-base'].map((c) => el('span', 'fl-t ' + c));
    wrap.append(el('div', 'fl-scrim'), tCyan, tRed, tTear1, tTear2, tBase);
    flare.append(el('div', 'fl-dim'), mosh, wrap, el('div', 'fl-scan'));
    document.body.append(flare);
    const fctx = mosh.getContext('2d');
    let W = 0, H = 0, blocks = [], running = false, startT = 0;
    const queue = [];
    const zone = () => { const base = Math.min(W, H) * (0.18 + CFG.region / 100 * 0.42); return { rw: base * (0.9 + CFG.aspect / 100 * 1.7), rh: base }; };
    const newBlock = () => {
      const s = CFG.scale / 100, m = Math.min(W, H), z = zone(), vert = Math.random() < 0.5;
      let w = rnd(0.05, 0.14) * m * (0.5 + s), h = rnd(0.05, 0.14) * m * (0.5 + s);
      if (vert) h *= 1.5; else w *= 1.5;
      return { hx: W / 2 + rnd(-1, 1) * z.rw, hy: H / 2 + rnd(-1, 1) * z.rh, w, h, c: pick(PAL), a: rnd(0.2, 0.62), life: rnd(3, 20) | 0 };
    };
    function setText(t) {
      for (const n of [tBase, tCyan, tRed, tTear1, tTear2]) n.textContent = t;
      let px = CFG.fs * innerWidth / 100;
      fctx.font = '700 ' + px + 'px Rajdhani, sans-serif';
      const w = fctx.measureText(t).width + 4 * (t.length - 1);
      if (w > innerWidth * 0.9) px *= innerWidth * 0.9 / w;
      flare.style.setProperty('--fs', px.toFixed(1) + 'px');
    }
    function stop() { running = false; flare.classList.remove('on'); fctx.clearRect(0, 0, W, H); tTear1.style.opacity = tTear2.style.opacity = 0; if (queue.length) setTimeout(() => start(queue.shift()), 250); }
    function frame(now) {
      if (!running) return;
      const t = (now - startT) / 1000;
      if (now - startT > CFG.dur) return stop();
      const z = zone(), cx = W / 2, cy = H / 2;
      fctx.globalCompositeOperation = 'destination-out';
      fctx.fillStyle = 'rgba(0,0,0,' + CFG.trail / 100 + ')'; fctx.fillRect(0, 0, W, H);
      fctx.globalCompositeOperation = 'lighter';
      const cg = CFG.cglow / 100, g = fctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(z.rw, z.rh) * 1.2);
      g.addColorStop(0, 'rgba(57,255,20,' + 0.10 * cg + ')'); g.addColorStop(0.55, 'rgba(0,234,255,' + 0.05 * cg + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
      fctx.fillStyle = g; fctx.fillRect(0, 0, W, H);
      const jit = CFG.jit / 100;
      for (const b of blocks) {
        if (b.life > 0) b.life--; else if (Math.random() < jit * 0.28) Object.assign(b, newBlock());
        fctx.globalAlpha = b.a; fctx.fillStyle = b.c;
        fctx.fillRect((b.hx + rnd(-1, 1) * jit * 34 - b.w / 2) | 0, (b.hy + rnd(-1, 1) * jit * 34 - b.h / 2) | 0, b.w | 0, b.h | 0);
      }
      fctx.globalAlpha = 1; fctx.globalCompositeOperation = 'source-over';
      const drag = CFG.drag / 100, n = 1 + ((drag * 6) | 0);
      const x0 = clamp((cx - z.rw) | 0, 0, W), wid = Math.max(1, clamp((cx + z.rw) | 0, 0, W) - x0);
      const y0 = clamp((cy - z.rh) | 0, 0, H), hgt = Math.max(1, clamp((cy + z.rh) | 0, 0, H) - y0);
      for (let k = 0; k < n; k++) {
        if (Math.random() < 0.5) { const bw = rnd(6, 30) | 0, bx = clamp((cx + rnd(-1, 1) * z.rw) | 0, 0, W - bw); fctx.drawImage(mosh, bx, y0, bw, hgt, bx, clamp(y0 + ((rnd(-1, 1) * drag * 130) | 0), -hgt, H), bw, hgt); }
        else { const bh = rnd(6, 30) | 0, by = clamp((cy + rnd(-1, 1) * z.rh) | 0, 0, H - bh); fctx.drawImage(mosh, x0, by, wid, bh, clamp(x0 + ((rnd(-1, 1) * drag * 130) | 0), -wid, W), by, wid, bh); }
      }
      const split = CFG.tsplit;
      const sx = Math.sin(t * 9) * split * 0.5 + (Math.random() < 0.12 ? rnd(-split, split) : Math.sin(t * 23) * split * 0.4);
      const sy = Math.random() < 0.08 ? rnd(-split * 0.4, split * 0.4) : 0;
      tCyan.style.transform = `translate(${-sx.toFixed(1)}px,${-sy.toFixed(1)}px)`;
      tRed.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
      for (const t2 of [tTear1, tTear2]) {
        if (Math.random() < CFG.ttear / 100 * 0.35) {
          const lo = rnd(0, 70), band = rnd(8, 26);
          t2.style.clipPath = `inset(${lo.toFixed(0)}% 0 ${(100 - lo - band).toFixed(0)}% 0)`;
          t2.style.transform = `translateX(${(rnd(-1, 1) * split * 2.2) | 0}px)`;
          t2.style.color = Math.random() < 0.5 ? '#00eaff' : '#39ff14'; t2.style.opacity = rnd(0.5, 1);
        } else t2.style.opacity = 0;
      }
      tBase.style.transform = `translate(${Math.random() < 0.16 ? rnd(-5, 5) : 0}px,${Math.random() < 0.08 ? rnd(-3, 3) : 0}px)`;
      requestAnimationFrame(frame);
    }
    function start(msg) {
      W = mosh.width = innerWidth; H = mosh.height = innerHeight;
      blocks = Array.from({ length: CFG.dens }, newBlock); setText(msg);
      flare.classList.add('on'); running = true; startT = performance.now(); requestAnimationFrame(frame);
      const shell = $('#shell'); shell.classList.remove('ice-glitch'); void shell.offsetWidth; shell.classList.add('ice-glitch');
    }
    return (msg) => { if (!cfg.flares) return; if (running) { if (queue.length < 2) queue.push(msg); } else start(msg); };
  })();

  // ================= sound (WebAudio chiptune, off until someone asks for it) =================
  const snd = (() => {
    let ctx = null, lastBlip = 0;
    const arm = () => { ctx ||= new AudioContext(); ctx.resume(); };
    const tone = (f, d, type = 'square', v = 0.04, at = 0, to = 0) => {
      if (!cfg.sound || !ctx) return;
      const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + d + 0.02);
    };
    const PITCH = { ok: 880, recon: 660, auth: 990, scan: 520, exploit: 1320, pop: 220, down: 180 };
    const FX = {
      packet: (k) => { const n = performance.now(); if (n - lastBlip < 70) return; lastBlip = n; tone(PITCH[k] || 740, 0.04, 'square', 0.012); },
      scan: () => { tone(330, 0.09, 'sawtooth'); tone(247, 0.14, 'sawtooth', 0.04, 0.1); },
      exploit: () => tone(440, 0.18, 'square', 0.04, 0, 1320),
      landed: () => { tone(660, 0.08); tone(880, 0.08, 'square', 0.04, 0.09); tone(1320, 0.16, 'square', 0.04, 0.18); },
      pop: () => { tone(900, 0.5, 'sawtooth', 0.06, 0, 60); tone(140, 0.4, 'square', 0.05, 0.05, 40); },
      down: () => { for (let i = 0; i < 6; i++) tone(i % 2 ? 392 : 523, 0.2, 'square', 0.05, i * 0.2); },
      up: () => { tone(523, 0.1); tone(784, 0.2, 'square', 0.04, 0.1); },
      rival: () => tone(600, 0.12, 'triangle', 0.05, 0, 1200),
      whistle: () => { tone(2350, 0.1, 'square', 0.04); tone(2350, 0.34, 'square', 0.04, 0.16, 2100); }, // the referee: somebody left the pitch
      solve: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.16, 'square', 0.05, i * 0.09)),
    };
    const play = (name, a) => { if (Object.hasOwn(FX, name)) FX[name](a); };
    const btn = $('#sndBtn'), paint = () => { btn.textContent = cfg.sound ? 'SOUND ON' : 'SOUND OFF'; btn.classList.toggle('on', cfg.sound); };
    play.set = (v) => { cfg.sound = !!v; saveCfg(); if (cfg.sound) { arm(); play('up'); } paint(); fire('cfg', 'sound'); return cfg.sound; };
    play.toggle = () => play.set(!cfg.sound);
    btn.addEventListener('click', play.toggle);
    addEventListener('pointerdown', () => { if (cfg.sound) arm(); }); // browsers only allow audio after a gesture
    paint();
    return play;
  })();

  // ================= Ed (the defender riding shotgun) =================
  const ed = (() => {
    const face = $('#edFace'), out = $('#edSay');
    face.append(critter('ed', true).canvas);
    let timer, quietUntil = 0;
    function say(text, force) {
      const now = performance.now();
      if (!force && now < quietUntil) return;
      quietUntil = now + 3500;
      clearInterval(timer); out.textContent = '';
      // Ed's typing gets worse as morale drops (life.js sets BW.slop, 0 to 1): wrong key, a beat, backspace, carry on.
      const slop = (window.BW && window.BW.slop) || 0, keys = [];
      for (const ch of text) { if (/[a-z]/.test(ch) && Math.random() < slop * 0.07) keys.push(String.fromCharCode(97 + Math.random() * 26 | 0), null, null, null, null, '\b', null); keys.push(ch); }
      if (!force && slop > 0.6 && keys.length > 30 && Math.random() < 0.15) keys.splice(Math.floor(keys.length * rnd(0.4, 0.8)), Infinity, ...'... hang on'); // loses the thread
      let i = 0, shown = '';
      timer = setInterval(() => { const k = keys[i++]; if (k === '\b') shown = shown.slice(0, -1); else if (k) shown += k; out.textContent = shown; if (i >= keys.length) clearInterval(timer); }, 16);
      face.classList.add('hype'); setTimeout(() => face.classList.remove('hype'), 900);
    }
    const IDLE = ['Ed is watching the wire~ nothing gets past the goggles.', 'quiet net. suspiciously quiet net.', 'counting packets... one packet, two packet...', 'the blackwall holds. for now!', 'type "help" down there if you get bored.'];
    setInterval(() => { if (cfg.edTalk) say(pick(IDLE)); }, 17000);
    return say;
  })();
  const LINES = {
    join: ['new diver on the net: {op}! hi hi~', '{op} just jacked in. Ed sees you!'],
    ai: ['{op} brought a robot friend! hello {x}~', 'Ed sees you, {x}. {op} is not typing that.', 'a machine is diving for {op}: {x}. beep boop!'],
    bot: ['{op} types like a metronome. is that an agent?', 'act, think, act, think. {op}, are you a robot?', 'Ed smells a loop on {box}. {op} has help.'],
    scan: ['Gotcha! {op} is running {x}. LOUD.', '{x} fingerprints all over {box}. hello {op}~', '{op} brought {x}. subtle as a brick.'],
    exploit: ['ooh, {op} is trying {x} on {box}!', '{x} attempt logged. nice try, {op}~', 'Ed caught that: {x} from {op}.'],
    landed: ['uh oh. that {x} from {op} got a clean answer back!', '{op} may have landed {x} on {box}. flagging it!'],
    pop: ['BANG. {box} just coughed up a 5xx for {op}!', '{box} is throwing errors. {op}, what did you do?!'],
    down: ['{box} went dark! origin is not answering.', 'box down! box down! {box} needs a hug (and a restart).'],
    up: ['{box} is back online. phew~', 'origin answered again. {box} lives!'],
    solve: ['flag captured! {op} cracked {x}.', '{op} solved {x}. Ed is taking notes~'],
    oob: ['TWEEEET! {op}, {box} is NOT in scope. yellow card!', 'hey hey hey. {op}. {box} is the club, not the CTF. {x}?? really??', 'out of bounds, {op}! the targets are on the RIGHT. Ed is telling Lamp.'],
    tres: ['somebody from the internet is trying {x} on {box}. not one of ours. rude!', 'trespasser on {box}: {x}. Ed is writing down the plate number.', 'the internet is poking {box} again ({x}). shoo!'],
    rule: ['Gotcha! the SIEM caught {op}: {x}.', 'detection fired on {op}. {x}. case opened!', 'Ed saw that, {op}. rule hit: {x}.'],
    blood: ['FIRST BLOOD! {op} is first through {x}!', 'nobody had {x} until {op}. first blood!'],
    overtake: ['{op} just passed {rival}! drama!', 'move over {rival}, {op} is coming through~'],
    turf: ['{rival} and {op} are both hammering {box}. share nicely!', 'turf war on {box}: {rival} vs {op}!'],
  };
  const quip = (k, v, force) => cfg.edTalk && ed(pick(LINES[k]).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '?'), force);

  // ================= state =================
  const BOXES = {
    platform: { tab: 'CTFD', name: 'SCOREBOARD', c: C.cyan, x: '4%', y: '3%', r: '-1.6deg', art: " .-=[ CTFD ]=-\n | o  o  o  o |\n '------------'" },
    act1: { tab: 'ACT 1', name: 'BLACKWALL BAZAAR', c: C.green, x: '67.5%', y: '5%', r: '1.4deg', art: '  /\\/\\/\\/\\/\\/\\\n [ BAZAAR  $$ ]\n |_|_|__|_|_|_|' },
    act2: { tab: 'ACT 2', name: 'THE REBOOT', c: C.amber, x: '67.5%', y: '37%', r: '.8deg', art: "  .----------.\n  | > _      |\n  '---[##]---'" },
    act3: { tab: 'ACT 3', name: 'SEALED', c: '#a06bff', x: '67.5%', y: '69%', r: '-1.1deg', art: '   .-""""""-.\n  /   ????   \\\n  \\__SEALED__/' },
    wild: { tab: '???', name: 'UNMAPPED HOST', c: '#7dffcf', x: '4%', y: '28%', r: '1.8deg', art: '  ~ ~ ~ ? ~ ~ ~\n   off the map\n  ~ ~ ~ ~ ~ ~ ~' },
  };
  const ops = new Map(), seen = new Set(), cool = new Map();
  const stats = { scan: 0, xpl: 0, pop: 0, solve: 0, rule: 0, times: [] };
  const STUCK_MS = 20 * 60000;
  let focusBox = null;
  let names = {}, focus = null, dirty = true, spoiler = false, kicker = null, ready = false, lastLive = Date.now();
  const once = (key, ms) => { const now = Date.now(); if ((cool.get(key) || 0) > now) return false; cool.set(key, now + ms); return true; };

  function mountBox(k, b) {
    Object.assign(b, { key: k, req: 0, xpl: 0, pop: 0, ice: 100, down: false, crackedUntil: 0, by: new Map(), tagc: new Map(), times: [] });
    const n = b.el = el('div', 'box');
    n.style.cssText = `--x:${b.x};--y:${b.y};--r:${b.r};--c:${b.c}`;
    n.hidden = true; // boxes appear when traffic first reaches them
    const meta = el('div', 'box-meta');
    meta.append(b.led = el('span', 'led', 'ONLINE'), b.hits = el('b', '', '0'));
    n.append(el('div', 'box-tab', b.tab), b.artEl = el('pre', 'box-art', b.art), el('div', 'box-name', b.name), b.iceEl = el('div', 'box-ice'), meta);
    n.tabIndex = 0; n.setAttribute('role', 'button'); n.title = 'click for who is attacking this box';
    const open = () => { const on = focusBox !== b; if (on && focus) setFocus(null); focusBox = on ? b : null; };
    n.addEventListener('click', open); n.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    $('#boxes').append(n);
    return b;
  }
  for (const [k, b] of Object.entries(BOXES)) mountBox(k, b);
  // Boxes the adapter names by service role ("svc:hub"). Capped: names come off the wire.
  // Boxes sit on a loose 3 x 4 grid (columns 4/34.5/67.5%, rows about 26% apart) so none overlap at any window size. The bottom quarter of the left and middle columns is the desk: Ed's TV on the left, sticky notes and stamps in the middle.
  // The right column, full height, is the IN SCOPE zone (.scope in style.css) and holds only the three acts; everything else stays left of it.
  const SLOTS = [['34.5%', '27%', '-.9deg', C.cyan], ['34.5%', '53%', '1.2deg', C.tomato], ['34.5%', '1%', '-1.3deg', '#ff7ab8']];
  const dyn = new Map();
  function boxFor(key) {
    if (Object.hasOwn(BOXES, key)) return BOXES[key];
    if (dyn.has(key)) return dyn.get(key);
    if (!key.startsWith('svc:') || dyn.size >= SLOTS.length) return BOXES.wild;
    const [x, y, r, c] = SLOTS[dyn.size], name = key.slice(4).toUpperCase();
    // Not CTF boxes: the club's Synchronet BBS (lib/bbs.js) and its public website (lib/www.js).
    const [label, art] = { 'svc:bbs': ['DC205 BBS', "  .-[ SYNCHRONET ]-.\n  | telnet ssh irc |\n  '----------------'"], 'svc:www': ['DC205.ORG', "  .--[ WWW ]--.\n  | <html> :) |\n  '-----------'"] }[key] || ['PLAYER INSTANCES', BOXES.act2.art];
    const b = mountBox(key, { tab: name, name: label, c, x, y, r, art });
    dyn.set(key, b);
    return b;
  }
  const allBoxes = () => [...Object.values(BOXES), ...dyn.values()];

  const ADJ = ['neon', 'glitch', 'turbo', 'static', 'pixel', 'chrome', 'laser', 'fuzzy', 'hyper', 'zero', 'mango', 'tofu', 'void', 'soda', 'mochi', 'rogue'];
  const ANI = ['tanuki', 'gecko', 'moth', 'corgi', 'axolotl', 'crow', 'ferret', 'mantis', 'otter', 'possum', 'koi', 'bat', 'lynx', 'newt', 'wasp', 'yak'];
  const ipSeen = new Map(), sharedIp = (ip) => (ipSeen.get(ip)?.size || 0) > 1; // ip -> the players seen on it
  function getOp(ev) {
    const key = ev.player || ev.ip;
    let o = ops.get(key);
    if (o) return o;
    // An ip several players share keeps its own card: the server could not say whose that traffic was.
    if (ev.player && ev.ip) { let s = ipSeen.get(ev.ip); if (!s) ipSeen.set(ev.ip, s = new Set()); s.add(ev.player); }
    if (ev.player && !sharedIp(ev.ip) && (o = ops.get(ev.ip))) { ops.delete(ev.ip); o.key = key; o.named = true; ops.set(key, o); return o; } // seen by ip first, now we know who it is
    // Internet noise must not grow this map without bound: past the cap, the quietest stranger makes room. Players are never dropped.
    if (ops.size >= 150) { const old = [...ops.values()].filter((p) => !p.named && p.key !== focus).sort((a, b) => a.last - b.last)[0]; if (old) ops.delete(old.key); }
    const h = hash(key);
    let handle = names[key] || names[ev.ip] || `${ADJ[h % 16]}-${ANI[(h >>> 4) % 16]}`;
    if ([...ops.values()].some((p) => p.handle === handle)) handle += '-' + (h >>> 24).toString(16);
    const s = critter(key), disp = el('canvas'); disp.width = disp.height = 12;
    o = { key, handle: String(handle).slice(0, 18), color: s.color, base: s.canvas, sprite: disp, first: Date.now(), solves: 0, popUntil: 0, crownUntil: 0,
      tools: new Set(), ais: new Set(), boxes: new Set(), tagc: new Map(), rules: new Map(), chain: new Set(), log: [], badges: [], miles: [], guest: !!ev.guest, named: !!ev.player, mins: new Map(), landed: 0, sig: -1, progAt: 0, sinceProg: 0, req: 0, scan: 0, xpl: 0, pop: 0, heat: 0, last: 0, kind: 'ok', buckets: new Array(18).fill(0), bt: 0, fresh: true };
    const c = o.card = el('button', 'op'); c.type = 'button';
    const main = el('div'), h1 = el('div', 'op-h'), nm = o.nmEl = el('span', '', o.handle);
    nm.style.color = o.color;
    h1.append(nm, o.stEl = el('span', 'op-st'), o.bdEl = el('span', 'op-bd'));
    const row = el('div', 'op-row'); o.chEl = el('span', 'op-chain'); o.chEl.title = STAGES === RULE_STAGES ? 'NG-SIEM rules fired. Act 1: Gate brute force, Discovery scan, NoSQL injection, Vault IDOR, Backup exfil, Login brute force, Operator console, X = sysop RCE probe. Act 2: Q = GraphQL probing, Transfer race, W = review posting. Act 3: K = API auth guessing, F = case file probing, Site unlocked. Then AI agent, ! = abuse or ops rule, + other, flag' : 'kill chain: recon, scan, auth, exploit, pop, solve';
    for (const [k, letter] of STAGES) o.chEl.append(el('i', k === 'r:abuse' ? 'bad' : '', letter));
    row.append(o.spEl = el('span', 'op-spark'), o.chEl);
    main.append(h1, o.subEl = el('div', 'op-sub'), row);
    dress(o, '');
    o.nEl = el('div', 'op-n');
    c.append(o.rankEl = el('span', 'op-rank'), disp, main, o.nEl);
    c.addEventListener('click', () => setFocus(focus === o.key ? null : o.key));
    ops.set(key, o);
    return o;
  }
  function setFocus(key) {
    focus = key; dirty = true; if (key) focusBox = null;
    for (const n of $('#feed').children) n.classList.toggle('dim', !!key && n.dataset.k !== key);
    ed(key ? `locked on ${ops.get(key).handle}. Ed is staring.` : 'watching everybody again~', true);
  }

  // ================= the wire: packets flying from divers to boxes =================
  const wire = (() => {
    const cv = $('#wire'), ctx = cv.getContext('2d'), wallEl = $('.wall');
    let dpr = 1, crossings = 0, bulge = 0, shownBulge = 1;
    const packets = [], bursts = [], sparks = [], ripples = [], bolts = [], rects = new Map();
    const resize = () => { dpr = Math.min(devicePixelRatio || 1, 2); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; cv.style.width = innerWidth + 'px'; cv.style.height = innerHeight + 'px'; rects.clear(); };
    resize(); addEventListener('resize', resize);
    const rect = (node) => { // cached: a scanner flood must not force layout per event
      const now = performance.now(); let r = rects.get(node);
      if (!r || now - r.t > 400) { const b = node.getBoundingClientRect(); r = { t: now, x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height, top: b.top, bottom: b.bottom, left: b.left }; rects.set(node, r); }
      return r;
    };
    // Packet personalities: scans spray dots, brute force is a fast straight stream, exploits are a
    // slow comet in the diver's own colour, everything else is a drifting glyph.
    function spawn(op, box, kind, label) {
      if (!cfg.packets || document.hidden || packets.length > 260) return;
      const list = rect($('#roster')), a = op.card.isConnected ? rect(op.sprite) : list, b = rect(box.el);
      const big = kind === 'exploit' || kind === 'pop' || kind === 'down';
      const st = !cfg.packetStyles ? 'glyph' : kind === 'scan' ? 'dot' : kind === 'auth' ? 'dash' : kind === 'exploit' ? 'comet' : 'glyph';
      const x0 = a.x, y0 = clamp(a.y, list.top, list.bottom);
      for (let n = st === 'dot' ? 3 : 1; n--;) {
        const x1 = b.x + rnd(-0.3, 0.3) * b.w, y1 = b.y + rnd(-0.3, 0.3) * b.h, straight = st === 'dash';
        packets.push({ x0, y0, x1, y1, cx: (x0 + x1) / 2 + (straight ? 0 : rnd(-60, 60)), cy: (y0 + y1) / 2 + (straight ? rnd(-14, 14) : rnd(-140, 140)), t: 0,
          dur: st === 'comet' ? rnd(1300, 1800) : st === 'dash' ? rnd(260, 420) : big ? rnd(900, 1300) : rnd(450, 900),
          color: st === 'comet' ? op.color : KIND[kind], big, st, max: st === 'comet' ? 44 : big ? 28 : st === 'dash' ? 8 : st === 'dot' ? 4 : 12,
          label: n ? null : label, box, kind, key: op.key, g: pick(GLYPHS), trail: [], px: x0 });
      }
    }
    function addSparks(x, y, color, n) {
      for (let i = 0; i < n && sparks.length < 160; i++) sparks.push({ x, y, vx: rnd(-0.22, 0.22), vy: rnd(-0.35, 0.05), t: 0, color });
    }
    function bolt(box, op) { // a rule hit: the SIEM strikes back from the box to the diver
      if (!cfg.packets || document.hidden || !op.card.isConnected || box.el.hidden) return;
      const a = rect(box.el), b = rect(op.sprite);
      bolts.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y, t: 0 });
    }
    let last = performance.now();
    function frame(now) {
      requestAnimationFrame(frame);
      const dt = Math.min(now - last, 60); last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineCap = 'round';
      const wx = rect(wallEl).left + 2;
      for (let i = packets.length - 1; i >= 0; i--) {
        const p = packets[i]; p.t += dt / p.dur;
        const t = Math.min(p.t, 1), u = 1 - t;
        const x = u * u * p.x0 + 2 * u * t * p.cx + t * t * p.x1, y = u * u * p.y0 + 2 * u * t * p.cy + t * t * p.y1;
        if (p.px < wx && x >= wx && cfg.wallFx) { crossings++; if (ripples.length < 70) ripples.push({ y, t: 0, color: p.color, big: p.big }); }
        p.px = x;
        p.trail.push(x, y); if (p.trail.length > p.max) p.trail.splice(0, 2);
        const alpha = focus && p.key !== focus ? 0.12 : 1;
        ctx.strokeStyle = p.color; ctx.lineWidth = p.st === 'comet' ? 3 : p.big || p.st === 'dash' ? 2 : 1;
        for (let j = 2; j < p.trail.length; j += 2) { ctx.globalAlpha = alpha * (j / p.trail.length) * (p.big || p.st === 'dash' ? 0.8 : 0.45); ctx.beginPath(); ctx.moveTo(p.trail[j - 2], p.trail[j - 1]); ctx.lineTo(p.trail[j], p.trail[j + 1]); ctx.stroke(); }
        ctx.globalAlpha = alpha;
        if (p.st === 'dot') { ctx.fillStyle = p.color; ctx.fillRect(x - 1.5, y - 1.5, 3, 3); }
        else if (p.st !== 'dash') {
          ctx.fillStyle = p.big ? '#fff' : p.color;
          ctx.font = (p.st === 'comet' ? 24 : p.big ? 20 : 13) + 'px "DotGothic16", monospace';
          if (p.big) { ctx.shadowColor = p.color; ctx.shadowBlur = 14; }
          if (Math.random() < 0.2) p.g = pick(GLYPHS);
          ctx.fillText(p.g, x, y); ctx.shadowBlur = 0;
        }
        if (p.t >= 1) {
          packets.splice(i, 1);
          if (bursts.length < 80) bursts.push({ x, y, t: 0, color: p.color, big: p.big, label: alpha === 1 ? p.label : null });
          if (p.big) {
            const n = p.box.el; n.classList.remove('hit'); void n.offsetWidth; n.classList.add('hit');
            if (cfg.boxDamage && p.box.ice < 75) addSparks(x, y, p.color, 10);
          }
        }
      }
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i]; b.t += dt / (b.big ? 900 : 380);
        if (b.t >= 1) { bursts.splice(i, 1); continue; }
        ctx.globalAlpha = 1 - b.t; ctx.strokeStyle = b.color; ctx.lineWidth = b.big ? 2 : 1;
        const r = (b.big ? 46 : 14) * b.t;
        ctx.strokeRect(b.x - r, b.y - r, r * 2, r * 2); // square rings: it is a terminal, after all
        if (b.label) { ctx.fillStyle = b.color; ctx.font = '22px "VT323", monospace'; ctx.fillText(b.label.toUpperCase(), b.x, b.y - 26 - b.t * 40); }
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const k = sparks[i]; k.t += dt / 700;
        if (k.t >= 1) { sparks.splice(i, 1); continue; }
        k.vy += dt * 0.0009; const nx = k.x + k.vx * dt, ny = k.y + k.vy * dt;
        ctx.globalAlpha = 1 - k.t; ctx.strokeStyle = k.t < 0.3 ? '#fff' : k.color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(k.x, k.y); ctx.lineTo(nx, ny); ctx.stroke();
        k.x = nx; k.y = ny;
      }
      // the Blackwall: ripples where packets cross, torn open by the big ones, bulging under a flood
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i]; r.t += dt / (r.big ? 700 : 340);
        if (r.t >= 1) { ripples.splice(i, 1); continue; }
        const h = (r.big ? 70 : 22) * (0.3 + r.t);
        ctx.globalAlpha = (1 - r.t) * (r.big ? 1 : 0.7); ctx.strokeStyle = r.color; ctx.lineWidth = r.big ? 3 : 2;
        ctx.beginPath(); ctx.moveTo(wx, r.y - h); ctx.quadraticCurveTo(wx + (r.big ? 26 : 10) * (1 - r.t), r.y, wx, r.y + h); ctx.stroke();
        if (r.big) { ctx.fillStyle = '#fff'; for (let k = -3; k <= 3; k++) { const w = rnd(2, 14) * (1 - r.t); ctx.fillRect(wx - w / 2, r.y + k * h / 3.5, w, h / 5); } }
      }
      crossings *= 0.94; bulge += (Math.min(crossings, 24) / 24 - bulge) * 0.1;
      const want = cfg.wallFx ? 1 + bulge * 1.3 : 1;
      if (Math.abs(want - shownBulge) > 0.04) { shownBulge = want; wallEl.style.setProperty('--bulge', want.toFixed(2)); }
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i]; b.t += dt / 450;
        if (b.t >= 1) { bolts.splice(i, 1); addSparks(b.x1, b.y1, C.red, 14); continue; }
        const dx = b.x1 - b.x0, dy = b.y1 - b.y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
        ctx.beginPath(); ctx.moveTo(b.x0, b.y0);
        for (let k = 1; k < 10; k++) { const j = rnd(-22, 22); ctx.lineTo(b.x0 + dx * k / 10 + nx * j, b.y0 + dy * k / 10 + ny * j); }
        ctx.lineTo(b.x1, b.y1);
        ctx.globalAlpha = 1 - b.t * 0.6; ctx.shadowColor = C.red; ctx.shadowBlur = 18; ctx.strokeStyle = C.red; ctx.lineWidth = 5; ctx.stroke();
        ctx.shadowBlur = 0; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    requestAnimationFrame(frame);
    return { spawn, bolt, sparks: addSparks, rect };
  })();

  // ================= stamps (attack-type callouts) =================
  function stamp(title, sub, color, big) {
    if (!cfg.stamps) return;
    const box = $('#stamps'), n = el('div', 'stamp' + (big ? ' big' : ''));
    n.style.cssText = `--c:${color};--r:${rnd(-4, 4).toFixed(1)}deg`;
    n.append(el('b', '', title), el('span', '', sub));
    box.prepend(n);
    while (box.children.length > 2) box.lastChild.remove();
    setTimeout(() => n.remove(), 5200);
  }

  // ================= feed =================
  const feed = $('#feed'); let lastLn = null;
  const hhmmss = (ts) => new Date(ts).toTimeString().slice(0, 8);
  // The feed keeps a few thousand events behind what is on screen so the filter box can search them.
  const hist = []; let flt = [];
  const hay = (ev, op) => `${op.handle} ${op.key} ${ev.ip} ${ev.method} ${ev.path}${ev.query ? '?' + ev.query : ''} ${ev.status} ${ev.kind} ${ev.tags.join(' ')} ${ev.tool || ''} ${ev.ai || ''} ${ev.box} ${ev.host}`.toLowerCase();
  const passes = (ev, op) => { if (!flt.length) return true; const h = hay(ev, op); return flt.every((w) => h.includes(w)); };
  function feedLine(ev, op) {
    hist.push([ev, op]); if (hist.length > 6000) hist.splice(0, 1000);
    if (passes(ev, op)) drawLine(ev, op);
  }
  $('#flt').addEventListener('input', (e) => { // every word must match: "corgi 404", "nosqli act1", "10.0.0.7 post"
    flt = e.target.value.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
    const hits = hist.filter(([ev, op]) => passes(ev, op));
    feed.replaceChildren(); lastLn = null;
    for (const [ev, op] of hits.slice(-400)) drawLine(ev, op);
    $('#fltN').textContent = flt.length ? `${hits.length} of ${hist.length}` : '';
  });
  function drawLine(ev, op) {
    const tag = ev.flip === 'down' ? 'box down' : ev.kind === 'pop' ? '5xx' : ev.tags[0] || ev.tool || (ev.kind === 'auth' ? 'login' : '');
    const ck = `${op.key}|${ev.kind}|${tag}|${ev.box}`;
    const text = ev.path + (ev.query ? '?' + ev.query : '');
    if (lastLn && lastLn.ck === ck && ev.ts - lastLn.ts < 2500 && lastLn.node.isConnected) { // collapse floods into one counting line
      lastLn.n++; lastLn.ts = ev.ts; lastLn.node._d.ev = ev; lastLn.p.textContent = text; lastLn.s.textContent = ev.status; lastLn.s.className = 's s' + String(ev.status)[0]; lastLn.x.textContent = '×' + lastLn.n;
      return;
    }
    const n = el('div', 'ln k-' + ev.kind); n.dataset.k = op.key;
    if (focus && focus !== op.key) n.classList.add('dim');
    const who = el('span', 'who', op.handle); who.style.color = op.color;
    const p = el('span', 'p', text), s = el('span', 's s' + String(ev.status)[0], ev.status), x = el('span', 'x');
    n.append(el('span', 't', hhmmss(ev.ts)), who, el('span', 'm', ev.method.slice(0, 4)), p, s, el('span', 'tg', tag), x);
    n.title = `${ev.ip}  ${ev.host}  ${ev.box}  (click for detail)`; n.tabIndex = 0;
    feed.append(n);
    while (feed.children.length > 70) feed.firstChild.remove();
    lastLn = { ck, ts: ev.ts, node: n, p, s, x, n: 1 };
    n._d = { ev, op, ln: lastLn };
  }

  // Click (or Enter on) a feed line for everything known about that request.
  const evModal = el('div', 'modal'), evWin = el('section', 'win evd'), evPre = el('pre');
  evModal.hidden = true; evModal.setAttribute('role', 'dialog'); evModal.setAttribute('aria-modal', 'true'); evModal.setAttribute('aria-label', 'Event detail');
  evWin.style.setProperty('--tab', C.cyan); evWin.append(el('h2', 'win-t', 'EVENT'), evPre, el('p', 'evd-foot', 'Esc or click outside to close'));
  evModal.append(evWin); document.body.append(evModal);
  let evBack = null;
  const closeEv = () => { if (evModal.hidden) return; evModal.hidden = true; if (evBack && evBack.isConnected) evBack.focus(); };
  function showEv(node) {
    const { ev, op, ln } = node._d, row = (k, v) => (v === null || v === undefined || v === '' ? [] : [`${k.padEnd(9)}${v}`]);
    evPre.textContent = [
      ...row('time', `${new Date(ev.ts).toISOString()}  (${hhmmss(ev.ts)} local)`),
      ...row('diver', `${op.handle}  [${op.key}]`), ...row('ip', ev.ip),
      ...row('request', `${ev.method} ${ev.path}`), ...row('query', ev.query), ...row('host', ev.host),
      ...row('status', `${ev.status}${ev.origin !== null && ev.origin !== ev.status ? `  (origin ${ev.origin})` : ''}`),
      ...row('verdict', ev.kind.toUpperCase() + (ev.flip ? `  // box went ${ev.flip}` : '')), ...row('tricks', ev.tags.join(', ')),
      ...row('tool', ev.tool), ...row('driver', ev.client), ...row('ai', ev.ai), ...row('agent', ev.ua),
      ...row('box', `${ev.box}${ev.service ? `  (${ev.service})` : ''}`), ...row('act', ev.act), ...row('challenge', ev.challenge),
      ...row('repeats', ln.n > 1 ? `x${ln.n} collapsed into this line; showing the last one` : ''), ...row('event id', ev.id),
    ].join('\n');
    evBack = node; evModal.hidden = false;
  }
  feed.addEventListener('click', (e) => { const n = e.target.closest('.ln'); if (n && n._d) showEv(n); });
  feed.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target._d) showEv(e.target); });
  evModal.addEventListener('click', (e) => { if (e.target === evModal) closeEv(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeEv(); });

  // ================= moods and gear (drawn over the base critter) =================
  // Kill chain lights. Without the SIEM they are local heuristics; on NG-SIEM each light is one of
  // the real "Blackwall CTF" correlation rules, in attack order, lit only when that rule fires.
  let STAGES = [['recon', 'R'], ['scan', 'S'], ['auth', 'A'], ['exploit', 'X'], ['pop', 'P'], ['solve', '\u2605']];
  const RULE_STAGES = [['r:gate', 'G', /invite|gate/i], ['r:disc', 'D', /discovery|forced brows/i], ['r:nosql', 'N', /nosql/i], ['r:vault', 'V', /dead-drop|vault|idor/i],
    ['r:backup', 'B', /backup|exfil/i], ['r:login', 'L', /login/i], ['r:console', 'O', /console/i], ['r:rce', 'X', /probe|rce|command/i],
    ['r:gql', 'Q', /^act 2:.*graphql/i], ['r:race', 'T', /^act 2:.*transfer/i], ['r:review', 'W', /^act 2:.*review/i],
    ['r:auth3', 'K', /^act 3:.*auth/i], ['r:case', 'F', /^act 3:.*case/i], ['r:site', 'S', /^act 3:.*site/i],
    ['r:ai', 'A', /\bai\b|agent/i], ['r:abuse', '!', /^(abuse|ops):/i], ['r:other', '+', /$^/], ['solve', '\u2605', /$^/]];
  const RULE_OTHER = RULE_STAGES[RULE_STAGES.length - 2];
  // Rule families with a "Name:" prefix (Act 2:, Act 3:, Abuse:, Ops:) are matched first, so
  // "Abuse: invite farming" is a cheat light, not the Act 1 gate, and "Act 3: agent site" is not the AI light.
  const stageOf = (name) => RULE_STAGES.find(([, , re]) => re.source[0] === '^' && re.test(name)) || RULE_STAGES.find(([, , re]) => re.test(name)) || RULE_OTHER;
  function dress(o, mood) {
    if (!cfg.moods) mood = '';
    if (o.mood === mood) return;
    o.mood = mood;
    const x = o.sprite.getContext('2d'), px = (c, r, col, w = 1, h = 1) => { x.fillStyle = col; x.fillRect(c, r, w, h); };
    x.clearRect(0, 0, 12, 12); x.drawImage(o.base, 0, 0);
    if (mood === 'crown') { px(3, 2, C.amber, 6, 1); px(3, 1, C.amber); px(5, 1, C.amber, 2, 1); px(8, 1, C.amber); px(5, 2, C.red); }
    if (mood === 'shades') { px(1, 6, C.dark, 10, 1); px(2, 7, C.dark, 3, 1); px(7, 7, C.dark, 3, 1); px(3, 6, '#fff'); }
    if (mood === 'hat') { px(2, 3, C.amber, 8, 1); px(3, 2, C.amber, 6, 1); px(5, 1, C.amber, 2, 1); }
    if (mood === 'sweat') { px(11, 3, C.cyan); px(11, 4, C.cyan, 1, 2); }
    if (mood === 'sleep') { px(1, 5, o.color, 10, 3); px(3, 7, C.dark, 2, 1); px(7, 7, C.dark, 2, 1); }
  }
  const note = (o, ts, text) => { // short per-diver timeline for the player card
    const l = o.log[o.log.length - 1];
    if (l && l[1] === text) { l[0] = ts; l[2]++; return; }
    o.log.push([ts, text, 1]); if (o.log.length > 6) o.log.shift();
  };

  // ================= player card (shown while a diver is focused) =================
  function renderCard(o) {
    const c = $('#card'); c.hidden = !o;
    if (!o) return;
    $('#cardName').textContent = o.handle;
    const x = $('#cardFace').getContext('2d'); x.clearRect(0, 0, 12, 12); x.drawImage(o.sprite, 0, 0);
    const list = (s) => [...s].join(', ') || 'none yet';
    $('#cardBody').textContent = [
      `id      ${o.key}`, `ip      ${o.ip || '?'}`, `seen    ${hhmmss(o.first)} -> ${hhmmss(o.last)}`,
      `score   heat ${Math.round(o.heat)} | ${o.req} req | ${o.scan} scan | ${o.xpl} xpl | ${o.pop} pop | ${o.solves} flag${o.oob ? ` | ${o.oob} out of bounds` : ''}`,
      `badges  ${o.badges.join(' ') || 'none yet'}`, ...(o.loot ? [`loot    €$ ${o.loot.toLocaleString('en-US')} out of Ed's account`] : []), `driver  ${o.client || 'unknown'}`, `ai      ${list(o.ais)}`, `tools   ${list(o.tools)}`, `boxes   ${list(o.boxes)}`,
      `tricks  ${[...o.tagc].map(([t, n]) => `${t} x${n}`).join(', ') || 'none yet'}`,
      ...(STAGES === RULE_STAGES ? [`rules   ${[...o.rules].map(([t, n]) => `${t} x${n}`).join('; ') || 'none fired yet'}`] : []),
      '', '-- session --', strip(o), ...o.miles.slice(-8).map(([ts, l, t]) => `${hhmmss(ts)}  ${l} ${t}`),
      '', '-- recent --', ...(o.log.length ? o.log.map(([ts, t, n]) => `${hhmmss(ts)}  ${t}${n > 1 ? ' x' + n : ''}`) : ['nothing notable. yet.']),
    ].join('\n');
  }
  // One diver's whole session on one line: activity level per slice, with a letter where something happened
  // (★ flag, R rule hit, X exploit landed, P 5xx, D box down, A AI spotted).
  function strip(o) {
    const cells = 44, w = Math.max(o.last - o.first, 60000) / cells, cnt = new Array(cells).fill(0);
    const at = (ts) => clamp(Math.floor((ts - o.first) / w), 0, cells - 1);
    for (const [m, n] of o.mins) cnt[at(m * 60000)] += n;
    const max = Math.max(1, ...cnt), out = cnt.map((n) => (n ? SPARK[Math.max(1, Math.ceil(n / max * 8))] : '·'));
    for (const [ts, l] of o.miles) out[at(ts)] = l;
    return `${hhmmss(o.first)} ${out.join('')} ${hhmmss(o.last)}`;
  }
  const told = new Set(), firstTime = (k) => !told.has(k) && !!told.add(k);
  function milestone(o, ts, letter, text, score, color) { // the session story, and the pool the highlight reel picks from
    o.miles.push([ts, letter, text]); if (o.miles.length > 80) o.miles.shift();
    fire('moment', { ts, score, title: text, o, color, letter });
  }

  // ================= box card (shown while a box is selected) =================
  function renderBox(b, now) {
    $('#card').hidden = false; $('#cardName').textContent = b.tab;
    $('#cardFace').getContext('2d').clearRect(0, 0, 12, 12);
    while (b.times.length && now - b.times[0] > 60000) b.times.shift();
    const who = [...b.by].map(([k, c]) => [ops.get(k), c]).filter(([o]) => o).sort((a, z) => z[1].n - a[1].n);
    $('#cardBody').textContent = [
      `name     ${b.name}`, `status   ${b.led.textContent} | ICE ${Math.round(b.ice)}%`,
      `traffic  ${b.req} req | ${b.times.length}/min | ${b.xpl} xpl | ${b.pop} pop`,
      `tricks   ${[...b.tagc].map(([t, [n, l]]) => `${t} ${n} tries, ${l} landed?`).join('; ') || 'none yet'}`,
      '', `-- attackers (${who.length}) --`,
      ...(who.length ? who.slice(0, 12).map(([o, c], i) => `${String(i + 1).padStart(2)}. ${o.handle.padEnd(18)} ${c.n} req | ${c.xpl} xpl | ${c.landed} landed?`) : ['nobody yet.']),
      '', 'click the box again to close',
    ].join('\n');
  }

  // ================= rivalry: overtakes in the top three =================
  let prevOrder = [], settleAt = Infinity;
  function rivalry(list) {
    const order = list.slice(0, 6).map((o) => o.key);
    if (cfg.rivalry && ready && performance.now() > settleAt) for (let i = 0; i < Math.min(3, order.length); i++) {
      const o = list[i], was = prevOrder.indexOf(o.key), loser = ops.get(prevOrder[i]);
      if (was > i && loser && loser !== o && o.heat > 5 && once('ot|' + o.key, 30000)) {
        stamp(i ? 'overtake' : 'new leader', `${o.handle} passes ${loser.handle} for #${i + 1}`, C.cream, !i);
        quip('overtake', { op: o.handle, rival: loser.handle }, true); snd('rival'); if (!i) fire('leader', o);
      }
    }
    prevOrder = order;
  }

  // ================= idle screensaver: Ed doodles when the wire goes quiet =================
  const DOODLES = [
    "      .-\"\"\"\"-.\n     /  o  o  \\\n    |    <     |     z z z\n     \\  '--'  /\n      '-.__.-'\n\n  the net sleeps. Ed doodles.",
    "         \\|/\n      .-=====-.\n     /  ^   ^  \\\n    |     u     |\n     \\  '---'  /\n      '-.___.-'\n\n   tomato.exe is bored",
    "    *        .       *\n        .        *\n   .      /\\      .\n         /  \\  *\n    *   /_[]_\\      .\n        |    |\n   ~~~~~|____|~~~~~~\n\n  no packets. only stars.",
  ];
  let saverT = null;
  function saver(quiet) {
    const n = $('#saver');
    if (!quiet || !cfg.saver) { if (saverT) { clearInterval(saverT); saverT = null; } n.hidden = true; return; }
    if (saverT) return;
    const art = pick(DOODLES); let i = 0;
    n.hidden = false; n.textContent = '';
    saverT = setInterval(() => { i += 2; n.textContent = art.slice(0, i); if (i > art.length + 400) { clearInterval(saverT); saverT = null; } }, 45);
  }

  // ================= hot paths + a cheat code =================
  const hot = new Map();
  setInterval(() => { for (const [p, n] of hot) { if (n < 2) hot.delete(p); else hot.set(p, n / 2); } }, 60000); // decay so it stays current
  const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let kpos = 0;
  addEventListener('keydown', (e) => {
    kpos = e.key === KONAMI[kpos] ? kpos + 1 : e.key === KONAMI[0] ? 1 : 0;
    if (kpos < KONAMI.length) return;
    kpos = 0; fireFlare('SEE YOU SPACE COWBOY'); snd('solve'); rain.surge(C.tomato, 6000); ed('cheat code accepted. Ed approves~', true);
  });

  // ================= out of scope =================
  // The club's own sites (BBS, website) are not CTF targets. A known diver attacking one gets carded on the
  // roster; a stranger from the internet is only a trespasser on the box. `what` names the attack or the SIEM rule.
  function outOfScope(op, box, what, ip, t, live) {
    box.ice = Math.max(0, box.ice - 6); box.el.hidden = false; // reads UNDER FIRE for a while, then recovers
    if (op) {
      op.oob = (op.oob || 0) + 1; dirty = true;
      if (firstTime(`o|${op.key}|${box.key}|${what}`)) { milestone(op, t, 'O', `out of bounds: ${what} on ${box.tab}`, 30, '#ffe45c'); note(op, t, `OUT OF BOUNDS: ${what} -> ${box.tab}`); }
    }
    if (!live) return;
    if (op) {
      if (!once(`oob|${op.key}|${box.key}`, 60000)) return;
      stamp('out of bounds', `${op.handle}: ${what} on ${box.tab}. not in scope!`, '#ffe45c', true);
      quip('oob', { op: op.handle, box: box.tab, x: what }, true); snd('whistle');
    } else if (once(`tres|${box.key}`, 45000)) {
      stamp('trespasser', `${what} on ${box.tab} from ${spoiler ? 'the internet' : ip}`, C.tomato, false);
      quip('tres', { box: box.tab, x: what });
    }
  }

  // ================= event intake =================
  function onEvent(ev, live) {
    if (seen.has(ev.id)) return; // reconnects replay the server backlog
    seen.add(ev.id); if (seen.size > 6000) { let n = 3000; for (const k of seen) { seen.delete(k); if (!--n) break; } }
    // projector mode: mask how a rung was solved before anything can show it (same masking as SPOILER_SAFE on the server)
    if (spoiler) ev = { ...ev, query: ev.query ? '\u2592\u2592\u2592' : '', path: ev.path.split('/').slice(0, 3).join('/'), tags: ev.tags.length ? ['exploit'] : [] };
    const op = getOp(ev), box = boxFor(String(ev.box)), v = { op: op.handle, box: box.tab, x: ev.tags[0] || ev.tool };
    const landed = ev.kind === 'exploit' && ev.status < 400;
    const t = live ? Date.now() : ev.ts; // restored history keeps its own clock
    if (!ev.guest) op.guest = false; // a BBS visitor who also plays the CTF is a diver
    if (!op.req) op.first = t;
    op.req++; op.last = Math.max(op.last, t); op.kind = ev.kind; op.ip = ev.ip; op.box = box.tab; if (ev.tool) op.tool = ev.tool;
    const mi = Math.floor(t / 60000); op.mins.set(mi, (op.mins.get(mi) || 0) + 1);
    op.boxes.add(box.tab); if (ev.tool) op.tools.add(ev.tool);
    if (ev.client && (ev.client !== 'browser' || !op.client)) op.client = ev.client; if (ev.ai) { op.ais.add(ev.ai); if (ev.ai !== 'agent?' || !op.ai) op.ai = ev.ai; } // a declared name beats the guess
    for (const t of ev.tags) op.tagc.set(t, (op.tagc.get(t) || 0) + 1);
    op.chain.add(ev.kind === 'ok' ? 'recon' : ev.kind === 'down' ? 'pop' : ev.kind);
    if (landed) op.landed++;
    // progress = anything new (stage, box, trick, flag, rule, first landing). Grinding with none of it is how "stuck" is spotted.
    const sig = op.chain.size + op.boxes.size + op.tagc.size + op.solves + op.rules.size + (op.landed ? 1 : 0);
    if (sig !== op.sig) { op.sig = sig; op.progAt = t; op.sinceProg = 0; } else op.sinceProg++;
    if (landed && firstTime(`x|${op.key}|${v.x}`)) milestone(op, t, 'X', `${v.x} landed? on ${box.tab}`, 40, C.magenta);
    if (ev.kind === 'pop' && firstTime(`p|${op.key}|${box.key}|${Math.floor(t / 600000)}`)) milestone(op, t, 'P', `5xx out of ${box.tab}`, 50, C.red);
    if (ev.flip === 'down') milestone(op, t, 'D', `${box.tab} went down`, 60, C.red);
    if (ev.ai && firstTime(`a|${op.key}|${ev.ai}`)) milestone(op, t, 'A', ev.ai === 'agent?' ? 'agentic loop spotted' : `AI tool: ${ev.ai}`, ev.ai === 'agent?' ? 20 : 35, C.cyan);
    if (new Date(ev.ts).getHours() < 5) op.owl = true;
    if (ev.kind === 'pop') op.popUntil = Date.now() + 30000;
    if ((ev.kind === 'pop' || ev.flip === 'down') && !kicker) kicker = op.key;
    if (ev.kind === 'exploit' || ev.kind === 'pop' || ev.flip) note(op, ev.ts, `${ev.flip ? 'box ' + ev.flip : ev.kind === 'pop' ? '5xx' : v.x + (landed ? ' landed?' : '')} -> ${box.tab} (${ev.status})`);
    if (!spoiler && !ev.guest) { hot.set(ev.path, (hot.get(ev.path) || 0) + 1); if (hot.size > 2000) hot.clear(); }
    const bi = Math.floor(op.last / 3000); if (bi !== op.bt) { const d = Math.min(bi - op.bt, 18); op.buckets.splice(0, d); while (op.buckets.length < 18) op.buckets.push(0); op.bt = bi; }
    op.buckets[17]++;
    box.req++; box.el.hidden = false;
    const by = box.by.get(op.key) || { n: 0, xpl: 0, landed: 0 }; by.n++; if (ev.kind === 'exploit') by.xpl++; if (landed) by.landed++; box.by.set(op.key, by);
    box.times.push(t); if (box.times.length > 3000) box.times.splice(0, 1000);
    for (const g of ev.tags) { const c = box.tagc.get(g) || [0, 0]; c[0]++; if (landed) c[1]++; box.tagc.set(g, c); }
    stats.times.push(op.last);
    if (ev.kind === 'scan') { op.scan++; stats.scan++; op.heat += 0.05; }
    if (ev.kind === 'exploit') { op.xpl++; box.xpl++; stats.xpl++; op.heat += landed ? 8 : 3; box.ice = Math.max(0, box.ice - (landed ? 12 : 5)); }
    if (ev.kind === 'pop') { op.pop++; box.pop++; stats.pop++; op.heat += 15; box.ice = Math.max(0, box.ice - 30); box.crackedUntil = Date.now() + 5000; }
    if (ev.flip === 'down') { box.down = true; box.ice = 0; op.heat += 10; }
    if (ev.flip === 'up') box.down = false;
    op.heat += 0.02; dirty = true;
    if (ev.guest && ev.attack) outOfScope(ev.player ? op : null, box, ev.attack, ev.ip, t, live);
    op.boxObj = box; feedLine(ev, op); fire('any', { ev, op, box });
    if (!live) { op.fresh = false; return; }

    wire.spawn(op, box, ev.kind, landed || ev.kind === 'pop' ? v.x || '5xx' : null);
    fire('live', { ev, op, box, landed });
    lastLive = Date.now(); snd('packet', ev.kind);
    if (ev.kind === 'exploit' || ev.kind === 'scan') { // two divers on one box inside 10s
      const l = box.atk, rival = l && l.key !== op.key && Date.now() - l.t < 10000 && ops.get(l.key);
      if (rival && cfg.rivalry && once('turf|' + box.key, 60000)) { stamp('turf war', `${rival.handle} vs ${op.handle} on ${box.tab}`, C.tomato); quip('turf', { ...v, rival: rival.handle }); snd('rival'); }
      box.atk = { key: op.key, t: Date.now() };
    }
    if (op.fresh) { op.fresh = false; quip('join', v); fire('join', op); }
    if (ev.tool && once(`tool|${op.key}|${ev.tool}`, 25000)) { stamp(`${ev.tool} detected`, `${op.handle} -> ${box.tab}`, C.amber); quip('scan', v); snd('scan'); rain.surge(C.amber, 1500); }
    if (ev.ai && once(`ai|${op.key}|${ev.ai}`, 600000)) {
      const sure = ev.ai !== 'agent?';
      stamp(sure ? `AI agent: ${ev.ai}` : 'agentic loop?', `${op.handle} -> ${box.tab}`, C.cyan, sure); note(op, ev.ts, sure ? `AI agent user agent: ${ev.ai}` : 'act/think cadence of an agent loop');
      quip(sure ? 'ai' : 'bot', { ...v, x: ev.ai }, sure); snd('scan'); rain.surge(C.cyan, 2000);
    }
    if (ev.kind === 'exploit' && once(`xpl|${op.key}|${v.x}|${landed}`, 8000)) {
      stamp(`${v.x} ${landed ? 'landed?' : 'attempt'}`, `${op.handle} -> ${box.tab} (${ev.status})`, landed ? C.magenta : C.cyan, landed);
      quip(landed ? 'landed' : 'exploit', v, landed); snd(landed ? 'landed' : 'exploit'); rain.surge(C.magenta, landed ? 2500 : 900);
    }
    if (ev.kind === 'pop' && once(`pop|${box.key}`, 15000)) { fireFlare(`BOX POPPED // ${box.tab}`); stamp('5xx: box popped?', `${op.handle} -> ${box.tab}`, C.red, true); quip('pop', v, true); snd('pop'); rain.surge(C.red, 3000); }
    if (ev.flip === 'down') { fireFlare(`BOX DOWN // ${box.tab}`); stamp('box down', `${box.tab} origin unreachable`, C.red, true); quip('down', v, true); snd('down'); rain.surge(C.red, 4000); }
    if (ev.flip === 'up') { stamp('back online', box.tab, C.green); quip('up', v, true); snd('up'); }
  }

  // Flag captures (CTFd, or the mock). Matched to a diver by player id, else by handle.
  function onSolve(s, live) {
    if (seen.has('s' + s.id)) return;
    seen.add('s' + s.id); stats.solve++; fire('mark', { ts: s.ts, type: 'flag' });
    const o = ops.get(s.player) || [...ops.values()].find((p) => p.handle.toLowerCase() === String(s.user).toLowerCase());
    const user = o ? o.handle : String(s.user).slice(0, 18), chal = String(s.challenge).slice(0, 28);
    fire('flag', { chal: String(s.challenge), live, ts: s.ts }); // every solve by anyone: the room's progress drives Ed's morale
    if (o) {
      o.solves++; o.heat += s.first ? 40 : 25; o.chain.add('solve'); if (s.first) o.blood = true;
      note(o, s.ts, `${s.first ? 'FIRST BLOOD' : 'solved'}: ${chal}`); dirty = true;
      milestone(o, s.ts, '\u2605', `${s.first ? 'FIRST BLOOD' : 'flag'}: ${chal}`, s.first ? 100 : 70, C.cream);
    }
    if (!live) return;
    if (o) o.crownUntil = Date.now() + 60000;
    lastLive = Date.now();
    if (s.first) fireFlare(`FIRST BLOOD // ${user}`);
    stamp(s.first ? 'first blood' : 'flag captured', `${user} solved ${chal}`, C.cream, true);
    quip(s.first ? 'blood' : 'solve', { op: user, x: chal }, true); snd('solve'); rain.surge(C.cream, 3500); fire('solve', { o, user, chal, first: s.first });
  }

  // Real NG-SIEM correlation-rule hits. They trail the traffic by the rule's schedule (5 to 15 min).
  function onRule(r, live) {
    if (seen.has('u' + r.id)) return;
    seen.add('u' + r.id);
    if (r.box) { // a rule about the BBS or the website: out of scope, never a kill-chain light, never a new roster entry
      stats.rule++; fire('mark', { ts: r.ts, type: 'rule' });
      return outOfScope(ops.get(r.player) || null, boxFor(r.box), `SIEM rule "${String(r.rule).slice(0, 60)}"`, r.ip, r.ts, live);
    }
    // ip-only hits (rules that group by source.ip) go to the diver already seen on that ip
    const o = ops.get(r.player) || (!r.player && [...ops.values()].find((p) => p.ip === r.ip)) || getOp({ player: r.player, ip: r.ip });
    const real = String(r.rule).slice(0, 60), name = spoiler ? 'detection rule' : real; // rule names give the technique away
    const stage = stageOf(real);
    o.chain.add(stage[0]); o.rules.set(name, (o.rules.get(name) || 0) + 1); o.heat += r.sev / 10;
    if (firstTime(`r|${o.key}|${real}`)) milestone(o, r.ts, 'R', 'RULE: ' + name, 20 + r.sev / 2, C.amber);
    note(o, r.ts, 'RULE: ' + name); stats.rule++; dirty = true; fire('mark', { ts: r.ts, type: 'rule' });
    if (!live || !once(`rule|${o.key}|${name}`, 60000)) return;
    o.fresh = false; lastLive = Date.now();
    stamp('rule fired', `${name} // ${o.handle}`, r.sev >= 70 ? C.red : C.amber, r.sev >= 70);
    quip('rule', { op: o.handle, x: name }, true); snd('scan'); rain.surge(C.red, 2000);
    if (o.boxObj) wire.bolt(o.boxObj, o);
    fire('rule', { o, name, sev: r.sev });
  }

  // ================= render (4Hz, only what changed) =================
  const SPARK = ' ▁▂▃▄▅▆▇█', bar = (f, n = 10) => '█'.repeat(Math.round(f * n)).padEnd(n, '░');
  // Roster ranking: 'board' (CTF leaderboard first) or 'loud' (top talkers). The button in the roster head flips it.
  let rankBy = localStorage.getItem('bw-rank') === 'loud' ? 'loud' : 'board', lastOrder = '';
  const rankBtn = $('#rankBtn'), paintRank = () => { rankBtn.textContent = rankBy === 'loud' ? 'TOP TALKERS' : 'LEADERBOARD'; };
  rankBtn.addEventListener('click', () => { rankBy = rankBy === 'loud' ? 'board' : 'loud'; localStorage.setItem('bw-rank', rankBy); paintRank(); dirty = true; });
  paintRank();
  function render() {
    const now = Date.now();
    $('#clock').textContent = hhmmss(now);
    while (stats.times.length && now - stats.times[0] > 60000) stats.times.shift();
    for (const b of allBoxes()) { // ICE regrows unless the box is dark
      if (!b.down) b.ice = Math.min(100, b.ice + 0.6);
      const cracked = now < b.crackedUntil;
      b.el.classList.toggle('is-down', b.down); b.el.classList.toggle('is-cracked', cracked && !b.down);
      b.led.textContent = b.down ? 'DOWN' : cracked ? 'CRACKED' : b.ice < 60 ? 'UNDER FIRE' : 'ONLINE';
      b.iceEl.textContent = `ICE ${bar(b.ice / 100)} ${String(Math.round(b.ice)).padStart(3)}%`;
      b.hits.textContent = b.req;
    }
    const list = [...ops.values()].filter((o) => !o.guest).sort((a, b) => b.heat - a.heat || b.last - a.last); // guests (BBS visitors) are scenery
    let active = 0;
    const loud = list.reduce((a, o) => (o.scan >= 30 && o.scan > (a ? a.scan : 0) ? o : a), null);
    const ghost = list.reduce((a, o) => (!o.scan && o.xpl >= 3 && o.xpl > (a ? a.xpl : 0) ? o : a), null);
    const room = Math.max(3, Math.floor($('#roster').clientHeight / 58));
    // What the roster shows. Everybody is on it: CTF players (a known instance), strangers on the CTF hosts, and
    // visitors to the club's own sites. BOARD = the CTF leaderboard (flags, then heat) with everyone else under it
    // by heat; LOUD = top talkers, everybody ranked by requests in the last five minutes.
    const mi = Math.floor(now / 60000), all = [...ops.values()];
    for (const o of all) { o.r5 = 0; for (let k = 0; k < 5; k++) o.r5 += o.mins.get(mi - k) || 0; }
    const board = all.filter((o) => o.named).sort((a, b) => b.solves - a.solves || b.heat - a.heat || b.last - a.last);
    const shown = rankBy === 'loud' ? all.sort((a, b) => b.r5 - a.r5 || b.req - a.req)
      : [...board, ...all.filter((o) => !o.named).sort((a, b) => b.heat - a.heat || b.req - a.req)];
    shown.forEach((o, i) => {
      const idle = now - o.last, live = idle < 6000; if (!o.guest && idle < 60000) active++;
      const bi = Math.floor(now / 3000); if (bi !== o.bt) { const d = Math.min(bi - o.bt, 18); o.buckets.splice(0, d); while (o.buckets.length < 18) o.buckets.push(0); o.bt = bi; }
      const max = Math.max(4, ...o.buckets);
      o.rankEl.textContent = i + 1;
      o.stEl.textContent = live ? STATUS[o.kind] : idle < 60000 ? 'IDLE' : 'ZZZ';
      o.stEl.className = 'op-st' + (live ? ' st-' + o.kind : '');
      o.subEl.textContent = [o.ip, o.box, o.tool, ...o.ais].filter(Boolean).join(' · ');
      o.spEl.textContent = o.buckets.map((n) => SPARK[Math.ceil(n / max * 8)]).join('');
      if (rankBy === 'loud') { o.nEl.textContent = o.r5; o.nEl.append(el('small', '', `req/5m · ${o.req} all`)); }
      else if (o.named) { o.nEl.textContent = `${o.solves}★`; o.nEl.append(el('small', '', `heat ${Math.round(o.heat)} · ${o.req}r`)); }
      else { o.nEl.textContent = Math.round(o.heat); o.nEl.append(el('small', '', `${o.req}r ${o.xpl}x ${o.pop}p`)); }
      o.card.className = 'op' + (o.named ? '' : ' rando') + (live ? ' live' : '') + (idle > 60000 ? ' away' : '') + (focus === o.key ? ' focus' : '');
      o.stuck = !o.guest && cfg.stuck && !spoiler && o.sinceProg >= 40 && now - o.progAt > STUCK_MS && idle < 300000;
      // who is this, if not a player: a scanner by its tool, a bot by its client, otherwise some rando
      const what = o.named ? '' : sharedIp(o.key) ? `SHARED x${ipSeen.get(o.key).size}` : o.tools.size ? 'SCANNER' : o.ai || /^(script|headless)$/.test(o.client || '') ? 'BOT' : o.guest ? 'VISITOR' : 'RANDO';
      o.badges = [what, o.oob && 'OOB', o.stuck && 'STUCK', o.ai && (o.ai === 'agent?' ? 'BOT?' : 'AI'), o.blood && '1ST', o === loud && 'LOUD', o === ghost && 'GHOST', o.key === kicker && 'KICKER', o.owl && 'OWL'].filter(Boolean);
      o.bdEl.textContent = o.badges.join(' ');
      STAGES.forEach(([k], n) => o.chEl.children[n].classList.toggle('on', o.chain.has(k)));
      dress(o, now < o.crownUntil ? 'crown' : now < o.popUntil ? 'shades' : idle > 60000 ? 'sleep' : live && o.kind === 'scan' ? 'hat' : live && o.kind === 'auth' ? 'sweat' : '');
    });
    for (const o of list) if (o.stuck && ready && once('stuck|' + o.key, STUCK_MS)) { // a nudge for the coach, never shown in projector mode
      ed(`psst: ${o.handle} has hammered ${o.box} for ${Math.round((now - o.progAt) / 60000)} min with nothing new. hint time?`, true); note(o, now, 'looks stuck');
    }
    const hm = stats.hm = [0, 0, 0, 0]; // flags and landed exploits: hand-driven divers, then AI-driven ones
    for (const o of list) { const m = o.ai ? 2 : 0; hm[m] += o.solves; hm[m + 1] += o.landed; }
    $('#hm').textContent = `HUMANS ${hm[0]} flags \u00b7 ${hm[1]} landed   vs   MACHINES ${hm[2]} flags \u00b7 ${hm[3]} landed`;
    rivalry(board); if (focusBox) renderBox(focusBox, now); else renderCard(focus && ops.get(focus)); saver(ready && now - lastLive > 60000);
    $('#hot').textContent = spoiler || !cfg.hotPaths || !hot.size ? '' : 'HOT PATHS  ' + [...hot].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p, n]) => `${p.slice(0, 24)} x${Math.round(n)}`).join('  |  ');
    const top10 = shown.slice(0, room), order = top10.map((o) => o.key).join();
    if (dirty || order !== lastOrder) { dirty = false; lastOrder = order; $('#roster').replaceChildren(...top10.map((o) => o.card)); }
    $('#sOps').textContent = active; $('#sRate').textContent = stats.times.length;
    $('#sScan').textContent = stats.scan; $('#sXpl').textContent = stats.xpl; $('#sPop').textContent = stats.pop; $('#sFlag').textContent = stats.solve; $('#sAi').textContent = list.filter((o) => o.ai).length;
    const top = Math.max(1, ...allBoxes().map((b) => b.req));
    $('#acts').replaceChildren(...allBoxes().filter((b) => b.req).map((b) => {
      const d = el('div'); d.append(el('b', '', b.tab + ' '), el('span', 'bar', bar(b.req / top, 12)), ` ${b.req} req · `, el('em', '', `${b.xpl} xpl`), ' · ', el('u', '', `${b.pop} pop`));
      return d;
    }));
    fire('render', { now, list });
  }
  setInterval(render, 250);

  // ================= console =================
  const CMDS = {
    help: () => 'ed <question> | settings | podium | reel | resign | export [csv] | focus <name> | all | who | sound | fx high/low/off | flare | rain | bang | clear',
    sound: () => (snd.toggle() ? 'sound on! beep boop~' : 'sound off. shhh.'),
    who: () => [...ops.values()].sort((a, b) => b.heat - a.heat).slice(0, 5).map((o) => `${o.handle}:${Math.round(o.heat)}`).join('  ') || 'nobody yet!',
    all: () => (setFocus(null), null),
    focus: (a) => { const o = [...ops.values()].find((p) => p.handle.toLowerCase().startsWith(a)); if (!o) return `no diver called "${a}"`; setFocus(o.key); return null; },
    flare: (a) => (fireFlare(a || 'TRACE SPIKE'), 'bzzzt!'),
    rain: () => { cfg.rain = !cfg.rain; saveCfg(); rain.sync(); fire('cfg', 'rain'); return cfg.rain ? 'rain on~' : 'rain off. boo.'; },
    bang: () => (rain.surge(C.tomato, 2500), 'Bang.'),
    clear: () => (feed.replaceChildren(), hist.length = 0, lastLn = null, 'wiped the wire.'),
  };
  $('#cmd').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const [c, ...rest] = e.target.value.trim().toLowerCase().split(/\s+/); e.target.value = '';
    if (!c) return;
    const r = CMDS[c] ? CMDS[c](rest.join(' ').slice(0, 40)) : `Ed does not know "${c.slice(0, 20)}". try help`;
    if (r) ed(r, true);
  });

  // everything the effects layer (fx.js) is allowed to touch
  window.BW = { on, fire, cfg, saveCfg, DEFAULTS, CALM_OFF, C, KIND, GLYPHS, $, el, rnd, pick, clamp, ops, allBoxes, boxFor, rain, wire, snd, ed, fireFlare, stamp, once, hhmmss, stats, CMDS, setFocus, STUCK_MS, slop: 0,
    state: () => ({ focus, ready, spoiler, kicker, rules: STAGES === RULE_STAGES, stages: STAGES.map(([k]) => k) }) };

  // ================= link =================
  const es = new EventSource('/events');
  const setLink = (ok, msg) => { const n = $('#link'); n.textContent = ok ? 'LINK UP' : 'LINK LOST'; n.title = msg || ''; n.classList.toggle('bad', !ok); if (!ok && msg) ed('link trouble: ' + msg, true); };
  es.addEventListener('hello', (e) => {
    const h = JSON.parse(e.data); rename(h.names); fire('hello', h); spoiler = !!h.spoilerSafe || cfg.projector; if (h.rules && !ops.size) STAGES = RULE_STAGES; settleAt = performance.now() + 4000;
    const s = $('#src'); s.textContent = h.source === 'mock' ? 'SIMULATION' : h.source === 'replay' ? 'REPLAY' : h.source.toUpperCase() + ' LIVE'; if (spoiler) s.textContent += ' · PROJECTOR'; s.classList.toggle('live', h.source !== 'mock' && h.source !== 'replay');
    setLink(h.status.ok, h.status.msg);
    ready = false; // backlog arrives first: count it, do not animate it. 'synced' marks its end
    if (h.status.ok) ed(h.source === 'mock' ? 'simulation mode! fake divers, real vibes.' : 'jacked into the SIEM. Ed is watching~', true);
  });
  // Handles can arrive late (the server works them out from CTFd solves): rename divers already on screen.
  function rename(map) {
    names = map || {};
    for (const o of ops.values()) {
      const n = names[o.key] || names[o.ip];
      if (!n || String(n).slice(0, 18) === o.handle) continue;
      o.handle = String(n).slice(0, 18); o.nmEl.textContent = o.handle; dirty = true;
    }
  }
  es.addEventListener('names', (e) => { rename(JSON.parse(e.data)); ed('Ed worked out who somebody is from their flags~', true); });
  es.addEventListener('synced', () => { ready = true; });
  es.addEventListener('ev', (e) => onEvent(JSON.parse(e.data), ready));
  es.addEventListener('rule', (e) => { const r = JSON.parse(e.data); onRule(r, ready && !r.old); });
  es.addEventListener('solve', (e) => { const s = JSON.parse(e.data); onSolve(s, ready && !s.old); });
  es.addEventListener('box', (e) => { const d = JSON.parse(e.data); fire('watchdog', { d, box: boxFor(d.box), op: ops.get(d.player) || null, live: ready }); }); // ops.js
  es.addEventListener('health', (e) => fire('health', JSON.parse(e.data)));
  es.addEventListener('room', (e) => fire('room', JSON.parse(e.data)));
  es.addEventListener('ticker', (e) => fire('ticker', JSON.parse(e.data)));
  es.addEventListener('news', (e) => fire('news', JSON.parse(e.data)));
  es.addEventListener('games', (e) => fire('games', JSON.parse(e.data)));
  es.addEventListener('status', (e) => { const s = JSON.parse(e.data); setLink(s.ok, s.msg); });
  es.onerror = () => setLink(false, 'adapter unreachable, retrying');
})();
