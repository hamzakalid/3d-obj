// What the boss can do, one deed after the other. Each is a generator that is asked once a frame and gives back {ok, x: {en, ar}} with what really came of it.
// All of it happens among the people of a game: nobody bleeds, whoever falls lies there for a while and fades away.
import {PACE} from './body.js';
import {GOODS, purse} from './who.js';

const yes = (en, ar) => ({ok: true, x: {en, ar}}), no = (en, ar) => ({ok: false, x: {en, ar}}), far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const HOLY = 34; // metres around the mosque where he does no harm
const NOBODY = no('Found nobody for that', 'لم أجد أحدًا لذلك'), SACRED = no('Not here, beside the mosque', 'ليس هنا، بجانب المسجد');
export const SHOWS = ['dance', 'groove', 'disco', 'charleston', 'moonwalk', 'cheer', 'clap', 'point', 'thumbs', 'bow', 'wave', 'threat', 'stance', 'folds', 'yes', 'no', 'stretch', 'ground', 'speech'];

/** Everything he can be told to do: {name: [what it needs, what it does]}. The mind is shown exactly this list. */
export const LIST = {
  go: ['to: place id, person id, car id, shop id, "player" or "busy"; run?: true', 'walk or run somewhere; "busy" is where people are'],
  follow: ['who, seconds?', 'walk after somebody'],
  say: ['text, who?', 'say something out loud; those who are near hear it'],
  threaten: ['who, say?', 'frighten somebody; they run'],
  punch: ['who', 'one blow; three blows are the end of anybody'],
  kill: ['who, how?: "fists" or "gun"', 'finish somebody off; a gun needs ammunition'],
  rob: ['who, say?', 'hands up, and take their money'],
  rob_shop: ['shop?', 'take the till and the goods of a market stall or kiosk'],
  steal_car: ['car?', 'take a parked car, or pull the driver out of a moving one'],
  drive: ['to?: place id or "around"; wild?: true; seconds?', 'drive the car you sit in; wild: fast, and over whoever is in the way'],
  leave_car: ['', 'get out'],
  sit: ['seconds?', 'sit down on a bench'],
  show: [`what: ${SHOWS.slice(0, 13).join(' | ')}; seconds?`, 'dance or show a gesture'],
  give: ['who, coins', 'give money away'],
  call: ['text', 'phone the admin yourself'],
  wait: ['seconds', 'stand and look about']
};

/** boss: boss.js; body: body.js. */
export class Deeds {
  constructor(boss) { Object.assign(this, {boss, body: boss.body, city: boss.city, ledger: boss.ledger, shut: new Map()}); }
  get passers() { return this.city.people?.passers; }
  holy({x, z}) { const m = this.city.plan.places.find(p => p.id === 'mosque'); return Boolean(m) && Math.hypot(m.at[0] - x, m.at[1] - z) < HOLY; }

  // ---- whom and what

