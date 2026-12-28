// The Save window: a picture, or a 3D file.
import {controls, searchItems} from './controls.js';
import {dialog} from './dialogs.js';
import {h} from './dom.js';
import {picky, saveFile} from './share.js';

const SHAPES = {portrait: ['Portrait', 1200, 1600], square: ['Square', 1600, 1600], tall: ['Tall', 1080, 1920], wide: ['Wide', 1920, 1080]};

const fileName = text => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 5).join('-') || 'person';

async function zipped(bytes, name) {
  const {zipSync} = await import('three/addons/libs/fflate.module.js');
  return new Blob([zipSync({[name]: [new Uint8Array(bytes), {level: 0}]})], {type: 'application/zip'});
}

export function saveWindow({store, viewer, library, paper, anim}) {
  const {node, body, open} = dialog('Save this person', 'save'), ui = controls(store);
  let shape = 'portrait', clear = false;
  const preview = h('div.preview', {'aria-hidden': 'true'});

  const shoot = scale => {
    const [, width, height] = SHAPES[shape];
    return viewer.stage.snapshot({
      width: Math.round(width * scale), height: Math.round(height * scale), backdrop: clear ? null : (c, w, h) => paper.paint(c, w, h)
    });
  };
  const show = () => { preview.classList.toggle('clear', clear); preview.replaceChildren(shoot(.25)); };
  const shapes = ui.choice({
    label: 'Shape', options: Object.entries(SHAPES).map(([id, [name]]) => [id, name]), get: () => shape, choose: id => { shape = id; show(); }
  });
  const background = ui.toggle({label: 'Transparent background', get: () => clear, set: on => { clear = on; show(); }});
  const outcome = h('p.hint', {role: 'status'}), large = h('div.large');
  const picture = h('button.button.primary', {type: 'button', onclick: async () => {
    picture.disabled = true;
    outcome.textContent = '';
    large.replaceChildren();
    try {
      const blob = await new Promise((done, fail) => shoot(1).toBlob(b => b ? done(b) : fail(new Error('No picture')), 'image/png'));
      const {saved, why} = await saveFile(blob, `${fileName(store.state.text)}.png`);
      outcome.textContent = saved ? 'Picture saved.' : why ?? 'If no file arrived, the page around this one does not allow saving. Press and hold the picture below, or right-click it, to save it yourself.';
      if (!saved) large.replaceChildren(h('img', {src: URL.createObjectURL(blob), alt: 'The finished picture', onload: e => URL.revokeObjectURL(e.target.src)}));
    } catch (error) {
      console.error(error);
      outcome.textContent = 'The picture could not be made. Close other tabs that use a lot of memory, then save again.';
    }
    picture.disabled = false;
  }}, 'Save picture');

  const chosen = new Set(), clips = h('ul.clips'), count = h('p.hint', {role: 'status'});
  const tell = () => { count.textContent = chosen.size ? `${chosen.size} of ${anim.length} movements go into the file.` : 'No movement: the person stands in the rest pose.'; };
  const fill = text => clips.replaceChildren(...searchItems(anim, text).sort((a, b) => chosen.has(b.id) - chosen.has(a.id)).map(i => h('li', h('label.check',
    h('input', {type: 'checkbox', checked: chosen.has(i.id), onchange: e => { chosen[e.target.checked ? 'add' : 'delete'](i.id); tell(); }}), h('span', i.name)))));
  const find = ui.search({label: 'Movements to include', hint: 'wave, run, sit', onsearch: fill});
  const progress = h('p.hint', {role: 'status'});
  const model = h('button.button.primary', {type: 'button', onclick: async () => {
    model.disabled = true;
    progress.textContent = 'Preparing the 3D file…';
    viewer.rest(true);
    try {
      const {exportGlb} = await import('../engine/export.js');
      const {glb, notes} = await exportGlb(library, store.state.spec, {
        clips: [...chosen], onStep: text => { progress.textContent = text; }
      });
      const name = fileName(store.state.text), size = `${(glb.byteLength / 1e6).toFixed(1)} MB`;
      // Pages that save files in this one's stead let zip files through, but no GLB.
      const {saved, why} = picky() ? await saveFile(await zipped(glb, `${name}.glb`), `${name}.zip`)
        : await saveFile(new Blob([glb], {type: 'model/gltf-binary'}), `${name}.glb`);
      progress.textContent = saved ? [`Saved, ${size}.`, picky() && 'Unpack the zip file to get the GLB file.', ...notes].filter(Boolean).join(' ')
        : why ?? `The file is ready (${size}). If it did not arrive, the page around this one does not allow saving: open Anybody on its own to get 3D files.`;
    } catch (error) {
      console.error(error);
      progress.textContent = 'The 3D file could not be made. Check the connection, then save again.';
    }
    viewer.rest(false);
    model.disabled = false;
  }}, 'Save 3D file');

  body.append(
    h('section', h('h3', 'Picture'), h('div.shot', preview, h('div', shapes.node, background.node, h('p.hint', 'Shows what is on the stage now. Turn or zoom first to change it.'), picture, outcome)), large),
    h('section', h('h3', '3D file (GLB)'),
      h('p', 'Body, clothes, hair, textures, skeleton, face shapes and movements in one file. It opens in Blender and Unreal Engine as it is, and in Unity with its free glTFast package.'),
      find.node, clips, count, model, progress));

  return {
    open() {
      chosen.clear();
      if (store.state.spec.animation) chosen.add(store.state.spec.animation);
      find.input.value = '';
      fill('');
      tell();
      progress.textContent = outcome.textContent = '';
      large.replaceChildren();
      shapes.sync();
      background.sync();
      open();
      show();
    }, node
  };
}
