/** Tells whoever listens. on() gives back the function that stops it. */
export class Events {
  #all = new Map();
  on(name, fn) {
    if (!this.#all.has(name)) this.#all.set(name, new Set());
    this.#all.get(name).add(fn);
    return () => this.#all.get(name)?.delete(fn);
  }
  tell(name, detail) { for (const fn of [...this.#all.get(name) ?? []]) fn(detail); }
}