  /** Somebody by id ("n12", "player", a player's id) or any word for "somebody near": {here(): {x, y, z} or null, p: passer, name, player}. */
  who(id) {
    const {passers, city: {play, party, people}, boss} = this, key = String(id ?? '').trim().toLowerCase();
    if (['player', 'me', 'admin'].includes(key)) return play && play.state !== 'choose' ? {id: 'player', player: true, name: {en: play.name || 'the player', ar: play.name || 'اللاعب'}, here: () => play.at} : null;
    if (party?.others.has(id) && id !== boss.id) return {id, player: true, name: {en: party.others.get(id).name, ar: party.others.get(id).name}, here: () => people.seen.get(id)?.like.person ?? null};
    const p = passers?.people.find(p => `n${p.id}` === key || String(p.id) === key); if (p) return this.passer(p);
    const {people: near} = boss.look(), good = near.filter(o => o.kind === 'passer' && !o.dead && this.open(o.id)), named = good.find(o => key && (o.name.en.toLowerCase() === key || o.name.ar === key)) ?? good.find(o => o.doing !== 'running away') ?? good[0];
    return named ? this.passer(passers.people.find(p => `n${p.id}` === named.id)) : null;
  }
  passer(p) { return p ? {id: `n${p.id}`, p, name: this.boss.nameOf(p), here: () => (this.passers.open(p) ? p : null)} : null; }
  open(id) { const p = this.passers?.people.find(p => `n${p.id}` === id); return Boolean(p) && this.passers.open(p) && !this.holy(p); }
  /** Somebody, and if there is nobody to be seen he goes to look for one. */
  *find(id, ok = () => true) {
    for (let k = 0; k < 5; k++) {
      const one = this.who(id); if (one && (one.player || ok(one.p))) return one;
      const all = this.boss.look().people.map(o => this.who(o.id)).filter(o => o?.p && this.passers.open(o.p) && !this.holy(o.p) && ok(o.p)), other = all.find(o => o.p.doing !== 'flee') ?? all[0]; if (other) return other;
      if (this.body.mode !== 'walk') return null;
      yield* this.busy(14);
    }
    return null;
  }
  /** Where there are people: towards the nearest ones he cannot see from here, as one knows a town. */
  *busy(time = 40) {
    const {at} = this.body, people = (this.passers?.people ?? []).filter(p => p.doing !== 'down' && !p.gone && !this.holy(p)).map(p => ({p, d: far(p, at)})).filter(o => o.d > 7).sort((a, b) => a.d - b.d), one = people[Math.min(people.length - 1, 1)]?.p;
    const spot = one ?? this.spot(28); return yield* this.body.reach(() => (one ? one : spot), {near: 6, pace: PACE.brisk, time});
  }
  /** A place on the pavement, about so far away. */
  spot(d) { const {at} = this.body, {nodes} = this.city.plan.walks, good = nodes.map(n => ({x: n.at[0], z: n.at[1], off: Math.abs(Math.hypot(n.at[0] - at.x, n.at[1] - at.z) - d)})).sort((a, b) => a.off - b.off).slice(0, 6); return good[Math.floor(this.boss.random() * good.length)]; }

  /** Everybody near who can see it runs. */
  panic(from, r, except = null) { const {solids} = this.city, at = {x: from.x, y: from.y + 1.5, z: from.z}; for (const p of [...this.passers?.people ?? []]) if (p !== except && far(p, from) < r && (far(p, from) < 6 || solids.ray(at, {x: p.x, y: p.y + 1.4, z: p.z}) > .97)) this.passers.scare(p, this.body.at, 7 + p.id % 6); }

  // ---- violence

