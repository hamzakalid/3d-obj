// Day 1. This person was typed: the sentence is taken apart and put together again, a word at a time.
import {cast, endCard, field, gloss, headline, paper, pencil, ruler, slate} from '../kit.js';
import {b, E, h} from '../rt.js';

const STEPS = ['old man', 'old man, pirate', 'old man, pirate, white beard', 'old man, pirate, white beard, green coat', 'old man, pirate, white beard, green coat, dancing'];

export default {
  title: 'Type words, get a person',
  shots: ['step0', 'step1', 'step2', 'step3', 'dance'],
  build(reel, {metas, dir}) {
    const END = b(31), on = paper(reel, {color: '#6fb3c4', until: END + .6});
    const back = h('div.layer'), mid = h('div.layer'), front = h('div.layer');
    on.append(back, mid, front);
    slate(reel, front, {day: 1});

    const crew = cast(reel, mid, {x: 650, y: 1570, scale: .84, dir});
    const steps = [0, 1, 2, 3].map(i => crew.add(`step${i}`, metas[`step${i}`], {fade: true})), dance = crew.add('dance', metas.dance, {fade: true});
    const swap = t => reel.fromTo(crew.el, {s: .935}, {s: .9}, t, .24, E.expo).cue('shutter', t);

    // 0 s: the finished person, and what is special about him
    const hook = headline(reel, back, ['This person', 'was typed.'], {y: 296, size: 160, at: -1, step: 1.5});
    pencil(reel, back, hook.words[1][1], {at: b(2.4), until: b(5), pad: [22, 2]});
    hook.out(b(5) - .12);
    dance.play(0, {from: 0});
    reel.show(dance.canvas, 0, b(5.5));

    // 2.5 s: the sentence he was made from, taken back word by word
    const box = field(reel, front, {y: 300});
    box.say(STEPS[4], b(5) - .01, 0);
    reel.from(box.all, {y: -460}, b(5), .45).show(box.all, b(5), b(20) + .4).to(crew.el, {s: .9}, b(5), .45).cue('whoosh', b(5), {dur: .3});
    [3, 2, 1, 0].forEach((i, k) => {
      const t = b(5.5 + k * .5);
      box.say(STEPS[i], t, .08);
      steps[i].play(t, {from: 0});
      reel.show(steps[i].canvas, t, t + b(.5));
      swap(t);
    });
    box.say('', b(7.5), .08);
    reel.cue('shutter', b(7.5));

    // 4 s: and typed again. Each word lands on the beat, and the reader says how it took it.
    const read = gloss(reel, front, {x: 64, y: 640, w: 330}), chips = metas.dance.facts.chips;
    reel.show(read.el, b(9), b(20) + .5);
    const rows = [];
    STEPS.forEach((text, i) => {
      const type = b(8 + i * 2), land = type + b(1), who = i < 4 ? steps[i] : dance;
      box.say(text, type, .4);
      who.play(land, {from: 0});
      reel.show(who.canvas, land, i < 4 ? land + b(2) : END + .6);
      swap(land);
      for (const [k, chip] of chips.filter(c => text.includes(c.text) && !(STEPS[i - 1] ?? '').includes(c.text)).entries()) rows.push(read.add(chip.text, chip.label, land + k * .12));
    });

    // 10 s: the camera walks around him. What a person is made of, a word a beat.
    reel.to(box.all, {y: -460}, b(20), .32, E.in3);
    rows.forEach((row, i) => reel.to(row, {x: -520}, b(20) + i * .03, .3, E.in3));
    reel.to(crew.el, {x: -100, s: .92}, b(20), .6, E.expoIO).cue('whoosh', b(20), {dur: .35});
    ruler(reel, back, {floor: 1570, metre: dance.metre * .92, cm: metas.dance.facts.heightCm, at: b(20.5), until: b(26)});
    ['A face.', 'A body.', 'Hair.', 'Clothes.', 'A movement.'].forEach((word, i) => headline(reel, back, [word], {y: 300, size: 172, at: b(21 + i)}).out(b(22 + i) - .1, {gone: .2}));
    const all = headline(reel, back, ['All from', 'one sentence.'], {y: 292, size: 150, at: b(26.5), step: b(1)});
    pencil(reel, back, all.lines[1], {at: b(28.5), kind: 'under', pad: [0, 0]});

    // 15.5 s: the card
    return endCard(reel, {at: END, day: 1, next: 'Same words. Six people.'});
  }
};
