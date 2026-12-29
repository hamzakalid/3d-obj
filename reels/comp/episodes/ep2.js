// Day 2. Same words, six people: a contact sheet of six, six more, and six more; the red pencil picks one.
import {button, cast, endCard, field, gloss, headline, paper, pencil, says, sheet, slate} from '../kit.js';
import {b, E, h, H, W} from '../rt.js';

const TEXT = 'young woman, red curly hair, green jumper, waving', PICK = [2, 4]; // sheet, frame

export default {
  title: 'Same words, six people',
  shots: [...[0, 1, 2].flatMap(s => [0, 1, 2, 3, 4, 5].map(i => `s${s}c${i}`)), 'hero'],
  build(reel, {metas, dir}) {
    const END = b(27), on = paper(reel, {color: '#f0d15a', until: END + .6});
    const back = h('div.layer'), mid = h('div.layer'), chosen = h('div.paper.layer'), front = h('div.layer');
    on.append(back, mid, chosen, front);
    slate(reel, front, {day: 2});

    // 0 s: six people are there at once, and the words say what is special about them
    const roll = sheet(reel, mid, {y: 630, dir}), DEAL = [-.34, b(9.5), b(12.5)], made = [];
    DEAL.forEach((start, s) => made.push(roll.cells.map((cell, i) => {
      const at = start + i * (s ? .07 : .12), one = cell.add(`s${s}c${i}`, metas[`s${s}c${i}`], at, {label: s * 6 + i + 1});
      one.at = at;
      one.player.play(at, {swing: true});
      if (s) reel.until(made[s - 1][i].frame, at + .3).cue('tick', at);
      else reel.cue('pop', Math.max(0, at), {note: 72 + [0, 2, 4, 7, 9, 12][i]});
      return one;
    })));
    const hook = headline(reel, back, ['Same words.', 'Six people.'], {y: 296, size: 150, at: -1, step: 1.5});
    pencil(reel, back, hook.words[1][0], {at: b(2.5), until: b(5), pad: [18, 2]});
    hook.out(b(5) - .12);

    // 2.5 s: the words they were all made from, and the button that deals six more
    const box = field(reel, front, {y: 292, size: 50});
    box.say(TEXT, b(5.6), .9);
    const more = button(reel, front, {x: 64, y: 538, label: 'Six more'}), count = h('div.count', {style: {right: `${W - 912}px`, top: '552px'}});
    front.append(count);
    says(reel, count, [[0, '6 people'], [DEAL[1], '12 people'], [DEAL[2], '18 people']]);
    const tools = [...box.all, more.el, count];
    reel.from(box.all, {y: -460}, b(5), .45).cue('whoosh', b(5), {dur: .3}).from([more.el, count], {y: 30, o: 0}, b(7.6), .3).show(box.all, b(5), b(15) + .4).show([more.el, count], b(7.6), b(15) + .4);
    pencil(reel, front, more.el, {at: b(8.4), until: b(15), pad: [16, 10], width: 7});
    more.press(DEAL[1]).press(DEAL[2]);
    reel.cue('shutter', DEAL[1]).cue('shutter', DEAL[2]);

    // 7.5 s: the red pencil marks the one that is taken, and that frame becomes the whole picture
    const GROW = b(17.5), pick = made[PICK[0]][PICK[1]], {box: frame} = roll.cells[PICK[1]];
    reel.to(tools, {y: -560}, b(15) - .1, .3, E.in3);
    const one = headline(reel, back, ['Pick one.'], {y: 296, size: 172, at: b(15)});
    pencil(reel, mid, {x: frame.x - 6, y: frame.y - 6, w: frame.w + 12, h: frame.h + 12}, {at: b(16), dur: .45, pad: [10, 10], until: GROW + .2, width: 10});
    reel.until(one.el, GROW + .7);
    const crew = cast(reel, chosen, {x: 620, y: 1590, dir}), hero = crew.add('hero', metas.hero, {fade: true});
    hero.play(GROW, {from: (GROW - pick.at) * 30, swing: true});
    reel.show(chosen, GROW)
      .fromTo(chosen, {ct: frame.y / H * 100, cb: (H - frame.y - frame.h) / H * 100, cl: frame.x / W * 100, cr: (W - frame.x - frame.w) / W * 100}, {ct: 0, cb: 0, cl: 0, cr: 0}, GROW, .7, E.expoIO)
      .fromTo(crew.el, {x: pick.floor.x - 620, y: pick.floor.y - 1590, s: pick.floor.metre / hero.metre}, {x: 0, y: 0, s: .86}, GROW, .7, E.expoIO)
      .until(roll.el, GROW + .75).cue('whoosh', GROW, {dur: .6}).cue('hit', GROW + .55);

    // 9.5 s: she is one of eighteen, and there are always six more
    const words = h('div.layer');
    chosen.prepend(words);
    const again = headline(reel, words, ['Ask again.', 'Six new people.'], {y: 296, size: 150, at: b(19.5), step: b(1)});
    pencil(reel, words, again.lines[1], {at: b(21.5), kind: 'under', pad: [0, 0]});
    const read = gloss(reel, words, {x: 64, y: 650, w: 330, title: 'All 18 came from'});
    reel.show(read.el, b(22.4));
    metas.hero.facts.chips.forEach((chip, i) => read.add(chip.text, chip.label, b(22.5 + i * .5)));

    // 13.5 s: the card
    return endCard(reel, {at: END, day: 2, next: 'Shape the face.'});
  }
};
