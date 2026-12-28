// Brings the line to the others into the game: opens it, wakes it after a sleep, and finds a place for whoever comes in.
import {Party} from './party.js';

const ROOM = 1.3, BESIDE = 2.6; // metres around everybody that stay free, and between somebody new and whoever is there already

export class Meet extends Party {
  constructor(city) {
    super({clock: city.clock, server: city.server ?? ownServer(), at: () => city.play?.at ?? {x: city.plan.spawn[0], z: city.plan.spawn[1]}});
    this.city = city;
    this.away = new AbortController();
  }

  /** Looks for others in the background: that can take a minute, and nobody waits for it. */
  init() {
    const {signal} = this.away, on = (target, name, fn) => target.addEventListener(name, fn, {signal}), start = () => this.open().catch(error => console.warn('city: nobody to meet', error));
    on(window, 'online', () => this.line?.wake());
    on(document, 'visibilitychange', () => document.hidden || this.line?.wake());
    on(window, 'pagehide', () => this.close()); // the others see at once that we left
    on(window, 'pageshow', e => e.persisted && start());
    this.city.on('state', ({state, before}) => before === 'choose' && state === 'walk' && this.enter());
    start();
  }

  /** From the choice of a person into the town: a few metres beside the others, looking at them if they are near. */
  enter() {
    const {play, plan, solids, people} = this.city, there = [...this.others.values()].map(o => o.state.p), bodies = [...there.map(p => ({x: p[0], z: p[2]})), ...(people?.passers?.people ?? [])];
    const place = entrance({spawn: plan.spawn, players: there.map(p => ({x: p[0], z: p[2]})), bodies, free: (x, z) => !plan.onRoad(x, z) && !solids.move({x, y: plan.ground(x, z), z}, 0, 0, {r: .45})});
    if (!place) return;
    play.walker.put(place.x, place.z, place.heading ?? play.walker.heading);
    play.view.around = play.walker.heading;
    play.view.cut();
  }

  /** What to tell people about the line, honestly: {en, ar}. */
  get words() {
    const {kind, live, looking, where, line} = this;
    if (looking) return {en: 'Looking for others …', ar: 'جارٍ البحث عن آخرين …'};
    if (kind === 'socket') return live ? {en: `Together with everybody on ${where}`, ar: `مع كل من في ${where}`} : line.full ? {en: 'The city is full. Trying again …', ar: 'المدينة ممتلئة. تجري المحاولة مجددًا …'} : {en: 'Connection lost. Trying again …', ar: 'انقطع الاتصال. تجري المحاولة مجددًا …'};
    if (kind === 'room') return live ? {en: 'Together with everybody who has this page open', ar: 'مع كل من يفتح هذه الصفحة الآن'} : {en: 'Connection lost. It comes back by itself.', ar: 'انقطع الاتصال. سيعود تلقائيًا.'};
    if (kind === 'windows') return {en: 'Only you, and other windows of this browser', ar: 'أنت وحدك، ونوافذ أخرى لهذا المتصفح'};
    return {en: 'No other players are here right now', ar: 'لا يوجد لاعبون آخرون الآن'};
  }

  update() {}
  dispose() { this.away.abort(); this.close(); }
}

/** server/city.mjs says in the page itself that it has a line, too. */
const ownServer = () => (document.querySelector('meta[name="anytown-line"]') ? new URL('city', new URL('/', location.href)).href : null);

/**
 * Free ground near the spawn: {x, z, heading or null}. players: those one wants to stand next to; bodies: everybody whose place is taken; free(x, z): nothing stands there.
 */
export function entrance({spawn: [x0, z0], players, bodies, free, random = Math.random}) {
  const near = players.filter(p => Math.hypot(p.x - x0, p.z - z0) < 16), middle = near.length ? {x: near.reduce((s, p) => s + p.x, 0) / near.length, z: near.reduce((s, p) => s + p.z, 0) / near.length} : null, start = random() * 7;
  let best = null, least = Infinity;
  for (let i = 0; i < 90; i++) {
    const r = .8 * Math.sqrt(i), a = start + i * 2.4, x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r, gap = bodies.reduce((m, b) => Math.min(m, Math.hypot(b.x - x, b.z - z)), Infinity);
    if (gap < ROOM || !free(x, z)) continue;
    const beside = near.length ? Math.abs(near.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.z - z)), Infinity) - BESIDE) : 0, cost = r * .35 + beside;
    if (cost < least) { least = cost; best = {x, z}; }
  }
  return best && {...best, heading: middle ? Math.atan2(middle.x - best.x, middle.z - best.z) : null};
}
