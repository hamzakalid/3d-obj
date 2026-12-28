// Saqr, the big boss of Anytown: lives in the city by himself, sees what is in front of him, remembers, makes deals with the admin on the phone, and does what he likes.
// His mind is a language model when there is one and it is awake (mind.js, brains.js), else his instinct (instinct.js). What he does is in deeds.js; the book about it in ledger.js.
import {packLink} from '../../app/character.js';
import {Events} from '../core/events.js';
import {plainText} from '../net/wire.js';
import {NAMES} from '../traffic/traffic.js';
import {lang} from '../ui/words.js';
import {Body, PACE} from './body.js';
import {findBrain} from './brains.js';
import {Deeds} from './deeds.js';
import {Gun} from './gun.js';
import {impulse, line, offersIn} from './instinct.js';
import {Host, load, missed, save} from './keep.js';
import {Ledger} from './ledger.js';
import {checkAnswer, persona, situation} from './mind.js';
import {noise} from './noises.js';
import {Ways} from './routes.js';
import {look} from './senses.js';
import {describe, ID, LOOK, NAME, placeAt, WIFE, WIFE_LOOK, WIFE_NAME} from './who.js';
import {doingText, giftText} from './words.js';

export const THOUGHTS = 40; // that one press on "wake" is good for: every thought costs whoever pays for the model
const PAUSE = 4, LONGEST = 170, PATIENCE = 90000; // seconds between two thoughts at least; that one deed may take; milliseconds to wait for an answer
const LEARN = ['hurt', 'sleep', 'burpees', 'fight-stance', 'kick-side', 'kick-roundhouse', 'kick-spin', 'shield', 'refuse', 'punch', 'punch-cross', 'kick-front', 'point', 'fight-stance', 'angry', 'arms-crossed', 'look-around-male', 'explain', 'throw', 'drive'];

export class Boss extends Events {
  constructor(city) { super(); Object.assign(this, {city, id: ID, alive: false, plan: [], calls: [], heard: [], results: [], current: null, thinking: null, awake: 0, brain: null, trouble: null, mood: '', goal: '', time: 0, lastThought: -99, rest: 0, random: Math.random, wife: null, codes: {}}); }

  async init() {
    const {city} = this, {people, plan} = city; if (!people?.reader || !city.party) return;
    this.ledger = new Ledger(load());
    this.ways = new Ways(plan); this.stalls = plan.things.filter(t => t.kind === 'stall' || t.kind === 'kiosk').map(t => ({id: `s${t.id}`, name: t.kind === 'stall' ? {en: 'Market stall', ar: 'كشك السوق'} : {en: 'Kiosk', ar: 'كشك'}, x: t.at[0], z: t.at[1], front: {x: t.at[0] + Math.sin(t.turn) * 1.9, z: t.at[1] + Math.cos(t.turn) * 1.9}}));
    if (globalThis.document) this.panel = (await import('./panel.js')).bossPanel;
    const code = async ({text, seed}) => { const {seed: own, spec} = people.reader.fresh(text, seed, null); return `p-${await packLink({text: '', seed: own, choices: {}, spec: {...spec, animation: undefined}})}`; };
    [this.codes.boss, this.codes.wife] = await Promise.all([code(LOOK), code(WIFE_LOOK)]);
    people.repertoire.all(LEARN).catch(() => {});
    this.body = new Body(city, {id: ID, name: this.name, code: this.codes.boss, ways: this.ways}); this.deeds = new Deeds(this); this.gun = new Gun(city.scene);
    this.off = [this.ledger.on('change', what => { this.dirty = true; if (this.host) this.host.fresh = true; this.tell('change', what); }), city.on('said', text => this.hears('player', city.play?.name || 'Somebody', text)), city.party.on('say', ({who, text}) => who.id !== ID && who.id !== WIFE && this.hears(who.id, who.name, text))];
    this.brained = findBrain().then(brain => { this.brain = brain; this.tell('change', 'brain'); });
    // One window of a browser at a time: two of him would write into the same book.
    const live = () => { this.begin(); return new Promise(done => { this.release = done; }); };
    if (globalThis.navigator?.locks) navigator.locks.request('anytown-boss', live).catch(() => { if (!this.owner) live(); }); else live();
  }
  begin() {
    if (this.gone) return; const kept = load(); if (kept) this.ledger.data = new Ledger(kept).data; // the other window may have written on
    this.host = new Host(this); this.owner = true; for (const o of missed()) this.order(o);
    this.tell('change');
  }
  get name() { return NAME[lang()] ?? NAME.en; }
  /** Somewhere on the pavement a few steps from whoever plays. */
  settle() {
    const {play, plan} = this.city, at = play?.at ?? {x: plan.spawn[0], z: plan.spawn[1]}, spots = plan.walks.nodes.map(({at: [x, z]}) => ({x, z, d: Math.abs(Math.hypot(x - at.x, z - at.z) - 17)})).sort((a, b) => a.d - b.d), one = spots[0];
    this.body.put(one.x, one.z, Math.atan2(at.x - one.x, at.z - one.z)); this.alive = true;
  }

