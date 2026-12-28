// Everything in the town that one can sit on. Whoever puts up a bench says where its seats are; whoever wants to sit asks here.
const GRID = 12, key = (x, z) => `${Math.floor(x / GRID)},${Math.floor(z / GRID)}`;

export class Seats {
  constructor() { this.all = new Map(); this.cells = new Map(); }

  /** id: the same for all players, such as `t12-0` (thing 12 of the plan, first seat); at: [x, y, z] of the seat's top in its middle; heading: where one looks; kind: 'bench' | 'chair' | 'swing' | 'lounger' | 'ledge'; back: metres from that middle to a back rest, or null; rests: arm rests [{x: metres to the left, line: [[ahead, above the seat], ...]}], or with `thick` the two chains of a swing, from below to above. */
  add({id, at, heading, kind = 'bench', front = .45, back = null, rests = []}) {
    const seat = {id, at, heading, kind, front, back, rests, by: null}; // by: 'me', a player's id, 'passer', or null
    this.all.set(id, seat);
    const k = key(at[0], at[2]); let list = this.cells.get(k); if (!list) this.cells.set(k, list = []);
    list.push(seat);
    return seat;
  }
  remove(id) { const seat = this.all.get(id); if (!seat) return; this.all.delete(id); const list = this.cells.get(key(seat.at[0], seat.at[2])); list?.splice(list.indexOf(seat), 1); }
  get(id) { return this.all.get(id) ?? null; }

  /** Seats within r metres, the nearest first. */
  near(x, z, r = 2) {
    const out = [];
    for (let i = Math.floor((x - r) / GRID); i <= Math.floor((x + r) / GRID); i++) for (let j = Math.floor((z - r) / GRID); j <= Math.floor((z + r) / GRID); j++) for (const seat of this.cells.get(`${i},${j}`) ?? []) { const far = Math.hypot(seat.at[0] - x, seat.at[2] - z); if (far <= r) out.push({seat, far}); }
    return out.sort((a, b) => a.far - b.far).map(o => o.seat);
  }
}
