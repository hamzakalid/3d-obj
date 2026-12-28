// Which vehicles there are how often, and in which colours: quiet ones mostly, as in any real street.
const COLORS = [['#e9e9e6', 24], ['#c3c6c8', 15], ['#7d8287', 13], ['#3b3f44', 13], ['#17181b', 14], ['#7c1a1c', 6], ['#1d3557', 7], ['#36536b', 3], ['#2f4a3c', 3], ['#b9ae98', 3], ['#5a2f28', 1]];
const PARKED = [['hatchback', 28], ['saloon', 24], ['compact', 19], ['suv', 15], ['minivan', 10], ['van', 4]], MOVING = [['hatchback', 27], ['saloon', 25], ['compact', 17], ['suv', 16], ['minivan', 10], ['van', 5]];
const pick = (list, r) => { let left = r * list.reduce((s, [, n]) => s + n, 0); return (list.find(([, n]) => (left -= n) < 0) ?? list.at(-1))[0]; };
const share = (seed, salt) => { let t = Math.imul(seed ^ salt, 0x9E3779B1); t ^= t >>> 15; t = Math.imul(t, 0x85EBCA6B); return ((t ^ t >>> 13) >>> 0) / 4294967296; };

/** The paint in the linear light of the materials. */
export const paintOf = hex => [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
const PLAIN = {taxi: '#f0c419', van: '#ffffff', bus: '#ffffff'}; // they have a coat of their own
export const colorFor = (model, r) => PLAIN[model] ?? pick(COLORS, r);

/** What stands at a place of plan.parked, the same for everybody: {model, color}. */
export function parkedAs({seed}) { const model = pick(PARKED, share(seed, 0x51ED)); return {model, color: colorFor(model, share(seed, 0x2A7B))}; }

/** What a vehicle measures for driving: long, wide, high, front and base in metres. */
export function sizesOf({size: [wide, high, long], wheels, body = wide}) {
  const front = wheels ? Math.max(...wheels.map(w => w.at[2])) : .6, rear = wheels ? Math.min(...wheels.map(w => w.at[2])) : -.5;
  return {long, wide: Math.min(body, wide - .22), high, front, base: front - rear, nose: long / 2 - front};
}

/** For Flow.resize(): vehicles as the town has them; every 17th a bus, every 9th a taxi, and now and then a van. */
export const makeOf = models => { let n = 0; return rng => { const i = n++, bus = i % 17 === 3, model = bus ? 'bus' : i % 9 === 1 ? 'taxi' : i % 13 === 5 ? 'van' : pick(MOVING, rng()); return {model, color: colorFor(model, rng()), bus, ...sizesOf(models.get(model))}; }; };