  // ---- what he perceives

  nameOf(p) { return describe(p).name; }
  placeOf(x, z) { return placeAt(this.city.plan, x, z); }
  carName(car) { return NAMES[car.model] ?? {en: 'Car', ar: 'سيارة'}; }
  shops() { const {time} = this; return this.stalls.map(s => ({...s, empty: this.deeds.shut.get(s.id) > time})); }
  look() {
    if (this.sight && this.time - this.sight.time < .4) return this.sight.sees;
    const {city: {people, play, party, traffic, solids}, body} = this, {at, heading} = body, others = [];
    if (play && !['choose', 'photo'].includes(play.state)) others.push({id: 'player', name: play.name || 'player', ...play.at});
    for (const [id, own] of people.seen) { const p = own.like?.person, one = party.others.get(id); if (p && one && !one.guest && !p.hidden) others.push({id, name: one.name, x: p.x, y: p.y, z: p.z}); }
    const cars = [...traffic?.cars?.values() ?? []].filter(c => c !== body.car).map(c => ({id: c.id, name: this.carName(c), x: c.x, y: c.y, z: c.z, driver: c.driver, own: this.ledger.has.cars.includes(c.id)}));
    const sees = look({x: at.x, y: at.y, z: at.z, heading}, {passers: people.passers?.people.filter(p => !p.gone) ?? [], others, cars, shops: this.shops(), ray: (a, b) => solids.ray(a, b)});
    this.sight = {time: this.time, sees}; return sees;
  }
  /** Somebody says something near him. */
  hears(id, who, text) {
    if (!this.alive) return; const at = id === 'player' ? this.city.play?.at : this.city.people.seen.get(id)?.like.person; if (!at || Math.hypot(at.x - this.body.at.x, at.z - this.body.at.z) > 16) return;
    this.heard.push({id, who, text: plainText(text, 140)}); this.heard.splice(0, this.heard.length - 6);
    if (this.mindful) { if (!this.thinking) { this.cut(); this.plan.length = 0; } } else { this.plan.unshift({do: 'say', who: id, text: line('hello', lang(), this.random)}); this.cut(); }
  }
  noise(kind, at) { noise(this.city.sound, kind, at); }
  shoot() { this.gun.fire(); this.noise('shot', this.body.at); }
  hurtPlayer({id}) { const {play} = this.city; if (id === 'player' && play?.state === 'walk') { play.fight?.struck(17, this.body.at); this.city.tell('boss', {what: 'hit'}); } return {}; }
  /** A blow or a shot of the player meets him: he staggers and comes back at them, and when it was too much he goes down for a while. That he does not forget. push: metres a second. */
  struck(much, from, push = 2) {
    const {body, ledger, city: {play, people}} = this, person = people.seen.get(ID)?.like.person; if (!this.alive || this.fallen || body.mode === 'drive') return;
    const dx = body.at.x - from.x, dz = body.at.z - from.z, l = Math.hypot(dx, dz) || 1, who = play?.name || 'the player', at = this.placeOf(body.at.x, body.at.z); this.hp = (this.time - (this.sore ?? -99) > 25 ? 6 : this.hp ?? 6) - much; this.sore = this.time; if (person) person.tilt = -.7;
    this.cut(); this.plan.length = 0; if (body.mode === 'sit') { this.plan.push({do: 'punch', who: 'player'}); return; }
    if (this.hp > 0) { this.current = {step: {do: 'reel'}, run: this.deeds.reel(dx / l * push, dz / l * push), since: this.time}; this.plan.push({do: 'punch', who: 'player'}, {do: 'punch', who: 'player'}); if (!this.grudge || this.time - this.grudge > 60) { this.grudge = this.time; this.news(`${who} hit me at ${at.en ?? at}`, `ضربني ${who === 'the player' ? 'اللاعب' : who} عند ${at.ar ?? at}`, false); } return; }
    this.fallen = true; ledger.remember(lang() === 'ar' ? `أسقطني ${who === 'the player' ? 'اللاعب' : who} أرضًا عند ${at.ar ?? at}` : `${who} knocked me down at ${at.en ?? at}`); this.news(`${who} knocked me down`, `أسقطني ${who === 'the player' ? 'اللاعب' : who} أرضًا`, false);
    if (person) { person.rag = people.falls({x: person.x, y: person.y, z: person.z}, {x: dx / l * push, z: dz / l * push}); this.rag = {person, rag: person.rag}; }
    this.current = {step: {do: 'lies'}, run: this.deeds.lies(), since: this.time};
  }
  line(kind) { return line(kind, lang(), this.random); }

