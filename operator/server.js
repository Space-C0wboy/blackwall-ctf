// Blackwall 0P3R4T0R: tiny zero-dependency adapter. Pulls CTF access events from one source
// (mock | ngsiem | tail), normalizes them, and fans them out to browsers over SSE.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createPipeline, playerOf } from './lib/normalize.js';
import { createRuleJoin, RULES_QUERY } from './lib/rules.js';
import { bbsEvent, BBS_QUERY } from './lib/bbs.js';
import { wwwEvent, WWW_QUERY } from './lib/www.js';
import { watchdogEvent, WATCHDOG_QUERY } from './lib/watchdog.js';
import { startMock } from './lib/mock.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
// KEY=VALUE arguments beat .env, so "node server.js SOURCE=mock" works in any shell.
for (const a of process.argv.slice(2)) { const i = a.indexOf('='); if (i > 0) process.env[a.slice(0, i)] = a.slice(i + 1); }
try { process.loadEnvFile(path.join(dir, '.env')); } catch { /* no .env: mock mode defaults */ }
const env = process.env;
const SOURCE = (env.SOURCE || 'mock').toLowerCase();
const PORT = Number(env.PORT || 4205);
const HOST = env.HOST || '127.0.0.1'; // loopback unless you opt in: the feed shows player IPs
const SPOILER_SAFE = /^(1|true|yes)$/i.test(env.SPOILER_SAFE || '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Handle map, re-read on every browser connect so an edit only needs a page refresh.
const PLAYERS = path.resolve(dir, env.PLAYERS_FILE || 'players.json');
function loadNames() {
  let file = {};
  try { file = JSON.parse(fs.readFileSync(PLAYERS, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') console.error(`players file unreadable: ${e.message}`); }
  const out = { ...autoNames }; // names inferred from CTFd solves; anything typed into the file wins
  for (const [k, v] of Object.entries(file)) if (v) out[k] = v;
  return out;
}

// ---- fan-out --------------------------------------------------------------------------------
const clients = new Set();
const backlog = [];
let lastStatus = { ok: true, msg: 'starting' };
const send = (res, type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
const IGNORE_UA = env.IGNORE_UA ?? 'OperatorDaemon|review-bot';
const ingest = createPipeline({ actMap: env.ACT_MAP || '', spoilerSafe: SPOILER_SAFE, scanRate: env.SCAN_RATE || '20/5', agentSteps: Number(env.AGENT_STEPS ?? 10), ignoreUa: IGNORE_UA });
const solves = [], ruleHits = [], boxHits = [];
const RULES_ON = SOURCE === 'ngsiem' && !/^(0|false|no)$/i.test(env.RULES || '');
// Recordings hold player IPs and request paths: keep them out of git (*.rec.jsonl is ignored).
// The recording is also the crash journal: live sources write one by default and read it back on start,
// so a restart mid-CTF keeps the scoreboard. RECORD_FILE= (empty) turns that off; delete the file to reset.
const LIVE = SOURCE === 'ngsiem' || SOURCE === 'tail';
const REC_NAME = SOURCE === 'replay' ? '' : env.RECORD_FILE ?? (LIVE ? 'session.rec.jsonl' : '');
const REC_PATH = REC_NAME ? path.resolve(dir, REC_NAME) : null;
const CAPS = { ev: Number(env.BACKLOG || 50000), solve: 500, rule: 2000, box: 500 };
const LOGS = { ev: backlog, solve: solves, rule: ruleHits, box: boxHits }, sent = new Set();
// Scenery (BBS and dc205.org visitors) gets its own short log and is never journaled: internet noise must not
// push CTF history out of the backlog, and after a restart the next poll refills it.
const guests = [];
function keep(type, d) { // false = already have it (a restart re-fetches the last window from the source)
  const k = type + d.id;
  if (sent.has(k)) return false;
  if (sent.size > 300000) sent.clear();
  sent.add(k);
  const log = d.guest ? guests : LOGS[type];
  log.push(d);
  if (log.length > (d.guest ? 2000 : CAPS[type])) log.shift();
  return true;
}
if (LIVE && REC_PATH && fs.existsSync(REC_PATH)) {
  // shortcut: reads the whole journal into memory, fine to a few hundred MB; stream it if a CTF outgrows that.
  let n = 0;
  for (const l of fs.readFileSync(REC_PATH, 'utf8').split('\n')) {
    try {
      const r = JSON.parse(l);
      if (!LOGS[r.t] || !r.d || (IGNORE_UA && r.d.ua && new RegExp(IGNORE_UA, 'i').test(r.d.ua)) || !keep(r.t, r.d)) continue;
      n++;
      // only from a player's own instance: an id-less event's player was itself a guess from the ip
      if (r.t === 'ev' && r.d.player && playerOf(r.d.host || '') === r.d.player) ingest.learn(r.d.ip, r.d.player, r.d.ua);
    } catch { /* blank or torn last line after a crash */ }
  }
  console.log(`[state] restored ${n} events from ${REC_NAME}`);
}
const rec = REC_PATH ? fs.createWriteStream(REC_PATH, { flags: 'a' }) : null;
const H = { evAt: 0, lag: null, pollAt: 0, rulesAt: 0, rulesErr: '', bytes: REC_PATH && fs.existsSync(REC_PATH) ? fs.statSync(REC_PATH).size : 0 };
function emit(type, d) { // 'ev' (access event) | 'solve' (flag captured) | 'rule' (correlation rule hit) | 'box' (container watchdog)
  if (!keep(type, d)) return;
  if (type === 'ev' && !d.guest) { H.evAt = Date.now(); H.lag = H.evAt - d.ts; }
  if (rec && !d.guest) { const line = JSON.stringify({ t: type, at: Date.now(), d }) + '\n'; H.bytes += Buffer.byteLength(line); rec.write(line); }
  for (const c of clients) send(c, type, d);
}
function push(raw) {
  const ev = ingest(raw);
  if (ev) emit('ev', ev);
}
function status(ok, msg) {
  if (lastStatus.ok === ok && lastStatus.msg === msg) return;
  lastStatus = { ok, msg };
  console.log(`[${SOURCE}] ${ok ? 'ok' : 'ERROR'}: ${msg}`);
  for (const c of clients) send(c, 'status', lastStatus);
}
function lineFeeder() { // chunk stream -> JSON lines (tolerates a docker-logs prefix before "{")
  let buf = '';
  return (chunk) => {
    buf += chunk;
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const l of lines) {
      const i = l.indexOf('{');
      if (i < 0) continue;
      try { push(JSON.parse(l.slice(i))); } catch { /* partial or non-JSON line */ }
    }
  };
}

// ---- sources --------------------------------------------------------------------------------
// Falcon API plumbing shared by the event poller and the rule-hit poller.
const FALCON = (env.FALCON_BASE_URL || 'https://api.us-2.crowdstrike.com').replace(/\/$/, '');
const QUERY_URL = env.NGSIEM_URL || `${FALCON}/humio/api/v1/repositories/${env.NGSIEM_REPO || 'search-all'}/queryjobs`;
const hasFalcon = () => !!(env.NGSIEM_TOKEN || (env.FALCON_CLIENT_ID && env.FALCON_CLIENT_SECRET));
let token, tokenExp = 0;
async function falconHeaders() {
  if (!env.NGSIEM_TOKEN && Date.now() >= tokenExp) {
    const r = await fetch(`${FALCON}/oauth2/token`, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.FALCON_CLIENT_ID, client_secret: env.FALCON_CLIENT_SECRET }),
    });
    if (!r.ok) throw new Error(`oauth2/token HTTP ${r.status}`);
    const j = await r.json();
    token = j.access_token; tokenExp = Date.now() + (j.expires_in - 60) * 1000;
  }
  return { authorization: `Bearer ${env.NGSIEM_TOKEN || token}`, 'content-type': 'application/json', accept: 'application/json' };
}
async function search(queryString, start) { // one finished query job -> its events
  const h = await falconHeaders();
  const r = await fetch(QUERY_URL, { method: 'POST', headers: h, body: JSON.stringify({ queryString, start, end: 'now', isLive: false }) });
  if (!r.ok) throw new Error(`queryjobs HTTP ${r.status}`);
  const { id } = await r.json();
  for (let i = 0; i < 60; i++) {
    const g = await fetch(`${QUERY_URL}/${id}`, { headers: h });
    if (!g.ok) throw new Error(`queryjob poll HTTP ${g.status}`);
    const job = await g.json();
    if (job.done) return job.events || [];
    await sleep(300);
  }
  fetch(`${QUERY_URL}/${id}`, { method: 'DELETE', headers: h }).catch(() => {});
  throw new Error('query job timed out');
}

// Pause between NG-SIEM polls. A screen can change it live (POST /poll, the settings screen) to back off when
// the SIEM rate-limits us; it takes effect after the pause in progress, and a restart goes back to NGSIEM_POLL_MS.
const POLL_CHOICES = [1000, 2000, 4000, 8000, 15000, 30000];
let pollMs = Number(env.NGSIEM_POLL_MS || 4000);
async function ngsiem() {
  const lookback = Number(env.NGSIEM_LOOKBACK_S || 120); // must exceed ingest lag or events are missed
  // shortcut: polls a rolling window and keeps the newest N, so a scanner flood is sampled, not
  // complete. Upgrade to an isLive query job if the feed must be lossless.
  const queryString = `${env.NGSIEM_QUERY || '#Vendor="traefik" #event.dataset="traefik.access"'} | tail(${Number(env.NGSIEM_LIMIT || 1000)})`;
  if (!hasFalcon()) return status(false, 'ngsiem needs FALCON_CLIENT_ID + FALCON_CLIENT_SECRET (or NGSIEM_TOKEN) in .env');
  const seen = new Set();
  for (;;) {
    try {
      const fresh = (await search(queryString, `${lookback}s`)).filter((e) => e['@id'] && !seen.has(e['@id']));
      fresh.sort((a, b) => Number(a['@timestamp']) - Number(b['@timestamp']));
      for (const e of fresh) { seen.add(e['@id']); push(e); }
      if (seen.size > 20000) { let n = 10000; for (const k of seen) { seen.delete(k); if (!--n) break; } }
      status(true, 'NG-SIEM link up'); H.pollAt = Date.now();
    } catch (e) { status(false, e.message); }
    await sleep(pollMs);
  }
}

// Real NG-SIEM correlation-rule hits (the join lives in lib/rules.js). Rules run on their own
// 5 to 15 minute schedules, so a hit trails the traffic that caused it.
async function rules() {
  const prefix = env.RULE_PREFIX ?? 'Blackwall CTF - ';
  const join = createRuleJoin({ prefix, whois: ingest.whois });
  let primed = false;
  for (;;) {
    try {
      const hits = join(await search(RULES_QUERY, env.RULES_LOOKBACK || '30m'));
      for (const h of hits) emit('rule', { ...h, old: !primed });
      if (!primed) console.log(`[rules] ok: watching "${prefix}*" and the out-of-scope "DC205 BBS/WWW - *" correlation rules (${hits.length} hits in the window)`);
      primed = true; H.rulesAt = Date.now(); H.rulesErr = '';
    } catch (e) { H.rulesErr = e.message.slice(0, 120); console.error(`[rules] ERROR: ${e.message}`); }
    await sleep(Number(env.RULES_POLL_MS || 20000));
  }
}

// DC205 BBS visitors (lib/bbs.js), from the BBS box's own logs in NG-SIEM. A few events an hour, so a slow
// poll over a wide window; emit() drops what an earlier poll already sent.
// dc205.org web traffic (lib/www.js) comes the same way from Cloudflare Logpush, which delivers in batches a
// minute or two behind, hence the wide window there too.
// Lamp's container watchdog (lib/watchdog.js) rides the same loop as a 'box' event: a few lines an hour at most.
async function scenery(name, query, lookback, pollMs, map, type = 'ev') {
  for (;;) {
    try {
      const rows = await search(query, lookback);
      rows.sort((a, b) => Number(a['@timestamp']) - Number(b['@timestamp']));
      for (const e of rows) { const ev = map(e); if (ev) emit(type, ev); }
    } catch (e) { console.error(`[${name}] ERROR: ${e.message}`); }
    await sleep(pollMs);
  }
}
const off = (v) => /^(0|false|no)$/i.test(v || '');
function sceneryStart() {
  if (!off(env.BBS)) scenery('bbs', env.BBS_QUERY || BBS_QUERY, env.BBS_LOOKBACK || '15m', Number(env.BBS_POLL_MS || 30000), (e) => bbsEvent(e, ingest.whois));
  if (!off(env.WWW)) scenery('www', env.WWW_QUERY || WWW_QUERY, env.WWW_LOOKBACK || '10m', Number(env.WWW_POLL_MS || 15000), (e) => wwwEvent(ingest(e), e));
  if (!off(env.WATCHDOG)) scenery('watchdog', env.WATCHDOG_QUERY || WATCHDOG_QUERY, env.WATCHDOG_LOOKBACK || '15m', Number(env.WATCHDOG_POLL_MS || 20000), watchdogEvent, 'box');
}

function tail() {
  const file = env.TAIL_FILE;
  const feed = lineFeeder();
  if (env.TAIL_SSH) { // key-based auth only (BatchMode): this never prompts for or handles a password
    const remote = env.TAIL_SSH_CMD || `tail -n0 -F '${String(file).replace(/'/g, `'\\''`)}'`;
    if (!env.TAIL_SSH_CMD && !file) return status(false, 'tail over ssh needs TAIL_FILE or TAIL_SSH_CMD');
    const run = () => {
      const p = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ServerAliveInterval=15', env.TAIL_SSH, remote]);
      status(true, `ssh tail on ${env.TAIL_SSH}`);
      p.stdout.setEncoding('utf8').on('data', feed);
      p.stderr.setEncoding('utf8').on('data', (d) => status(false, `ssh: ${d.trim().slice(0, 160)}`));
      p.on('error', (e) => status(false, `ssh spawn: ${e.message}`));
      p.on('close', () => setTimeout(run, 5000));
    };
    return run();
  }
  if (!file) return status(false, 'tail needs TAIL_FILE (and TAIL_SSH for a remote host)');
  let pos = -1;
  setInterval(() => fs.stat(file, (err, st) => {
    if (err) return status(false, `cannot stat ${file}`);
    if (pos < 0 || st.size < pos) pos = pos < 0 ? st.size : 0; // start at EOF; restart on rotation
    status(true, `tailing ${path.basename(file)}`);
    if (st.size === pos) return;
    fs.createReadStream(file, { start: pos, end: st.size - 1, encoding: 'utf8' }).on('data', feed);
    pos = st.size;
  }), 500);
}

// Replays a RECORD_FILE capture at REPLAY_SPEED, looping: the closing-ceremony highlight reel.
async function replay() {
  const file = path.resolve(dir, env.REPLAY_FILE || 'session.rec.jsonl');
  const speed = Number(env.REPLAY_SPEED || 10);
  let rows;
  try { rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }
  catch (e) { return status(false, `replay file unreadable: ${e.message}`); }
  if (!rows.length) return status(false, 'replay file is empty');
  status(true, `replaying ${rows.length} events at ${speed}x`);
  for (let n = 0; ; n++) {
    const i = n % rows.length, r = rows[i];
    await sleep(i ? Math.min(Math.max(r.at - rows[i - 1].at, 0) / speed, 2000) : 1500); // pause at each loop
    emit(r.t === 'solve' || r.t === 'rule' || r.t === 'box' ? r.t : 'ev', { ...r.d, id: `r${n}`, ts: Date.now() });
  }
}

// Automatic handles. CTFd does not say which instance belongs to which user, and the instance id is
// not derived from the name, so it is inferred: when CTFd records a solve, the one instance that was
// busy in the 10 seconds before it belongs to that user. Two agreeing solves make a name.
// shortcut: needs one solve pair per player and can be fooled if two players always solve in step;
// players.json always wins, so a wrong guess is fixed by one line there.
const votes = new Map(), autoNames = {}, room = { total: 0 };
function nameVote(user, ts) {
  const who = new Set();
  for (let i = backlog.length - 1; i >= 0 && backlog[i].ts > ts - 10000; i--) {
    const e = backlog[i];
    if (e.ts <= ts + 1000 && e.player && e.box !== 'platform') who.add(e.player);
  }
  if (who.size !== 1) return; // nobody, or more than one diver busy: no evidence either way
  const [pid] = who, k = `${user}\n${pid}`;
  votes.set(k, (votes.get(k) || 0) + 1);
  const mine = votes.get(k), rival = [...votes].some(([o, n]) => o !== k && n >= mine && (o.startsWith(user + '\n') || o.endsWith('\n' + pid)));
  if (mine < 2 || rival || autoNames[pid] === user) return;
  autoNames[pid] = user;
  console.log(`[names] ${pid} is "${user}" (${mine} solves line up with that instance)`);
  const names = loadNames();
  for (const c of clients) send(c, 'names', names);
}

// Flag captures from CTFd. An admin token (Settings -> Access Tokens) lists every correct submission in
// one call. A player's token cannot, so it falls back to what any logged-in player may read: the
// scoreboard, then each scoring account's solves. Solves that predate startup are history (old: true).
async function ctfd() {
  const base = env.CTFD_URL.replace(/\/$/, '');
  const h = { authorization: `Token ${env.CTFD_TOKEN}`, 'content-type': 'application/json' };
  const seenIds = new Set(), solved = new Set();
  let page = 1, primed = false, admin = true;
  let roomAt = 0;
  const get = async (u) => {
    const r = await fetch(base + u, { headers: h });
    if (!r.ok) { const e = new Error(`CTFd ${u.split('?')[0]} HTTP ${r.status}: ${(await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)}`); e.status = r.status; throw e; }
    return r.json();
  };
  async function viaSubmissions() {
    const out = [];
    for (;;) {
      const j = await get(`/api/v1/submissions?type=correct&per_page=100&page=${page}`);
      out.push(...(j.data || []));
      if (!j.meta?.pagination?.next) return out;
      page = j.meta.pagination.next;
    }
  }
  async function viaScoreboard() { // one request per scoring account per poll: fine for a meetup, not for a 500-team CTF
    const out = [];
    for (const row of ((await get('/api/v1/scoreboard')).data || []).slice(0, 200)) {
      const kind = row.account_type === 'team' ? 'teams' : 'users';
      for (const v of (await get(`/api/v1/${kind}/${row.account_id}/solves`)).data || []) out.push({ ...v, user: { name: row.name } });
    }
    return out.sort((x, y) => Date.parse(x.date) - Date.parse(y.date)); // oldest first, so first blood goes to the right diver
  }
  for (;;) {
    try {
      if (Date.now() - roomAt > 300000) { // how many challenges exist: the room's progress is solved / total
        roomAt = Date.now();
        const n = ((await get('/api/v1/challenges')).data || []).length;
        if (n && n !== room.total) { room.total = n; for (const c of clients) send(c, 'room', room); }
      }
      let rows;
      try { rows = admin ? await viaSubmissions() : await viaScoreboard(); }
      catch (e) {
        if (!admin || e.status !== 403) throw e;
        admin = false;
        console.log('[ctfd] this token is not an admin token: reading solves from the scoreboard instead');
        rows = await viaScoreboard();
      }
      for (const v of rows) {
        const id = v.id ?? `${v.account_id || v.user_id}-${v.challenge_id}`;
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        const first = !solved.has(v.challenge_id);
        solved.add(v.challenge_id);
        const who = String(v.user?.name || '').slice(0, 40), at = Date.parse(v.date);
        // live solves wait a minute so the SIEM has delivered the requests that led up to them
        if (who && at) { if (primed) setTimeout(nameVote, 60000, who, at); else nameVote(who, at); }
        emit('solve', {
          id: `c${id}`, ts: Date.parse(v.date) || Date.now(), first, old: !primed,
          user: String(v.user?.name || v.team?.name || `user ${v.user_id}`).slice(0, 40),
          challenge: String(v.challenge?.name || `challenge ${v.challenge_id}`).slice(0, 60),
        });
      }
      if (!primed) console.log(`[ctfd] ok: watching solves (${seenIds.size} already on the board)`);
      primed = true;
    } catch (e) { console.error(`[ctfd] ERROR: ${e.message}`); }
    await sleep(Number(env.CTFD_POLL_MS || (admin ? 10000 : 30000)));
  }
}

// ---- stock ticker (footer eye candy) ------------------------------------------------------------
// Real quotes for the footer ticker, one small request per symbol every 5 minutes. Only the symbols
// leave this machine. shortcut: Yahoo's chart endpoint is unofficial and unkeyed; if it goes away the
// ticker just shows the fictional corps. TICKER_SYMBOLS= (empty) makes no outside calls at all.
const TICKERS = (env.TICKER_SYMBOLS ?? 'CRWD,PANW,FTNT,ZS,NET,OKTA,S,CHKP,GEN,RPD,TENB,QLYS,VRNS,AKAM,RBRK')
  .split(',').map((x) => x.trim().toUpperCase()).filter((x) => /^[A-Z][A-Z.-]{0,6}$/.test(x)).slice(0, 30);
let quotes = [];
async function refreshQuotes() {
  const out = [];
  for (const sym of TICKERS) {
    try {
      const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=1d`, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) });
      const m = (await r.json()).chart.result[0].meta, p = Number(m.regularMarketPrice), prev = Number(m.chartPreviousClose ?? m.previousClose);
      const c = Number(m.regularMarketChangePercent ?? ((p - prev) / prev) * 100);
      if (Number.isFinite(p)) out.push({ s: sym, p, c: Number.isFinite(c) ? c : 0 });
    } catch { /* one symbol failing must not blank the rest */ }
  }
  if (!out.length) return;
  quotes = out;
  for (const c of clients) send(c, 'ticker', quotes);
}
if (TICKERS.length) { refreshQuotes(); setInterval(refreshQuotes, 300000); }

