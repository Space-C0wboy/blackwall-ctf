// Turns a raw Traefik access line OR a parsed NG-SIEM event into one flat dashboard event.
// The derivations mirror custom-DC205-Traefik v1.3.0 so the UI looks the same whether the
// parser already added client.ip / ctf.* (NG-SIEM on 1.3.0) or not (1.2.0, or a raw log tail).

const TOOL = /(sqlmap|nuclei|ffuf|gobuster|feroxbuster|dirbuster|dirb|wfuzz|nikto|masscan|nmap|hydra|burp|zgrab|httpx|katana|wpscan|zaproxy|owasp[ _-]?zap)/i;
// Who is driving. A declared AI user agent is a fact; a headless browser or a bare HTTP library only says "automation".
const AI = /\b(claude|anthropic|chatgpt|gptbot|oai-searchbot|openai|perplexity|gemini|google-extended|mistralai|deepseek|grok|manus|devin|browser-use|langchain|llamaindex|crewai|autogpt|cursor|aider|copilot|pentestgpt|hexstrike|xbow)[\w-]*/i;
const HEADLESS = /headlesschrome|playwright|puppeteer|selenium|phantomjs/i;
const SCRIPT = /^(curl|wget|python|go-http-client|node|axios|undici|got|okhttp|java|libwww|aiohttp|httpie|ruby|reqwest|deno|bun)\b|powershell/i;
const UUID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\./i;
const PID = /(?:^|-)(p[0-9a-f]{8,})\./i; // live hosts look like "hub-p1aac77d95f31.ctf.dc205.org"
const ACT = /(?:^|[^a-z])act[-_]?([0-9]+)/i;
const DOWN = new Set([0, 502, 503, 504]);

