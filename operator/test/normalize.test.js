import test from 'node:test';
import assert from 'node:assert/strict';
import { createPipeline } from '../lib/normalize.js';

const raw = (o) => ({ StartUTC: '2026-11-28T18:01:02.123Z', ClientHost: '203.0.113.9', RequestMethod: 'GET', RequestHost: 'ctf.dc205.org', RequestPath: '/', DownstreamStatus: 200, ...o });

test('parser test case 1: raw line gets XFF client ip, tool, player, act', () => {
  const ev = createPipeline()(raw({
    RequestHost: '0b7e3f2a-1c4d-4e5f-9a8b-7c6d5e4f3a2b.ctf.dc205.org', RequestPath: '/act2/search?q=1%27+OR+1=1',
    DownstreamStatus: 500, OriginStatus: 500, ServiceName: 'bazaar@docker',
    'request_User-Agent': 'sqlmap/1.8.2#stable', 'request_X-Forwarded-For': '198.51.100.7, 10.0.0.2',
  }));
  assert.equal(ev.ip, '198.51.100.7');
  assert.equal(ev.tool, 'sqlmap');
  assert.equal(ev.player, '0b7e3f2a-1c4d-4e5f-9a8b-7c6d5e4f3a2b');
  assert.equal(ev.act, '2');
  assert.equal(ev.box, 'act2');
  assert.equal(ev.path, '/act2/search');
  assert.equal(ev.kind, 'pop');
  assert.deepEqual(ev.tags, ['sqli']);
});

test('parsed NG-SIEM fields win over derivation', () => {
  const ev = createPipeline()({
    '@id': 'abc', '@timestamp': '1795975262123', 'http.request.method': 'POST', 'http.response.status_code': '401',
    'url.domain': 'ctf.dc205.org', 'url.path': '/login', 'client.ip': '192.0.2.44', 'source.ip': '10.0.0.1',
    'ctf.tool': 'hydra', 'ctf.player': 'P1', 'ctf.act': '1', 'user_agent.original': 'Mozilla/5.0',
  });
  assert.deepEqual([ev.id, ev.ts, ev.ip, ev.tool, ev.player, ev.box, ev.kind], ['abc', 1795975262123, '192.0.2.44', 'hydra', 'p1', 'act1', 'scan']);
});

test('python-httpx is a library, not a scanner; error-log lines are dropped', () => {
  const p = createPipeline();
  assert.equal(p(raw({ 'request_User-Agent': 'python-httpx/0.27' })).tool, null);
  assert.equal(p({ level: 'error', msg: 'TLS handshake error', time: '2026-11-28T18:01:04Z' }), null);
  assert.equal(createPipeline({ ignoreUa: 'OperatorDaemon|review-bot' })(raw({ 'request_User-Agent': 'OperatorDaemon/1.0 (HeadlessChrome)' })), null);
});

test('origin flip: up -> down -> up flags exactly the two transitions', () => {
  const p = createPipeline();
  const s = (DownstreamStatus, OriginStatus) => p(raw({ ServiceName: 'act1@docker', DownstreamStatus, OriginStatus }));
  assert.equal(s(200, 200).flip, null);
  const d = s(502, 0);
  assert.deepEqual([d.kind, d.flip], ['down', 'down']);
  assert.equal(s(502, 0).flip, null);
  assert.equal(s(200, 200).flip, 'up');
});

test('hub hits with no player id stick to the player last seen on that ip', () => {
  const p = createPipeline({ actMap: 'hub=1' });
  const a = p(raw({ RequestHost: 'hub-p1aac77d95f31.ctf.dc205.org' }));
  assert.deepEqual([a.player, a.box], ['p1aac77d95f31', 'act1']);
  assert.equal(p(raw({})).player, 'p1aac77d95f31');
});

test('spoiler-safe mode masks the query and the technique', () => {
  const ev = createPipeline({ spoilerSafe: true })(raw({ RequestPath: '/api/runners/deep/er?q[$ne]=zzz' }));
  assert.deepEqual([ev.path, ev.query, ev.tags, ev.kind], ['/api/runners', '▒▒▒', ['exploit'], 'exploit']);
});

