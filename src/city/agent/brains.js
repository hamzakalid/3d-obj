// Who thinks for the boss: a model of OpenRouter by way of the game's own server (server/brain.mjs, which keeps the key), or Claude where the game is a page of claude.ai, from where no other site can be reached.
// think(system, text, {signal}) gives the text of the answer, or throws an error whose `why` is one of the words below.
const wrong = (why, message = why) => Object.assign(new Error(message), {why}); // 'key', 'password', 'closed', 'credits', 'busy', 'spent', 'refused', 'line', 'off'

export class OpenRouter {
  kind = 'openrouter';
  constructor({model, locked, closed}, {fetch = globalThis.fetch.bind(globalThis), password = ''} = {}) { Object.assign(this, {model, locked, closed, fetch, password}); }
  /** null when this page does not come from a server that has a key, or that is not asked for one. */
  static async find(options = {}) {
    const get = options.fetch ?? globalThis.fetch.bind(globalThis);
    try { const answer = await get('./boss/about', {signal: AbortSignal.timeout(8000)}); if (!answer.ok || !/json/.test(answer.headers.get('content-type') ?? '')) return null; const about = await answer.json(); return about?.brain === 'openrouter' ? (about.ready ? new OpenRouter(about, options) : {kind: 'openrouter', missing: true}) : null; } catch { return null; }
  }
  async think(system, text, {signal} = {}) {
    let answer; try { answer = await this.fetch('./boss/think', {method: 'POST', headers: {'content-type': 'application/json', ...(this.password && {'x-boss-password': encodeURIComponent(this.password)})}, body: JSON.stringify({messages: [{role: 'system', content: system}, {role: 'user', content: text}]}), signal}); } catch (error) { throw wrong(signal?.aborted ? 'off' : 'line', error.message); }
    const own = await answer.json().catch(() => null); if (!answer.ok || typeof own?.text !== 'string') throw wrong(own?.why ?? 'line', own?.why);
    this.last = own.model ?? null;
    return own.text;
  }
}

export class Claude {
  kind = 'claude'; model = 'Claude';
  constructor(sample) { this.sample = sample; }
  static async find(claude = globalThis.claude) { try { const sample = await claude?.use?.('sample'); return sample ? new Claude(sample) : null; } catch { return null; } }
  async think(system, text, {signal} = {}) {
    try { return (await this.sample(`${system}\n\n---\n\n${text}`, {signal, cache: false})).text; }
    catch (error) { throw wrong({rate_limited: 'busy', refused: 'refused', cancelled: 'off', not_granted: 'key', sampling_disabled: 'key', not_declared: 'key'}[error?.code] ?? (String(error?.code).startsWith('capability') ? 'key' : 'line'), error?.message); }
  }
}
export const findBrain = async () => (globalThis.claude?.use ? Claude.find() : OpenRouter.find());
