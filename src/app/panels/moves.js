// Moves: everything the person can do, with or without the things they need for it, and what somebody brings as a file of their own.
import {controls, searchItems} from '../controls.js';
import {h, icon, phone} from '../dom.js';
import {playButtons} from '../film.js';
import {movesFor} from '../reader.js';

const KINDS = [['', 'All'], ['own', 'Yours'], ['idle', 'Standing'], ['walk', 'Walking'], ['talk', 'Talking'], ['gesture', 'Gestures'], ['emotion', 'Feelings'], ['sit', 'Sitting'],
  ['dance', 'Dancing'], ['sport', 'Sport'], ['action', 'Action'], ['work', 'Work']];

export const panel = {
  id: 'moves', name: 'Moves', film: true,
  create(app) {
    const {store, viewer, stage, thumb, catalogues: {anim}} = app, ui = controls(store);
    let kind = '', text = '', list = [], busy = false;
    const grid = ui.gallery({label: 'Movement', get: s => s.animation, choose: id => store.edit(s => { s.animation = id; })});
    /** The move that is on comes first, then one kind after the other. */
    const fill = () => {
      const now = store.state.spec.animation, place = i => (i.id === now ? -1 : KINDS.findIndex(([id]) => id === i.category));
      const found = searchItems(list.filter(i => !kind || i.category === kind), text).sort((a, b) => place(a) - place(b));
      grid.fill(found.map(i => ({id: i.id, name: i.name, thumb: thumb('anim', i.id)})), kind === 'own' && !text ? 'Nothing of your own is here yet.' : 'No move matches. Try “wave” or “run”.');
      grid.sync(store.state.spec);
      scroll.scrollTop = 0;
      own.hidden = kind !== 'own';
      drawOwn();
    };

    // What somebody brings: a file with a skeleton that moves. Its movement is carried over to this person and stays on the device.
    const told = h('p.small', {role: 'status'});
    const chooser = h('input', {type: 'file', accept: '.fbx,.glb,model/gltf-binary,application/octet-stream', hidden: true, 'aria-label': 'A file with a movement', onchange: () => {
      const [file] = chooser.files;
      chooser.value = '';
      if (file) bring(file);
    }});
    const bringing = h('button.button', {type: 'button', onclick: () => chooser.click()}, icon('plus'), 'Bring a movement');
    const remove = h('button.link', {type: 'button', hidden: true, onclick: async () => {
      const {name} = mine();
      await app.dropMove(mine().id);
      tell(`“${name}” is off this device.`);
      bringing.focus();
    }}, 'Remove this one');
    // What a camera sees: somebody's face or body, live or in a film, made into a movement. Its room takes the place of the list.
    let room = null;
    const capturing = h('button.button', {type: 'button', onclick: () => capture(true)}, icon('camera'), 'From a camera');
    async function capture(on) {
      if (on && !room) {
        capturing.disabled = true;
        try {
          const {captureRoom} = await import('../capture.js');
          room = captureRoom(app, {back: () => capture(false)});
          node.append(room.node);
        } finally {
          capturing.disabled = false;
        }
      }
      if (!room) return;
      for (const part of [top, scroll, foot]) part.hidden = on;
      room.node.hidden = !on;
      if (on) room.open();
      else {
        room.close();
        fill();
        capturing.focus({preventScroll: true});
      }
    }
    const own = h('div.bring', {hidden: true}, h('div.row', bringing, capturing, remove), told,
      h('p.soft.small', 'A file: FBX or GLB with a skeleton that moves, for example from Mixamo. A camera: your own face and body, or a part of a film. Either is fitted to this person, feet on the ground, and stays on this device.'), chooser);
    const mine = () => anim.find(i => i.id === store.state.spec.animation && i.category === 'own');
    const tell = (words, wrong = false) => {
      told.textContent = words;
      told.classList.toggle('wrong', wrong);
    };
    function drawOwn() {
      remove.hidden = !mine() || busy;
      bringing.disabled = busy;
    }
    async function bring(file) {
      busy = true;
      drawOwn();
      tell('Reading the movement…');
      try {
        const all = await app.bringMove(file), [about] = all;
        tell(all.length > 1 ? `${all.length} movements are here: ${all.map(a => a.name).join(', ')}.`
          : about.seconds < .2 ? `“${about.name}” is here: a pose that is held.`
          : `“${about.name}” is here: ${about.loop ? 'it repeats' : 'it plays once'}, ${about.seconds < 10 ? about.seconds.toFixed(1) : Math.round(about.seconds)} seconds.`);
      } catch (error) {
        tell(error?.told ? error.message : 'This file could not be read here. Another one may work.', true); // only what the reader says itself is for the person
        if (!error?.told) console.warn(error);
      }
      busy = false;
      drawOwn();
    }
    const find = ui.search({label: 'Find a move', hint: 'wave, run, sit', onsearch: value => { text = value; fill(); }});
    const kinds = ui.choice({
      label: 'Kind of move', hideLabel: true, options: KINDS.filter(([id]) => !id || id === 'own' || anim.some(i => i.category === id)), get: () => kind, choose: id => { kind = id; fill(); }
    });
    const objects = ui.toggle({
      label: 'Objects', hint: 'A chair, phone or guitar', get: s => s.props !== false,
      set: on => store.edit(s => { if (on) delete s.props; else s.props = false; })
    });
    const talk = ui.toggle({label: 'Move lips', hint: 'As if talking, without sound', get: () => viewer.human.talking, set: on => { viewer.human.talking = on; }});

    const scroll = h('div.scroll', grid.node), top = h('div.top', find.node, kinds.node, own), foot = h('div.foot', h('div.deck', playButtons(viewer)), objects.node, talk.node);
    const node = h('div.moving', top, scroll, foot);
    /** Starts at the top, with the move that is on. */
    const reveal = () => {
      if (!grid.grid.querySelector('input:checked')) {
        kind = text = find.input.value = '';
        kinds.sync();
      }
      fill();
    };
    kinds.sync();
    return {
      node,
      sync({spec}) {
        const now = movesFor(anim, spec);
        if (now.length !== list.length || now.some((i, k) => i !== list[k])) {
          list = now;
          fill();
        } else grid.sync(spec);
        drawOwn();
        objects.sync(spec);
        talk.sync(spec);
      },
      hidden() { if (room && !room.node.hidden) capture(false); },
      /** Opens the room where a movement is made of what a camera sees. */
      capture: () => capture(true),
      shown() {
        if (!stage.zoomed) viewer.look('body');
        reveal();
        if (phone.matches) kinds.node.querySelector('input:checked')?.parentNode.scrollIntoView({block: 'nearest', inline: 'nearest'});
      },
      focus: reveal
    };
  }
};