  /** A blow, a shot or a car meets somebody. Whether they are dead goes into the book, and only from here. */
  hit(p, much, how) {
    const name = this.boss.nameOf(p), {x, y, z} = p, hit = this.passers.strike(p, this.body.at, much); if (!hit) return null;
    this.panic({x, y, z}, {fists: 13, gun: 36, car: 20}[how], p);
    if (hit.dead) this.ledger.crime({k: 'kill', who: name, how, at: this.boss.placeOf(x, z), x, z});
    return hit;
  }
  *blow(one, k = 0) {
    const {body, boss} = this; if (one.p && one.here()) this.passers.hold(one.p, body.at, 1.4); // by the collar
    body.play(k % 3 === 2 ? 'kick' : k % 3 === 1 ? 'hook' : 'punch');
    yield* body.wait(k % 3 === 1 ? .8 : .45, one.here);
    const to = one.here(); let hit = null;
    if (to && far(to, body.at) < 1.75) { boss.noise('punch', to); if (one.p) hit = this.hit(one.p, 1, 'fists') ?? {}; else hit = boss.hurtPlayer(one); }
    yield* body.wait(.4, one.here); body.play(null);
    return hit;
  }
  *punch({who}) {
    const one = yield* this.find(who); if (!one) return NOBODY; if (this.holy(one.here() ?? this.body.at)) return SACRED;
    if (!(yield* this.body.reach(one.here, {near: 1.5, pace: PACE.run, time: 32}))) return no(`${one.name.en} got away`, `فقدت أثر ${one.name.ar}`);
    const hit = yield* this.blow(one, Math.floor(this.boss.random() * 3));
    return hit ? (hit.dead ? yes(`Killed ${one.name.en} with a blow`, `قتلت ${one.name.ar} بضربة`) : yes(`Punched ${one.name.en}`, `لكمت ${one.name.ar}`)) : no(`Missed ${one.name.en}`, `أخطأت ${one.name.ar}`);
  }
  *kill({who, how}) {
    const one = yield* this.find(who), {body, ledger} = this; if (!one) return NOBODY;
    if (one.player) { yield* this.punch({who: one.id}); return no(`${one.name.en} cannot be killed, only punched`, `لا يمكن قتل ${one.name.ar}، فقط لكمه`); }
    if (this.holy(one.p)) return SACRED;
    if (how !== 'fists' && ledger.has.guns && ledger.has.ammo) {
      const got = yield* this.gun(one); if (got) return got;
    }
    for (let k = 0; k < 9; k++) {
      if (!(yield* body.reach(one.here, {near: 1.5, pace: PACE.run, time: 32}))) break;
      if ((yield* this.blow(one, k))?.dead) { yield* body.wait(.8); return yes(`Killed ${one.name.en} with my fists`, `قتلت ${one.name.ar} بقبضتي`); }
    }
    return no(`${one.name.en} got away`, `فقدت أثر ${one.name.ar}`);
  }
  /** Stands, aims, shoots. null: no line to them. */
  *gun(one) {
    const {body, boss, ledger, city: {solids}} = this, sees = () => { const to = one.here(), {at} = body; return to && far(to, at) < 24 && solids.ray({x: at.x, y: at.y + 1.45, z: at.z}, {x: to.x, y: to.y + 1.2, z: to.z}) > .98; };
    let shots = 0;
    for (let k = 0; k < 4; k++) {
      if (!sees() && !(yield* body.reach(() => (one.here() && !(sees() && far(one.here(), body.at) < 15) ? one.here() : one.here() && {...body.at}), {near: 1.2, pace: PACE.run, time: 20}))) break;
      yield* body.turn(one.here, .8); body.play('aim'); yield* body.wait(shots ? .55 : .95, one.here);
      for (let n = 0; n < 3 && sees() && ledger.shot(); n++) {
        const to = {...one.here()}, d = far(to, body.at); shots++; boss.shoot();
        if (boss.random() < Math.max(.4, 1.05 - d / 26)) { const hit = this.hit(one.p, 2, 'gun'); if (hit?.dead) { yield* body.wait(.7); body.play(null); return yes(`Shot ${one.name.en} dead`, `أرديت ${one.name.ar} قتيلًا`); } } else this.panic(body.at, 36);
        yield* body.wait(.5, one.here);
      }
      body.play(null); if (!one.here()) break;
    }
    body.play(null);
    return shots && !one.here() ? no(`${one.name.en} got away`, `فقدت أثر ${one.name.ar}`) : null;
  }
  *threaten({who, say}) {
    const one = yield* this.find(who), {body} = this; if (!one) return NOBODY;
    if (!(yield* body.reach(one.here, {near: 1.8, pace: 3, time: 40}))) return no(`${one.name.en} got away`, `فقدت أثر ${one.name.ar}`);
    body.say(say); yield* body.turn(one.here); yield* body.act('threat', 1.6, one.here);
    if (one.p) this.passers.scare(one.p, body.at);
    return yes(`Threatened ${one.name.en}`, `هددت ${one.name.ar}`);
  }

