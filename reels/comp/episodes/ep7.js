// Day 7. Write it in Arabic: three Arabic sentences, then two languages in one, then words spelt wrong.
// What is written under each word is what the app's reader made of it.
import {cast, endCard, field, gloss, headline, paper, pencil, slate} from '../kit.js';
import {b, E, h} from '../rt.js';

/** [shot, the second its sentence is begun, the words over it] */
const PARTS = [['a', b(5.5)], ['b', b(9.5)], ['c', b(13.5)], ['mix', b(17.5)], ['typo', b(23)]];

export default {
  title: 'Write it in Arabic',
  shots: PARTS.map(p => p[0]),
  build(reel, {metas, dir}) {
    const END = b(28.5), on = paper(reel, {color: '#b9a8dc', until: END + .6});
    const back = h('div.layer'), mid = h('div.layer'), front = h('div.layer');
    on.append(back, mid, front);
    slate(reel, front, {day: 7});
    const crew = cast(reel, mid, {x: 380, y: 1590, scale: .88, dir}), swap = t => reel.fromTo(crew.el, {s: .835}, {s: .8}, t, .24, E.expo).cue('shutter', t);
    const people = Object.fromEntries(PARTS.map(([shot]) => [shot, crew.add(shot, metas[shot], {fade: true})]));

    // 0 s: she is there, and the words say in Arabic how she came
    people.a.play(0, {swing: true});
    reel.show(people.a.canvas, 0, PARTS[1][1] + b(1.5));
    const hook = headline(reel, back, ['اكتبها', 'بالعربية.'], {y: 262, size: 150, at: -1, step: 1.5, lang: 'ar'});
    const sub = h('p.sub', {style: {left: '64px', top: '300px'}}, 'Write it in Arabic.');
    back.append(sub);
    reel.show(sub, b(1.6), b(5)).from(sub, {y: 30, o: 0}, b(1.6), .3).cue('tick', b(1.6));
    pencil(reel, back, sub, {at: b(2.6), kind: 'under', pad: [0, 0], until: b(5), width: 7});
    hook.out(b(5) - .12);

    // 2.5 s: the words box. Three sentences in Arabic, two languages in one sentence, words spelt wrong.
    const HEADS = [[b(5), ['بالعربية.'], 'ar', b(17.5)], [b(17.5), ['Mix languages.'], null, b(23)], [b(23), ['Typos are fine.'], null, END + 1]];
    for (const [at, lines, lang, until] of HEADS) {
      const words = headline(reel, back, lines, {y: lang ? 276 : 296, size: lang ? 118 : 112, at, lang});
      if (until < END) words.out(until - .14, {gone: .16});
    }
    const arabic = field(reel, front, {y: 452, size: 50, lang: 'ar', label: 'صف شخصًا'}), latin = field(reel, front, {y: 452, size: 50});
    arabic.ask.style.left = ''; arabic.ask.style.right = `${1080 - 912 + 8}px`;
    reel.from([...arabic.all, ...latin.all], {y: -640}, b(5), .45).to(crew.el, {s: .8}, b(5), .45).cue('whoosh', b(5), {dur: .3})
      .show(arabic.all, b(5), PARTS[3][1]).show(latin.all, PARTS[3][1], END + .6);
    PARTS.forEach(([shot, at], i) => {
      const {facts} = metas[shot], ar = i < 3, box = ar ? arabic : latin, land = i ? at + b(1.5) : at, next = PARTS[i + 1]?.[1] ?? END + .6;
      if (i && i !== 3) box.say('', at - .12, .1);
      box.say(facts.text, at, i ? .62 : .5);
      if (i) {
        people[shot].play(land, {swing: true});
        reel.show(people[shot].canvas, land, next + (i < 4 ? b(1.5) : 0));
        swap(land);
      }
      const rows = i ? land : at + b(1), read = gloss(reel, front, {x: 572, y: 730, w: 340, lang: ar ? 'ar' : undefined, title: ar ? 'كيف فهمنا كلماتك' : 'How your words were read'});
      reel.show(read.el, rows, next - .1);
      facts.chips.forEach((chip, k) => {
        const row = read.add(chip.text, ar ? chip.title : chip.label, rows + .1 + k * (ar ? .2 : .25));
        if (next < END) reel.to(row, {x: 520}, next - .32 + k * .02, .2, E.in3);
        if (shot === 'typo') { // the red pencil under what was spelt wrong, as a teacher would
          row.style.position = 'relative';
          row.firstChild.style.display = 'inline-block';
          pencil(reel, row, row.firstChild, {at: rows + .3 + k * .25, dur: .2, kind: 'under', width: 6, sound: null});
        }
      });
    });

    // 14.2 s: the card
    return endCard(reel, {at: END, day: 7, next: 'Now type your own.', nextLabel: 'That was the week', follow: 'Follow for more'});
  }
};