// [tag, pattern, where]. Heuristics for a visual, not detections: the real ones live in NG-SIEM.
const SIGS = [
  ['nosqli', /\[\$[a-z]+\]|"\$(ne|gt|regex|where)"/i, 'q'],
  ['sqli', /'\s*(or|and)\b|union\s+select|sleep\(\d|information_schema|--\s/i, 'q'],
  ['traversal', /\.\.[\/\\]|etc\/passwd/i, 'pq'],
  ['cmdi', /[;|&`]\s*(cat|id|ls|whoami|uname|curl|wget|nc|bash|sh)\b|\$\(/i, 'q'],
  ['xss', /<script|onerror\s*=|javascript:/i, 'q'],
  ['ssti', /\{\{.+\}\}|\$\{.+\}/, 'q'],
  ['introspection', /__schema|__type/, 'q'],
  ['sensitive-path', /^\/(\.env|\.git|sysop|admin|backup|server-status|actuator)/i, 'p'],
];

export const playerOf = (host) => ((host.match(UUID) || host.match(PID) || [])[1] || '').toLowerCase() || null;

const first = (e, ...keys) => {
  for (const k of keys) if (e[k] !== undefined && e[k] !== null && e[k] !== '' && e[k] !== '-') return e[k];
};
const num = (v) => (v === undefined ? undefined : Number(v));
const decode = (s) => {
  const t = s.replace(/\+/g, ' ');
  try { return decodeURIComponent(t); } catch { return t; }
};

export function createPipeline({ actMap = '', spoilerSafe = false, scanRate = '20/5', agentSteps = 10, ignoreUa = '' } = {}) {
  const skip = ignoreUa ? new RegExp(ignoreUa, 'i') : null; // the CTF's own bots are scenery, not divers
  const steps = new Map();
  const [rateN, rateS] = scanRate.split('/').map(Number); // N 404s within S seconds = a fuzzer, whatever the UA says
  const misses = new Map();
  const acts = actMap.split(',').map((p) => p.split('=').map((s) => s.trim())).filter((p) => p[0] && p[1]);
  // A player's platform hits carry no player id: remember who has been seen on each ip, and with which user agents.
  // Players share ips (a venue NAT, a VPN exit), so an id-less request is only credited when one player fits:
  // the only one on that ip, or the only one there who has used this exact user agent. Otherwise nobody is blamed.
  // shortcut: two players on one ip with the same browser build stay unattributed; upgrade by having CTFd name
  // the logged-in user in a response header that Traefik logs.
  const ipPlayers = new Map(); // ip -> Map(player -> Set(ua))
  const learn = (ip, player, ua = '') => {
    if (ipPlayers.size > 5000) ipPlayers.clear(); // keys come off the wire: never grow without bound
    let m = ipPlayers.get(ip); if (!m) ipPlayers.set(ip, m = new Map());
    let uas = m.get(player); if (!uas) m.set(player, uas = new Set());
    if (ua && uas.size < 16) uas.add(ua.slice(0, 200)); // 200: what the journal keeps, so a restore matches
  };
  const whois = (ip, ua = '') => {
    ua = ua.slice(0, 200);
    const m = ipPlayers.get(ip);
    if (!m) return null;
    if (m.size === 1) return m.keys().next().value;
    const fits = ua ? [...m].filter(([, uas]) => uas.has(ua)) : [];
    return fits.length === 1 ? fits[0][0] : null;
  };
  const health = new Map();
  let seq = 0;

  function ingest(e) {
    const method = first(e, 'http.request.method', 'RequestMethod');
    const status = num(first(e, 'http.response.status_code', 'DownstreamStatus'));
    if (!method || !Number.isFinite(status)) return null; // Traefik error-log lines, junk

    const host = String(first(e, 'url.domain', 'RequestHost') || '');
    const original = String(first(e, 'url.original', 'RequestPath') || '/');
    const qAt = original.indexOf('?');
    const path = String(first(e, 'url.path') || (qAt < 0 ? original : original.slice(0, qAt)));
    let query = String(first(e, 'url.query') || (qAt < 0 ? '' : original.slice(qAt + 1)));
    const ua = String(first(e, 'user_agent.original', 'request_User-Agent') || '');
    if (skip && skip.test(ua)) return null;
    const router = String(first(e, 'traefik.router', 'RouterName') || '');
    const service = String(first(e, 'traefik.service', 'ServiceName') || '');
    const origin = num(first(e, 'traefik.origin.status', 'OriginStatus'));
    const peer = first(e, 'source.ip', 'ClientHost');
    const xff = first(e, 'traefik.xff', 'request_X-Forwarded-For');
    const ip = String(first(e, 'client.ip', 'request_CF-Connecting-IP', 'request_True-Client-IP')
      || (xff && String(xff).split(',')[0].trim()) || peer || '?');

    let tool = first(e, 'ctf.tool');
    if (!tool && !/python-httpx/i.test(ua)) tool = (ua.match(TOOL) || [])[1];
    tool = tool ? String(tool).toLowerCase().replace(/^(zaproxy|owasp.?zap)$/, 'zap') : null;

    let player = first(e, 'ctf.player') || (host.match(UUID) || host.match(PID) || [])[1] || null;
    if (player) { player = String(player).toLowerCase(); learn(ip, player, ua); }
    else player = whois(ip, ua);

    let act = first(e, 'ctf.act') || (router.match(ACT) || host.match(ACT) || path.match(ACT) || [])[1];
    if (!act) { const hay = `${router} ${service} ${host}`.toLowerCase(); act = (acts.find(([k]) => hay.includes(k.toLowerCase())) || [])[1]; }
    act = act ? String(Number(act) || act) : null;

    // Live services are named "bw-p<player>-<role>" (e.g. role "hub"): with no act, the role is the box.
    const role = (service.match(/^bw-p[0-9a-f]+-([a-z0-9-]{1,12})/i) || [])[1];
    const box = act ? `act${act}` : /^ctf\./i.test(host) ? 'platform' : role ? `svc:${role.toLowerCase()}` : 'wild';

    const dq = decode(query), dp = decode(path);
    const tags = SIGS.filter(([, re, w]) => (w.includes('p') && re.test(dp)) || (w.includes('q') && re.test(dq))).map(([t]) => t);

    // Box health: origin unreachable (0/502/503/504) is "down"; the flip up->down is what flashes.
    const hk = service || host;
    // No service = Traefik had no router for it (internet noise, origin 0): that is not a box going down.
    const isDown = !!service && (origin !== undefined ? DOWN.has(origin) : status >= 502 && status <= 504);
    const was = health.get(hk);
    let flip = null;
    if (isDown && was !== 'down') flip = 'down';
    else if (!isDown && was === 'down') flip = 'up';
    health.set(hk, isDown ? 'down' : 'up');

    // Rate-based scanner: tools with a browser or custom UA still give themselves away by 404 volume.
    // Uses event time, not wall time, because NG-SIEM delivers in batches.
    const ts = Number(e['@timestamp']) || Date.parse(first(e, 'event.start', 'StartUTC', 'time') || '') || Date.now();
    if (status === 404 && rateN > 0) {
      const who = player || ip;
      if (misses.size > 5000) misses.clear(); // keys come off the wire: never grow without bound
      const w = (misses.get(who) || []).filter((t) => ts - t < rateS * 1000 && t <= ts);
      w.push(ts);
      misses.set(who, w.slice(-rateN));
      if (!tool && w.length >= rateN) tool = 'fuzzer';
    }

    // Agentic loop: an LLM driving curl or a headless browser acts, thinks for a few seconds, acts again, for a long
    // unbroken run. A step is a request 2 to 60s after the previous one; faster is a burst inside one step.
    // shortcut: a person hand-typing curl at a steady pace, or a cron job, trips this too, so it is shown as "agent?".
    const client = tool ? 'scanner' : AI.test(ua) ? 'ai' : HEADLESS.test(ua) ? 'headless' : SCRIPT.test(ua) ? 'script' : ua ? 'browser' : null;
    let ai = client === 'ai' ? ua.match(AI)[0].toLowerCase().slice(0, 32) : null; // whole product token, e.g. "claude-user"
    if (agentSteps > 0 && (client === 'script' || client === 'headless')) {
      const who = player || ip;
      if (steps.size > 5000) steps.clear();
      const s = steps.get(who) || { t: 0, n: 0 }, gap = ts - s.t;
      if (gap > 60000 || gap < 0) s.n = 1; else if (gap >= 2000) s.n++;
      s.t = ts; steps.set(who, s);
      if (s.n >= agentSteps) ai = 'agent?';
    }

    let kind = 'ok';
    if (isDown) kind = 'down';
    else if (status >= 500) kind = 'pop';
    else if (tags.length) kind = 'exploit';
    else if (tool) kind = 'scan';
    else if (method === 'POST' && /log-?in|auth|session/i.test(path)) kind = 'auth';
    else if (status >= 400) kind = 'recon';

    if (spoilerSafe) { // projector mode: never show the room how a rung was solved
      if (query) query = '▒▒▒';
      tags.splice(0, tags.length, ...(tags.length ? ['exploit'] : []));
    }

    return {
      id: String(e['@id'] || `${ts}-${++seq}`), ts, ip, player, act, box, method, host,
      path: (spoilerSafe ? path.split('/').slice(0, 3).join('/') : path).slice(0, 160),
      query: query.slice(0, 200), status, origin: origin ?? null, tool, client, ai, ua: ua.slice(0, 200), tags, kind, flip,
      challenge: first(e, 'ctf.challenge') || null, service: service.replace(/@.*/, ''),
    };
  }
  ingest.learn = learn; // restoring from the journal
  ingest.whois = (ip) => whois(ip); // for rule hits and BBS lines, which only carry an ip
  return ingest;
}
