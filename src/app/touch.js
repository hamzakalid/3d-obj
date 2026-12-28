// Touch the person: the part under the pointer gets an outline and its name, and a click opens where it is changed.
import {h} from './dom.js';

const PANEL = {hair: 'hair', beard: 'hair', brows: 'hair', eyes: 'face', face: 'face', body: 'body', hands: 'body', wear: 'clothes', object: 'moves'};

/** called(hit): what to call it, if not by the name in the catalogue. */
export function touchable({viewer, pick, overlay, open, called}) {
  const {canvas, stage} = viewer, label = h('div.pointed', {hidden: true});
  overlay.append(label);
  let inside = false, asked = 0;

  const clear = () => {
    asked++;
    label.hidden = true;
    canvas.style.cursor = '';
    pick.outline(null);
  };
  const name = (hit, e) => {
    if (!hit) return clear();
    pick.outline(hit);
    label.textContent = called(hit) ?? hit.name;
    label.hidden = false;
    canvas.style.cursor = 'pointer';
    const {left, top, width} = canvas.getBoundingClientRect(), room = width - label.offsetWidth - 72; // the view tools are at the right
    label.style.transform = `translate(${Math.max(8, Math.min(e.clientX - left + 18, room))}px, ${Math.max(8, e.clientY - top - 40)}px)`;
  };

  canvas.addEventListener('pointermove', async e => {
    if (e.pointerType !== 'mouse' || e.buttons) return e.buttons && clear();
    inside = true;
    const job = ++asked, hit = await pick.at(e.clientX, e.clientY).catch(() => null);
    if (job === asked && inside) name(hit, e);
  });
  canvas.addEventListener('pointerleave', () => { inside = false; clear(); });
  canvas.addEventListener('click', async e => {
    if (stage.dragged) return;
    const hit = await pick.at(e.clientX, e.clientY).catch(() => null);
    if (!hit) return;
    name(hit, e); // a finger does not hover, so it sees only now what it touched
    open(PANEL[hit.part], hit);
    const job = ++asked;
    label.hidden = e.pointerType === 'mouse';
    setTimeout(() => { if (job === asked) clear(); }, 900);
  });
}