  /** Struck himself: a few steps back, and then he looks for whoever it was. x, z: metres a second. Not in the list: nobody can order it. */
  *reel(x, z) {
    const {body, body: {walker}} = this; body.play('reels'); let t = 0;
    while (t < .55) { body.halt(this.boss.city.play?.at); const dt = yield; t += dt; walker.solids.move(walker.at, x * dt, z * dt, walker.shape); const k = Math.exp(-4 * dt); x *= k; z *= k; }
    body.play(null);
  }
  /** Lies there until he has had enough of it, and gets up. */
  *lies() {
    const {body, boss} = this; body.words.length = 0; body.play('lies'); yield* body.wait(.55); boss.noise('fall', body.at); yield* body.wait(7.5);
    const own = boss.rag, lies = own?.rag.lies; if (lies) { body.walker.put(lies.x, lies.z, lies.heading, body.at.y + .3); }
    body.play('rises'); yield* body.wait(.3); own?.rag.rise(); yield* body.wait(.52); if (own && own.person.rag === own.rag) own.person.rag = null; boss.rag = null; body.play(null); boss.fallen = false; boss.hp = 6;
    yield* body.turn(() => boss.city.play?.at); body.say(boss.line('scare')); yield* body.act('threat', 1.2, () => boss.city.play?.at);
    if (boss.random() < .6) boss.plan.unshift({do: 'punch', who: 'player'});
    return yes('Got up again', 'نهضت من جديد');
  }

  // ---- other people's things