// ---- news ticker ----------------------------------------------------------------------------------
// Real security headlines for the footer: titles only, from public RSS feeds, every 15 minutes.
// NEWS_FEEDS= (empty) makes no outside calls. Titles are untrusted text; the page only ever sets
// them through textContent.
const FEEDS = (env.NEWS_FEEDS ?? 'https://feeds.feedburner.com/TheHackersNews,https://krebsonsecurity.com/feed/,https://www.darkreading.com/rss.xml,https://therecord.media/feed')
  .split(',').map((x) => x.trim()).filter((x) => /^https:\/\//.test(x)).slice(0, 8);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const untag = (t) => t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m))
  .replace(/\s+/g, ' ').trim();
let news = [];
async function refreshNews() {
  const out = [];
  for (const url of FEEDS) {
    try {
      const xml = await (await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) })).text();
      const src = new URL(url).hostname.replace(/^(www|feeds)\./, '').replace(/^feedburner\.com$/, 'thehackernews.com');
      let n = 0;
      for (const m of xml.matchAll(/<item[\s>][\s\S]*?<title>([\s\S]*?)<\/title>/g)) {
        let t = ''; try { t = untag(m[1]).slice(0, 150); } catch { /* bad character reference */ }
        if (t) { out.push({ t, src }); if (++n >= 6) break; }
      }
    } catch { /* one feed down must not blank the rest */ }
  }
  if (!out.length) return;
  news = out;
  for (const c of clients) send(c, 'news', news);
}
if (FEEDS.length) { refreshNews(); setInterval(refreshNews, 900000); }

