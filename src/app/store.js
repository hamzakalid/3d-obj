// The current character with undo and redo.
//
// state: {text, seed, choices, chips, notes} from the words, `spec` (docs/DATA.md), `scene`: {paper, light} it is shown in,
// and `six`: [{seed, spec}], the people on the contact sheet (spec: only once somebody changed it).
export class Store extends EventTarget {
  past = [];
  future = [];
  state = null;

  /** Replaces the state. `live` changes (a slider being dragged) become one undo step at `commit`. */
  set(state, {live = false} = {}) {
    if (live) this.before ??= this.state;
    else {
      const last = this.before ?? this.state;
      this.before = null;
      if (last && JSON.stringify(last) !== JSON.stringify(state)) { // else there would be nothing to see when it is undone
        this.past.push(last);
        this.past.splice(0, this.past.length - 100);
        this.future = [];
      }
    }
    this.state = state;
    this.tell(live);
  }

  /** Changes the person by hand: `change` gets a copy of the spec to alter, or is a patch for the state: {scene: {light: 'sunset'}}. */
  edit(change, options) {
    if (typeof change === 'function') {
      const spec = structuredClone(this.state.spec);
      change(spec);
      this.set({...this.state, spec}, options);
    } else this.set({...this.state, ...change, ...(change.scene && {scene: {...this.state.scene, ...change.scene}})}, options);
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
