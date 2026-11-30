import test from 'node:test';
import assert from 'node:assert/strict';
import { createPipeline } from '../lib/normalize.js';
import { wwwEvent } from '../lib/www.js';

// Field names as CrowdStrike's cloudflare-waf parser (2.0.1) emits them for a Logpush http_requests record.
const cf = (o) => ({ '@id': 'r1', '@timestamp': '1796002497767', 'http.request.method': 'GET', 'http.response.status_code': '200',
  'url.domain': 'www.dc205.org', 'url.path': '/', 'url.original': 'www.dc205.org/', 'client.ip': '203.0.113.9', 'user_agent.original': 'curl/8.23.0', ...o });
const run = (o) => wwwEvent(createPipeline()(cf(o)));

test('a Cloudflare request is a guest on the WWW box', () => {
  const ev = run();
  assert.deepEqual([ev.id, ev.ts, ev.ip, ev.box, ev.guest, ev.method, ev.host, ev.path, ev.status, ev.kind],
    ['cf-r1', 1796002497767, '203.0.113.9', 'svc:www', true, 'GET', 'www.dc205.org', '/', 200, 'ok']);
});

test('the BBS web front joins the BBS box', () => {
  assert.equal(run({ 'url.domain': 'bbs.dc205.org' }).box, 'svc:bbs');
});

test('attacks and errors on out-of-scope sites never count as CTF exploits or pops', () => {
  const sqli = run({ 'url.path': '/search', 'url.query': "q=1' OR 1=1" });
  assert.deepEqual([sqli.kind, sqli.tags], ['scan', ['sqli']]);
  assert.equal(run({ 'http.response.status_code': '502' }).kind, 'recon');
  assert.equal(run({ 'url.path': '/act2/x' }).act, null);
});

test('non-request lines are dropped', () => {
  assert.equal(wwwEvent(createPipeline()({ '@id': 't', 'Vendor.content': 'tests' })), null);
});

test('what made a request look like an attack rides along as "attack"', () => {
  assert.equal(run().attack, null);
  assert.equal(run({ 'url.path': '/.env' }).attack, 'sensitive-path');
  assert.equal(run({ 'user_agent.original': 'gobuster/3.6' }).attack, 'gobuster');
  const blocked = (action) => wwwEvent(createPipeline()(cf()), { 'Vendor.SecurityAction': action }).attack;
  assert.equal(blocked('block'), 'waf-block');
  assert.equal(blocked('linkMazeInjected'), null); // AI Labyrinth decorates pages for crawlers; it is not an attack
});
