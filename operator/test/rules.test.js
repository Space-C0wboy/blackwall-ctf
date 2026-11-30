import test from 'node:test';
import assert from 'node:assert/strict';
import { createRuleJoin } from '../lib/rules.js';

const T = 'ngsiem-rule-trigger-event', M = 'ngsiem-rule-match-event';
const trig = (id, name, sev = 30) => ({ 'Ngsiem.detection.id': id, 'Ngsiem.event.type': T, 'rule.name': name, 'event.severity': String(sev), 'url.domain': '-', ip: '-', ts: '1795992000000' });
const match = (id, domain, ip = '-') => ({ 'Ngsiem.detection.id': id, 'Ngsiem.event.type': M, 'rule.name': '-', 'event.severity': '-', 'url.domain': domain, ip, ts: '1' });

test('a hit is pinned on the player from the matched host, once', () => {
  const join = createRuleJoin();
  const rows = [match('d1', 'act2-p1aac77d95f31.ctf.dc205.org', '203.0.113.9'), trig('d1', 'Blackwall CTF - Act 2: transfer race')];
  assert.deepEqual(join(rows), [{ id: 'd1|p1aac77d95f31', ts: 1795992000000, rule: 'Act 2: transfer race', sev: 30, player: 'p1aac77d95f31', ip: '203.0.113.9' }]);
  assert.deepEqual(join(rows), []); // the next poll returns the same window
});

test('collected hosts pin every player; other rule families are ignored', () => {
  const join = createRuleJoin();
  const hits = join([
    trig('d1', 'Blackwall CTF - Abuse: instance sharing', 50), match('d1', 'act1-p1aac77d95f31.ctf.dc205.org\nhub-p1aac77d95f31.ctf.dc205.org\nact1-p67db491bfaeb.ctf.dc205.org', '203.0.113.9'),
    trig('d2', 'Homelab - Something unrelated', 70), match('d2', '-', '198.51.100.7'),
  ]);
  assert.deepEqual(hits.map((h) => [h.player, h.rule]), [['p1aac77d95f31', 'Abuse: instance sharing'], ['p67db491bfaeb', 'Abuse: instance sharing']]);
});

test('an ip-only match goes to the diver last seen on that ip, or stays ip-only', () => {
  const join = createRuleJoin({ whois: (ip) => (ip === '203.0.113.9' ? 'p1aac77d95f31' : null) });
  const hits = join([trig('d1', 'Blackwall CTF - Invite-gate brute force'), match('d1', '-', '203.0.113.9'), match('d1', '-', '198.51.100.7'), match('d1', '-', '-')]);
  assert.deepEqual(hits.map((h) => [h.player, h.ip]), [['p1aac77d95f31', '203.0.113.9'], [null, '198.51.100.7']]);
});

test("rules about the club's own sites come back with the box they belong to", () => {
  const join = createRuleJoin({ whois: (ip) => (ip === '203.0.113.9' ? 'p1aac77d95f31' : null) });
  const hits = join([
    trig('b1', 'DC205 BBS - Connection flood from one source', 70), match('b1', '-', '198.51.100.7'),
    trig('w1', 'DC205 WWW - Sensitive path sweep', 50), match('w1', 'www.dc205.org', '203.0.113.9'),
  ]);
  assert.deepEqual(hits.map((h) => [h.rule, h.box, h.player, h.ip]), [
    ['Connection flood from one source', 'svc:bbs', null, '198.51.100.7'],
    ['Sensitive path sweep', 'svc:www', 'p1aac77d95f31', '203.0.113.9'],
  ]);
});
