// Chooses the clip that shows what the person is doing.
import {ROLE} from './roles.js';
import {best, has, misfit, norm} from './shelf.js';

const CLOSE = new Set(['dance', 'sit', 'walk', 'talk']);
/** Ways to walk: "a drunk man walking" does one thing. */
const GAITS = new Set(['drunk', 'limp', 'sneak']);

/** How well a clip shows one of the `want`, the first of which was typed. It lists what it shows best first. */
function shows(entry, want, any) {
  const names = entry.names ??= (entry.item.keywords ?? []).map(norm);
  let most = 0;
  want.forEach((phrase, i) => {
    const at = names.indexOf(phrase);
    const later = i && i * .4 + .6;
    most = Math.max(most, at >= 0 ? 10 - later - (any && at < 6 ? 0 : Math.min(at, 8) * .25) : has(entry, phrase) === 2 ? 9.5 - later : has(entry, phrase) ? 6 - later : 0);
  });
  return most;
}

export function move(shelf, facts, who, draw, notes) {
  const said = facts.filter(f => f.k === 'action');
  const mood = facts.findLast(f => f.k === 'mood' && !f.not && f.act);
  const jitter = e => draw.unit(`anim ${e.item.id}`) * 1.4;
  const fit = e => misfit(e, who.gender) * -3 + (e.item.loop ? .8 : 0);
  const search = (want, category = [], ground, any = false) => best(shelf.anim, e => {
    const home = category.indexOf(e.item.category), place = !ground || !e.item.ground ? 0 : e.item.ground === ground ? 2 : -4;
    return shows(e, want, any) + (home === 0 ? 2 : home > 0 ? 1 : 0) + place + fit(e) + jitter(e);
  })?.entry;
  const idle = () => best(shelf.anim, e => (e.keys.has('idle') ? 9 : 0) + (e.item.category === 'idle' ? 4 : 0)
    + (e.item.ground && e.item.ground !== 'stand' ? -5 : 0) + fit(e) + jitter(e))?.entry.item.id ?? 'idle';

  const found = new Map(); // a long text names the same movement many times
  const clipFor = (act, ground = act.ground) => {
    const key = `${act.action} ${act.word} ${ground}`;
    if (!found.has(key)) found.set(key, look(act, ground));
    return found.get(key);
  };
  const look = (act, ground) => {
    if (act.want[0] === '-') return null; // no clip comes near
    const want = [act.word, ...act.want].map(norm), entry = search(want, act.category, ground, act.any);
    return entry && (shows(entry, want) || CLOSE.has(act.category[0]) && entry.item.category === act.category[0]) ? entry : null;
  };
  // A woman who knits in a chair at least sits.
  const lacking = said.filter(a => a.action !== 'idle' && !clipFor(a)), can = said.filter(a => !lacking.includes(a));
  // "Standing with arms crossed" and "sitting and waiting" are one movement.
  const gait = can.some(a => GAITS.has(a.action)), busy = can.some(a => a.action !== 'idle');
  const actions = can.filter(a => !(gait && a.action === 'walk') && !(busy && a.action === 'idle'));
  if (shelf.anim.length) for (const a of lacking) notes.push({level: 'info', text: `There is no “${a.text}” movement yet${can.length ? '.' : ', so the person stands.'}`});
  // So is "sitting, reading" if there is a clip of somebody who sits and reads.
  const [first] = actions, sits = a => /^sit/.test(a.action), seated = actions.some(sits) ? 'chair' : undefined;
  const both = seated && actions.find(a => !sits(a) && clipFor(a, seated)?.item.ground === seated);
  const act = both ?? first, does = facts.map(f => ROLE[f.role]?.does).find(Boolean);
  if (!both && new Set(actions.map(a => clipFor(a) ?? a.action)).size > 1) notes.push({level: 'info', text: `One movement at a time: this is “${act.text}”.`});
  if (act && busy) return (both ? clipFor(act, seated) : clipFor(act)).item.id;
  if (!lacking.length && (mood || !said.length && does)) {
    const want = [norm(mood?.act ?? does)], entry = search(want, ['emotion', 'idle', 'walk'], 'stand');
    if (entry?.item.loop && has(entry, want[0]) === 2) return entry.item.id;
  }
  return idle();
}
