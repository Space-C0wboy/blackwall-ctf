/* BLACKWALL//0P3R4T0R operator's console: the bits that make this look like the real admin desk.
   Breach counter (header), container meters (Lamp's watchdog), the core's audit log, 0P3R4T0R's classified
   memos and TODO sticky, and a few console commands that are not in `help`. Each has a switch in Settings
   (OPERATOR'S CONSOLE). No technique names: what is shown before the room earns it is redacted in projector mode.
   All text goes through textContent. */
(() => {
  'use strict';
  const B = window.BW, { on, cfg, C, $, el, pick, clamp, ed, once, hhmmss, CMDS, ops, stamp } = B;
  const ready = () => B.state().ready;
  const pad = (n) => String(n).padStart(2, '0');

  // ================= breach counter =================
  // A factory "days since" sign, in hours:minutes. Any pop, box down, dead container or captured flag resets it.
  const bWrap = el('div', 'c-red breach'), bDd = el('dd', '', '--:--');
  bWrap.title = 'time since the last box pop, box down, dead container or captured flag';
  bWrap.append(el('dt', '', 'since breach'), bDd);
  $('.stats').append(bWrap);
  let lastBreach = 0;
  function breach(ts, live) {
    if (!(ts > lastBreach)) return;
    lastBreach = ts;
    if (!live || !cfg.breach) return;
    bWrap.classList.remove('reset'); void bWrap.offsetWidth; bWrap.classList.add('reset');
  }
  on('any', ({ ev }) => { if (ev.kind === 'pop' || ev.flip === 'down') breach(ev.ts, ready()); });
  on('flag', ({ ts, live }) => breach(ts || Date.now(), live));
  function paintBreach(now) {
    bWrap.hidden = !cfg.breach;
    if (!cfg.breach) return;
    const m = Math.floor((now - lastBreach) / 60000);
    bDd.textContent = !lastBreach ? '--:--' : m >= 6000 ? '99:59' : `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  }

  // ================= container meters =================
  // Lamp's watchdog only speaks when a line is crossed, so these are status lights, not gauges: a hit goes red
  // and fades over DECAY; CPU stays red while pegged. A death or auto restart sweeps SECTOR REBOOT over the box.
  const DECAY = 5 * 60000, PEG_MAX = 30 * 60000, SWEEP = 9000;
  const HW = new Map();
  function hw(box) {
    let h = HW.get(box.key);
    if (h) return h;
    h = { pid: 0, mem: 0, peg: 0, clear: 0, reboot: 0, bars: {} };
    h.row = el('div', 'box-hw'); h.row.setAttribute('aria-hidden', 'true');
    for (const k of ['pid', 'mem', 'cpu']) h.row.append(h.bars[k] = el('span', 'hw'));
    h.sweep = el('div', 'reboot', 'SECTOR REBOOT');
    box.el.append(h.row, h.sweep);
    HW.set(box.key, h); h.box = box;
    return h;
  }
  for (const k of ['act1', 'act2', 'act3']) hw(B.boxFor(k));
  const BLOCKS = 5;
  function paintMeters(now) {
    const lv = (ts) => (ts ? clamp(1 - (now - ts) / DECAY, 0, 1) : 0);
    for (const h of HW.values()) {
      h.row.hidden = !cfg.meters;
      if (!cfg.meters) { h.box.el.classList.remove('rebooting'); continue; }
      const pegged = h.peg > h.clear && now - h.peg < PEG_MAX;
      const vals = { pid: lv(h.pid), mem: lv(h.mem), cpu: pegged ? 1 : lv(h.clear) * 0.6 };
      for (const [k, v] of Object.entries(vals)) {
        const n = Math.max(1, Math.round(v * BLOCKS)), s = h.bars[k];
        s.textContent = `${k.toUpperCase()} ${'▰'.repeat(n)}${'▱'.repeat(BLOCKS - n)}`;
        s.className = 'hw' + (v > 0.66 ? ' hot' : v > 0.2 ? ' warm' : '');
      }
      h.box.el.classList.toggle('rebooting', now - h.reboot < SWEEP);
    }
  }

  // ================= audit log =================
  // tail -f of the core's syslog under the roster: real events re-voiced, plus the operator's own noise.
  const sys = el('pre', 'syslog'); sys.setAttribute('aria-label', 'audit log');
  $('.roster .win-foot').before(sys);
  const lines = [];
  function log(proc, msg) {
    lines.push(`${hhmmss(Date.now())} ${proc}: ${msg}`);
    if (lines.length > 7) lines.shift();
    paintSys();
  }
  function paintSys() {
    sys.hidden = !cfg.syslog;
    if (cfg.syslog) sys.textContent = 'root@blackwall-core:~# tail -f /var/log/core\n' + lines.join('\n');
  }
  const FILLER = [
    ['cron', 'rotate_eddies.sh FAILED (exit 1)'], ['cron', 'ed_morale_check.sh: command not found'], ['backup.sh', 'skipped: disk full (again)'],
    ['ntpd', 'clock drift +2.3s. nobody cares'], ['mail', '3 unread from NetWatch'], ['kernel', 'ICE module tainted, loading anyway'],
    ['0p3r4t0r', 'note to self: fire ed'], ['0p3r4t0r', 'who keeps leaving coffee on rack 7'], ['logrotate', 'refused: logs are evidence now'],
    ['sshd', 'Accepted publickey for 0p3r4t0r from 10.0.0.1 (the beach)'], ['0p3r4t0r', 'sudo -i'], ['fand', 'rack 7 fan at 112%. that is not a number'],
    ['cron', 'renew_ice_license.sh: card declined'], ['0p3r4t0r', 'cat /dev/null > ~/.bash_history'], ['pager', '14 alerts acked by ed in 0.2s each'],
  ];
  (function filler() {
    if (cfg.syslog) log(...pick(FILLER));
    setTimeout(filler, 70000 + Math.random() * 90000);
  })();
  on('join', (o) => { if (ready()) log('netd', `new diver on the net: ${o.handle}`); });
  on('live', ({ ev, op, box }) => {
    const who = op.handle;
    if (ev.flip === 'down') return log('lb', `backend ${box.tab} DOWN`);
    if (ev.flip === 'up') return log('lb', `backend ${box.tab} back UP`);
    if (ev.kind === 'pop' && once(`sl-pop|${box.key}`, 30000)) return log(box.tab.toLowerCase().replace(/\s+/g, ''), `worker crashed (${ev.status})`);
    if (ev.tool && once(`sl-tool|${op.key}|${ev.tool}`, 90000)) return log('ids', `${ev.tool} signature, src ${who}`);
    if (ev.kind === 'auth' && ev.status >= 400 && once(`sl-auth|${op.key}`, 60000)) return log('auth', `failed login on ${box.tab}: ${who}`);
  });
  on('rule', ({ name }) => log('siem', `rule fired: ${name}`));
  on('flag', ({ chal, live }) => { if (live) log('ctfd', `flag accepted: ${chal}`); });

  // container events: meters, a log line, and a stamp the room can see when a box has to be restarted
  const WD = {
    pids_limit_hit: (d) => ['kernel', `${d.container}: fork rejected, pids.max ${d.pids ?? ''}`.trim()],
    mem_limit_hit: (d) => ['kernel', `${d.container}: memory.max reached`],
    oom_kill: (d) => ['kernel', `Out of memory: killed a process in ${d.container}`],
    docker_oom: (d) => ['dockerd', `${d.container}: OOM`],
    cpu_pegged: (d) => ['cgmon', `${d.container}: cpu 100% for ${d.pegged ?? 60}s`],
    cpu_peg_cleared: (d) => ['cgmon', `${d.container}: cpu back to normal`],
    container_died: (d) => ['dockerd', `${d.container} exited ${d.exit ?? '?'}`],
    auto_restart: (d) => ['watchdog', `${d.container} wedged ${d.wedged ?? '?'}s, restarting`],
  };
  on('watchdog', ({ d, box, live }) => {
    const h = box.key === 'wild' ? null : hw(box);
    if (h) {
      if (d.kind === 'pids_limit_hit') h.pid = Math.max(h.pid, d.ts);
      else if (/mem|oom/.test(d.kind)) h.mem = Math.max(h.mem, d.ts);
      else if (d.kind === 'cpu_pegged') h.peg = Math.max(h.peg, d.ts);
      else if (d.kind === 'cpu_peg_cleared') h.clear = Math.max(h.clear, d.ts);
      else h.reboot = Math.max(h.reboot, d.ts);
    }
    const dead = d.kind === 'container_died' || d.kind === 'auto_restart';
    if (dead) breach(d.ts, live);
    if (!live) return;
    log(...WD[d.kind](d));
    if (dead && cfg.meters && once(`wd-stamp|${box.key}`, 20000)) {
      stamp('sector reboot', `${box.tab}: ${d.kind === 'auto_restart' ? `wedged ${d.wedged ?? '?'}s, auto-restarted` : `container exited ${d.exit ?? ''}`}`, C.amber, false);
      ed(pick(['did someone fork bomb the reboot again', 'box restarted. not me. definitely not me', 'sector reboot! please hold~']));
    }
  });

  // ================= room progress =================
  // Distinct kill-chain lights anyone in the room has lit (rule lights on NG-SIEM, heuristics otherwise).
  function lit() {
    const s = new Set();
    for (const o of ops.values()) for (const k of o.chain) s.add(k);
    return s;
  }

  // ================= classified memos =================
  // Header lines are always readable; body lines un-redact in order as the room lights more of the kill chain.
  const MEMOS = [
    ['FROM: 0P3R4T0R', 'TO:   Ed, night desk', 'RE:   the Bazaar', [
      'Traffic on the Bazaar is up 400%. Good for business.',
      'It is also, apparently, mostly people trying to rob it.',
      'Do not unplug anything. Last time it was the coffee machine AND the core.']],
    ['FROM: 0P3R4T0R', 'TO:   all staff (Ed)', 'RE:   password policy', [
      'Passwords must be at least eight characters.',
      '"password" is eight characters. That is not the point.',
      'I am keeping mine. Nobody will ever guess it.']],
    ['FROM: Facilities', 'TO:   0P3R4T0R', 'RE:   rack 7', [
      'Rack 7 is running hot again. Someone taped a sign to it that says ICE.',
      'It is not ICE. It is a fan from 2061 and a prayer.',
      'Also: who keeps feeding the review bot after midnight.']],
    ['FROM: 0P3R4T0R', 'TO:   Ed', 'RE:   if you are reading this', [
      'If you are reading this, the wall is down and I am on a beach.',
      'The eddies are wherever the eddies are. Good luck.',
      'P.S. you were never on payroll. You were a screensaver.']],
  ];
  const BODY = MEMOS.reduce((n, m) => n + m[3].length, 0);
  const mBtn = el('button', 'snd memo-btn', 'CLASSIFIED');
  mBtn.type = 'button'; mBtn.title = "0P3R4T0R's memos. More un-redacts as the room gets further in.";
  $('#setBtn').before(mBtn);
  const mModal = el('div', 'modal'), mWin = el('section', 'win memos');
  mModal.hidden = true; mModal.setAttribute('role', 'dialog'); mModal.setAttribute('aria-modal', 'true'); mModal.setAttribute('aria-label', 'Classified memos');
  mWin.style.cssText = '--r:.4deg;--tab:var(--red)';
  const mBody = el('div', 'memo-list');
  mWin.append(el('h2', 'win-t', 'CLASSIFIED // EYES ONLY'), mBody, el('div', 'win-foot', 'property of 0P3R4T0R. reading this is a fireable offence. Ed.'));
  mModal.append(mWin); document.body.append(mModal);
  let shown = 1;
  function paintMemos() {
    mBody.replaceChildren();
    let i = 0;
    for (const [from, to, re, body] of MEMOS) {
      const p = el('pre', 'memo');
      p.textContent = [from, to, re, '', ...body.map((l) => (i++ < shown ? l : l.replace(/\S/g, '█')))].join('\n');
      mBody.append(p);
    }
  }
  const openMemos = () => { if (!cfg.memos) return 'the memos are locked (Settings)'; paintMemos(); mModal.hidden = false; return null; };
  const closeMemos = () => { if (mModal.hidden) return; mModal.hidden = true; mBtn.focus(); };
  mBtn.addEventListener('click', openMemos);
  mModal.addEventListener('click', (e) => { if (e.target === mModal) closeMemos(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMemos(); });

  // ================= 0P3R4T0R's TODO =================
  // Struck through when the room lights the matching stage. In projector mode a line stays redacted until then,
  // so the projected board never names a target first.
  const TODO = [
    ['change the door code', ['r:gate'], 'recon'], ['take down the old map', ['r:disc'], 'scan'],
    ['stop trusting user input', ['r:nosql'], 'exploit'], ['lock the dead drops', ['r:vault'], 'exploit'],
    ['stop leaving backups around', ['r:backup'], 'pop'], ['change my password', ['r:login'], 'auth'],
    ['unplug the debug console', ['r:console'], 'pop'], ['fix the thing Lamp flagged', ['r:rce'], 'pop'],
    ['audit the Reboot', ['r:gql', 'r:race', 'r:review'], 'solve'], ['keep act 3 sealed', ['r:auth3', 'r:case', 'r:site'], 'solve'],
  ];
  const todo = el('div', 'todo'); todo.setAttribute('aria-label', "0P3R4T0R's TODO");
  todo.append(el('b', '', '0P3R4T0R // TODO'));
  const items = TODO.map(([text]) => { const n = el('span', '', ''); todo.append(n); return { n, text, done: false }; });
  $('#lifeArena').append(todo);
  function paintTodo(keys, announce) {
    todo.hidden = !cfg.todo;
    const { rules, spoiler } = B.state();
    TODO.forEach(([text, rk, hk], i) => {
      const it = items[i], done = rules ? rk.some((k) => keys.has(k)) : keys.has(hk);
      if (done && !it.done && announce) log('0p3r4t0r', `crossed off "${text}". too late`);
      it.done = done;
      it.n.className = done ? 'done' : '';
      it.n.textContent = `${done ? '✗' : '□'} ${done || !spoiler ? text : text.replace(/\S/g, '█')}`;
    });
  }

  // ================= console eggs (not listed in help) =================
  Object.assign(CMDS, {
    whoami: () => 'ed. night desk. 0P3R4T0R has root. for now.',
    id: () => 'uid=1001(ed) gid=1001(night-desk) groups=1001(night-desk),27(coffee)',
    sudo: () => 'ed is not in the sudoers file. this incident will be reported. (to Ed.)',
    su: () => 'su: Authentication failure. it was not "password". Ed checked.',
    ls: () => 'memos/  todo.txt  .bash_history  resignation_v7.txt',
    uname: () => 'BlackwallOS 20.77-ice #1 SMP PREEMPT (held together with tape)',
    uptime: () => (lastBreach ? `up ${bDd.textContent} since the last breach. load average: yes.` : 'no breaches yet. Ed is suspicious.'),
    exit: () => 'there is no exit. there is only the night shift.',
    memos: openMemos,
    man: (a) => (a === 'ed' ? 'ED(1): night desk daemon. BUGS: many. SEE ALSO: coffee(1), lamp(8), resign(1).' : `no manual entry for ${a || 'that'}. there never is.`),
    cat: (a) => {
      if (/^memos/.test(a)) return openMemos();
      if (a === '.bash_history') return 'sudo -i | sudo -i | sudo -i | "is ICE a firewall" | vim todo.txt | :q | :q! | how to exit vim';
      if (a === 'todo.txt') return `${items.filter((i) => i.done).length}/${items.length} crossed off. not by him.`;
      if (/^resignation/.test(a)) return 'not yet. (draft 7. the first six were too polite.)';
      return `cat: ${a || '?'}: no such file. ask Lamp.`;
    },
  });

  // ================= paint =================
  let lastPaint = 0, primed = false;
  on('render', ({ now }) => {
    paintMeters(now);
    if (now - lastPaint < 1000) return;
    lastPaint = now;
    paintBreach(now);
    if (!ready()) return; // the backlog is still arriving: do not announce history
    const keys = lit(), stages = B.state().stages.filter((k) => keys.has(k)).length;
    const want = clamp(1 + Math.floor((stages / Math.max(B.state().stages.length, 1)) * BODY), 1, BODY);
    if (want > shown && primed && cfg.memos) stamp('declassified', `0P3R4T0R memo: ${want - shown} more line${want - shown > 1 ? 's' : ''}`, C.cream, false);
    if (want !== shown) { shown = want; if (!mModal.hidden) paintMemos(); }
    mBtn.hidden = !cfg.memos;
    mBtn.textContent = `CLASSIFIED ${shown}/${BODY}`;
    paintTodo(keys, primed);
    paintSys();
    primed = true;
  });
})();
