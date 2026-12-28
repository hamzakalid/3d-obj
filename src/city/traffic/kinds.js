// Which vehicles there are how often, and in which colours: quiet ones mostly, as in any real street.
const [SOLID, METALLIC, PEARL, MATT] = [0, 1, 2, 3]; // kinds of paint, see coat.js
const COLORS = [['#e9e9e6', 15, SOLID], ['#f1f0ec', 8, PEARL], ['#c3c6c8', 14, METALLIC], ['#7d8287', 12, METALLIC], ['#3b3f44', 11, METALLIC], ['#17181b', 9, SOLID], ['#101317', 5, METALLIC], ['#8f1214', 5, SOLID], ['#6d0f1c', 3, PEARL], ['#1b3a6b', 6, METALLIC], ['#2f6ea3', 3, METALLIC], ['#1f4a3a', 3, METALLIC], ['#b9ae98', 3, METALLIC], ['#6b3a22', 2, METALLIC], ['#c8511b', 1, PEARL], ['#4d5146', 1, MATT], ['#26282b', 1, MATT]];
const BOLD = [['#c10f12', 26, SOLID], ['#e8b50c', 14, SOLID], ['#e2570f', 10, PEARL], ['#0f49a8', 14, METALLIC], ['#101317', 12, METALLIC], ['#f1f0ec', 12, PEARL], ['#5f676c', 6, MATT], ['#157a4a', 4, METALLIC], ['#b4b9bd', 8, METALLIC]]; // of cars that want to be looked at
const PARKED = [['hatchback', 24], ['saloon', 20], ['compact', 17], ['wagon', 11], ['suv', 12], ['minivan', 8], ['coupe', 7], ['pickup', 7], ['offroad', 5], ['sport', 5], ['cabrio', 4], ['van', 4], ['taxi', 5], ['police', 1.5]], MOVING = [['hatchback', 23], ['saloon', 21], ['compact', 15], ['wagon', 10], ['suv', 13], ['minivan', 8], ['coupe', 6], ['pickup', 7], ['offroad', 4], ['sport', 4], ['cabrio', 3], ['van', 4]];
const LONG = ['ambulance', 'garbage']; // need two places at the kerb, as a bus does
const pick = (list, r) => { let left = r * list.reduce((s, [, n]) => s + n, 0); return (list.find(([, n]) => (left -= n) < 0) ?? list.at(-1))[0]; };
const share = (seed, salt) => { let t = Math.imul(seed ^ salt, 0x9E3779B1); t ^= t >>> 15; t = Math.imul(t, 0x85EBCA6B); return ((t ^ t >>> 13) >>> 0) / 4294967296; };