  // ---- the phone

  /** He rings the admin. */
  phones(text) { if (this.ledger.call('boss', text)) this.tell('ring', text); }
  /** What the admin wants. Every order is followed once. */
  order(o) {
    const {ledger} = this; if (!this.owner || !o || typeof o !== 'object' || !ledger.hears(o.id)) return; this.dirty = true;
    if (o.kind === 'call') { const own = ledger.call('admin', o.text); if (own) { this.calls.push(own.x); this.calls.splice(0, this.calls.length - 5); } }
    else if (o.kind === 'gift') this.gift(o.what, Math.min(100000, Math.max(1, Math.round(Number(o.n) || 1))), plainText(o.text, 60));
    else if (o.kind === 'wake') { this.awake = THOUGHTS; this.rest = 0; this.trouble = null; if (typeof o.password === 'string' && this.brain) this.brain.password = o.password.slice(0, 200); this.plan.length = 0; }
    else if (o.kind === 'sleep') { this.awake = 0; this.thinking?.abort(); }
    else if (o.kind === 'drop') { if (ledger.drop(o.deal)) this.news(`The admin called off a deal`, 'ألغى المدير اتفاقًا'); }
    else if (o.kind === 'forget') ledger.forget(o.memory);
    else if (o.kind === 'reset') { this.thinking?.abort(); this.cut(); Object.assign(this, {plan: [], calls: [], results: [], heard: [], mood: '', goal: ''}); ledger.reset(); }
    this.tell('change', 'order');
  }
  news(en, ar, ok = true) { const x = {en, ar}; this.results.push({x, ok}); this.results.splice(0, this.results.length - 8); this.ledger.deed(x, ok); }
  gift(what, n, text = '') {
    const {ledger} = this; if (what === 'car') { const {at} = this.body, {traffic} = this.city, car = [...traffic?.cars?.values() ?? []].filter(c => !c.driver && !c.lane && !ledger.has.cars.includes(c.id)).sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0]; if (!car) return; ledger.own(car.id); const name = this.carName(car); this.news(`The admin gave me a car: ${name.en} (${car.id})`, `أهداني المدير سيارة: ${name.ar}`); return; }
    if (what === 'other') { if (text) { ledger.remember(lang() === 'ar' ? `أعطاني المدير: ${text}` : `The admin gave me: ${text}`); this.news(`The admin gave me: ${text}`, `أعطاني المدير: ${text}`); } return; }
    if (!['money', 'gun', 'ammo', 'wife'].includes(what) || what === 'wife' && ledger.has.wife) return;
    ledger.give(what, n); const x = giftText(what, n); this.news(`The admin gave me ${x.en}`, `أعطاني المدير ${x.ar}`);
  }
  /** Pays for deals that are done. */
  paid() {
    for (const d of this.ledger.settle()) {
      const {kind, n, text} = d.reward, x = giftText(kind, n, text); this.news(`Deal done. The admin paid: ${x.en}`, `تم الاتفاق. دفع المدير: ${x.ar}`);
      if (kind === 'car' || kind === 'other') this.gift(kind, n, text || d.text);
      if (!this.mindful) this.phones(this.line('paid'));
      this.tell('deal', d);
    }
  }

  // ---- thinking

  /** Whether a model thinks for him now. */
  get mindful() { return Boolean(this.brain?.think) && this.awake > 0 && this.time >= this.rest; }
  view() { return {lang: lang(), hour: this.city.clock.hour, place: this.placeOf(this.body.at.x, this.body.at.z), on: this.body.mode === 'drive' ? this.carName(this.body.car).en : this.body.mode === 'sit' ? 'bench' : 'foot', sees: this.look(), places: this.city.plan.places.map(p => ({id: p.id, name: p.name, far: Math.round(Math.hypot(p.at[0] - this.body.at.x, p.at[1] - this.body.at.z))}))}; }
  async think() {
    const {brain, ledger} = this, calls = this.calls.splice(0), heard = this.heard.splice(0), turn = this.thinking = new AbortController(), late = setTimeout(() => turn.abort(), PATIENCE); this.lastThought = this.time;
    try {
      const text = situation({...this.view(), calls, heard, results: this.results}, ledger.data, d => ledger.progress(d)); this.awake = Math.max(0, this.awake - 1); this.tell('change', 'thinking');
      const answer = checkAnswer(await brain.think(persona(lang()), text, {signal: turn.signal}), {called: calls.length > 0}); if (this.gone) return;
      if (!answer) throw Object.assign(new Error('no sense in it'), {why: 'refused'});
      this.trouble = null; this.follow(answer);
    } catch (error) {
      if (this.gone) return; const why = error?.why ?? 'line'; console.warn('boss:', why, error?.message ?? ''); this.trouble = turn.signal.aborted && why !== 'line' ? this.trouble : why;
      if (['key', 'password', 'closed', 'credits', 'spent'].includes(why)) this.awake = 0; else this.rest = this.time + (why === 'busy' ? 60 : 20); // not again and again
      if (calls.length) this.answer(calls);
    } finally { clearTimeout(late); if (this.thinking === turn) this.thinking = null; this.tell('change', 'thinking'); }
  }
  /** Does as his mind says. */
  follow({thought, mood, goal, answer, remember, forget, deals, plan}) {
    const {ledger} = this; Object.assign(this, {mood: mood || this.mood, goal: goal || this.goal}); ledger.thought(thought, 'mind');
    forget.forEach(id => ledger.forget(id)); remember.forEach(m => ledger.remember(m)); deals.forEach(d => ledger.deal(d));
    if (answer) this.phones(answer); if (this.current?.soft) this.cut(); this.plan = plan;
  }
  /** On the phone without a mind: understands offers, and says one of his sentences. */
  answer(calls) {
    const offers = calls.flatMap(offersIn).map(d => this.ledger.deal(d)).filter(Boolean); this.phones(this.line(offers.length ? 'deal' : 'phone')); this.plan = [];
    if (this.current?.soft) this.cut();
  }
  open() { const {ledger} = this; return ledger.data.deals.filter(d => d.state === 'open').map(d => ({...d, left: d.task.n - ledger.progress(d)})).filter(d => d.left > 0); }

  // ---- once a frame

  /** Ends what he is doing now. */
  cut() {
    const {current, body} = this; if (!current) return; this.current = null; try { current.run.return(); } catch (error) { console.warn('boss:', error); }
    body.halt(); body.play(null); if (body.mode === 'drive') Object.assign(body.hands, {gas: 0, brake: 1, x: 0, hand: true});
  }
  *idle(phone) {
    const {body} = this; let t = 0; if (body.mode === 'walk') body.play(phone ? 'phone' : 'folds'); else if (body.mode === 'drive') yield* body.brake();
    while (t < 100 && (this.thinking || phone && t < 1.8)) { body.halt(); t += yield; } body.play(null);
  }
  /** What comes next: the phone first, then the plan, then a new thought. */
  next() {
    const {calls, plan} = this, start = (step, run, soft = false) => { this.current = {step, run, soft, since: this.time}; this.tell('change', 'step'); };
    if (calls.length && !this.thinking) { if (this.brain?.think && this.time >= this.rest) this.think(); else this.answer(calls.splice(0)); start({do: 'phone'}, this.idle(true), true); return; }
    if (this.thinking) { start({do: 'think'}, this.idle(false), true); return; }
    if (plan.length) { const step = plan.shift(); start(step, this.deeds[step.do](step)); return; }
    if (this.mindful && this.time - this.lastThought > PAUSE) { this.think(); start({do: 'think'}, this.idle(false), true); return; }
    if (this.mindful) { start({do: 'wait'}, this.deeds.wait({seconds: 2}), true); return; }
    const {thought, goal, mood, plan: own} = impulse({lang: lang(), sees: this.look(), drives: this.body.mode === 'drive', sits: this.body.mode === 'sit', has: this.ledger.has, deals: this.open()}, this.random);
    Object.assign(this, {goal, mood}); this.ledger.thought(thought); this.plan = own.map(s => ({...s})); this.next();
  }
  live(dt) {
    if (this.calls.length && !this.thinking && !this.current?.soft) this.cut();
    if (!this.current) {
      const step = this.plan[0], {body} = this; if (step && body.mode === 'sit' && !['sit', 'say', 'call', 'wait', 'show'].includes(step.do) && !this.calls.length) { this.current = {step: {do: 'stand'}, run: body.stand(), since: this.time}; } else this.next();
    }
    const {current} = this; let result = null;
    try { const {done, value} = this.time - current.since > LONGEST ? {done: true, value: {ok: false, x: {en: 'Took too long, gave up', ar: 'طال الأمر فتركته'}}} : current.run.next(dt); if (!done) return; result = value; } catch (error) { console.error('boss:', current.step.do, error); result = {ok: false, x: {en: 'Something went wrong', ar: 'حدث خطأ ما'}}; }
    if (this.current !== current) return; if (result?.ok === false) this.cut(); this.current = null; this.body.play(null);
    if (result?.x) { this.results.push(result); this.results.splice(0, this.results.length - 8); if (!['wait'].includes(current.step.do)) this.ledger.deed(result.x, result.ok); }
    this.tell('change', 'step');
  }
  update(dt) {
    const {city, body, owner, ledger} = this, {play, party, people} = city; if (!owner || !people?.passers || !(dt > 0)) return;
    if (!this.alive) { if (play?.state === 'choose') return; this.settle(); }
    dt = Math.min(dt, .1); this.time += dt; body.name = this.name;
    this.live(dt); body.step(dt);
    party.host(ID, body.tell()); people.passers.also = body.at;
    this.gun.update(dt, people.crowd, people.seen.get(ID)?.like.person, body.show?.i === 'aim');
    if (ledger.has.wife) (this.wife ??= new Companion(this)).update(dt); else if (this.wife) { party.host(WIFE, null); this.wife = null; }
    if ((this.wait = (this.wait ?? 0) - dt) <= 0) { this.wait = .5; this.paid(); if (this.dirty) { this.dirty = false; save(ledger.data); } this.tell('change', 'now'); }
    this.host.update(dt);
  }

  // ---- for the admin's page

  get data() { return this.ledger.data; }
  get now() {
    const {body, brain, current, city, alive} = this; if (!alive) return null; const {at, heading} = body, sees = this.look(), last = this.data.thoughts.at(-1);
    return {t: Date.now(), x: at.x, z: at.z, h: heading, place: this.placeOf(at.x, at.z), on: body.mode === 'drive' ? this.carName(body.car) : null, hour: city.clock.hour, mood: this.mood, goal: this.goal, thought: last?.x ?? '', by: last?.by ?? 'instinct',
      doing: doingText(current?.step ?? {do: 'wait'}, this), next: this.plan.map(s => doingText(s, this)), thinking: Boolean(this.thinking), awake: this.awake, trouble: this.trouble, brain: brain ? {kind: brain.kind, model: brain.last ?? brain.model ?? null, missing: Boolean(brain.missing), locked: Boolean(brain.locked), closed: Boolean(brain.closed)} : null,
      sees: {people: sees.people.map(({kind, name, what, doing, far, dead}) => ({kind, name, what, doing, far, dead})), cars: sees.cars.map(({name, far, state, own}) => ({name, far, state, own})), shops: sees.shops.map(({name, far, empty}) => ({name, far, empty}))}};
  }
  dispose() { this.gone = true; this.thinking?.abort(); this.off?.forEach(f => f()); if (this.owner) save(this.ledger.data); this.host?.close(); this.release?.(); this.gun?.dispose(); this.city.party?.host(ID, null); this.city.party?.host(WIFE, null); }
}

