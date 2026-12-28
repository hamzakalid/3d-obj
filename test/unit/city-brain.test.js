import assert from 'node:assert/strict';
import {createServer, request as ask} from 'node:http';
import test from 'node:test';
import {Brain} from '../../server/brain.mjs';
import {serve} from '../../server/city.mjs';
import {Claude, OpenRouter} from '../../src/city/agent/brains.js';

const KEY = 'sk-or-test-secret', messages = [{role: 'system', content: 'You are Saqr'}, {role: 'user', content: 'What now?'}];
/** A stand-in for OpenRouter that notes what it is asked. */
async function upstream(answer) {
  const seen = [], http = createServer((request, response) => {
    let body = ''; request.on('data', d => { body += d; });
    request.on('end', () => { const own = {headers: request.headers, body: JSON.parse(body)}; seen.push(own); const [status, out] = answer(own, seen.length); response.writeHead(status, {'content-type': 'application/json'}).end(JSON.stringify(out)); });
  });
  await new Promise(done => http.listen(0, '127.0.0.1', done));
  return {seen, url: `http://127.0.0.1:${http.address().port}/api/v1/chat/completions`, close: () => { http.closeAllConnections(); return new Promise(done => http.close(done)); }};
}
const good = text => [200, {model: 'some/model', choices: [{finish_reason: 'stop', message: {role: 'assistant', content: text}}]}];
const call = (port, path, {method = 'POST', headers = {}, body = {messages}} = {}) => new Promise((done, failed) => {
  const r = ask({port, path, method, host: '127.0.0.1', headers: {host: `localhost:${port}`, ...(method === 'POST' && {'content-type': 'application/json'}), ...headers}}, answer => {
    let text = ''; answer.on('data', d => { text += d; });
    answer.on('end', () => { let json = null; try { json = JSON.parse(text); } catch { /* a page */ } done({status: answer.statusCode, text, json}); });
  });
  r.on('error', failed); r.end(method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined);
});
async function town(options, answer, fn) {
  const up = await upstream(answer), brain = new Brain({key: KEY, url: up.url, model: 'some/model', ...options}), city = await serve({port: 0, host: '127.0.0.1', brain}), loud = console.error; console.error = () => {};
  try { await fn(city.port, up, brain); } finally { console.error = loud; await city.close(); await up.close(); }
}

test('a thought goes to OpenRouter with the key of the server, and only the words come back', () => town({}, () => good('{"thought": "mine"}'), async (port, up) => {
  const {status, json, text} = await call(port, '/boss/think', {body: {messages: [...messages, {role: 'tool', content: 'x'}, {role: 'user', content: 5}], model: 'dear/model', key: 'x'}});
  assert.equal(status, 200); assert.deepEqual(json, {text: '{"thought": "mine"}', model: 'some/model'}); assert.ok(!text.includes(KEY));
  const [{headers, body}] = up.seen; assert.equal(headers.authorization, `Bearer ${KEY}`); assert.deepEqual(body.messages, messages);
  assert.equal(body.model, 'some/model', 'the page does not choose the model'); assert.ok(body.max_completion_tokens <= 2500 && body.stream === false);
  assert.ok(!headers.referer && !headers['http-referer'] && !headers['x-title'], 'nothing about who asks');
}));

test('the page learns whether there is a mind, and never the key', () => town({password: 'open sesame'}, () => good('x'), async port => {
  const here = await call(port, '/boss/about', {method: 'GET'}), far = await call(port, '/boss/about', {method: 'GET', headers: {host: 'city.example', 'x-forwarded-for': '10.0.0.1'}});
  assert.deepEqual(here.json, {brain: 'openrouter', ready: true, model: 'some/model', locked: false, closed: false}); assert.equal(far.json.locked, true);
  assert.ok(![here, far].some(a => a.text.includes(KEY) || a.text.includes('sesame')));
}));

