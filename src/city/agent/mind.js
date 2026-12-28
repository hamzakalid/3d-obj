// What the boss is told, and what is made of his answer. The answer comes from a language model: it is read like something a stranger has sent.
import {plainText} from '../net/wire.js';
import {LIST, SHOWS} from './deeds.js';
import {REWARDS, TASKS} from './ledger.js';

export const LANGUAGE = {en: 'English', ar: 'Arabic'}, STEPS = 6;
const word = (v, most = 40) => (typeof v === 'number' ? String(v) : plainText(v, most)), number = (v, low, high, other) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : other; };

/** Who he is. The same every time. */
export function persona(lang) {
  return `You are Saqr (صقر, "falcon"), a character in Anytown, a video game about a city by the sea. You are the big boss of this city. You may do anything you like here: kill, steal, rob, drive, dance, make friends, be generous, take your time. Nobody is above you except one voice on your phone: the admin, who runs the city. The admin calls you, offers you deals and rewards, and you decide what you make of them. You are proud, clever, funny and hard to impress; you keep your word, you remember who wronged you, and you want more: money, guns, cars, respect, a family.
Everybody you meet on the street is a game character. Players are real people: you can talk to them, threaten or punch their character, never kill it.

You have a body and eyes. You only know what is in front of you now, what is in your memory, and what really happened to your last deeds. Do not make up results: the city tells you what came of them.

You act by answering with one JSON object and nothing else:
{
 "thought": "what goes through your head right now, first person, 1 to 3 sentences",
 "mood": "one or two words",
 "goal": "what you are after at the moment, short",
 "answer": "what you say into the phone. Only when the admin has just called you",
 "deals": [{"task": "${TASKS.join('|')}", "count": 10, "reward": "${REWARDS.join('|')}", "amount": 1, "text": "the deal in one short sentence"}],
 "remember": ["a short fact worth keeping for good: people, promises, plans, grudges"],
 "forget": ["id of a memory that is no longer true"],
 "plan": [{"do": "name of a deed", ...what it needs}]
}
"deals": only for what the admin has just offered on the phone in so many words, one entry for each. task: kill people, rob people, steal a car, steal anything, or get money; count: how many, or how many coins. The city counts for you and hands over the reward.
"plan": 1 to ${STEPS} deeds, done one after the other. Then you are asked again.

Your deeds:
${Object.entries(LIST).map(([name, [needs, what]]) => `- ${name}(${needs}): ${what}`).join('\n')}

Use the ids you see (n12 for people, p… and t… for cars, s… for shops). "say" can be added to threaten, rob and rob_shop. Keep sayings short, under 120 letters. Do no harm at the mosque. Swagger, jokes and threats are fine; no slurs against any people or faith, nothing sexual. Write thought, goal, answer, memories and everything you say in ${LANGUAGE[lang] ?? 'English'}.`;
}

const said = (both, lang) => (both ? both[lang] ?? both.en : ''), ago = (now, t) => { const s = Math.max(0, Math.round((now - t) / 1000)); return s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; };

/**
 * What he knows at this moment. s: {lang, hour, place, on: 'foot' | 'bench' | car name, sees: senses.js, places: [{id, name, far}], calls: [text of the admin, not answered yet], heard: [{who, text}], results: [{x, ok}]}.
 * data: the ledger; count(deal): how much of a deal is done.
 */
export function situation({lang, hour, place, on, sees, places, calls = [], heard = [], results = []}, data, count, now = Date.now()) {
  const {has, sum} = data, lines = [], put = (title, list) => lines.push(`${title}: ${list.length ? `\n${list.map(l => `- ${l}`).join('\n')}` : 'none'}`);
  lines.push(`It is ${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor(hour % 1 * 60)).padStart(2, '0')}. You are ${on === 'foot' ? 'on foot' : on === 'bench' ? 'sitting on a bench' : `driving a ${on}`}, at: ${said(place, lang)}.`);
  lines.push(`You have ${has.money} coins, ${has.guns ? `${has.guns} gun${has.guns > 1 ? 's' : ''} with ${has.ammo} rounds` : 'no gun'}, ${has.cars.length ? `${has.cars.length} car(s) of your own (${has.cars.join(', ')})` : 'no car of your own'}, ${has.wife ? 'and a wife, Layla, who is with you' : 'and no wife'}.`);
  lines.push(`So far you have killed ${sum.kill}, robbed ${sum.rob}, stolen ${sum.car} cars and robbed ${sum.shop} shops.`);
  put('People you see', sees.people.map(p => (p.kind === 'player' ? `${p.id}: ${p.name}, a player (a real person), ${p.far} m, ${p.side[0]}` : `${p.id}: ${said(p.name, lang)}, ${p.what.en}, ${p.doing}, ${p.far} m, ${p.side[0]}${p.coins || p.dead ? '' : ', robbed already'}`)));
  put('Cars you see', sees.cars.map(c => `${c.id}: ${c.name.en}, ${c.state}${c.own ? ', yours' : ''}, ${c.far} m, ${c.side[0]}`));
  put('Shops you see', sees.shops.map(s => `${s.id}: ${s.name.en}, ${s.far} m${s.empty ? ', empty, robbed a moment ago' : ''}`));
  lines.push(`Places you know: ${places.map(p => `${p.id} (${p.name}, ${p.far} m)`).join(', ')}.`);
  put('Your memory', data.memory.map(m => `[${m.id}] ${m.x}`));
  put('Open deals with the admin', data.deals.filter(d => d.state === 'open').map(d => `${d.text || `${d.task.kind} ${d.task.n} for ${d.reward.kind}`} (${count(d)} of ${d.task.n} done)`));
  put('What came of your last deeds', results.slice(-6).map(r => `${said(r.x, lang)}${r.ok ? '' : ' (failed)'}`));
  if (heard.length) put('Somebody near you just said', heard.slice(-4).map(h => `${h.who}: "${h.text}"`));
  const old = data.calls.slice(-8 - calls.length, data.calls.length - calls.length); if (old.length) put('Earlier on the phone', old.map(c => `${c.from === 'admin' ? 'admin' : 'you'}, ${ago(now, c.t)}: "${c.x}"`));
  if (calls.length) lines.push(`YOUR PHONE RINGS. The admin says: ${calls.map(c => `"${c}"`).join(' ')}\nAnswer in "answer" and act on it.`); else lines.push('What do you do next?');
  return lines.join('\n');
}

