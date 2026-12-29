// Day 3. Shape the face: one face close up. Other faces from the same sliders, four sliders pushed both ways,
// eight feelings a beat apart. Every picture of her is the app's own face with that slider at that place.
import {endCard, headline, paper, pencil, slate} from '../kit.js';
import {b, BEAT, clamp, E, h, lerp, Player, W} from '../rt.js';

const SLIDERS = [['slider0', 'Nose.'], ['slider1', 'Jaw.'], ['slider2', 'Eyes.'], ['slider3', 'Lips.']];

export default {
  title: 'Shape the face',
  shots: ['morph', ...SLIDERS.map(s => s[0]), 'feel'],
  build(reel, {metas, dir}) {
    const END = b(26.5), on = paper(reel, {color: '#f2b89a', until: END + .6});
    const back = h('div.layer'), mid = h('div.layer', {style: {transformOrigin: '540px 1000px'}}), front = h('div.layer');
    on.append(back, mid, front);
    slate(reel, front, {day: 3});
    const film = shot => { const p = new Player(reel, `${dir}/${shot}`, metas[shot]); Object.assign(p.canvas.style, {left: '0px', top: '480px'}); mid.append(p.canvas); return p; };
    const nudge = t => reel.fromTo(mid, {s: 1.03}, {s: 1}, t, .24, E.expo);

    // 0 s: her face becomes other faces, one a beat, and her own again. It is all the same sliders.
    const morph = film('morph'), {each, faces} = metas.morph.facts;
    const turn = (start, from = 0) => t => { const k = clamp(Math.floor((t - start) / BEAT), 0, faces - 1 - from); return (from + k) * each + Math.min(each - 1, Math.floor((t - start - k * BEAT) * 30)); };
    morph.play(0, {frame: turn(0)});
    reel.show(morph.canvas, 0, b(5));
    for (let k = 0; k < faces; k++) reel.cue('pop', b(k), {note: 69 + [0, 3, 5, 7, 10][k]});
    const hook = headline(reel, back, ['One face.', '66 sliders.'], {y: 296, size: 150, at: -1, step: 1.5});
    pencil(reel, back, hook.words[1][0], {at: b(2.5), until: b(5), pad: [18, 2]});
    hook.out(b(5) - .12);

    // 2.5 s: four of the sliders, each pushed to one end, to the other, and back to where she had it
    const card = h('div.slider', {style: {left: '64px', top: '1322px', width: '848px'}}), name = h('div.name'), ends = h('div.ends'), knob = h('div.knob'), track = h('div.track', knob);
    card.append(name, ends, track);
    front.append(card);
    reel.show(card, b(5), b(13) + .4).from(card, {y: 700}, b(5), .45).to(card, {y: 700}, b(13), .35, E.in3).cue('whoosh', b(5), {dur: .3});
    const pushes = [];
    SLIDERS.forEach(([shot, word], i) => {
      const t = b(5 + i * 2), {rest, name: label, low, high} = metas[shot].facts, n = metas[shot].frames - 1, face = film(shot);
      const moves = [[t + .05, rest, 1, .35], [t + b(.75), 1, -1, .4], [t + b(1.5), -1, rest, .24]];
      const amount = time => { let v = rest; for (const [at, a, z, d] of moves) if (time >= at) v = lerp(a, z, E.io3(clamp((time - at) / d))); return v; };
      face.play(t, {frame: time => (amount(time) + 1) / 2 * n});
      reel.show(face.canvas, t, t + b(2));
      pushes.push({t, amount, label, ends: `${low} · ${high}`});
      moves.forEach(([at, a, z, d]) => reel.cue('slide', at, {dur: d, up: z > a}));
      headline(reel, back, [word], {y: 296, size: 172, at: t}).out(t + b(2) - .12, {gone: .16});
    });
    let shown = null;
    reel.hook(t => {
      let now = pushes[0];
      for (const p of pushes) if (t >= p.t) now = p;
      if (now !== shown) { shown = now; name.textContent = now.label; ends.textContent = now.ends; }
      knob.style.transform = `translateX(${((now.amount(t) + 1) / 2 * (848 - 112)).toFixed(2)}px)`;
    });

    // 6.5 s: eight of the feelings, a beat each
    const feel = film('feel'), F = b(13), {each: step, names} = metas.feel.facts;
    feel.play(F, {frame: t => { const k = clamp(Math.floor((t - F) / BEAT), 0, names.length); return k * step + Math.min(step - 1, Math.floor((t - F - k * BEAT) * 30)); }});
    reel.show(feel.canvas, F, b(21.5));
    const count = h('div.count', {style: {right: `${W - 912}px`, top: '640px'}});
    back.append(count);
    reel.show(count, F, b(21));
    names.forEach((word, i) => {
      headline(reel, back, [`${word}.`], {y: 296, size: 172, at: F + b(i)}).out(F + b(i + 1) - .1, {gone: .14});
      nudge(F + b(i));
    });
    let said = null;
    reel.hook(t => { const text = `0${clamp(Math.floor((t - F) / BEAT) + 1, 1, names.length)} / 39`; if (text !== said) count.textContent = said = text; });

    // 10.7 s: what there is, counted; and the faces go round once more
    const again = film('morph');
    again.play(b(21.5), {frame: turn(b(21.5))});
    reel.show(again.canvas, b(21.5), END + .6);
    const all = headline(reel, back, ['66 sliders.', '39 feelings.', '68 muscles.'], {y: 292, size: 100, at: b(21.5), step: b(1)});
    pencil(reel, back, all.lines[2], {at: b(24.4), kind: 'under', pad: [0, 0]});
    for (let k = 0; k < faces; k++) reel.cue('pop', b(21.5 + k), {note: 69 + [0, 3, 5, 7, 10][k]});

    // 13.2 s: the card
    return endCard(reel, {at: END, day: 3, next: 'Make them move.'});
  }
};