/** The paint in the linear light of the materials. */
export const paintOf = hex => [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
const PLAIN = {taxi: '#f0c419', van: '#ffffff', bus: '#ffffff', police: '#ffffff', ambulance: '#ffffff', garbage: '#ffffff'}; // they have a coat of their own
const paletteOf = model => ['sport', 'coupe', 'cabrio'].includes(model) ? BOLD : COLORS;
export const colorFor = (model, r) => PLAIN[model] ?? pick(paletteOf(model), r);
/** What is over the colour: kind of paint and how dirty, 0..1. r: 0..1, the same for everybody. Most cars are fairly clean, a few are not, and whoever works outside the asphalt never is. */
export function coatFor(model, color, r) { const kind = PLAIN[model] ? SOLID : [...BOLD, ...COLORS].find(([c]) => c === color)?.[2] ?? SOLID, rough = {offroad: .35, pickup: .2, garbage: .35, van: .1}[model] ?? 0, clean = {sport: .35, cabrio: .5, police: .5, ambulance: .4, taxi: .6}[model] ?? 1; return {kind, dirt: Math.min(1, rough + clean * (.12 + .7 * r * r * r))}; }

/** What stands at a place of plan.parked, the same for everybody: {model, color}. */
export function parkedAs({seed}) { const model = pick(PARKED, share(seed, 0x51ED)); const color = colorFor(model, share(seed, 0x2A7B)); return {model, color, coat: coatFor(model, color, share(seed, 0x6C1F))}; }

/** All cars that stand beside the kerb, the same for everybody: {id, at, turn, model, color}. Near every bus stop a bus waits, on two places in a row. */
export function parkedCars({parked, things}) {
  const taken = new Set(), pairs = [], buses = [], far = ([x, z], [u, v]) => Math.hypot(x - u, z - v);
  for (let i = 1; i < parked.length; i++) { const a = parked[i - 1], b = parked[i]; if (far(a.at, b.at) < 6.6 && Math.cos(a.turn - b.turn) > .9995) pairs.push({a, b, at: [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2]}); }
  for (const stop of things) {
    if (stop.kind !== 'busstop') continue;
    const best = pairs.filter(({a, b}) => !taken.has(a.id) && !taken.has(b.id)).sort((p, q) => far(p.at, stop.at) - far(q.at, stop.at))[0]; if (!best) break;
    taken.add(best.a.id).add(best.b.id); buses.push({...best.a, at: best.at, model: 'bus', color: colorFor('bus'), coat: coatFor('bus', '', .5)});
  }
  for (const [i, {a, b, at}] of pairs.filter(p => share(p.a.seed, 0x33D1) < .16).entries()) { // and here and there something else that is long
    if (buses.length > things.filter(t => t.kind === 'busstop').length + 7 || taken.has(a.id) || taken.has(b.id)) continue;
    const model = LONG[i % LONG.length], color = colorFor(model); taken.add(a.id).add(b.id); buses.push({...a, at, model, color, coat: coatFor(model, color, share(a.seed, 0x6C1F))});
  }
  return [...parked.filter(p => !taken.has(p.id)).map(p => ({...p, ...parkedAs(p)})), ...buses];
}

/** How each of them drives, for handling.js: gas and stop in metres a second, a second; aside: most push in curves; lock: radians the front wheels turn; quick: how fast they do; top: share of the speed that a street allows. */
const WAYS = {compact: {gas: 5, aside: 7.4}, hatchback: {}, saloon: {gas: 5.6}, taxi: {gas: 5.4}, minivan: {gas: 4.6, stop: 9, aside: 6.4}, suv: {gas: 5, stop: 9, aside: 6}, van: {gas: 3.9, stop: 8.4, aside: 5.6, quick: .9, top: .85}, bus: {gas: 2.3, stop: 6.4, aside: 3.8, lock: .78, quick: .72, top: .7},
  sport: {gas: 8.6, stop: 11.2, aside: 9.6, quick: 1.25, top: 1.3}, coupe: {gas: 7.2, stop: 10.4, aside: 8.6, quick: 1.12, top: 1.18}, cabrio: {gas: 6.8, stop: 10.2, aside: 8.2, quick: 1.1, top: 1.15}, wagon: {gas: 5.5, stop: 9.3, aside: 7}, pickup: {gas: 5.6, stop: 8.6, aside: 6, quick: .95}, offroad: {gas: 5.2, stop: 8.6, aside: 5.7, lock: .68},
  police: {gas: 6.9, stop: 10.4, aside: 8, quick: 1.1, top: 1.2}, ambulance: {gas: 4.4, stop: 8.2, aside: 5, lock: .68, quick: .9, top: .95}, garbage: {gas: 2.6, stop: 6.8, aside: 4, lock: .74, quick: .75, top: .7}};

/** What a vehicle measures for driving: long, wide, high, front and base in metres, and its way of driving. */
export function sizesOf({id, size: [wide, high, long], wheels, body = wide}) {
  const front = wheels ? Math.max(...wheels.map(w => w.at[2])) : .6, rear = wheels ? Math.min(...wheels.map(w => w.at[2])) : -.5;
  return {long, wide: Math.min(body, wide - .22), high, front, base: front - rear, nose: long / 2 - front, way: WAYS[id] ?? {}};
}

/** For Flow.resize(): vehicles as the town has them; every 17th a bus, every 9th a taxi, and now and then a van, the police or somebody else who works for the town. */
export const makeOf = models => { let n = 0; return rng => { const i = n++, bus = i % 17 === 3, model = bus ? 'bus' : i % 9 === 1 ? 'taxi' : i % 13 === 5 ? 'van' : i % 15 === 7 ? 'police' : i % 23 === 11 ? 'ambulance' : i % 29 === 14 ? 'garbage' : pick(MOVING, rng()), color = colorFor(model, rng()); return {model, color, coat: coatFor(model, color, rng()), bus: bus || model === 'garbage', ...sizesOf(models.get(model))}; }; };
