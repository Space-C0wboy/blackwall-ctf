// Mock source: fake netrunners emitting RAW Traefik access lines, so the demo exercises the
// same normalize path as a real log tail. Act 1 uses the already-solved surface; Acts 2 and 3
// only get generic noise so the demo never spoils an unsolved rung.

const R = (a) => a[(Math.random() * a.length) | 0];
const N = (lo, hi) => lo + ((Math.random() * (hi - lo + 1)) | 0);
const BROWSER = 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0';
const WORDS = ['admin', 'backup', 'api', 'login', 'config', 'uploads', 'static', 'debug', 'vault', 'old', 'test', 'dev', 'robots.txt', '.env', '.git/HEAD', 'console', 'status', 'private'];
const SVC = { 1: 'act1-bazaar', 2: 'act2-reboot', 3: 'act3-sealed' };

const PLAYERS = [
  ['0b7e3f2a-1c4d-4e5f-9a8b-7c6d5e4f3a2b', '198.51.100.7', 0.7],
  ['5d2c9e10-77aa-4b3c-8d1e-0f9a8b7c6d5e', '203.0.113.42', 0.2],
  ['a1b2c3d4-e5f6-4789-90ab-cdef01234567', '198.51.100.23', 0.5],
  ['9f8e7d6c-5b4a-4c3d-a2b1-0e9f8d7c6b5a', '203.0.113.9', 0.9],
  ['3c3c3c3c-aaaa-4bbb-8ccc-121212121212', '192.0.2.77', 0.3],
  ['7e57ab1e-0000-4000-8000-00c0ffee0205', '198.51.100.99', 0.5],
  ['deadbeef-205a-4c0d-8e11-b1ac4a11c7f0', '192.0.2.144', 0.1],
].map(([id, ip, loud]) => ({ id, ip, loud, act: R([1, 1, 1, 2, 2]), busy: 0 }));