test('from elsewhere it needs the password; without one it is for this computer only', async () => {
  await town({password: 'كلمة سر'}, () => good('{}'), async (port, up) => {
    const headers = {host: 'city.example'}, right = {...headers, 'x-boss-password': encodeURIComponent('كلمة سر')};
    assert.deepEqual([(await call(port, '/boss/think', {headers})).json.why, (await call(port, '/boss/think', {headers: {...headers, 'x-boss-password': 'no'}})).json.why], ['password', 'password']);
    assert.equal((await call(port, '/boss/think', {headers: right})).status, 200);
    assert.equal((await call(port, '/boss/think', {headers: {'x-forwarded-for': '1.2.3.4'}})).status, 401, 'a proxy on this computer is not this computer');
    for (let i = 0; i < 12; i++) await call(port, '/boss/think', {headers: {...headers, 'x-boss-password': `${i}`}});
    assert.equal((await call(port, '/boss/think', {headers: right})).status, 429, 'no guessing');
    assert.equal(up.seen.length, 1);
  });
  await town({}, () => good('{}'), async (port, up) => { assert.equal((await call(port, '/boss/think', {headers: {host: 'city.example'}})).json.why, 'closed'); assert.equal(up.seen.length, 0); });
});

test('pages of other sites cannot spend the money', () => town({}, () => good('{}'), async (port, up) => {
  assert.equal((await call(port, '/boss/think', {headers: {origin: 'https://evil.example'}})).status, 403);
  assert.equal((await call(port, '/boss/think', {headers: {'content-type': 'text/plain'}})).status, 405);
  assert.equal((await call(port, '/boss/think', {headers: {host: 'evil.example', origin: 'http://evil.example'}})).status, 403, 'a name that leads here');
  assert.equal((await call(port, '/boss/think', {body: '{'})).status, 400); assert.equal((await call(port, '/boss/think', {body: {messages: []}})).status, 400);
  assert.equal((await call(port, '/boss/think', {body: {messages: [{role: 'user', content: 'x'.repeat(130e3)}]}})).status, 413);
  assert.equal((await call(port, '/boss/other', {method: 'GET'})).status, 404);
  assert.equal(up.seen.length, 0);
  assert.equal((await call(port, '/boss/think', {headers: {origin: `http://localhost:${port}`}})).status, 200);
}));

test('what is wrong is told in one word', async () => {
  for (const [status, why] of [[401, 'key'], [402, 'credits'], [429, 'busy'], [500, 'refused']]) await town({}, () => [status, {error: {code: status, message: `secret ${KEY}`}}], async port => { const {json, text} = await call(port, '/boss/think'); assert.equal(json.why, why); assert.ok(!text.includes(KEY)); });
  await town({}, () => [200, {error: {code: 402, message: 'no credits'}}], async port => assert.equal((await call(port, '/boss/think')).json.why, 'credits', 'an error inside a good answer'));
  await town({key: ''}, () => good('{}'), async (port, up) => { assert.equal((await call(port, '/boss/think')).json.why, 'key'); assert.equal((await call(port, '/boss/about', {method: 'GET'})).json.ready, false); assert.equal(up.seen.length, 0); });
  await town({url: 'http://127.0.0.1:9/'}, () => good('{}'), async port => assert.equal((await call(port, '/boss/think')).json.why, 'line'));
});

test('a model that knows no JSON mode is asked again without it, and there is an end every hour', () => town({hourly: 2}, ({body}) => (body.response_format ? [400, {error: {code: 400, message: 'response_format is not supported'}}] : good('{"a": 1}')), async (port, up) => {
  assert.equal((await call(port, '/boss/think')).json.text, '{"a": 1}'); assert.equal(up.seen.length, 2);
  await call(port, '/boss/think'); assert.equal((await call(port, '/boss/think')).json.why, 'spent'); assert.equal(up.seen.length, 4);
}));

test('the page finds its mind and says in one word what is wrong', () => town({}, (_, n) => (n === 1 ? good('hello') : [402, {error: {code: 402}}]), async port => {
  const fetch = (path, options = {}) => globalThis.fetch(new URL(path, `http://localhost:${port}/`), options), brain = await OpenRouter.find({fetch});
  assert.equal(brain.model, 'some/model'); assert.equal(await brain.think('a', 'b'), 'hello'); assert.equal(brain.last, 'some/model');
  await assert.rejects(brain.think('a', 'b'), {why: 'credits'});
  assert.equal(await OpenRouter.find({fetch: async () => new Response('<html>', {headers: {'content-type': 'text/html'}})}), null);
  assert.equal(await Claude.find({use: async () => null}), null);
  const claude = await Claude.find({use: async () => async (text, options) => { if (text.includes('no')) throw Object.assign(new Error('slow'), {code: 'rate_limited'}); assert.equal(options.cache, false); return {text: 'yes'}; }});
  assert.equal(await claude.think('a', 'b'), 'yes'); await assert.rejects(claude.think('no', 'b'), {why: 'busy'});
}));