// ---- college football scores (it is a Saturday CTF, after all) ---------------------------------------
// One request every 90 seconds to ESPN's public scoreboard. Shows games with a ranked team or one of
// CFB_FAVORITES. shortcut: the endpoint is unofficial and unkeyed; if it changes, the strip hides itself.
// CFB= (empty) or CFB=0 makes no outside calls.
const CFB_ON = !/^(|0|false|no)$/i.test(env.CFB ?? '1');
const FAVS = new Set((env.CFB_FAVORITES ?? 'ALA,AUB,UAB').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean));
let games = [];
async function refreshGames() {
  try {
    const r = await fetch('https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?groups=80&limit=200', { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(12000) });
    const all = ((await r.json()).events || []).map((e) => {
      const c = e.competitions[0], side = (w) => c.competitors.find((t) => t.homeAway === w) || {};
      const team = (t) => ({ n: String(t.team?.abbreviation || '?').slice(0, 6), s: Number(t.score) || 0, r: t.curatedRank?.current <= 25 ? t.curatedRank.current : 0, w: !!t.winner });
      const a = team(side('away')), h = team(side('home'));
      return { a, h, st: String(c.status?.type?.state || 'pre'), d: String(c.status?.type?.shortDetail || '').slice(0, 26), at: Date.parse(e.date) || 0, fav: FAVS.has(a.n) || FAVS.has(h.n) };
    });
    const pick = all.filter((g) => g.fav || g.a.r || g.h.r);
    const order = { in: 0, pre: 1, post: 2 };
    games = (pick.length >= 6 ? pick : all).sort((x, y) => (order[x.st] ?? 1) - (order[y.st] ?? 1) || y.fav - x.fav || x.at - y.at).slice(0, 40);
    for (const c of clients) send(c, 'games', games);
  } catch { /* keep showing the last good board */ }
}
if (CFB_ON) { refreshGames(); setInterval(refreshGames, 90000); }