test('live shape: bw-p<id>-hub service becomes its own box; unrouted noise is never "down"', () => {
  const p = createPipeline();
  const a = p(raw({ RequestHost: 'hub-p1aac77d95f31.ctf.dc205.org', ServiceName: 'bw-p1aac77d95f31-hub@docker' }));
  assert.deepEqual([a.player, a.box], ['p1aac77d95f31', 'svc:hub']);
  const n = p(raw({ RequestHost: 'speed.cloudflare.com', DownstreamStatus: 404, OriginStatus: 0 }));
  assert.deepEqual([n.kind, n.flip, n.box], ['recon', null, 'wild']);
});

test('rate-based scanner: 20 404s inside 5s is a fuzzer even with a browser UA; slow 404s are not', () => {
  const hit = (p, i, gapMs) => p(raw({ RequestPath: `/guess${i}.zip`, DownstreamStatus: 404, StartUTC: new Date(1795975262000 + i * gapMs).toISOString(), 'request_User-Agent': 'Mozilla/5.0' }));
  const fast = createPipeline(), slow = createPipeline();
  const f = Array.from({ length: 20 }, (_, i) => hit(fast, i, 100));
  assert.deepEqual([f[18].tool, f[18].kind, f[19].tool, f[19].kind], [null, 'recon', 'fuzzer', 'scan']);
  assert.equal(Array.from({ length: 40 }, (_, i) => hit(slow, i, 1000)).some((e) => e.tool), false);
});

test('AI drivers: declared user agent is named; a script on an act/think cadence is "agent?"; bursts and browsers are not', () => {
  const p = createPipeline();
  const d = p(raw({ 'request_User-Agent': 'Mozilla/5.0 (compatible; Claude-User/1.0; +Claude-User@anthropic.com)' }));
  assert.deepEqual([d.client, d.ai], ['ai', 'claude-user']);
  const run = (ua, gapMs, n) => { const q = createPipeline(); return Array.from({ length: n }, (_, i) => q(raw({ StartUTC: new Date(1795975262000 + i * gapMs).toISOString(), 'request_User-Agent': ua }))); };
  const loop = run('python-requests/2.32', 4000, 10);
  assert.deepEqual([loop[8].ai, loop[9].ai, loop[9].client], [null, 'agent?', 'script']);
  assert.equal(run('curl/8.9', 200, 60).some((e) => e.ai), false);
  assert.equal(run('Mozilla/5.0 Chrome/130', 4000, 30).some((e) => e.ai), false);
  assert.equal(run('curl/8.9', 120000, 30).some((e) => e.ai), false);
});

// Shared IPs (venue NAT, a VPN exit): id-less traffic is only credited when it is clear whose it is.
const A = 'p1aac77d95f31', B = 'p67db491bfaeb', FF = 'Mozilla/5.0 Firefox/128.0', CH = 'Mozilla/5.0 Chrome/131.0';
const own = (pid, ua) => raw({ RequestHost: `hub-${pid}.ctf.dc205.org`, ServiceName: `bw-${pid}-hub@docker`, 'request_User-Agent': ua });
const platform = (ua) => raw({ RequestHost: 'ctf.dc205.org', RequestPath: '/challenges', 'request_User-Agent': ua });

test('one player on an ip: their platform hits and ip-only lookups are theirs', () => {
  const p = createPipeline();
  p(own(A, FF));
  assert.equal(p(platform(CH)).player, A); // any browser: nobody else is on this ip
  assert.equal(p.whois('203.0.113.9'), A);
});

test('two players on an ip: the browser breaks the tie, otherwise nobody is blamed', () => {
  const p = createPipeline();
  p(own(A, FF)); p(own(B, CH));
  assert.equal(p(platform(FF)).player, A);
  assert.equal(p(platform(CH)).player, B);
  assert.equal(p(platform('curl/8.5.0')).player, null); // a browser neither of them has used
  assert.equal(p.whois('203.0.113.9'), null); // rule hits and BBS lines carry no browser
});

test('two players on an ip with the same browser: nobody is blamed', () => {
  const p = createPipeline();
  p(own(A, FF)); p(own(B, FF));
  assert.equal(p(platform(FF)).player, null);
  assert.equal(p(own(A, FF)).player, A); // their own instance is still theirs
});

test('restoring from the journal rebuilds the same picture', () => {
  const p = createPipeline();
  p.learn('203.0.113.9', A, FF); p.learn('203.0.113.9', B, CH);
  assert.equal(p(platform(CH)).player, B);
  assert.equal(p.whois('203.0.113.9'), null);
});
