// Day 6. Take them anywhere: eight people, one for every place a file can go; the list of places grows on the left.
import {cast, endCard, headline, paper, pencil, slate} from '../kit.js';
import {b, E, h} from '../rt.js';

/** [shot, the place in big words, its name in the list, the file] as the app's read-me says them */
const WAYS = [['unity', ['Unity.'], 'Unity', 'FBX'], ['unreal', ['Unreal', 'Engine.'], 'Unreal Engine', 'FBX'], ['godot', ['Godot.'], 'Godot', 'GLB'], ['blender', ['Blender.'], 'Blender', 'GLB'],
  ['web', ['The web.'], 'The web', 'GLB'], ['vrm', ['Avatar', 'apps.'], 'Avatar apps', 'VRM'], ['usdz', ['iPhone', 'and iPad.'], 'iPhone, iPad', 'USDZ'], ['png', ['A picture.'], 'A picture', 'PNG']];

export default {
  title: 'Take them anywhere',
  shots: ['hook', ...WAYS.map(w => w[0])],
  build(reel, {metas, dir}) {
    const END = b(27), on = paper(reel, {color: '#a9cde2', until: END + .6});
    const back = h('div.layer'), mid = h('div.layer'), front = h('div.layer');
    on.append(back, mid, front);
    slate(reel, front, {day: 6});
    const crew = cast(reel, mid, {x: 706, y: 1570, scale: .95, dir}), swap = t => reel.fromTo(crew.el, {s: .985}, {s: .95}, t, .24, E.expo).cue('shutter', t);

    // 0 s: a person, and the files she can leave as
    const first = crew.add('hook', metas.hook, {fade: true});
    first.play(0).play(b(21));
    reel.show(first.canvas, 0, b(5)).show(first.canvas, b(21), END + .6);
    const hook = headline(reel, back, ['Take them', 'anywhere.'], {y: 296, size: 160, at: -1, step: 1.5});
    pencil(reel, back, hook.words[1][0], {at: b(2.4), until: b(5), pad: [20, 2]});
    const tags = h('div.tags', {style: {left: '64px', top: '640px'}}, ['.fbx', '.glb', '.vrm', '.usdz', '.png'].map(t => h('span', t)));
    back.append(tags);
    [...tags.children].forEach((tag, i) => reel.show(tag, b(3) + i * .12, b(5)).from(tag, {y: 40, o: 0}, b(3) + i * .12, .3, E.expo).cue('pop', b(3) + i * .12, {note: 72 + [0, 2, 4, 7, 9][i]}).to(tag, {y: -30, o: 0}, b(5) - .2 + i * .02, .18, E.in3));
    hook.out(b(5) - .12);

    // 2.5 s: eight places, a second each; every one is added to the list with the file it gets
    const list = h('div.ways', {style: {left: '64px', top: '650px', width: '340px'}}, h('div.title', 'Files made for'));
    back.append(list);
    reel.show(list, b(5.9), END + .6).from(list.firstChild, {o: 0}, b(5.9), .3);
    WAYS.forEach(([shot, name, short, file], i) => {
      const t = b(5 + i * 2), film = crew.add(shot, metas[shot], {fade: true});
      film.play(t);
      reel.show(film.canvas, t, t + b(2));
      swap(t);
      headline(reel, back, name, {y: 296, size: 150, at: t, step: .12}).out(t + b(2) - .14, {gone: .16});
      const mark = h('span.tick'), row = h('div.way', mark, h('span', short), h('em', file));
      list.append(row);
      reel.show(row, t + b(1)).from(row, {x: -50, o: 0}, t + b(1), .3, E.expo).cue('tick', t + b(1));
      pencil(reel, mark, {x: 0, y: 0, w: 34, h: 34}, {at: t + b(1) + .08, dur: .2, kind: 'tick', pad: [0, 0], width: 7, sound: null});
    });

    // 10.5 s: what it comes to
    swap(b(21));
    const all = headline(reel, back, ['Make once.', 'Use anywhere.'], {y: 296, size: 150, at: b(21), step: b(1)});
    pencil(reel, back, all.lines[1], {at: b(23), kind: 'under', pad: [0, 0]});

    // 13.5 s: the card
    return endCard(reel, {at: END, day: 6, next: 'Write it in Arabic.'});
  }
};
