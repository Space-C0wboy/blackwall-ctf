/* BLACKWALL//0P3R4T0R operator tools: health strip, debrief export, highlight reel, and Ed answering
   questions. Reads app.js state over window.BW. Wire-derived text only ever goes through textContent. */
(() => {
  'use strict';
  const { on, cfg, C, $, el, ops, allBoxes, ed, hhmmss, stats, CMDS, snd, STUCK_MS } = window.BW;
  const state = window.BW.state;
  const ranked = () => [...ops.values()].filter((o) => !o.guest).sort((a, b) => b.heat - a.heat || b.last - a.last);
  const ago = (ms) => (ms == null ? 'never' : ms < 90000 ? `${Math.round(ms / 1000)}s` : ms < 5400000 ? `${Math.round(ms / 60000)}m` : `${(ms / 3600000).toFixed(1)}h`);

  // ================= health strip =================
  // A stalled feed and a quiet room look the same on the wire; this line tells them apart.
  let last = null, lastAt = 0;
  on('health', (h) => { last = h; lastAt = Date.now(); });
  function paintHealth() {
    const n = $('#health');
    n.hidden = !cfg.health;
    if (!cfg.health) return;
    if (!last) { n.textContent = 'HEALTH  waiting for the server...'; return; }
    const stale = Date.now() - lastAt, parts = [];
    let bad = stale > 15000;
    if (bad) parts.push(`SERVER SILENT ${ago(stale)}`);
    parts.push(`last event ${ago(last.evAge == null ? null : last.evAge + stale)} ago`);
    if (last.source === 'ngsiem') {
      const poll = last.pollAge == null ? null : last.pollAge + stale;
      if (poll == null || poll > 30000) bad = true;
      parts.push(`siem poll ${ago(poll)} ago`);
      if (last.lag != null) parts.push(`ingest lag ${ago(Math.max(0, last.lag))}`);
      if (last.rules) { if (last.rulesErr) bad = true; parts.push(last.rulesErr ? `RULES FAILING: ${last.rulesErr}` : `rules checked ${ago(last.rulesAge == null ? null : last.rulesAge + stale)} ago`); }
    }
    parts.push(last.journal == null ? 'journal OFF' : `journal ${(last.journal / 1048576).toFixed(1)} MB`, `${last.kept} events kept`, `${last.screens} screen${last.screens === 1 ? '' : 's'}`);
    n.textContent = 'HEALTH  ' + parts.join(' · ');
    n.classList.toggle('bad', bad);
  }
  setInterval(paintHealth, 1000);

  // ================= stock ticker =================
  // Real security stocks from the server, with Night City megacorps mixed in. The fictional ones are a
  // random walk that the CTF pushes around: NetWatch sinks when exploits land, Trauma Team rallies when
  // a box goes down, Arasaka takes a hit on every flag.
  const CORPS = [['ARSK', 412.5], ['MLTC', 188.2], ['KANG', 96.4], ['NWAT', 61.7], ['BIOT', 143.9], ['TRMA', 77.3], ['ZETA', 34.8], ['PCHM', 120.1], ['KIRO', 58.6], ['NCRP', 205.0]]
    .map(([s, p]) => ({ s, p, open: p, fake: true }));
  const corp = (s) => CORPS.find((c) => c.s === s), bump = (s, pct) => { const c = corp(s); c.p = Math.max(1, c.p * (1 + pct / 100)); };
  let real = [], cells = new Map();
  function buildTicker() {
    const all = [], fake = [...CORPS];
    real.forEach((q, i) => { all.push(q); if (i % 3 === 2 && fake.length) all.push(fake.shift()); }); // a corp after every third real one
    all.push(...fake);
    cells = new Map();
    const run = $('#tickRun'), half = () => all.map((q) => {
      const n = el('span', 'tk' + (q.fake ? ' tk-f' : '')), p = el('b'), c = el('i');
      n.append(el('span', '', q.s), p, c);
      cells.set(q.s, [...(cells.get(q.s) || []), [p, c]]);
      return n;
    });
    run.replaceChildren(...half(), ...half()); // two copies, so the loop has no seam
    run.style.animationDuration = `${all.length * 3.2}s`;
    paintTicker();
  }
  function paintTicker() {
    for (const q of [...real, ...CORPS]) {
      const chg = q.fake ? (q.p / q.open - 1) * 100 : q.c;
      for (const [p, c] of cells.get(q.s) || []) {
        p.textContent = q.p.toFixed(2);
        c.textContent = `${chg >= 0 ? '▲' : '▼'}${Math.abs(chg).toFixed(2)}%`;
        c.className = chg >= 0 ? 'up' : 'dn';
      }
    }
  }
  on('ticker', (q) => { const same = q.length === real.length && q.every((x, i) => x.s === real[i].s); real = q; if (same) paintTicker(); else buildTicker(); });
  on('live', ({ ev, landed }) => {
    if (landed) bump('NWAT', -0.4);
    if (ev.kind === 'pop') bump('NWAT', -0.9);
    if (ev.kind === 'scan') bump('MLTC', 0.02);
    if (ev.flip === 'down') bump('TRMA', 1.5);
  });
  on('solve', () => bump('ARSK', -1.2));
  on('rule', () => bump('NWAT', 0.8));
  setInterval(() => {
    $('#tick').hidden = !cfg.ticker;
    if (!cfg.ticker) return;
    for (const c of CORPS) c.p = Math.max(1, c.p * (1 + (Math.random() - 0.5) * 0.004 + (c.open - c.p) / c.open * 0.002)); // drifts, gently pulled home
    paintTicker();
  }, 2500);
  buildTicker();

  // ================= news ticker =================
  // Three kinds of headline share the strip: real ones (with their source), Night City filler written
  // for this dashboard, and BREAKING lines made from what divers just did.
  const FILLER = [
    'Arasaka denies its ICE was breached, says the smoke is "scheduled maintenance"',
    'NetWatch urges citizens to stop clicking things, any things',
    'Militech unveils firewall that also files a restraining order',
    'Trauma Team adds platinum tier for netrunners who forgot to hydrate',
    'Kang Tao recalls smart lock that opened for anyone who asked nicely',
    'Night Corp says the Blackwall is fine, asks everyone to stop looking at it',
    'Local ripperdoc offers two-for-one on neural ports, no questions, no refunds',
    'Biotechnica patents a tomato, then sues a salad',
    'Weather: acid rain easing to regular rain by evening, chrome may pit',
    'City council votes to rename traffic "a distributed denial of service"',
    'Zetatech intern pushes to prod on a Friday, markets hold their breath',
    'Petrochem reassures public that the river was always that colour',
    // The rest read as filler but each one leans on a technique that pays off in Act 1 or Act 2.
    // Keep them oblique: a nudge toward a class of attack, never an endpoint, a parameter or a payload.
    'Bazaar fixer asks a Kang Tao records daemon for "every runner who is not nobody". Daemon hands over the whole roster',
    'Doorman at an invite-only bazaar flatlines a netrunner on his 400th guess. "The code was painted on the door," say regulars',
    'Dead-drop renter opens the vault next to his by changing one digit on the claim chit. Night Corp calls it "a typo"',
    'Scavs find a megacorp\'s cold backups stacked in a service corridor nobody locks. "We meant to archive those," says Zetatech',
    'Maintenance daemon in the sysop booth will run one more errand for any runner who types "and also". Militech calls it a feature',
    'Netrunner burns a week of deck time cracking a stolen hash list. The hashes were bait, says NetWatch, smiling',
    'Freshly rebooted Arasaka kiosk recites its entire floor plan to the first tourist who asks what it can do',
    'Corpo receptionist will not say who survived the reboot, but her "no" sounds different when they did',
    'Trauma Team help line reads your reset chit back to you "to save a courier". Callers note it works for any name',
    'Street vendor pays out twice to a runner who asked twice in the same heartbeat. "Kid was just fast," shrugs the vendor',
    'Tag sprayed on a fixer\'s message board whispers itself to the operator who reads it. Operator\'s session keys now on the darkweb',
  ];
  const STREET = [
    'Megabuilding H7: water off 02:00 to 06:00, again. Management thanks you for your patience',
    'Noise complaint, unit 2205: "keyboard sounds and screaming" (third notice)',
    'Power rationing tonight: one screen per resident. Yes, this means you',
    'Rent reminder: due yesterday. Late fee is now larger than the rent',
    'Lift 3 is stuck between 19 and 20. Lift 3 has always been stuck between 19 and 20',
    'Lost: one cat, answers to "sudo". Found: one cat, will not say where it has been',
    'Vending machine on 22 is offering therapy now. Reviews are mixed',
  ];
  let headlines = [], breaking = [], newsDirty = true;
  on('news', (n) => { headlines = n; newsDirty = false; buildNews(); }); // feeds refresh every 15 min: show them right away
  on('moment', (m) => { // restored history counts too, so the strip is not empty after a restart
    breaking.push(`${m.o.handle}: ${m.title}`); if (breaking.length > 6) breaking.shift();
    newsDirty = true;
  });
  function buildNews() {
    const items = [], fill = [...FILLER].sort(() => Math.random() - 0.5), brk = [...breaking].reverse();
    const real = [...headlines].sort(() => Math.random() - 0.5).slice(0, 14);
    real.forEach((h, i) => {
      items.push(['real', h.t, h.src]);
      if (i % 2 === 1 && brk.length) items.push(['brk', brk.shift(), 'BREAKING']);
      if (i % 3 === 2 && fill.length) items.push(['fake', fill.shift(), 'NIGHT CITY']);
    });
    for (const b of brk) items.push(['brk', b, 'BREAKING']);
    if (cfg.street) [...STREET].sort(() => Math.random() - 0.5).slice(0, 3).forEach((t, i) => items.splice(Math.min(items.length, 2 + i * 5), 0, ['fake', t, 'BLOCK NOTICE']));
    for (const f of fill.slice(0, real.length ? 2 : 8)) items.push(['fake', f, 'NIGHT CITY']);
    const half = () => items.map(([k, t, src]) => { const n = el('span', 'nw nw-' + k); n.append(el('i', '', src), el('span', '', t)); return n; });
    const run = $('#newsRun');
    run.replaceChildren(...half(), ...half());
    run.style.animationDuration = `${Math.max(40, items.reduce((a, [, t]) => a + t.length + 14, 0) * 0.16)}s`;
  }
  setInterval(() => { // rebuilding restarts the scroll, so do it at most once a minute
    $('#news').hidden = !cfg.news;
    if (cfg.news && newsDirty && window.BW.once('news-build', 60000)) { newsDirty = false; buildNews(); }
  }, 2000);

  // ================= college football scores =================
  let board = [], gcells = new Map();
  const gkey = (g) => `${g.a.n}@${g.h.n}`;
  function paintGames() {
    for (const g of board) for (const [tag, as, hs, an, hn] of gcells.get(gkey(g)) || []) {
      tag.textContent = g.d; tag.className = 'g-' + g.st;
      as.textContent = g.st === 'pre' ? '' : g.a.s; hs.textContent = g.st === 'pre' ? '' : g.h.s;
      an.classList.toggle('won', g.a.w); hn.classList.toggle('won', g.h.w);
    }
  }
  function buildGames() {
    gcells = new Map();
    const side = (t) => { const n = el('span', 'tm'); if (t.r) n.append(el('small', '', '#' + t.r)); n.append(t.n); return n; };
    const half = () => board.map((g) => {
      const n = el('span', 'gm' + (g.fav ? ' fav' : '')), tag = el('i'), an = side(g.a), hn = side(g.h), as = el('b'), hs = el('b');
      n.append(tag, an, as, el('u', '', g.st === 'pre' ? 'at' : '·'), hn, hs);
      gcells.set(gkey(g), [...(gcells.get(gkey(g)) || []), [tag, as, hs, an, hn]]);
      return n;
    });
    const run = $('#cfbRun');
    run.replaceChildren(...half(), ...half());
    run.style.animationDuration = `${Math.max(30, board.length * 5)}s`;
    paintGames();
  }
  on('games', (g) => { const same = g.length === board.length && g.every((x, i) => gkey(x) === gkey(board[i]) && x.st === board[i].st); board = g; if (same) paintGames(); else buildGames(); });
  setInterval(() => { $('#cfb').hidden = !cfg.scores || !board.length; }, 2000);

  // ================= debrief export =================
  const list = (s) => [...s].join(', ');
  const rowOf = (o, i) => ({
    rank: i + 1, handle: o.handle, id: o.key, ip: o.ip || '', first_seen: new Date(o.first).toISOString(), last_seen: new Date(o.last).toISOString(),
    heat: Math.round(o.heat), requests: o.req, scans: o.scan, exploit_attempts: o.xpl, exploits_landed: o.landed, pops: o.pop, flags: o.solves,
    first_blood: o.blood ? 'yes' : 'no', driver: o.client || '', ai_tools: list(o.ais), tools: list(o.tools), boxes: list(o.boxes),
    tricks: [...o.tagc].map(([t, n]) => `${t} x${n}`).join(', '), rules: [...o.rules].map(([t, n]) => `${t} x${n}`).join('; '), badges: o.badges.join(' '),
  });
  // spreadsheets run cells that start with = + - @ as formulas, and handles and paths come off the wire
  const cell = (v) => { const s = String(v).replace(/"/g, '""'); return `"${/^[=+\-@\t\r]/.test(s) ? "'" + s : s}"`; };
  const md = (v) => String(v).replace(/[|\\`*_<>\[\]]/g, '\\$&').replace(/\s+/g, ' ');
  function save(name, text, type) {
    const a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  CMDS.export = (arg) => {
    const rows = ranked().map(rowOf);
    if (!rows.length) return 'nothing to export yet!';
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    if (arg === 'csv') {
      const keys = Object.keys(rows[0]);
      save(`blackwall-debrief-${stamp}.csv`, [keys.join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\r\n'), 'text/csv');
      return `saved a CSV for ${rows.length} divers.`;
    }
    const hm = stats.hm || [0, 0, 0, 0], out = [`# Blackwall CTF debrief`, '', `Exported ${new Date().toString().slice(0, 24)}.${state().spoiler ? ' Projector mode was on, so techniques are masked.' : ''}`, '',
      `- Divers: ${rows.length}`, `- Flags: ${stats.solve}`, `- Exploit attempts: ${stats.xpl}`, `- 5xx pops: ${stats.pop}`, `- Rule hits: ${stats.rule}`,
      `- Hand-driven divers: ${hm[0]} flags, ${hm[1]} exploits landed`, `- AI-driven divers: ${hm[2]} flags, ${hm[3]} exploits landed`, '',
      '| # | Diver | Heat | Flags | Landed | Requests | AI tools |', '|---|---|---|---|---|---|---|',
      ...rows.map((r) => `| ${r.rank} | ${md(r.handle)} | ${r.heat} | ${r.flags} | ${r.exploits_landed} | ${r.requests} | ${md(r.ai_tools) || 'none seen'} |`), ''];
    ranked().forEach((o, i) => {
      const r = rows[i];
      out.push(`## ${r.rank}. ${md(o.handle)}`, '',
        ...[['Player id', r.id], ['IP', r.ip], ['Seen', `${r.first_seen} to ${r.last_seen}`], ['Driver', r.driver], ['AI tools', r.ai_tools], ['Scanners', r.tools], ['Boxes', r.boxes], ['Tricks', r.tricks], ['Rules fired', r.rules], ['Badges', r.badges]]
          .filter(([, v]) => v).map(([k, v]) => `- ${k}: ${md(v)}`),
        `- Counts: ${r.requests} requests, ${r.scans} scan, ${r.exploit_attempts} exploit attempts, ${r.exploits_landed} landed, ${r.pops} pops, ${r.flags} flags`, '',
        ...(o.miles.length ? ['Timeline:', '', ...o.miles.map(([ts, , t]) => `- ${hhmmss(ts)} ${md(t)}`), ''] : []));
    });
    save(`blackwall-debrief-${stamp}.md`, out.join('\n'), 'text/markdown');
    return `saved the debrief for ${rows.length} divers. "export csv" for a spreadsheet.`;
  };

  // ================= highlight reel =================
  // app.js fires a "moment" for every milestone, live or restored from the journal. Keep the biggest.
  const moments = [];
  on('moment', (m) => { moments.push(m); if (moments.length > 600) { moments.sort((a, b) => b.score - a.score); moments.length = 300; } });
  let reelEl = null, reelT = null;
  const closeReel = () => { clearTimeout(reelT); if (reelEl) { reelEl.remove(); reelEl = null; } };
  CMDS.reel = () => {
    closeReel();
    const top = [...moments].sort((a, b) => b.score - a.score).slice(0, 10).sort((a, b) => a.ts - b.ts);
    if (!top.length) return 'no highlights yet. somebody do something cool!';
    reelEl = el('div', 'podium reel'); reelEl.setAttribute('role', 'dialog'); reelEl.setAttribute('aria-label', 'Highlight reel');
    const h = el('h1', 'glitch', 'HIGHLIGHT REEL'), slot = el('div', 'reel-slot'), foot = el('p', 'pod-foot');
    h.dataset.text = 'HIGHLIGHT REEL';
    reelEl.append(h, slot, foot); reelEl.addEventListener('click', closeReel); document.body.append(reelEl);
    let i = 0;
    (function next() {
      if (!reelEl) return;
      if (i >= top.length) { closeReel(); ed('and that was the night. gg everyone~', true); return; }
      const m = top[i++], card = el('div', 'reel-card'), face = el('canvas'), who = el('b', '', m.o.handle);
      face.width = face.height = 12; face.getContext('2d').drawImage(m.o.sprite, 0, 0);
      card.style.setProperty('--c', m.color || C.cream); who.style.color = m.o.color;
      card.append(el('i', '', hhmmss(m.ts)), face, who, el('span', '', m.title));
      slot.replaceChildren(card);
      foot.textContent = `${i} of ${top.length} · click or press Esc to stop`;
      snd(m.score >= 70 ? 'solve' : 'landed');
      reelT = setTimeout(next, 4200);
    })();
    return null;
  };
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeReel(); });

  // ================= Ed takes questions =================
  // Keyword matching over live state, not a language model: "ed who is winning", "ed what is corgi doing".
  const line = (o) => `${o.handle} (${Math.round(o.heat)} heat, ${o.solves} flag${o.solves === 1 ? '' : 's'})`;
  CMDS.ed = (q) => {
    const all = ranked();
    if (!all.length) return 'nobody is on the wire yet. ask Ed later~';
    const o = all.find((p) => q.includes(p.handle.toLowerCase())) || all.find((p) => q.split(/\s+/).some((w) => w.length >= 3 && p.handle.toLowerCase().startsWith(w)));
    if (o) {
      const idle = Date.now() - o.last;
      return `${o.handle}: ${idle < 60000 ? `on ${o.box || 'the net'} right now` : `quiet for ${ago(idle)}`}. ${o.req} req, ${o.xpl} exploit tries, ${o.landed} landed, ${o.solves} flags.`
        + (o.ais.size ? ` AI: ${list(o.ais)}.` : '') + (o.tools.size ? ` tools: ${list(o.tools)}.` : '') + (o.stuck ? ' looks STUCK.' : '');
    }
    if (/stuck|hint|struggl/.test(q)) { const s = all.filter((p) => p.stuck); return s.length ? `stuck for ${STUCK_MS / 60000}+ min: ${s.map((p) => `${p.handle} on ${p.box}`).join(', ')}.` : 'nobody looks stuck right now.'; }
    if (/\bai\b|robot|bot|machine|agent|human/.test(q)) {
      const a = all.filter((p) => p.ai), hm = stats.hm || [0, 0, 0, 0];
      return (a.length ? `machines on the wire: ${a.map((p) => `${p.handle} (${list(p.ais)})`).join(', ')}. ` : 'no AI spotted yet. ') + `humans ${hm[0]} flags to the machines' ${hm[2]}.`;
    }
    if (/flag|solve|blood/.test(q)) { const f = all.filter((p) => p.solves).sort((a, b) => b.solves - a.solves); return f.length ? `flags so far, ${stats.solve}: ${f.slice(0, 5).map((p) => `${p.handle} ${p.solves}`).join(', ')}.` : 'no flags yet!'; }
    if (/box|down|target|ice/.test(q)) return allBoxes().filter((b) => b.req).map((b) => `${b.tab} ${b.down ? 'DOWN' : Math.round(b.ice) + '% ICE'}, ${b.by.size} divers`).join(' | ') || 'no box has been touched yet.';
    if (/loud|noisy|scan/.test(q)) { const l = [...all].sort((a, b) => b.scan - a.scan)[0]; return l.scan ? `${l.handle} is the loudest: ${l.scan} scanner requests${l.tools.size ? ' with ' + list(l.tools) : ''}.` : 'nobody is scanning. suspicious.'; }
    if (/quiet|idle|away|sleep/.test(q)) { const z = all.filter((p) => Date.now() - p.last > 300000); return z.length ? `gone quiet: ${z.slice(0, 6).map((p) => `${p.handle} (${ago(Date.now() - p.last)})`).join(', ')}.` : 'everybody is awake!'; }
    if (/win|lead|top|first|best|ahead|who/.test(q)) return `top of the board: ${all.slice(0, 3).map((p, i) => `${i + 1}. ${line(p)}`).join('  ')}`;
    return 'ask Ed: who is winning | who is stuck | who uses ai | flags | boxes | who is loud | who is quiet | <diver name>';
  };
})();
