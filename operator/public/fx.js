/* BLACKWALL//0P3R4T0R effects layer. Listens to app.js over the window.BW bus and adds the eye
   candy plus the settings screen. Every effect checks its switch in cfg before it does anything.
   Text shown here is either from fixed lists or goes through textContent, never innerHTML. */
(() => {
  'use strict';
  const B = window.BW;
  const { on, cfg, saveCfg, DEFAULTS, CALM_OFF, C, KIND, GLYPHS, $, el, rnd, pick, clamp, ops, allBoxes, rain, wire, snd, ed, once, hhmmss, stats, CMDS } = B;
  const shell = $('#shell'), arena = $('#arena');
  const spriteCopy = (o, cls) => { const c = el('canvas', cls); c.width = c.height = 12; c.getContext('2d').drawImage(o.sprite, 0, 0); return c; };

  // ================= CRT power effects =================
  function crt(name, ms) {
    if (!cfg.crt) return;
    shell.classList.remove('fx-' + name); void shell.offsetWidth; shell.classList.add('fx-' + name);
    setTimeout(() => shell.classList.remove('fx-' + name), ms);
  }
  const noise = el('canvas', 'static'); noise.width = 160; noise.height = 90; noise.hidden = true; document.body.append(noise);
  function staticBurst(ms) { // "signal lost"
    if (!cfg.crt) return;
    const x = noise.getContext('2d'), img = x.createImageData(160, 90), end = performance.now() + ms;
    noise.hidden = false;
    (function f(now) {
      if (now > end) { noise.hidden = true; return; }
      for (let i = 0; i < img.data.length; i += 4) { img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.random() * 255; img.data[i + 3] = 150; }
      x.putImageData(img, 0, 0); requestAnimationFrame(f);
    })(performance.now());
  }
  on('live', ({ ev, box, landed }) => {
    if (ev.flip === 'down') { staticBurst(600); crt('roll', 600); }
    else if (ev.flip === 'up') crt('degauss', 800);
    else if (ev.kind === 'pop' && once('crt-pop|' + box.key, 3000)) crt('shake', 450);
    else if (landed && once('crt-split', 2000)) crt('split', 320);
  });

  // ================= heat-reactive atmosphere: green -> amber -> magenta as the wire gets busy =================
  const atmo = el('div', 'atmo'); document.body.prepend(atmo);
  const RGB = [[57, 255, 20], [255, 176, 0], [255, 43, 214]];
  let heat = 0, shownHeat = -1;
  on('render', () => {
    heat += ((cfg.atmosphere ? clamp(stats.times.length / 600, 0, 1) : 0) - heat) * 0.06;
    if (Math.abs(heat - shownHeat) < 0.01) return;
    shownHeat = heat;
    const seg = Math.min(1, (heat * 2) | 0), f = heat * 2 - seg;
    const c = RGB[seg].map((v, i) => Math.round(v + (RGB[seg + 1][i] - v) * f)).join(',');
    atmo.style.background = heat < 0.02 ? 'none' : `radial-gradient(ellipse at 50% 55%, rgba(${c},${(0.02 + heat * 0.2).toFixed(3)}), transparent 72%)`;
    document.documentElement.style.setProperty('--heat-shadow', `rgba(${c},${(0.07 + heat * 0.16).toFixed(3)})`);
    rain.heat(heat);
  });

  // ================= box damage: the ASCII rots as ICE drops, and a popped box shows a skull =================
  const SKULL = ['   .-"""""-.', '  /  x   x  \\', '  \\_  vvv  _/'].join('\n');
  const ROT = '#%@&$?!/\\|_=+*';
  on('render', ({ now }) => {
    for (const b of allBoxes()) {
      const d = cfg.boxDamage ? 1 - b.ice / 100 : 0, skull = cfg.boxDamage && now < b.crackedUntil && !b.down;
      b.el.classList.toggle('dmg1', d > 0.3); b.el.classList.toggle('dmg2', d > 0.6);
      const want = skull ? SKULL : d < 0.08 ? b.art : b.art.replace(/\S/g, (ch) => (Math.random() < d * 0.45 ? pick(ROT) : ch));
      if (b.artEl.textContent !== want) b.artEl.textContent = want;
    }
  });

  // ================= critters in the arena: run to the box, then dance or get zapped =================
  let running = 0;
  function run(op, box, how) {
    if (!cfg.runners || document.hidden || running >= 3 || !op.card.isConnected || box.el.hidden) return;
    const a = wire.rect(op.sprite), b = wire.rect(box.el), n = spriteCopy(op, 'runner');
    document.body.append(n); running++;
    const sx = a.x - 24, sy = a.y - 24, ex = b.x - 24, ey = b.top - 44, frames = [];
    for (let i = 0; i <= 10; i++) frames.push({ transform: `translate(${sx + (ex - sx) * i / 10}px, ${sy + (ey - sy) * i / 10 - (i % 2 ? 26 : 0)}px)` });
    const at = `translate(${ex}px, ${ey}px)`;
    const act = how === 'zap'
      ? [{ transform: at, filter: 'none' }, { transform: `${at} translate(-6px, 0) rotate(-12deg)`, filter: 'brightness(4) hue-rotate(-40deg)' }, { transform: `${at} translate(6px, -4px) rotate(14deg)`, filter: 'invert(1)' }, { transform: `${at} translate(0, 10px) rotate(90deg)`, filter: 'grayscale(1)' }]
      : [{ transform: `${at} rotate(-18deg)` }, { transform: `${at} translateY(-14px) rotate(18deg)` }, { transform: `${at} rotate(-18deg)` }, { transform: `${at} translateY(-14px) rotate(18deg)` }, { transform: at }];
    n.animate(frames, { duration: 900, fill: 'forwards' }).finished
      .then(() => n.animate(act, { duration: how === 'zap' ? 600 : 1100, fill: 'forwards' }).finished)
      .then(() => { if (how === 'zap') wire.sparks(b.x, b.top - 20, C.red, 14); return n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }).finished; })
      .catch(() => {}).finally(() => { n.remove(); running--; });
  }
  on('live', ({ ev, op, box, landed }) => {
    if ((ev.kind === 'pop' || landed || ev.flip === 'down') && once('run|' + op.key, 8000)) run(op, box, ev.flip === 'down' ? 'zap' : 'dance');
  });

  // ================= Ed's doodle layer: wobbly circles, arrows and scribbled notes =================
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k of Object.keys(attrs)) n.setAttribute(k, attrs[k]); return n; };
  const svg = sv('svg', { class: 'doodles', 'aria-hidden': 'true' }); document.body.append(svg);
  function doodle(node, text, color = C.cream) {
    if (!cfg.doodles || document.hidden || !node.isConnected || node.hidden) return;
    const r = node.getBoundingClientRect();
    if (!r.width) return;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, rx = r.width / 2 + 14, ry = r.height / 2 + 12;
    let d = '';
    for (let i = 0; i <= 26; i++) { // a bit more than one lap, with a shaky hand
      const a = -2.2 + i / 22 * Math.PI * 2, j = 1 + rnd(-0.05, 0.05) + i * 0.004;
      d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rx * j).toFixed(1)} ${(cy + Math.sin(a) * ry * j).toFixed(1)}`;
    }
    const right = cx < innerWidth / 2, tx = right ? r.right + 74 : r.left - 74, ty = clamp(r.top - 22, 44, innerHeight - 40);
    const ax = right ? r.right + 18 : r.left - 18, ay = r.top + 8, s = right ? 1 : -1;
    const g = sv('g', { class: 'doodle-g' });
    const note = sv('text', { x: tx, y: ty, fill: color, 'text-anchor': right ? 'start' : 'end', transform: `rotate(${rnd(-9, 4).toFixed(1)} ${tx} ${ty})` });
    note.textContent = text;
    g.append(sv('path', { d, pathLength: 1, stroke: color }),
      sv('path', { d: `M${tx} ${ty + 10}Q${(tx + ax) / 2 + rnd(-10, 10)} ${ty + 40} ${ax} ${ay}M${ax} ${ay}l${14 * s} -3M${ax} ${ay}l${5 * s} 13`, pathLength: 1, stroke: color }), note);
    svg.append(g);
    while (svg.children.length > 3) svg.firstChild.remove();
    setTimeout(() => g.remove(), 3800);
  }
  on('leader', (o) => doodle(o.card, pick(['this one!!', 'winning!', 'look at them go'])));
  on('live', ({ ev, op, box }) => {
    if (ev.tool && once(`dd-tool|${op.key}|${ev.tool}`, 30000)) doodle(op.card, 'LOUD', C.amber);
    else if (ev.kind === 'pop' && once('dd-pop|' + box.key, 15000)) doodle(box.el, pick(['oops', 'lol', 'ouch!!']), C.tomato);
  });
  on('rule', ({ o }) => { if (once('dd-rule|' + o.key, 20000)) doodle(o.card, 'busted!', C.tomato); });
  on('solve', ({ o }) => { if (o) doodle(o.card, 'flag!!'); });

  // ================= pop-up windows: WANTED posters and BUSTED mugshots =================
  function popup(title, o, lines, cls) {
    if (!cfg.popups || document.hidden) return;
    const n = el('aside', 'win pop ' + cls);
    n.style.cssText = `left:${rnd(18, 52).toFixed(0)}%;top:${rnd(6, 40).toFixed(0)}%;--r:${rnd(-7, 7).toFixed(1)}deg`;
    const face = el('div', 'pop-face'), body = el('div', 'pop-body');
    face.append(spriteCopy(o));
    lines.forEach((t, i) => body.append(el(i ? 'span' : 'b', '', t)));
    n.append(el('h2', 'win-t', title), face, body); arena.append(n);
    const open = arena.querySelectorAll('.pop');
    if (open.length > 2) open[0].remove();
    setTimeout(() => n.remove(), 5400);
  }
  on('rule', ({ o, name }) => { if (once('pp-rule|' + o.key, 20000)) popup('BUSTED', o, [o.handle, name, 'booked ' + hhmmss(Date.now())], 'mug'); });
  on('leader', (o) => popup('WANTED', o, [o.handle, `REWARD: ${Math.round(o.heat)} HEAT`, 'last seen: on top'], 'wanted'));

  // ================= rain that carries meaning =================
  let lastPath = '';
  on('join', (o) => rain.word(o.handle));
  on('rule', ({ name }) => rain.word(name));
  on('solve', ({ user }) => rain.word(user));
  on('live', ({ ev, op }) => {
    lastPath = ev.path;
    if (ev.tool && once(`rw-tool|${op.key}|${ev.tool}`, 20000)) rain.word(ev.tool);
    else if (ev.tags[0] && once('rw-tag|' + ev.tags[0], 9000)) rain.word(ev.tags[0]);
  });
  setInterval(() => { if (lastPath && !B.state().spoiler) rain.word(lastPath); lastPath = ''; }, 9000);

  // ================= timeline: the whole session as a heat strip, with markers =================
  const tl = $('#tl'), buckets = new Map(), KINDS = ['ok', 'recon', 'auth', 'scan', 'exploit', 'pop', 'down'];
  const bucket = (ts) => { // one bucket per 10 seconds
    const i = Math.floor(ts / 10000);
    let b = buckets.get(i);
    if (!b) { b = { n: 0, hot: 0, marks: '' }; buckets.set(i, b); if (buckets.size > 4000) buckets.delete(Math.min(...buckets.keys())); }
    return b;
  };
  const mark = (b, m) => { if (!b.marks.includes(m)) b.marks += m; };
  on('any', ({ ev }) => {
    const b = bucket(ev.ts);
    b.n++; b.hot = Math.max(b.hot, KINDS.indexOf(ev.kind));
    if (ev.kind === 'pop') mark(b, 'p');
    if (ev.flip === 'down') mark(b, 'd');
  });
  on('mark', ({ ts, type }) => mark(bucket(ts), type === 'flag' ? 'f' : 'r'));
  let tlTick = 0, tlRange = [0, 1];
  on('render', ({ now }) => {
    tl.hidden = !cfg.timeline;
    if (!cfg.timeline || tlTick++ % 4 || !buckets.size) return;
    const w = tl.width = tl.clientWidth, h = tl.height, x = tl.getContext('2d');
    const t1 = Math.floor(now / 10000), t0 = Math.min(t1 - 30, ...buckets.keys()), span = t1 - t0 + 1, bw = Math.max(1, w / span);
    tlRange = [t0, span];
    x.fillStyle = 'rgba(20,48,32,.6)'; x.fillRect(0, h - 1, w, 1);
    for (const [i, b] of buckets) { const bh = Math.min(h, 2 + Math.log2(1 + b.n) * 2); x.fillStyle = KIND[KINDS[Math.max(0, b.hot)]]; x.fillRect((i - t0) / span * w, h - bh, bw, bh); }
    for (const [i, b] of buckets) for (const m of b.marks) { x.fillStyle = m === 'f' ? C.cream : m === 'r' ? '#fff' : C.red; x.fillRect((i - t0) / span * w, 0, m === 'd' ? 4 : 2, h); }
  });
  tl.addEventListener('mousemove', (e) => {
    tl.title = hhmmss((tlRange[0] + e.offsetX / tl.clientWidth * tlRange[1]) * 10000) + '   cream = flag, white = rule hit, red = pop or box down';
  });

  // ================= podium: the closing-ceremony screen =================
  let podEl = null, podRaf = 0;
  function closePodium() { if (!podEl) return; cancelAnimationFrame(podRaf); podEl.remove(); podEl = null; }
  function podium() {
    closePodium();
    const top = [...ops.values()].filter((o) => o.named).sort((a, b) => b.solves - a.solves || b.heat - a.heat).slice(0, 3); // the roster's leaderboard order
    if (!top.length) return 'nobody to put on a podium yet!';
    podEl = el('div', 'podium'); podEl.setAttribute('role', 'dialog'); podEl.setAttribute('aria-label', 'Final standings');
    const cv = el('canvas', 'pod-fx'), h = el('h1', 'glitch', 'FINAL STANDINGS'), row = el('div', 'pod-row');
    h.dataset.text = 'FINAL STANDINGS';
    for (const i of [1, 0, 2]) {
      const o = top[i];
      if (!o) continue;
      const col = el('div', 'pod-col p' + (i + 1)), nm = el('b', '', o.handle);
      nm.style.color = o.color;
      col.append(spriteCopy(o), nm, el('span', '', `${Math.round(o.heat)} heat | ${o.solves} flag | ${o.xpl} xpl`), el('i', '', o.badges.join(' ')), el('div', 'pod-block', String(i + 1)));
      row.append(col);
    }
    // closing-ceremony awards, all from numbers the dashboard already keeps
    const all = [...ops.values()].filter((o) => !o.guest), best = (f, ok = (o) => f(o) > 0) => all.filter(ok).sort((a, b) => f(b) - f(a))[0];
    const aw = el('div', 'pod-aw'), hm = stats.hm || [0, 0, 0, 0];
    for (const [title, o, why] of [
      ['FIRST BLOOD', all.find((p) => p.blood), (p) => 'first through a flag'],
      ['LOUDEST', best((p) => p.scan), (p) => `${p.scan} scanner requests`],
      ['GHOST', best((p) => p.solves / (p.req + 1), (p) => p.solves > 0), (p) => `${p.solves} flag${p.solves === 1 ? '' : 's'} in only ${p.req} requests`],
      ['MOST AI-ASSISTED', best((p) => p.ais.size * 1e6 + p.req, (p) => !!p.ai), (p) => [...p.ais].join(', ')],
      ['SHARPSHOOTER', best((p) => p.landed), (p) => `${p.landed} exploits landed`],
      ['BIGGEST HEIST', best((p) => p.loot || 0), (p) => `€$ ${p.loot.toLocaleString('en-US')} out of Ed's account`],
      ['NIGHT OWL', best((p) => p.req, (p) => !!p.owl), (p) => 'diving before 5am'],
      ['KICKER', ops.get(B.state().kicker), (p) => 'first to break a box'],
    ]) {
      if (!o) continue;
      const chip = el('div', 'pod-chip'), nm = el('b', '', o.handle);
      nm.style.color = o.color; chip.append(el('i', '', title), nm, el('span', '', why(o))); aw.append(chip);
    }
    const tally = el('p', 'pod-hm', `HUMANS ${hm[0]} flags · ${hm[1]} landed   vs   MACHINES ${hm[2]} flags · ${hm[3]} landed`);
    podEl.append(cv, h, row, aw, tally, el('p', 'pod-foot', 'click or press Esc to close'));
    podEl.addEventListener('click', closePodium);
    document.body.append(podEl);
    const x = cv.getContext('2d'), tints = [C.green, C.cyan, C.magenta, C.amber, C.tomato, C.cream];
    const bits = Array.from({ length: 90 }, () => ({ x: Math.random(), y: -Math.random(), v: rnd(0.08, 0.3), g: pick(GLYPHS), c: pick(tints), s: rnd(14, 30) }));
    let last = performance.now();
    (function f(now) { // katakana confetti
      if (!podEl) return;
      const dt = (now - last) / 1000; last = now;
      cv.width = innerWidth; cv.height = innerHeight;
      for (const b of bits) {
        b.y += b.v * dt; if (b.y > 1.05) { b.y = -0.05; b.x = Math.random(); }
        x.font = b.s + 'px "DotGothic16", monospace'; x.fillStyle = b.c;
        x.fillText(b.g, b.x * cv.width + Math.sin(b.y * 9 + b.s) * 20, b.y * cv.height);
      }
      podRaf = requestAnimationFrame(f);
    })(last);
    snd('solve');
    return null;
  }
  CMDS.podium = podium;

  // ================= settings screen =================
  const ITEMS = [
    ['THE BASICS', [
      ['sound', 'Sound', 'chiptune blips, klaxons and jingles'],
      ['rain', 'Matrix rain', 'the falling glyph backdrop'],
      ['packets', 'Packets', 'requests flying from divers to boxes'],
      ['stamps', 'Stamps', 'attack and rule callouts in the arena'],
      ['flares', 'Flares', 'full-screen datamosh on pops, downs and first blood'],
      ['edTalk', 'Ed chatter', 'Ed comments on what happens'],
      ['rivalry', 'Rivalry', 'overtake, new leader and turf war callouts'],
      ['moods', 'Critter moods', 'hats, shades, crowns and naps'],
      ['hotPaths', 'Hot paths', 'the most-hit paths under the feed'],
      ['saver', 'Screensaver', 'Ed doodles after a quiet minute'],
      ['timeline', 'Timeline', 'the history strip along the bottom'],
      ['ticker', 'Stock ticker', 'real security stocks mixed with Night City megacorps, along the bottom'],
      ['news', 'News ticker', 'real security headlines, Night City filler and live CTF breaking news'],
      ['scores', 'Football scores', 'college football scoreboard strip, live on Saturdays'],
      ['health', 'Health strip', 'feed, SIEM poll, rules and journal status in the footer'],
      ['stuck', 'Stuck hints', 'STUCK badge and a nudge from Ed after 20 min with no progress'],
      ['projector', 'Projector mode', 'hide queries, tricks and rule names for the room (reloads the page)'],
    ]],
    ['EFFECTS', [
      ['boxDamage', 'Box damage', 'boxes crack, rot and spark as ICE drops'],
      ['wallFx', 'Reactive Blackwall', 'the wall ripples, bulges and tears'],
      ['packetStyles', 'Packet personalities', 'dots for scans, streams for brute force, comets for exploits'],
      ['runners', 'Critter runs', 'critters run to a box to dance or get zapped'],
      ['crt', 'CRT effects', 'screen shake, colour split, static and degauss'],
      ['atmosphere', 'Heat atmosphere', 'colours and rain speed follow activity'],
      ['rainWords', 'Rain words', 'tools, tricks and handles spelled in the rain'],
      ['doodles', "Ed's doodles", 'hand-drawn circles, arrows and notes'],
      ['popups', 'Pop-up windows', 'WANTED posters and BUSTED mugshots'],
      ['boot', 'Boot sequence', 'the fake BIOS intro on page load'],
    ]],
    ['OPERATOR LIFE', [
      ['morale', 'Morale meter', 'Ed loses heart as the room solves challenges'],
      ['typos', 'Typos', 'Ed mistypes and loses the thread as morale drops'],
      ['alerts', 'Missed alerts', 'an unread-alerts counter Ed stops acknowledging'],
      ['edWindows', "Ed's other windows", 'noodle orders, solitaire and chats during quiet spells'],
      ['tv', "Ed's TV", 'a muted YouTube playlist in a small window (loads from YouTube)'],
      ['afk', 'Away from keyboard', 'a "brb" note over Ed at bad moments'],
      ['wrongCalls', 'Wrong calls', 'Ed declares victory just before a flag lands'],
      ['desperate', 'Desperate measures', 'Ed types useless fixes into the console late on'],
      ['bank', 'Bank balance', "Ed's eddies, drained by flags, darkweb sales and downtime"],
      ['stickies', 'Sticky notes', 'passwords and warnings stuck to the screen'],
      ['stains', 'Coffee and ramen', 'stains that pile up and never get cleaned'],
      ['shiftLog', 'Shift log', 'a handwritten log that gets shorter and worse'],
      ['wallScars', 'Wall scars', 'each challenge the room solves cracks the Blackwall for good'],
      ['ads', 'Ad break-ins', 'megacorp ads that hijack a corner'],
      ['street', 'Street noise', "notices from Ed's building in the news ticker"],
      ['resignation', 'Resignation letter', 'types itself when the last challenge falls'],
    ]],
    ["OPERATOR'S CONSOLE", [
      ['breach', 'Breach counter', 'time since the last pop, box down or flag, in the header'],
      ['meters', 'Container meters', "PID / MEM / CPU lights on each box from Lamp's watchdog; SECTOR REBOOT on a restart"],
      ['syslog', 'Audit log', "the core's syslog under the roster: real events, re-voiced"],
      ['memos', 'Classified memos', 'memos from 0P3R4T0R that un-redact as the room lights the kill chain'],
      ['todo', "0P3R4T0R's TODO", 'his sticky; lines strike through as the room breaks them'],
    ]],
  ];
  const modal = el('div', 'modal'), panel = el('section', 'win set'), checks = {};
  modal.hidden = true; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-label', 'Settings');
  panel.style.cssText = '--r:-.3deg;--tab:var(--cream)';
  panel.append(el('h2', 'win-t', 'SETTINGS'));
  function setCfg(k, v) {
    if (k === 'sound') { snd.set(v); return; } // sound has its own switch-on ritual (browsers want a click)
    cfg[k] = v; saveCfg();
    if (k === 'rain') rain.sync();
    if (checks[k]) checks[k].checked = v;
    if (k === 'projector') location.reload(); // masking happens at intake, so history is re-read from the server
  }
  for (const [group, items] of ITEMS) {
    const fs = el('fieldset', 'set-g');
    fs.append(el('legend', '', group));
    for (const [k, label, desc] of items) {
      const row = el('label', 'set-i'), c = el('input');
      c.type = 'checkbox'; c.checked = cfg[k];
      c.addEventListener('change', () => setCfg(k, c.checked));
      checks[k] = c;
      row.append(c, el('b', '', label), el('span', '', desc));
      fs.append(row);
    }
    panel.append(fs);
  }
  // The one server-side setting: it changes the board for every screen, and a server restart puts it back.
  const pollSet = el('fieldset', 'set-g'), pollRow = el('label', 'set-i set-sel'), pollSel = el('select');
  const pollOpt = (ms) => pollSel.append(new Option(`${ms / 1000} s`, ms));
  [1000, 2000, 4000, 8000, 15000, 30000].forEach(pollOpt);
  pollSel.addEventListener('change', () => fetch(`/poll?ms=${pollSel.value}`, { method: 'POST', headers: { 'x-poll': '1' } }));
  pollRow.append(pollSel, el('b', '', 'SIEM poll pause'), el('span', '', 'wait between NG-SIEM searches, for every screen. Go longer if the SIEM rate-limits us; a server restart resets it'));
  pollSet.append(el('legend', '', 'SERVER'), pollRow); pollSet.hidden = true; panel.append(pollSet);
  on('health', (h) => {
    pollSet.hidden = h.pollMs == null; // only the ngsiem source polls
    if (h.pollMs == null || document.activeElement === pollSel) return;
    if (![...pollSel.options].some((o) => Number(o.value) === h.pollMs)) pollOpt(h.pollMs); // an odd NGSIEM_POLL_MS from .env
    pollSel.value = h.pollMs;
  });
  on('cfg', (k) => { if (checks[k]) checks[k].checked = cfg[k]; }); // keep in step with the header button and console
  function preset(name) { // high = everything, low = calm for projectors, off = nothing but the data
    for (const k of Object.keys(DEFAULTS)) {
      if (k === 'projector') continue; // a mode, not an effect: presets leave it alone
      if (k === 'sound') { if (name !== 'low') setCfg(k, name === 'high'); continue; }
      setCfg(k, name === 'high' ? true : name === 'off' ? false : !CALM_OFF.includes(k));
    }
    return `fx ${name}.`;
  }
  const bar = el('div', 'set-bar');
  const closeSettings = () => { modal.hidden = true; };
  const openSettings = () => { modal.hidden = false; checks.sound.focus(); };
  for (const [label, fn] of [['ALL ON', () => preset('high')], ['CALM', () => preset('low')], ['ALL OFF', () => preset('off')], ['CLOSE', closeSettings]]) {
    const b = el('button', '', label); b.type = 'button'; b.addEventListener('click', fn); bar.append(b);
  }
  bar.append(el('span', '', 'saved in this browser | Esc closes | CALM is the projector-friendly set'));
  panel.append(bar); modal.append(panel); document.body.append(modal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeSettings(); });
  $('#setBtn').addEventListener('click', openSettings);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePodium(); closeSettings(); } });
  CMDS.settings = () => (openSettings(), null);
  CMDS.fx = (a) => (['high', 'low', 'off'].includes(a) ? preset(a) : 'fx high | low | off');

  // ================= boot sequence =================
  if (cfg.boot) {
    const TEXT = 'TOMATO BIOS v2.05    (c) DC205 BIRMINGHAM\n\nMEM CHECK ............... 640K OK\nDETECTING GOGGLES ....... FOUND (pushed up, as usual)\nMOUNTING /dev/blackwall . OK\nLOADING critters.dat .... OK\n\n> ed --jack-in --watch everybody\nlinking to the wire ';
    const b = el('div', 'boot'), pre = el('pre');
    b.append(pre); document.body.append(b); shell.classList.add('booting');
    let i = 0, done = false, timer = 0;
    const finish = () => {
      if (done) return;
      done = true; clearInterval(timer); removeEventListener('keydown', finish);
      b.classList.add('out'); shell.classList.remove('booting'); shell.classList.add('booted');
      setTimeout(() => { b.remove(); shell.classList.remove('booted'); }, 1300);
    };
    timer = setInterval(() => {
      i += 4;
      pre.textContent = TEXT.slice(0, i) + '.'.repeat(clamp((i - TEXT.length) / 4, 0, 12) | 0) + '_';
      if (i > TEXT.length + 48) finish();
    }, 24);
    b.addEventListener('click', finish); addEventListener('keydown', finish);
  }
})();