  *rob({who, say}) {
    const one = yield* this.find(who, p => !p.robbed), {body, passers, ledger, boss} = this; if (!one) return NOBODY;
    if (one.player) { body.say(say); yield* body.reach(one.here, {near: 1.6, time: 30}); yield* body.act('threat', 1.5, one.here); return no(`${one.name.en} carries nothing worth taking`, `لا يحمل ${one.name.ar} شيئًا يستحق`); }
    const {p} = one; if (this.holy(p)) return SACRED; if (p.robbed) return no(`${one.name.en} has nothing left`, `لم يبق لدى ${one.name.ar} شيء`);
    if (!(yield* body.reach(one.here, {near: 1.5, pace: 3.4, time: 45}))) return no(`${one.name.en} got away`, `فقدت أثر ${one.name.ar}`);
    const armed = ledger.has.guns > 0; body.say(say ?? boss.line('rob'));
    if (p.id % 4 === 1 && !armed) { // this one does not think of it
      passers.scare(p, body.at); if (!(yield* body.reach(one.here, {near: 1.5, pace: PACE.run, time: 26}))) return no(`${one.name.en} ran away with the money`, `ضاع المال مع ${one.name.ar}`);
      if ((yield* this.blow(one))?.dead) return yes(`Killed ${one.name.en} over the money`, `قتلت ${one.name.ar} من أجل المال`);
    } else passers.hold(p, body.at, 6);
    body.play(armed ? 'aim' : 'threat'); yield* body.wait(1.5, () => p);
    if (!passers.people.includes(p) || far(p, body.at) > 3.2 && !(yield* body.reach(one.here, {near: 1.3, pace: PACE.run, time: 9}))) { body.play(null); return no(`${one.name.en} got away`, `فقدت أثر ${one.name.ar}`); }
    yield* body.act('grabs', .8, () => p);
    const coins = purse(p); p.robbed = true; ledger.crime({k: 'rob', who: one.name, what: {en: 'a wallet', ar: 'محفظة'}, worth: coins, how: armed ? 'gun' : 'fists', at: boss.placeOf(p.x, p.z), x: p.x, z: p.z});
    boss.noise('coins', p); passers.scare(p, body.at); this.panic(p, 9, p);
    return yes(`Robbed ${one.name.en} of ${coins} coins`, `سلبت ${one.name.ar} ${coins} عملة`);
  }
  *rob_shop({shop, say}) {
    const {body, boss, ledger} = this, list = boss.shops(), open = s => !(this.shut.get(s.id) > boss.time) && !this.holy(s), {at} = body, one = list.find(s => s.id === shop && open(s)) ?? list.filter(open).sort((a, b) => far(a, at) - far(b, at))[0]; if (!one) return no('No shop is open', 'لا متجر مفتوح');
    if (!(yield* body.reach(() => one.front, {near: .7, pace: 3, time: 150}))) return no(`Could not get to the ${one.name.en}`, `لم أصل إلى ${one.name.ar}`);
    yield* body.turn(() => one); body.say(say ?? boss.line('shop')); yield* body.act(ledger.has.guns ? 'aim' : 'threat', 1.7, () => one); yield* body.act('grabs', .9, () => one);
    const goods = GOODS[Number(/\d+/.exec(one.id)?.[0] ?? 0) % GOODS.length], coins = 60 + Math.floor(boss.random() * 190); this.shut.set(one.id, boss.time + 300);
    ledger.crime({k: 'shop', who: one.name, what: goods, worth: coins, how: ledger.has.guns ? 'gun' : 'fists', at: boss.placeOf(one.x, one.z), x: one.x, z: one.z});
    boss.noise('coins', one); this.panic(body.at, 14);
    return yes(`Took ${coins} coins and ${goods.en} from the ${one.name.en}`, `أخذت ${coins} عملة و${goods.ar} من ${one.name.ar}`);
  }
  *steal_car({car: id}) {
    const {body, boss, city: {traffic}, ledger} = this; if (!traffic?.ready) return no('There are no cars today', 'لا سيارات اليوم'); if (body.mode === 'drive') return no('I already sit in a car', 'أنا في سيارة بالفعل');
    const ok = c => c && c.kind !== 'bus' && !c.slim && (c.lane || !c.driver && traffic.shared.free(c.id)) && !this.holy(c), {at} = body, own = c => ledger.has.cars.includes(c.id);
    const car = ok(traffic.cars.get(id)) ? traffic.cars.get(id) : [...traffic.cars.values()].filter(c => ok(c) && !own(c)).map(c => ({c, d: far(c, at) + (c.lane ? 12 : 0)})).sort((a, b) => a.d - b.d)[0]?.c; if (!car) return no('Found no car', 'لم أجد سيارة');
    const name = boss.carName(car), moving = Boolean(car.lane), door = () => { const [x, y, z] = traffic.door(car, 1, .5); return {x, y, z}; };
    // A car that drives stops for whoever stands in front of it.
    const goal = () => (!ok(car) || moving && !traffic.cars.has(car.id) ? null : moving && car.speed > 1.2 ? {x: car.x + car.dx * (car.long / 2 + 2.4 + car.speed), z: car.z + car.dz * (car.long / 2 + 2.4 + car.speed)} : door());
    for (let k = 0; ; k++) { if (k > 6 || !(yield* body.reach(goal, {near: .75, pace: moving ? PACE.run : 3, time: moving ? 30 : 130}))) return no(`Could not get at the ${name.en}`, `لم أصل إلى ${name.ar}`); if (!moving || far(door(), body.at) < 1.1) break; yield* body.wait(.4, () => car); }
    yield* body.turn(() => car, .6); boss.city.tell('sound', {id: 'car_door_open', at: car.at, volume: .8}); yield* body.act('grabs', .7, () => car);
    if (!ok(car)) return no('Somebody else took it', 'أخذها غيري');
    const was = {x: car.x, y: car.y, z: car.z};
    if (car.lane) { // out with whoever drives it
      const {flow} = traffic, [x, , z] = traffic.door(car, 1, .9); flow.leave(car); const i = flow.cars.indexOf(car); if (i >= 0) flow.cars.splice(i, 1);
      Object.assign(car, {driver: null, home: {p: [car.x, 0, car.z], h: car.heading}, speed: 0, v: 0, turn: 0});
      if (this.passers?.spill(x, z, body.at)) body.say(boss.line('out'));
    }
    body.enter(car);
    if (own(car)) return yes(`Got into my ${name.en}`, `ركبت سيارتي: ${name.ar}`);
    ledger.crime({k: 'car', who: null, what: name, how: moving ? 'fists' : 'hands', at: boss.placeOf(was.x, was.z), x: was.x, z: was.z}); this.panic(was, moving ? 12 : 5);
    return yes(`Stole a ${name.en.toLowerCase()}`, `سرقت ${name.ar}`);
  }

  // ---- behind the wheel