/** The object in what a model has written, whatever it put around it. null: there is none. */
export function objectIn(text) {
  if (text && typeof text === 'object') return text;
  const s = String(text ?? ''), from = s.indexOf('{'); if (from < 0) return null;
  for (let to = s.lastIndexOf('}'); to > from; to = s.lastIndexOf('}', to - 1)) { try { const o = JSON.parse(s.slice(from, to + 1)); return o && typeof o === 'object' ? o : null; } catch { /* a shorter piece may do */ } if (s.length - to > 4000) break; }
  return null;
}

const FIELDS = {
  to: v => word(v), who: v => word(v), shop: v => word(v), car: v => word(v), what: v => word(v, 20), how: v => (v === 'fists' ? 'fists' : 'gun'), run: v => v === true || v === 'true', wild: v => v === true || v === 'true',
  say: v => plainText(v, 200), text: v => plainText(v, 400), seconds: v => number(v, 1, 150, undefined), coins: v => number(v, 1, 5000, 20)
};
/** One deed as it may be done, or null. */
export function checkStep(raw) {
  if (typeof raw === 'string') raw = {do: raw}; if (!raw || typeof raw !== 'object') return null;
  let name = word(raw.do ?? raw.action ?? raw.name, 20).toLowerCase().replace(/[\s-]+/g, '_'); const from = raw.args && typeof raw.args === 'object' ? {...raw.args, ...raw} : raw;
  if (SHOWS.includes(name)) return {do: 'show', what: name, seconds: FIELDS.seconds(from.seconds) ?? 8};
  name = {shoot: 'kill', attack: 'kill', walk: 'go', run: 'go', steal: 'rob', dance: 'show', steal_a_car: 'steal_car', rob_store: 'rob_shop', exit_car: 'leave_car', call_admin: 'call', phone: 'call'}[name] ?? name;
  if (!Object.hasOwn(LIST, name)) return null;
  const out = {do: name}; for (const [field, check] of Object.entries(FIELDS)) if (from[field] !== undefined && from[field] !== null) { const v = check(from[field]); if (v !== undefined && v !== '') out[field] = v; }
  if (['say', 'call'].includes(name) && !out.text) return null;
  if (name === 'call') delete out.say;
  return out;
}
/** called: whether the admin has just phoned; only then can there be an answer and new deals. */
export function checkAnswer(raw, {called = false} = {}) {
  const o = objectIn(raw); if (!o) return null;
  const list = v => (Array.isArray(v) ? v : []), plan = list(o.plan).map(checkStep).filter(Boolean).slice(0, STEPS), thought = plainText(o.thought, 420);
  if (!plan.length && !thought && !o.answer) return null;
  return {
    thought, mood: plainText(o.mood, 30), goal: plainText(o.goal, 140), plan, answer: called ? plainText(o.answer, 600) : '',
    remember: list(o.remember).map(m => plainText(m, 180)).filter(Boolean).slice(0, 4), forget: list(o.forget).map(id => word(id, 24)).filter(Boolean).slice(0, 6),
    deals: called ? list(o.deals).slice(0, 4).map(d => (d && TASKS.includes(d.task) && REWARDS.includes(d.reward) ? {task: {kind: d.task, n: number(d.count, 1, 100000, 1)}, reward: {kind: d.reward, n: number(d.amount, 1, 100000, 1), text: plainText(d.reward_text ?? '', 60)}, text: plainText(d.text, 180)} : null)).filter(Boolean) : []
  };
}