// ---- http -----------------------------------------------------------------------------------
const STATIC = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/fx.js': ['fx.js', 'text/javascript'], '/extra.js': ['extra.js', 'text/javascript'], '/life.js': ['life.js', 'text/javascript'], '/ops.js': ['ops.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/logo.png': ['logo.png', 'image/png'] };
// Optional shared password (HTTP Basic, any user name). The browser asks once and reuses it for the event stream.
// shortcut: no lockout on wrong guesses and the password crosses the network in the clear, so put TLS in front
// (a tunnel or reverse proxy) before exposing this beyond a trusted LAN.
const sha = (s) => crypto.createHash('sha256').update(s).digest();
const PASS = env.DASH_PASSWORD ? sha(env.DASH_PASSWORD) : null;
function authed(req) {
  if (!PASS) return true;
  const m = /^Basic (.+)$/.exec(req.headers.authorization || '');
  if (!m) return false;
  const cred = Buffer.from(m[1], 'base64').toString();
  return crypto.timingSafeEqual(sha(cred.slice(cred.indexOf(':') + 1)), PASS);
}
if (!PASS && !/^(127\.|localhost$|::1$)/.test(HOST)) console.warn(`WARNING: listening on ${HOST} with no DASH_PASSWORD: anyone who can reach this port sees player IPs and requests.`);
const health = () => ({ source: SOURCE, evAge: H.evAt ? Date.now() - H.evAt : null, lag: H.lag, pollAge: H.pollAt ? Date.now() - H.pollAt : null,
  rules: RULES_ON, rulesAge: H.rulesAt ? Date.now() - H.rulesAt : null, rulesErr: H.rulesErr, journal: REC_PATH ? H.bytes : null, kept: backlog.length, screens: clients.size, pollMs: SOURCE === 'ngsiem' ? pollMs : null });
