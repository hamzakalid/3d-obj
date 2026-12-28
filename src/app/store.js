// The current character with undo and redo.
export class Store extends EventTarget {
  past = [];
  future = [];
  state = null;

  /** Replaces the state. `live` changes (a slider being dragged) become one undo step at `commit`. */
  set(state, {live = false} = {}) {
    if (live) this.before ??= this.state;
    else {
      const last = this.before ?? this.state;
      if (last) this.past.push(last);
      this.past.splice(0, this.past.length - 100);
      this.future = [];
      this.before = null;
    }
    this.state = state;
    this.tell(live);
  }

  /** Changes the spec by hand: `change` gets a copy to alter. */
  edit(change, options) {
    const spec = structuredClone(this.state.spec);
    change(spec);
    this.set({...this.state, spec}, options);
  }

  commit() {
    if (this.before) this.set(this.state);
  }

  undo() { this.step('past', 'future'); }
  redo() { this.step('future', 'past'); }

  step(from, to) {
    this.commit(); // a change still being dragged is a step of its own and ends the redo list
    if (!this[from].length) return;
    this[to].push(this.state);
    this.state = this[from].pop();
    this.tell(false);
  }

  tell(live) { this.dispatchEvent(new CustomEvent('change', {detail: {live}})); }
}