// scenario -> list of [gapMs, {m, path, s, os, ua, act, platform}]
const SCENES = {
  browse: (p) => Array.from({ length: N(3, 6) }, () => [N(300, 1400), { path: R(['/', '/hud', '/market', '/comms', '/js/hud.js', '/css/style.css']), s: 200 }]),
  platform: () => [[400, { platform: 1, path: '/challenges', s: 200 }], [900, { platform: 1, m: 'POST', path: '/api/v1/challenges/attempt', s: 200 }]],
  dirbust: () => { const ua = R(['gobuster/3.6', 'Fuzz Faster U Fool v2.1.0-dev', 'feroxbuster/2.10.4']); return Array.from({ length: N(25, 60) }, () => [N(25, 70), { path: '/' + R(WORDS), s: R([404, 404, 404, 404, 403, 301, 200]), ua }]); },
  sqlmap: () => Array.from({ length: N(14, 28) }, (_, i) => [N(60, 160), { path: `/search?q=1%27+OR+${i}=${i}--+`, s: R([200, 200, 403, 500]), ua: 'sqlmap/1.8.2#stable (https://sqlmap.org)' }]),
  nuclei: () => Array.from({ length: N(15, 25) }, () => [N(40, 90), { path: R(['/.env', '/.git/config', '/actuator/health', '/server-status', '/backup.zip', '/admin/']), s: R([404, 404, 403]), ua: 'Mozilla/5.0 (Nuclei - Open-source project (github.com/projectdiscovery/nuclei))' }]),
  brute: () => Array.from({ length: N(12, 24) }, () => [N(90, 200), { m: 'POST', path: '/login', s: 401, ua: 'Mozilla/4.0 (Hydra)' }]).concat([[300, { m: 'POST', path: '/login', s: R([302, 401]) }]]),
  nosqli: (p) => p.act === 1 ? [[500, { path: '/api/runners?q=zzz', s: 200 }], [1200, { path: '/api/runners?q[$ne]=zzz', s: 200 }]] : SCENES.browse(p),
  idor: (p) => p.act === 1 ? [[300, { path: `/dead-drop-vaults/${N(1, 12)}`, s: 200 }], [700, { path: '/dead-drop-vaults/../../etc/passwd', s: 400 }]] : SCENES.browse(p),
  graphql: (p) => p.act === 2 ? [[400, { m: 'POST', path: '/graphql', s: 200 }], [900, { path: '/graphql?query={__schema{types{name}}}', s: 200 }]] : SCENES.browse(p),
  crash: (p) => p.act === 1 ? [[600, { path: '/sysop/probe?host=127.0.0.1;id', s: 500 }]] : [[600, { path: '/search?q=%7B%7B7*7%7D%7D', s: 500 }]],
  boxdown: () => [[200, { path: '/', s: 502, os: 0 }], [400, { path: '/', s: 502, os: 0 }], [900, { path: '/hud', s: 502, os: 0 }], [7000, { path: '/', s: 200 }]],
  agent: () => { const ua = R(['python-requests/2.32.3', 'curl/8.9.1', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)']); return Array.from({ length: 12 }, (_, i) => [N(2200, 5000), { path: R(['/api/runners?q=a', '/market', '/comms', '/api/runners?q[$ne]=' + i, '/hud']), s: R([200, 200, 404]), ua }]); },
  sealed: () => Array.from({ length: N(2, 5) }, () => [N(300, 900), { act: 3, path: R(['/', '/gate', '/handshake']), s: 403 }]),
};
const QUIET = ['browse', 'browse', 'platform', 'nosqli', 'idor', 'graphql', 'crash', 'sealed'];
const LOUD = ['agent', 'dirbust', 'sqlmap', 'nuclei', 'brute', 'dirbust', 'boxdown'];

// The club's own sites (BBS, website), in the shapes NG-SIEM hands over, so the simulation also shows those boxes
// and the out-of-scope calls. Strangers use documentation addresses; now and then a player wanders out of bounds.
const STRANGERS = Array.from({ length: 9 }, (_, i) => `192.0.2.${20 + i * 7}`);
function startScenery(scenery) {
  let gid = 0;
  setInterval(() => {
    const r = Math.random(), oob = r < 0.04, ip = oob ? R(PLAYERS).ip : R(STRANGERS), base = { '@id': `g${++gid}`, '@timestamp': String(Date.now()) };
    if (r > 0.6) return scenery('bbs', { ...base, 'source.ip': ip, component: 'term', 'event.action': R(['connection_accepted', 'connection_accepted', 'connection_accepted', 'session_failed', 'Ban']), 'service.name': R(['Telnet', 'Telnet', 'SSH', 'Finger']) });
    const atk = oob || r < 0.12;
    scenery('www', { ...base, 'http.request.method': 'GET', 'http.response.status_code': atk ? '404' : '200', 'url.domain': 'www.dc205.org', 'client.ip': ip,
      'url.path': atk ? R(['/.env', '/backup.zip', '/.git/config', '/admin']) : R(['/', '/about', '/events', '/feed', '/wp-content/logo.png']), 'user_agent.original': atk && !oob ? 'gobuster/3.6' : BROWSER });
  }, 1500);
}

// Lamp's container watchdog, as NG-SIEM rows after parser 1.4.0: a box hits a limit now and then, and sometimes
// wedges and gets auto-restarted a few seconds later (5 minutes on the real box).
function startWatchdog(box) {
  let wid = 0;
  const row = (p, svc, kind, extra) => box({ '@id': `wd${++wid}`, '@timestamp': String(Date.now()), 'event.action': kind, 'ctf.player': p.id, 'ctf.service': svc,
    'container.name': `bw-${p.id.slice(0, 13)}-${svc}-1`, 'ctf.container.pids_limit': '256', 'ctf.container.mem_limit': '536870912', ...extra });
  setInterval(() => {
    if (Math.random() > 0.35) return;
    const p = R(PLAYERS), svc = Math.random() < 0.15 ? 'hub' : `act${p.act}`, kind = R(['pids_limit_hit', 'mem_limit_hit', 'cpu_pegged', 'oom_kill']);
    row(p, svc, kind, kind === 'cpu_pegged' ? { 'ctf.container.pegged_sec': String(N(60, 90)) } : {});
    if (kind === 'cpu_pegged') setTimeout(() => row(p, svc, 'cpu_peg_cleared', { 'ctf.container.pegged_sec': String(N(70, 120)) }), N(8000, 20000));
    else if (Math.random() < 0.4) setTimeout(() => row(p, svc, 'auto_restart', { 'ctf.container.wedged_sec': String(N(30, 300)) }), N(4000, 9000));
  }, 10000);
}

export function startMock(push, solve, scenery, box) {
  if (scenery) startScenery(scenery);
  if (box) startWatchdog(box);
  const CHALS = ['Invite Gate', 'Roster Dump', 'Wire Fraud', 'Dead Drop', 'Cold Backup'], taken = new Set();
  let sid = 0;
  setInterval(() => {
    const now = Date.now();
    for (const p of PLAYERS) {
      if (now < p.busy || Math.random() > 0.07) continue;
      if (Math.random() < 0.03 && p.act < 2) p.act++;
      let t = 0;
      for (const [gap, o] of SCENES[Math.random() < p.loud * 0.5 ? R(LOUD) : R(QUIET)](p)) {
        t += gap;
        const svc = o.platform ? 'ctfd' : SVC[o.act || p.act];
        setTimeout(() => push({
          StartUTC: new Date().toISOString(), ClientHost: p.ip, RequestMethod: o.m || 'GET',
          RequestHost: o.platform ? 'ctf.dc205.org' : `${p.id}.ctf.dc205.org`, RequestPath: o.path,
          RequestProtocol: 'HTTP/1.1', DownstreamStatus: o.s, OriginStatus: o.os ?? o.s,
          RouterName: `${svc}@docker`, ServiceName: `${svc}@docker`, 'request_User-Agent': o.ua || BROWSER,
        }), t);
      }
      p.busy = now + t + N(1500, 6000);
      if (Math.random() < 0.06) { // a flag now and then, so first blood and the jingle can be demoed
        const challenge = R(CHALS), first = !taken.has(challenge);
        taken.add(challenge);
        setTimeout(() => solve({ id: `m${++sid}`, ts: Date.now(), player: p.id, user: 'mock', challenge, first }), t);
      }
    }
  }, 250);
}