http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (!authed(req)) { res.writeHead(401, { 'www-authenticate': 'Basic realm="Blackwall 0P3R4T0R", charset="UTF-8"' }).end('password required'); return; }
  // Rehearsal aid: POST /sim?n=20 shows fake rule hits on every open screen. They are sent to browsers only,
  // never journaled or kept, so a page reload clears them. The custom header keeps other web pages from firing it.
  if (p === '/sim' && req.method === 'POST' && req.headers['x-sim']) {
    const n = Math.min(50, Math.max(1, Number(new URL(req.url, 'http://x').searchParams.get('n')) || 10));
    const who = [...new Set(backlog.slice(-3000).map((e) => e.player).filter(Boolean))];
    if (!who.length) { res.writeHead(409).end('no divers seen yet'); return; }
    for (let i = 0; i < n; i++) setTimeout(() => { const d = { id: `sim-${Date.now()}-${i}`, ts: Date.now(), rule: `SIM caught in the act #${i + 1}`, sev: 50, player: who[i % who.length], ip: '' }; for (const c of clients) send(c, 'rule', d); }, i * 900);
    res.writeHead(202).end(`simulating ${n} rule hits across ${who.length} divers`);
    return;
  }
  if (p === '/poll' && req.method === 'POST' && req.headers['x-poll']) { // custom header: same reason as /sim
    const ms = Number(new URL(req.url, 'http://x').searchParams.get('ms'));
    if (!POLL_CHOICES.includes(ms)) { res.writeHead(400).end(`ms must be one of ${POLL_CHOICES.join(', ')}`); return; }
    pollMs = ms; console.log(`[ngsiem] poll pause set to ${ms} ms from a screen`);
    const h = health(); for (const c of clients) send(c, 'health', h);
    res.writeHead(204).end();
    return;
  }
  if (p === '/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    send(res, 'hello', { source: SOURCE, spoilerSafe: SPOILER_SAFE, rules: RULES_ON, names: loadNames(), status: lastStatus, wifi: env.EVENT_WIFI || '' });
    for (const ev of backlog) send(res, 'ev', ev);
    for (const ev of guests) send(res, 'ev', ev);
    for (const s of solves) send(res, 'solve', { ...s, old: true });
    for (const r of ruleHits) send(res, 'rule', { ...r, old: true });
    for (const b of boxHits) send(res, 'box', b);
    send(res, 'synced', {}); send(res, 'health', health()); send(res, 'room', room); if (quotes.length) send(res, 'ticker', quotes); if (news.length) send(res, 'news', news); if (games.length) send(res, 'games', games);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  const f = STATIC[p];
  if (!f) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': `${f[1]}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  fs.createReadStream(path.join(dir, 'public', f[0])).pipe(res);
}).listen(PORT, HOST, () => console.log(`Blackwall 0P3R4T0R [${SOURCE}] -> http://${HOST}:${PORT}`));
setInterval(() => { const h = health(); for (const c of clients) send(c, 'health', h); }, 5000); // doubles as the keep-alive

if (SOURCE === 'ngsiem') { ngsiem(); if (RULES_ON && hasFalcon()) rules(); if (hasFalcon()) sceneryStart(); }
else if (SOURCE === 'tail') tail();
else if (SOURCE === 'replay') replay();
else { // the simulation's BBS and website visitors go through the same mappers as the real ones
  startMock(push, (s) => emit('solve', s), (site, raw) => { const ev = site === 'bbs' ? bbsEvent(raw, ingest.whois) : wwwEvent(ingest(raw), raw); if (ev) emit('ev', ev); },
    (raw) => { const d = watchdogEvent(raw); if (d) emit('box', d); });
  status(true, 'simulation');
}
if (env.CTFD_URL && env.CTFD_TOKEN && SOURCE !== 'replay') ctfd();
