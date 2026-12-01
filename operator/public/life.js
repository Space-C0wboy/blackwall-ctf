/* BLACKWALL//0P3R4T0R operator life. The attackers win in the end, and this file lets it show: one
   morale value for the whole room drives how distracted, sloppy and beaten Ed looks. Every piece has
   its own switch on the settings screen. All text here is from fixed lists or goes through textContent. */
(() => {
  'use strict';
  const B = window.BW, { on, cfg, C, $, el, rnd, pick, clamp, ed, once, hhmmss, CMDS, snd } = B;
  const arena = $('#lifeArena');
  const live = () => B.state().ready;

  // ================= morale: the spine =================
  // Room progress = distinct challenges solved by anyone / challenges that exist (from CTFd; a guess of
  // 10 without it). Morale is what is left, minus short-lived stress from pops and landed exploits.
  const solved = new Set();
  let total = 0, stress = 0, morale = 100, stage = 0, bootAt = Date.now();
  const STAGES = ['COCKY', 'WORRIED', 'BARGAINING', 'RESIGNED', 'GONE'];
  const progress = () => clamp(solved.size / Math.max(total || 10, solved.size, 1), 0, 1);
  on('room', (r) => { total = Number(r.total) || 0; });
  on('flag', ({ chal, live: isLive }) => {
    const fresh = !solved.has(chal);
    solved.add(chal);
    if (fresh) scar();
    if (isLive) { stress = Math.min(30, stress + 6); flagLanded(); }
  });
  on('live', ({ ev, landed }) => {
    if (landed) stress = Math.min(30, stress + 2);
    if (ev.kind === 'pop') stress = Math.min(30, stress + 5);
    if (ev.flip === 'down') stress = Math.min(30, stress + 8);
  });
  on('rule', () => { stress = Math.max(0, stress - 4); }); // a detection firing is the one thing going right
  const STAGE_LINES = [
    null,
    ['ok. ok ok ok. that is more flags than Ed budgeted for.', 'Ed is fine. this is fine. is it warm in here?'],
    ['listen. LISTEN. what if you all just... stopped? Ed would owe you one.', 'new deal: you keep the flags you have and we call it even?'],
    ['Ed used to be good at this. ask anyone.', 'they are just going to take all of it, huh.'],
    ['...', 'there is nothing left to guard. Ed is guarding it anyway.'],
  ];
  function tick() {
    paintTv();
    stress = Math.max(0, stress - 0.25);
    morale = clamp(Math.round(100 * (1 - progress()) - stress), 0, 100);
    const p = progress(), s = p >= 1 ? 4 : morale > 75 ? 0 : morale > 50 ? 1 : morale > 25 ? 2 : 3;
    B.slop = cfg.typos ? clamp((100 - morale) / 100, 0, 1) : 0;
    if (s !== stage) {
      const worse = s > stage; stage = s;
      if (worse && live() && cfg.morale && STAGE_LINES[s]) ed(pick(STAGE_LINES[s]), true);
      logEntry();
      if (s === 4 && live() && cfg.resignation && once('resign', 3600000)) setTimeout(resign, 6000);
    }
    const m = $('#morale'); m.hidden = !cfg.morale;
    if (cfg.morale) {
      m.textContent = `MORALE ${'█'.repeat(Math.round(morale / 10)).padEnd(10, '░')} ${String(morale).padStart(3)}% · ${STAGES[stage]} · ROOM ${solved.size}/${Math.max(total || 10, solved.size)}`;
      m.className = 'mor mor' + stage;
    }
    $('#edFace').className = $('#edFace').className.replace(/ ?mood\d/g, '') + (cfg.morale ? ' mood' + stage : '');
    paintBank(); paintAlerts(); paintStains(); paintStickies(); paintScars(); paintLog();
  }

  // ================= bank balance =================
  // Ed's account, in eurodollars, paced like morale so it runs dry about when the room finishes: the first
  // time ANYONE solves a challenge takes a big bite (80% of the account spread over every challenge), and
  // later solves of the same challenge are only a darkweb resale. Landed exploits, pops and downtime nibble
  // at it; a rule hit pays a bounty. Amounts come from the event itself, and the total is re-added on every
  // paint, so a reload lands on the same balance even though the challenge count arrives late.
  const START = 50000, eddies = (n) => `€$ ${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
  const h32 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const bite = (h) => -Math.round((START * 0.8 / (total || 10)) * (0.85 + (h % 31) / 100)); // one challenge's share, give or take 15%
  const LEDGER = { '★': [-150, 200, 'darkweb resale by'], X: [-300, 400, 'darkweb sale by'], P: [-150, 200, 'incident cleanup after'], D: [-500, 400, 'downtime, thanks to'], R: [300, 300, 'bounty clawed back from'] };
  const book = []; // { amt | h (a first solve, priced once the challenge count is known), o }
  let balance = START, lastTx = '', flash = 0;
  const post = (e, text) => { book.push(e); if (book.length > 4000) book.shift(); lastTx = text; flash = (e.h !== undefined || e.amt < 0) ? -1 : 1; };
  const breached = new Set();
  on('flag', ({ chal }) => { if (breached.has(chal)) return; breached.add(chal); post({ h: h32(chal) }, `▼ first breach: ${chal.slice(0, 28)}`); });
  on('moment', (m) => {
    const row = LEDGER[m.letter];
    if (!row) return;
    if (m.letter === '★' && /^FIRST BLOOD/.test(m.title)) { book.push({ h: h32(m.title), o: m.o, credit: true }); return; } // the room already paid for this one: credit the diver only
    const amt = row[0] + Math.sign(row[0]) * (h32(m.title + m.o.key) % (row[1] + 1));
    post({ amt, o: m.o }, `${amt < 0 ? '▼' : '▲'} ${eddies(amt)}  ${row[2]} ${m.o.handle}`);
  });
  const TREATS = [['NOODLE HUT', 18], ['VEND-O-MATIC 22F', 6], ['NEON KNIGHTS season pass', 40], ['energy drink x6', 22], ['"retail therapy"', 135], ['late fee', 75]];
  setInterval(() => { // Ed also spends it himself, more often as things get worse
    if (!cfg.bank || !live() || Math.random() > 0.15 + stage * 0.1) return;
    const [what, cost] = pick(TREATS); post({ amt: -cost }, `▼ ${eddies(cost)}  ${what}`);
  }, 240000);
  function paintBank() {
    balance = START;
    for (const o of B.ops.values()) o.loot = 0;
    for (const e of book) {
      const amt = e.h !== undefined ? bite(e.h) : e.amt;
      if (!e.credit) balance += amt;
      if (e.o && amt < 0) e.o.loot -= amt;
    }
    const n = $('#bank'); n.hidden = !cfg.bank;
    if (!cfg.bank) return;
    $('#bankBal').textContent = `ACCT ${balance < 0 ? '-' : ''}${eddies(balance)}${balance < 0 ? ' OVERDRAWN' : ''}`;
    $('#bankTx').textContent = lastTx;
    n.className = 'bank' + (balance < 0 ? ' broke' : balance < START * 0.4 ? ' low' : '') + (flash < 0 ? ' hit' : flash > 0 ? ' gain' : '');
    flash = 0;
  }

  // ================= missed alerts =================
  let alerts = 0, acked = 0;
  on('any', ({ ev }) => {
    if (ev.kind === 'ok' || ev.kind === 'recon') return;
    alerts++;
    if (Math.random() < [0.6, 0.25, 0.08, 0.01, 0][stage]) acked++; // Ed keeps up at first, then stops trying
  });
  function paintAlerts() {
    const n = $('#alerts'); n.hidden = !cfg.alerts;
    if (cfg.alerts) { n.textContent = `ALERTS ${alerts} (ack'd ${acked})`; n.classList.toggle('bad', alerts - acked > 50); }
  }

  // ================= Ed's other windows =================
  const SIDE = [
    ['NOODLE HUT', 'cart (1)\n  spicy miso x2\n  extra egg\n  gyoza ... add?\n\n[ PLACE ORDER ]  <- 38 min ago'],
    ['SOLITAIRE', ' [K♠] [ ] [ ] [ ]\n\n [7♥][Q♣][3♦][?][?]\n  moves: 212\n  "no more moves" (ignored)'],
    ['mom_2077', 'mom: are you eating\nmom: real food\nmom: your cousin got promoted\n     at Arasaka\nyou: |'],
    ['NEON KNIGHTS ep 41', '\n      ▶  PAUSED  14:02 / 23:40\n\n  "next time: the betrayal!"'],
    ['auction: mech kbd', 'current bid   €$ 340\nyour max      €$ 345\nends in       00:01:12\n\n(you are being sniped)'],
    ['drafts (1)', 'to: boss\nsubj: about my hours\n\nhi so i was thinking\n\n\n[saved 3 hours ago]'],
  ];
  const open = new Set();
  let lastBusy = Date.now();
  function sideWindow() {
    if (!cfg.edWindows || open.size >= 2 || !live()) return;
    const [title, body] = pick(SIDE.filter(([t]) => ![...open].some((n) => n.dataset.t === t)));
    const n = el('div', 'win side'); n.dataset.t = title;
    n.style.cssText = `left:${rnd(30, 62).toFixed(0)}%;top:${rnd(6, 40).toFixed(0)}%;--r:${rnd(-3, 3).toFixed(1)}deg;--tab:var(--amber)`;
    n.append(el('h2', 'win-t', title), el('pre', '', body));
    arena.append(n); open.add(n);
    setTimeout(() => { if (!open.delete(n)) return; n.classList.add('slam'); setTimeout(() => n.remove(), 260); }, 8000); // a glance, not a squatter: it covers real data
  }
  function slamShut() {
    if (!open.size) return;
    for (const n of open) { n.classList.add('slam'); setTimeout(() => n.remove(), 260); }
    open.clear();
    if (cfg.edWindows && once('caught', 90000)) ed(pick(['Ed was watching the whole time. the WHOLE time.', 'that tab was work related.', 'nothing! Ed was doing nothing. carry on.']), true);
  }
  on('live', ({ ev, landed }) => { if (ev.kind !== 'ok') lastBusy = Date.now(); if (landed || ev.kind === 'pop' || ev.flip) slamShut(); });
  setInterval(() => { if (Date.now() - lastBusy > 40000 && Math.random() < 0.5) sideWindow(); if (!cfg.edWindows) slamShut(); }, 15000);

  // ================= Ed's TV =================
  // A muted playlist in a corner of the arena. #lifeArena ignores the pointer, so nobody can unmute it.
  const TV_LIST = 'PLIarSQ-EQgeiozd5FlNTrTuKf03U8Q9i5';
  let tv = null;
  function paintTv() {
    if (!cfg.tv === !tv) return;
    if (tv) { tv.remove(); tv = null; return; }
    tv = el('div', 'win tv'); tv.style.cssText = '--r:2deg;--tab:var(--amber)';
    const f = el('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/videoseries?list=${TV_LIST}&autoplay=1&mute=1&controls=0&loop=1&playsinline=1`;
    f.allow = 'autoplay'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.tabIndex = -1; f.title = "Ed's TV";
    tv.append(el('h2', 'win-t', 'ED TV'), f);
    arena.append(tv);
  }

  // ================= away from keyboard =================
  const note = el('div', 'brb'); note.hidden = true; $('#edFace').append(note);
  function afk() {
    if (!cfg.afk || !note.hidden || stage < 1 || !once('afk', 600000)) return;
    note.textContent = pick(['brb\n5 min', 'back\nsoon!', 'lunch\n(short)', 'bio\nbreak']); note.hidden = false;
    setTimeout(() => { note.hidden = true; if (cfg.afk) ed(pick(['Ed is back! what did Ed miss. oh. oh no.', 'sorry, long queue. anything happen?']), true); }, rnd(70000, 150000));
  }
  on('live', ({ ev }) => { if (ev.kind === 'exploit' && Math.random() < 0.08) afk(); });

  // ================= wrong calls =================
  let bragAt = 0;
  on('live', ({ ev, op, landed }) => {
    if (!cfg.wrongCalls || ev.kind !== 'exploit' || landed || Math.random() > 0.12 || !once('brag', 300000)) return;
    bragAt = Date.now();
    ed(pick([`blocked it. ${op.handle} is not getting through that one. Ed is SURE.`, `ha! shut down. ${op.handle} can pack up, that hole is closed.`, 'Ed patched that an hour ago. totally patched. relax.']), true);
  });
  function flagLanded() {
    if (!cfg.wrongCalls || !bragAt || Date.now() - bragAt > 900000) return;
    bragAt = 0;
    setTimeout(() => ed(pick(['...oh.', 'Ed would like to revise an earlier statement.', 'ok so it was MOSTLY patched.']), true), 4000);
  }

  // ================= desperate measures =================
  const FIXES = ['sudo systemctl restart everything', 'iptables -A INPUT -j PLEASE', 'chmod 000 /internet', 'kill -9 $(pgrep hackers)', 'ufw deny from everyone', 'rm -rf /var/log/evidence', 'ping mom', 'echo "go away" > /dev/attackers', 'git revert --all --no-questions'];
  let typing = false;
  function desperate() {
    const inp = $('#cmd');
    if (!cfg.desperate || stage < 2 || typing || !live() || document.activeElement === inp || inp.value) return;
    const cmd = pick(FIXES); let i = 0; typing = true;
    const t = setInterval(() => {
      if (document.activeElement === inp) { clearInterval(t); typing = false; inp.value = ''; return; } // the human wants the console
      inp.value = cmd.slice(0, ++i);
      if (i < cmd.length) return;
      clearInterval(t);
      setTimeout(() => { inp.value = ''; typing = false; if (cfg.desperate) ed(pick(['that did nothing.', 'command not found. story of Ed\'s life.', 'permission denied. on Ed\'s OWN box.', 'ok that made it worse.']), true); }, 1600);
    }, 70);
  }
  setInterval(() => { if (Math.random() < 0.45) desperate(); }, 120000);

  // ================= sticky notes =================
  // the first note is a real nudge for the first flag (the invite gate): the encoding and the theme, never the answer
  const NOTES = ['gate code:\nits just\nb64. so\nl33t.', 'DO NOT\nREBOOT\nact2', 'ask Lamp\n???', 'patch\ntuesday\n(which one)', 'call back\nNetWatch', 'wifi:\nblackwall\n-guest'];
  const SPOTS = [[33, 84, -4], [41, 85, 3], [48, 83, -2], [36, 77, 5], [45, 77, -5], [41, 75, 2]] // bottom middle, clear of the traffic and left of the IN SCOPE zone; the back row peeks over the front;
  const stuck = [];
  let fallen = 0;
  function paintStickies() {
    const want = cfg.stickies ? clamp(2 + stage - fallen, 0, NOTES.length) : 0;
    while (stuck.length < want) {
      const i = stuck.length + fallen, n = el('pre', 'sticky', NOTES[i % NOTES.length]), [x, y, r] = SPOTS[i % SPOTS.length];
      n.style.cssText = `left:${x}%;top:${y}%;--r:${r}deg;z-index:${i % SPOTS.length < 3 ? 2 : 1}`; arena.append(n); stuck.push(n);
    }
    while (stuck.length > want) stuck.pop().remove();
  }
  // The real event Wi-Fi (EVENT_WIFI in .env, " | " starts a new line): pinned, so it never falls or rotates out.
  // With it set, the joke wifi note points at this one instead of handing out a fake network.
  const wifi = el('pre', 'sticky wifi'); wifi.hidden = true; arena.append(wifi);
  on('hello', ({ wifi: w }) => {
    wifi.textContent = w ? 'EVENT WI-FI\n' + String(w).slice(0, 120).split(' | ').join('\n') : '';
    NOTES[NOTES.length - 1] = w ? 'wifi is on\nthe PINNED\nnote. not\nthis one' : 'wifi:\nblackwall\n-guest';
  });
  const paintWifi = () => { wifi.hidden = !cfg.stickies || !wifi.textContent; };
  setInterval(paintWifi, 1000);
  on('live', ({ ev }) => { // one comes unstuck when a box goes dark
    if (ev.flip !== 'down' || !stuck.length) return;
    const n = stuck.pop(); fallen++; n.classList.add('fall'); setTimeout(() => n.remove(), 1500);
  });

  // ================= coffee and ramen =================
  const MARKS = [[12, 30, 'ring'], [71, 22, 'ring'], [44, 86, 'noodle'], [88, 52, 'ring'], [27, 64, 'splat'], [58, 12, 'ring'], [6, 82, 'noodle'], [80, 88, 'ring'], [35, 44, 'splat'], [93, 30, 'ring']];
  const stains = el('div', 'stains'); stains.setAttribute('aria-hidden', 'true'); document.body.append(stains);
  function paintStains() { // one more for every 10 points of morale lost, and one per 40 minutes on shift; never cleaned
    const want = cfg.stains ? clamp(Math.floor((100 - morale) / 10) + Math.floor((Date.now() - bootAt) / 2400000), 0, MARKS.length) : 0;
    while (stains.children.length < want) {
      const [x, y, k] = MARKS[stains.children.length], n = el('i', 'stain ' + k);
      n.style.cssText = `left:${x}vw;top:${y}vh;--r:${(x * 7) % 360}deg`; stains.append(n);
    }
    while (stains.children.length > want) stains.lastChild.remove();
  }

  // ================= shift log =================
  const LOG = [
    ['all quiet. full sweep done, logs rotated, coffee hot.', 'checked every box twice. nothing gets past Ed.', 'reviewed alerts. all handled. textbook shift.'],
    ['some activity. keeping an eye on it. probably nothing.', 'couple of flags gone. within tolerance. i think.', 'skipped the sweep, was busy. will do it later.'],
    ['lost a few more. NOT my fault, the rules were stale', 'who wrote this app?? (check: was it me)', 'sweep: no'],
    ['its fine', 'whatever', 'they have most of it now'],
    ['?', '.', 'out of coffee'],
  ];
  const entries = [], paper = el('pre', 'shiftlog'); paper.hidden = true; arena.append(paper);
  function logEntry() { entries.push(`${hhmmss(Date.now()).slice(0, 5)}  ${pick(LOG[stage])}`); if (entries.length > 5) entries.shift(); }
  setInterval(logEntry, 900000);
  function paintLog() { paper.hidden = !cfg.shiftLog; if (cfg.shiftLog) paper.textContent = 'SHIFT LOG  (Ed)\n' + entries.join('\n'); }

  // ================= wall scars =================
  let scars = 0;
  function scar() { scars++; }
  function paintScars() {
    const wall = $('.wall'), have = wall.querySelectorAll('.scar').length, want = cfg.wallScars ? Math.min(scars, 24) : 0;
    for (let i = have; i < want; i++) { const n = el('i', 'scar'); n.style.cssText = `top:${(7 + i * 37) % 92}%;--r:${((i * 53) % 50) - 25}deg`; wall.append(n); }
    if (have > want) wall.querySelectorAll('.scar').forEach((n, i) => { if (i >= want) n.remove(); });
  }

  // ================= ad break-ins =================
  const ADS = [
    ['ARASAKA HOME SECURITY', 'Because someone is already inside.'],
    ['MILITECH FIREWALL PRO', 'Now with 40% more fire.'],
    ['TRAUMA TEAM PLATINUM', 'We arrive before your regrets do.'],
    ['KANG TAO SMART LOCKS', 'It knows you. It knows everyone.'],
    ['NETWATCH CAREERS', 'Hiring. Urgently. Please.'],
    ['BIOTECHNICA REAL-ISH FOOD', 'Legally a tomato.'],
    ['ZETATECH CLOUD', 'Your data, somewhere. Probably.'],
  ];
  function ad() {
    if (!cfg.ads || !live()) return;
    const [brand, line] = pick(ADS), n = el('div', 'adbox');
    n.style.setProperty('--c', pick([C.magenta, C.cyan, C.amber, C.green]));
    n.append(el('small', '', 'SPONSORED · ad blocker offline'), el('b', '', brand), el('span', '', line));
    document.body.append(n); setTimeout(() => n.remove(), 7000);
    if (once('adgripe', 900000)) ed('Ed was SUPPOSED to block those. it is on the list.');
  }
  setInterval(() => { if (Math.random() < 0.5) ad(); }, 150000);

  // ================= resignation letter =================
  let letter = null;
  const closeLetter = () => { if (letter) { letter.remove(); letter = null; } };
  function resign() {
    closeLetter();
    const text = `TO: whoever is still in charge\nFROM: Ed, Blackwall night desk\nRE: all of it\n\nThey got everything. Every box, every flag.\nI watched ${alerts} alerts go by and answered ${acked}.\nThe account is ${balance < 0 ? 'overdrawn by ' + eddies(balance) : 'down to ' + eddies(balance)}.\n\nIn my defence the coffee machine has been broken\nsince Tuesday and nobody told me about act 2.\n\nPlease accept this as my resignation, effective\nwhenever you find it.\n\nThe divers were good. Tell them I said so.\n\n  - Ed\n\nP.S. the gate code is on a sticky note.\n     it was always on a sticky note.`;
    letter = el('div', 'podium letter'); letter.setAttribute('role', 'dialog'); letter.setAttribute('aria-label', 'Resignation letter');
    const pre = el('pre');
    letter.append(pre, el('p', 'pod-foot', 'click or press Esc to close')); letter.addEventListener('click', closeLetter); document.body.append(letter);
    let i = 0;
    const t = setInterval(() => {
      if (!letter) { clearInterval(t); return; }
      pre.textContent = text.slice(0, i += 2);
      if (i < text.length) return;
      clearInterval(t); snd('down');
      setTimeout(() => { if (letter) { closeLetter(); CMDS.podium(); } }, 9000); // the standings land on top of it
    }, 40);
    return null;
  }
  CMDS.resign = () => resign(); // for the closing ceremony, whatever the scoreboard says
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLetter(); });

  B.life = { ad, sideWindow, slamShut, afk, desperate, resign }; // handles for poking at it from the browser console
  logEntry();
  setInterval(tick, 1000);
})();
