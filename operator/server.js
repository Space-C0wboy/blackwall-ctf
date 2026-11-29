// Blackwall Operator: tiny zero-dependency adapter. Pulls CTF access events from one source
// (mock | ngsiem | tail), normalizes them, and fans them out to browsers over SSE.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPipeline } from './lib/normalize.js';
import { startMock } from './lib/mock.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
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
  try { return JSON.parse(fs.readFileSync(PLAYERS, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') console.error(`players file unreadable: ${e.message}`); return {}; }
}

// ---- fan-out --------------------------------------------------------------------------------
const clients = new Set();
const backlog = [];
let lastStatus = { ok: true, msg: 'starting' };
const send = (res, type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
const ingest = createPipeline({ actMap: env.ACT_MAP || '', spoilerSafe: SPOILER_SAFE, scanRate: env.SCAN_RATE || '20/5' });
function push(raw) {
  const ev = ingest(raw);
  if (!ev) return;
  backlog.push(ev);
  if (backlog.length > 400) backlog.shift();
  for (const c of clients) send(c, 'ev', ev);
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
async function ngsiem() {
  const base = (env.FALCON_BASE_URL || 'https://api.us-2.crowdstrike.com').replace(/\/$/, '');
  const url = env.NGSIEM_URL || `${base}/humio/api/v1/repositories/${env.NGSIEM_REPO || 'search-all'}/queryjobs`;
  const pollMs = Number(env.NGSIEM_POLL_MS || 4000);
  const lookback = Number(env.NGSIEM_LOOKBACK_S || 120); // must exceed ingest lag or events are missed
  // shortcut: polls a rolling window and keeps the newest N, so a scanner flood is sampled, not
  // complete. Upgrade to an isLive query job if the feed must be lossless.
  const queryString = `${env.NGSIEM_QUERY || '#Vendor="traefik" #event.dataset="traefik.access"'} | tail(${Number(env.NGSIEM_LIMIT || 1000)})`;
  if (!env.NGSIEM_TOKEN && !(env.FALCON_CLIENT_ID && env.FALCON_CLIENT_SECRET)) {
    return status(false, 'ngsiem needs FALCON_CLIENT_ID + FALCON_CLIENT_SECRET (or NGSIEM_TOKEN) in .env');
  }
  let token, exp = 0;
  const auth = async () => {
    if (env.NGSIEM_TOKEN) return env.NGSIEM_TOKEN;
    if (Date.now() < exp) return token;
    const r = await fetch(`${base}/oauth2/token`, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.FALCON_CLIENT_ID, client_secret: env.FALCON_CLIENT_SECRET }),
    });
    if (!r.ok) throw new Error(`oauth2/token HTTP ${r.status}`);
    const j = await r.json();
    token = j.access_token; exp = Date.now() + (j.expires_in - 60) * 1000;
    return token;
  };
  const seen = new Set();
  for (;;) {
    try {
      const h = { authorization: `Bearer ${await auth()}`, 'content-type': 'application/json', accept: 'application/json' };
      const r = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify({ queryString, start: `${lookback}s`, end: 'now', isLive: false }) });
      if (!r.ok) throw new Error(`queryjobs HTTP ${r.status}`);
      const { id } = await r.json();
      let job;
      for (let i = 0; i < 40; i++) {
        const g = await fetch(`${url}/${id}`, { headers: h });
        if (!g.ok) throw new Error(`queryjob poll HTTP ${g.status}`);
        job = await g.json();
        if (job.done) break;
        await sleep(300);
      }
      if (!job?.done) { fetch(`${url}/${id}`, { method: 'DELETE', headers: h }).catch(() => {}); throw new Error('query job timed out'); }
      const fresh = (job.events || []).filter((e) => e['@id'] && !seen.has(e['@id']));
      fresh.sort((a, b) => Number(a['@timestamp']) - Number(b['@timestamp']));
      for (const e of fresh) { seen.add(e['@id']); push(e); }
      if (seen.size > 20000) { let n = 10000; for (const k of seen) { seen.delete(k); if (!--n) break; } }
      status(true, 'NG-SIEM link up');
    } catch (e) { status(false, e.message); }
    await sleep(pollMs);
  }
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

// ---- http -----------------------------------------------------------------------------------
const STATIC = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (p === '/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    send(res, 'hello', { source: SOURCE, spoilerSafe: SPOILER_SAFE, names: loadNames(), status: lastStatus });
    for (const ev of backlog) send(res, 'ev', ev);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  const f = STATIC[p];
  if (!f) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': `${f[1]}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  fs.createReadStream(path.join(dir, 'public', f[0])).pipe(res);
}).listen(PORT, HOST, () => console.log(`Blackwall Operator [${SOURCE}] -> http://${HOST}:${PORT}`));
setInterval(() => { for (const c of clients) c.write(': hb\n\n'); }, 20000);

if (SOURCE === 'ngsiem') ngsiem();
else if (SOURCE === 'tail') tail();
else { startMock(push); status(true, 'simulation'); }
