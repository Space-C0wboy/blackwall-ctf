import test from 'node:test';
import assert from 'node:assert/strict';
import { bbsEvent } from '../lib/bbs.js';

const e = (o) => ({ '@id': 'x1', '@timestamp': '1795999193015', 'source.ip': '193.56.117.53', component: 'term', ...o });

test('a telnet connection is a guest "ok" event on the BBS box', () => {
  const ev = bbsEvent(e({ 'event.action': 'connection_accepted', 'service.name': 'Telnet' }));
  assert.deepEqual([ev.id, ev.ts, ev.ip, ev.box, ev.method, ev.path, ev.status, ev.kind, ev.guest, ev.player],
    ['bbs-x1', 1795999193015, '193.56.117.53', 'svc:bbs', 'TELNET', 'connect', 200, 'ok', true, null]);
  assert.deepEqual(ev.tags, []);
});

test('a failed SSH session is an auth event; a fail2ban ban is tagged', () => {
  assert.deepEqual(['kind', 'status', 'method'].map((k) => bbsEvent(e({ 'event.action': 'session_failed', 'service.name': 'SSH' }))[k]), ['auth', 401, 'SSH']);
  const ban = bbsEvent(e({ 'event.action': 'Ban', jail: 'dc205-sbbs', component: undefined }));
  assert.deepEqual([ban.method, ban.kind, ban.status, ban.tags], ['F2B', 'recon', 403, ['banned']]);
});

test('a known CTF player keeps their identity on the BBS', () => {
  assert.equal(bbsEvent(e({ 'event.action': 'connection_accepted', 'service.name': 'Finger' }), () => 'p1aac77d95f31').player, 'p1aac77d95f31');
});

test('duplicates and lines with no real peer are dropped', () => {
  for (const a of ['info', 'node_attach', 'session_end', 'Found', 'Unban']) assert.equal(bbsEvent(e({ 'event.action': a })), null, a);
  assert.equal(bbsEvent(e({ 'event.action': 'connection_accepted', component: 'web', 'source.ip': '172.18.0.1' })), null); // Docker gateway, not the visitor
  assert.equal(bbsEvent(e({ 'event.action': 'connection_accepted', 'source.ip': undefined })), null);
});

test('only a fail2ban ban counts as an attack on the BBS', () => {
  assert.equal(bbsEvent(e({ 'event.action': 'Ban', jail: 'dc205-sbbs' })).attack, 'fail2ban-ban');
  assert.equal(bbsEvent(e({ 'event.action': 'session_failed', 'service.name': 'SSH' })).attack, null);
});
