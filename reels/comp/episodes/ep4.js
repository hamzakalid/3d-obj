// Day 4. Make them move: one person, a new movement every second, and the same movement at any speed.
import {cast, endCard, headline, paper, pencil, slate} from '../kit.js';
import {b, E, h, W} from '../rt.js';

const MOVES = [['dance-disco', 'Disco', 'reach.'], ['guitar', 'Playing', 'the guitar.'], ['kick-spin', 'Spinning', 'kick.'], ['drums', 'Playing', 'the drums.'], ['sword-combo', 'Sword', 'combination.'],
  ['golf', 'Golf', 'swing.'], ['victory-jump', 'Jumping', 'for joy.']];
const SPEEDS = ['0.25x', '0.5x', '1x', '1.5x', '2x'];

export default {
  title: 'Make them move',
  shots: ['flip', ...MOVES.map(m => m[0]), 'speed'],
  build(reel, {metas, dir}) {
    const END = b(28), on = paper(reel, {color: '#9ed0b5', until: END + .6});
    const back = h('div.layer'), mid = h('div.layer'), front = h('div.layer');
    on.append(back, mid, front);
    slate(reel, front, {day: 4});
    const crew = cast(reel, mid, {x: 540, y: 1580, scale: 1.1, dir}), swap = t => reel.fromTo(crew.el, {s: 1.14}, {s: 1.1}, t, .24, E.expo).cue('shutter', t);

    // 0 s: he is in the air before anything is said
    const flip = crew.add('flip', metas.flip);
    flip.play(0, {from: 17, loop: [0, metas.flip.frames - 1]});
    reel.show(flip.canvas, 0, b(5));
    const hook = headline(reel, back, ['133', 'movements.'], {y: 286, size: 172, at: -1, step: 1.3});
    pencil(reel, back, hook.words[0][0], {at: b(1.6), until: b(5), pad: [22, 0]});
    const sub = h('p.sub', {style: {left: '70px', top: '640px'}}, 'One person. Pick one.');
    back.append(sub);
    reel.show(sub, b(3), b(5)).from(sub, {y: 30, o: 0}, b(3), .3).cue('tick', b(3));
    hook.out(b(5) - .12);

    // 2.5 s: seven of them, one a second; each is called by its name in the app
    const number = h('div.count', {style: {right: `${W - 912}px`, top: '640px'}});
    back.append(number);
    reel.show(number, b(5), b(19));
    MOVES.forEach(([clip, ...name], i) => {
      const t = b(5 + i * 2), film = crew.add(clip, metas[clip]);
      film.play(t);
      reel.show(film.canvas, t, t + b(2));
      swap(t);
      const words = headline(reel, back, name, {y: 296, size: 150, at: t, step: .12});
      if (i % 2) pencil(reel, back, words.lines[1], {at: t + b(1), kind: 'under', pad: [0, 0], until: t + b(2) - .1});
      else reel.cue('tick', t + b(1));
      words.out(t + b(2) - .14, {gone: .16});
    });
    let last = null;
    reel.hook(t => { const n = Math.min(7, Math.max(1, Math.floor((t - b(5)) / b(2)) + 1)), text = `0${n} / 133`; if (text !== last) number.textContent = last = text; });

    // 9.5 s: one movement, slower and faster: the speeds of the app's film strip
    const speed = crew.add('speed', metas.speed), n = metas.speed.frames, fps = metas.speed.fps, round = [0, n - 1];
    const cuts = [[b(19), 1, 2], [b(21), .5, 1], [b(23), 2, 4], [b(25), 1, 2]];
    let frame = 0;
    cuts.forEach(([at, rate], i) => {
      speed.play(at, {from: frame % n, rate, loop: round});
      frame += ((cuts[i + 1]?.[0] ?? END + 1) - at) * fps * rate;
    });
    reel.show(speed.canvas, b(19), END + .6);
    swap(b(19));
    const dial = h('div.dial', {style: {left: '64px', top: '604px'}}, SPEEDS.map(s => h('span', s)));
    back.append(dial);
    reel.show(dial, b(19), b(25)).from([...dial.children], {y: 24, o: 0}, b(19), .3);
    cuts.slice(0, 3).forEach(([at, , which], i) => pencil(reel, dial, dial.children[which], {at: at + (i ? 0 : .2), dur: .3, pad: [12, 8], width: 7, until: cuts[i + 1][0]}));
    [['Any', 'speed.'], ['Slow it', 'down.'], ['Speed it', 'up.']].forEach((lines, i) => {
      const t = b(19 + i * 2), words = headline(reel, back, lines, {y: 296, size: 150, at: t, step: .12});
      words.out(t + b(2) - .14, {gone: .16});
      if (i) swap(t);
    });

    // 12.5 s: what it comes to
    reel.to([...dial.children], {y: -30, o: 0}, b(25) - .2, .2, E.in3);
    const all = headline(reel, back, ['133 movements.', 'Zero keyframes.'], {y: 296, size: 150, at: b(25), step: b(1)});
    pencil(reel, back, all.lines[1], {at: b(26.6), kind: 'under', pad: [0, 0]});
    swap(b(25));

    // 14 s: the card
    return endCard(reel, {at: END, day: 4, next: 'Set the scene.'});
  }
};
