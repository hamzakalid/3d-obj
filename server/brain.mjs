// The mind of the boss (src/city/agent/) on OpenRouter. The page asks this server, and only the server knows the key: it stands in the environment or in a file .env and is never sent to a page.
//   OPENROUTER_API_KEY=...            from https://openrouter.ai/settings/keys
//   OPENROUTER_MODEL=openrouter/auto  any model of OpenRouter by its id
//   BOSS_PASSWORD=...                 needed as soon as somebody shall use it from another computer: without it only this computer may, because every thought costs money
//   BOSS_THOUGHTS_PER_HOUR=120        no more than so many, whoever asks
import {createHash, timingSafeEqual} from 'node:crypto';

const ABOUT = '/boss/about', THINK = '/boss/think', URL_ = 'https://openrouter.ai/api/v1/chat/completions';
const BODY = 120e3, MESSAGES = 12, WAIT = 75000, AT_ONCE = 2, WORDS = 2500, HOUR = 3600e3;
const HERE = /^(?:127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/, LOCAL = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const same = (a, b) => { const [x, y] = [a, b].map(v => createHash('sha256').update(String(v)).digest()); return timingSafeEqual(x, y); };
class Refusal extends Error { constructor(status, why) { super(why); Object.assign(this, {status, why}); } }

/** What to do with what OpenRouter says is wrong. */
const WHY = status => (status === 401 || status === 403 ? 'key' : status === 402 ? 'credits' : status === 429 || status === 503 || status === 502 || status === 529 ? 'busy' : status === 408 || status === 504 ? 'line' : 'refused');

export class Brain {
  constructor({key = '', model = 'openrouter/auto', password = '', hourly = 120, url = URL_, fetch = globalThis.fetch, now = Date.now} = {}) { Object.assign(this, {key: key.trim(), model: model.trim() || 'openrouter/auto', password, hourly, url, fetch, now, asked: [], busy: 0, wrong: []}); }
  /** Reads .env beside the package, if there is one, and then the environment. */
  static fromEnv(env = process.env) {
    try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* there is none */ }
    const hourly = Number(env.BOSS_THOUGHTS_PER_HOUR); return new Brain({key: env.OPENROUTER_API_KEY, model: env.OPENROUTER_MODEL, password: env.BOSS_PASSWORD, hourly: hourly > 0 ? hourly : 120});
  }

  /** Answers a request that is meant for the mind; false: it was for something else. */
  async handle(request, response) {
    const path = (request.url ?? '').split('?')[0]; if (path !== ABOUT && path !== THINK) return false;
    const say = (status, body) => { if (!response.headersSent && !response.destroyed) response.writeHead(status, {'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'}).end(JSON.stringify(body)); };
    try {
      if (path === ABOUT) { if (request.method !== 'GET') throw new Refusal(405, 'refused'); const home = this.athome(request); say(200, {brain: 'openrouter', ready: Boolean(this.key), model: this.model, locked: !home, closed: !home && !this.password}); return true; }
      if (request.method !== 'POST' || !/^application\/json\b/i.test(request.headers['content-type'] ?? '')) throw new Refusal(405, 'refused'); // no form of another site can send this
      this.admit(request);
      say(200, await this.think(await read(request), response));
    } catch (error) {
      if (!(error instanceof Refusal)) console.error('boss:', error?.message ?? error);
      say(error instanceof Refusal ? error.status : 500, {why: error instanceof Refusal ? error.why : 'line'});
      if (!request.complete) request.resume();
    }
    return true;
  }
  /** Whether somebody sits at this very computer: not by way of a proxy, and not a page of another site that has found the way here. */
  athome({socket, headers}) { return HERE.test(socket?.remoteAddress ?? '') && LOCAL.test(headers.host ?? '') && !headers['x-forwarded-for'] && !headers.forwarded && !headers['x-real-ip']; }
  admit(request) {
    const {headers} = request, {origin} = headers; if (origin && URL.parse(origin)?.host !== headers.host) throw new Refusal(403, 'refused');
    if (this.athome(request)) return;
    if (!this.password) throw new Refusal(403, 'closed');
    const now = this.now(); this.wrong = this.wrong.filter(t => now - t < 60e3); if (this.wrong.length > 10) throw new Refusal(429, 'busy'); // no guessing
    let given = ''; try { given = decodeURIComponent(headers['x-boss-password'] ?? ''); } catch { /* no password */ }
    if (!same(given, this.password)) { this.wrong.push(now); throw new Refusal(401, 'password'); }
  }

  async think(body, response) {
    const messages = Array.isArray(body?.messages) ? body.messages.slice(0, MESSAGES).filter(m => m && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string').map(({role, content}) => ({role, content})) : [];
    if (!messages.some(m => m.role === 'user')) throw new Refusal(400, 'refused');
    if (!this.key) throw new Refusal(503, 'key');
    const now = this.now(); this.asked = this.asked.filter(t => now - t < HOUR); if (this.asked.length >= this.hourly) throw new Refusal(429, 'spent');
    if (this.busy >= AT_ONCE) throw new Refusal(429, 'busy');
    this.busy++; this.asked.push(now); const stop = new AbortController(), late = setTimeout(() => stop.abort(), WAIT); response?.once?.('close', () => stop.abort());
    try {
      let answer = await this.ask({messages, response_format: {type: 'json_object'}, reasoning: {effort: 'low', exclude: true}}, stop.signal);
      if (answer.status === 400 || answer.status === 404) answer = await this.ask({messages}, stop.signal); // a model that knows neither of the two
      if (answer.status) { console.error('boss: OpenRouter says', answer.status, answer.message); throw new Refusal(502, WHY(answer.status)); }
      return answer;
    } catch (error) { if (error instanceof Refusal) throw error; if (!stop.signal.aborted) console.error('boss: OpenRouter cannot be reached:', error?.cause?.message ?? error?.message); throw new Refusal(504, 'line'); } finally { clearTimeout(late); this.busy--; }
  }
  /** One question to OpenRouter: {text, model, cost}, or {status, message} of what is wrong. */
  async ask(body, signal) {
    const answer = await this.fetch(this.url, {method: 'POST', headers: {authorization: `Bearer ${this.key}`, 'content-type': 'application/json'}, body: JSON.stringify({model: this.model, max_completion_tokens: WORDS, stream: false, ...body}), signal});
    const own = await answer.json().catch(() => null), wrong = own?.error ?? own?.choices?.[0]?.error; if (!answer.ok || wrong) return {status: Number(wrong?.code) || (answer.ok ? 502 : answer.status), message: String(wrong?.message ?? '').slice(0, 300)};
    const text = own?.choices?.[0]?.message?.content; if (typeof text !== 'string' || !text.trim()) return {status: 422, message: `an empty answer (${own?.choices?.[0]?.finish_reason ?? 'no reason'})`};
    return {text: text.slice(0, 20000), model: typeof own.model === 'string' ? own.model.slice(0, 80) : this.model};
  }
}

const read = request => new Promise((done, failed) => {
  const parts = []; let size = 0;
  request.on('data', part => { size += part.length; if (size > BODY) { failed(new Refusal(413, 'refused')); request.removeAllListeners('data'); request.resume(); } else parts.push(part); });
  request.on('end', () => { try { done(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch { failed(new Refusal(400, 'refused')); } }); request.on('error', () => failed(new Refusal(400, 'refused')));
});
