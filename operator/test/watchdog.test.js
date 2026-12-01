import test from 'node:test';
import assert from 'node:assert/strict';
import { watchdogEvent } from '../lib/watchdog.js';

// rows as NG-SIEM returns them after parser 1.4.0 (strings, like every search result)
const row = (o) => ({ '@id': 'w1', '@timestamp': '1796158416657', 'container.name': 'bw-p66143403cf3f-act2-1', 'ctf.player': 'p66143403cf3f', 'ctf.service': 'act2', ...o });

test('a limit hit lands on its act box and keeps the limits as numbers', () => {
  const d = watchdogEvent(row({ 'event.action': 'mem_limit_hit', 'ctf.container.mem_limit': '1073741824', 'ctf.container.pids_limit': '512' }));
  assert.deepEqual(d, { id: 'w1', ts: 1796158416657, kind: 'mem_limit_hit', box: 'act2', player: 'p66143403cf3f', container: 'bw-p66143403cf3f-act2-1', pids: 512, mem: 1073741824 });
});

test('a hub restart lands on the hub box with its wedge time', () => {
  const d = watchdogEvent(row({ 'event.action': 'auto_restart', 'ctf.service': 'hub', 'ctf.container.wedged_sec': '31' }));
  assert.equal(d.box, 'svc:hub');
  assert.equal(d.wedged, 31);
});

test('a death keeps the exit code; unknown kinds are dropped', () => {
  assert.equal(watchdogEvent(row({ 'event.action': 'container_died', 'process.exit_code': '137' })).exit, 137);
  assert.equal(watchdogEvent(row({ 'event.action': 'something_new' })), null);
});