  *drive({to, wild = false, seconds = 45}) {
    const {body, boss, city: {plan}} = this;
    if (body.mode !== 'drive') { const got = yield* this.steal_car({}); if (!got.ok) return got; }
    const place = plan.places.find(p => p.id === to || p.name.toLowerCase() === String(to ?? '').toLowerCase()), end = boss.time + Math.min(150, seconds), over = () => !place && boss.time > end; let struck = 0;
    body.wild = Boolean(wild); const h = body.handling;
    body.shoo = () => { for (const p of this.passers?.people ?? []) if (far(p, h) < 9) this.passers.scare(p, {x: h.x, z: h.z}, 5); };
    const each = () => { // over whoever is in the way
      if (wild && Math.abs(h.speed) > 3) for (const p of [...this.passers?.people ?? []]) if (Math.abs(p.x - h.x) < 5 && Math.abs(p.z - h.z) < 5 && this.passers.open(p) && !this.holy(p) && h.touches(p) > 0) { boss.noise('punch', p); if (this.hit(p, 3, 'car')?.dead) struck++; h.speed *= .86; }
      return over();
    };
    const prey = () => { // only those one can get at without a wall in between
      if (!wild) return null; let best = null, least = 28;
      for (const p of this.passers?.people ?? []) { const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz); if (d > least || d < 3 || !this.passers.open(p) || this.holy(p) || p.doing === 'sit') continue; const off = Math.atan2(dx, dz) - h.heading; if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > .75 || this.city.solids.ray({x: h.x, y: h.y + .7, z: h.z}, {x: p.x, y: p.y + .7, z: p.z}) < .97) continue; least = d; best = p; }
      return best;
    };
    let result = 'there', legs = 0;
    try {
      while (legs++ < 30) {
        const goal = place ? place.at : this.somewhere(wild), route = body.ways.drive([h.x, h.z], h.heading, goal); if (!route || route.line.length < 2) { result = place ? 'stuck' : 'over'; if (place) break; continue; }
        result = yield* body.follow([[h.x, h.z], ...route.line], {top: wild ? 1.1 : .92, ahead: prey, each, on: !place}); if (result === 'over' || result === 'stuck' || place && result === 'there') break;
      }
    } finally { body.wild = false; body.shoo = null; }
    const more = struck ? [`, and ran over ${struck}`, `، ودهست ${struck}`] : ['', ''];
    if (body.mode === 'drive' && Math.abs(h.speed) > .5) yield* body.brake();
    if (result === 'stuck') { yield* body.leave(); return no(`The car got stuck${more[0]}`, `علقت السيارة${more[1]}`); }
    return place ? yes(`Drove to the ${place.name}${more[0]}`, `قدت إلى ${place.arabic}${more[1]}`) : yes(`Drove around${more[0]}`, `تجولت بالسيارة${more[1]}`);
  }
  somewhere(wild) {
    const {lanes} = this.city.plan, {at} = this.body, crowd = wild ? (this.passers?.people ?? []).filter(p => this.passers.open(p) && !this.holy(p) && p.doing !== 'sit' && far(p, at) > 18 && far(p, at) < 130) : []; if (crowd.length) { const p = crowd[Math.floor(this.boss.random() * crowd.length)]; return [p.x, p.z]; }
    const long = lanes.filter(l => l.junction === undefined && Math.abs(Math.hypot(l.line[0][0] - at.x, l.line[0][1] - at.z) - 110) < 60), l = long[Math.floor(this.boss.random() * long.length)] ?? lanes[0]; return l.line[l.line.length >> 1];
  }
  *leave_car() { if (this.body.mode !== 'drive') return no('I am on foot', 'أنا أمشي'); yield* this.body.leave(); return yes('Got out', 'نزلت من السيارة'); }

  // ---- everything else

  *go({to, run = false}) {
    const {body, boss, city: {plan, traffic}} = this, key = String(to ?? 'busy').toLowerCase(), pace = run ? PACE.run : PACE.brisk;
    if (key === 'busy' || !to) { yield* this.busy(); return yes('Went where the people are', 'ذهبت إلى حيث الناس'); }
    const place = plan.places.find(p => p.id === key || p.name.toLowerCase() === key), shop = boss.shops().find(s => s.id === key), car = traffic?.cars.get(to), one = place || shop || car ? null : this.who(to), name = place ? {en: `the ${place.name}`, ar: place.arabic} : shop ? {en: `the ${shop.name.en}`, ar: shop.name.ar} : car ? {en: 'a car', ar: 'سيارة'} : one?.name; if (!name) return no(`Do not know where "${String(to).slice(0, 30)}" is`, `لا أعرف أين «${String(to).slice(0, 30)}»`);
    if (body.mode === 'drive' && place) return yield* this.drive({to: place.id});
    if (body.mode === 'drive') yield* body.leave();
    const goal = place ? () => ({x: place.at[0], z: place.at[1]}) : shop ? () => shop.front : car ? () => car : one.here;
    return (yield* body.reach(goal, {near: place ? 2.5 : car ? 3 : 1.9, pace, time: 200})) ? yes(`Went to ${name.en}`, `وصلت إلى ${name.ar}`) : no(`Did not get to ${name.en}`, `لم أصل إلى ${name.ar}`);
  }
  *follow({who, seconds = 14}) {
    const one = yield* this.find(who), {body, boss} = this; if (!one) return NOBODY; const end = boss.time + Math.min(60, seconds);
    while (boss.time < end && one.here()) { if (!(yield* body.reach(one.here, {near: 2.6, pace: PACE.brisk, time: 30}))) break; yield* body.wait(.6, one.here); }
    return yes(`Followed ${one.name.en}`, `تبعت ${one.name.ar}`);
  }
  *say({text, who}) {
    const one = who ? this.who(who) : null, {body} = this; if (one && body.mode === 'walk') { yield* body.reach(one.here, {near: 2.4, time: 25}); yield* body.turn(one.here); }
    body.say(text); if (body.mode === 'walk') yield* body.act('speech', 1.4, one?.here); yield* body.wait(Math.min(5, 1 + String(text ?? '').length * .05), one?.here);
    return yes(`Said: ${text}`, `قلت: ${text}`);
  }
  *sit({seconds = 14}) {
    const {body, city: {seats}} = this, {at} = body; if (body.mode === 'drive') yield* body.leave();
    const seat = body.mode === 'sit' ? body.seat : seats.near(at.x, at.z, 45).find(s => !s.by && s.kind === 'bench'); if (!seat) return no('Found no bench', 'لم أجد مقعدًا');
    if (body.mode !== 'sit' && !(yield* body.sit(seat))) return no('Did not get to the bench', 'لم أصل إلى المقعد');
    yield* body.wait(Math.min(90, seconds)); return yes('Sat down for a while', 'جلست قليلًا');
  }
  *show({what, seconds = 6}) { const id = SHOWS.includes(what) ? what : 'folds', {body} = this; yield* body.act(id, Math.min(30, ['cheer', 'clap', 'point', 'thumbs', 'bow', 'wave', 'yes', 'no', 'speech'].includes(id) ? 2.6 : seconds)); return yes(`Showed: ${id}`, `حركة: ${id}`); }
  *give({who, coins = 20}) {
    const one = yield* this.find(who), {body, ledger} = this, n = Math.max(1, Math.round(Math.min(coins, 5000))); if (!one) return NOBODY; if (ledger.has.money < n) return no('I do not have that much', 'لا أملك هذا المبلغ');
    if (!(yield* body.reach(one.here, {near: 1.4, time: 30}))) return no(`${one.name.en} went away`, `ذهب ${one.name.ar}`);
    if (one.p) this.passers.notice(body.at, 'wave', this.city.clock.time); yield* body.act('grabs', .9, one.here); ledger.spend(n); this.boss.noise('coins', body.at);
    return yes(`Gave ${one.name.en} ${n} coins`, `أعطيت ${one.name.ar} ${n} عملة`);
  }
  *call({text}) { const {body, boss} = this; boss.phones(text); if (body.mode === 'walk') yield* body.act('phone', Math.min(8, 2.5 + String(text ?? '').length * .05)); return yes('Phoned the admin', 'اتصلت بالمدير'); }
  *wait({seconds = 4}) { const {body} = this; if (body.mode === 'walk') yield* body.act('around', Math.min(40, seconds)); else yield* body.wait(Math.min(40, seconds)); return yes('Looked about', 'نظرت حولي'); }
}
export {far};