/** Whoever has married him walks beside him, and rides along. */
class Companion {
  constructor(boss) {
    const {city, codes, ways} = boss, {at, heading} = boss.body; Object.assign(this, {boss, city, body: new Body(city, {id: WIFE, name: '', code: codes.wife, ways}), rides: false});
    this.body.put(at.x - Math.sin(heading) * 1.6, at.z - Math.cos(heading) * 1.6, heading); this.run = this.life();
  }
  *life() {
    const {body} = this, {body: him} = this.boss;
    while (true) {
      if (him.mode === 'drive') { this.rides = true; body.halt(); yield; continue; }
      if (this.rides) { this.rides = false; body.put(him.at.x + Math.cos(him.heading) * 1.2, him.at.z - Math.sin(him.heading) * 1.2, him.heading); }
      const d = Math.hypot(him.at.x - body.at.x, him.at.z - body.at.z); if (d > 45) { body.put(him.at.x - Math.sin(him.heading) * 2, him.at.z - Math.cos(him.heading) * 2, him.heading); }
      const beside = () => (him.mode === 'drive' ? null : {x: him.at.x - Math.sin(him.heading) * .5 - Math.cos(him.heading) * 1.05, y: him.at.y, z: him.at.z - Math.cos(him.heading) * .5 + Math.sin(him.heading) * 1.05});
      if (d > 2.1) yield* body.reach(beside, {near: .7, pace: d > 7 ? PACE.run : PACE.brisk + .3, time: 12}); else yield* body.wait(.4, () => him.at);
    }
  }
  update(dt) {
    const {body, boss, city} = this; body.name = WIFE_NAME[lang()] ?? WIFE_NAME.en; this.run.next(dt); if (!this.rides) body.step(dt);
    const state = body.tell(), {at, heading} = boss.body; city.party.host(WIFE, this.rides ? {...state, p: [at.x, at.y, at.z], h: heading, m: 'ride', s: boss.body.speed, a: {k: 'ride', o: ID, q: 1}} : state);
  }
}
