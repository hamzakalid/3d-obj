// Day 5. Set the scene: every paper of the app laid under one person, then the real studio under each of its lights.
// The last paper to come down is the studio itself, filmed with the same camera, so she never leaves her place.
import {endCard, headline, INK, inkOn, paper, slate, WHITE} from '../kit.js';
import {b, E, h, Player, W} from '../rt.js';

const LIGHTS = [['soft', 'Soft.', INK], ['window', 'Window.', INK], ['sunset', 'Sunset.', INK], ['moonlight', 'Moonlight.', WHITE], ['spotlight', 'Spotlight.', WHITE], ['party', 'Party.', WHITE]];
const FIRST = ['coral', 'sky', 'lemon', 'mint', 'peach'], LAST = 'rose';

export default {
  title: 'Set the scene',
  shots: ['pose', ...LIGHTS.map(l => `light-${l[0]}`)],
  build(reel, {metas, dir}) {
    const END = b(26.5), PAPERS = metas.pose.facts.papers, color = id => PAPERS.find(p => p.id === id).color;
    const under = h('div.layer'), over = h('div.layer.over'), back = h('div.layer'), mid = h('div.layer'), front = h('div.layer');
    reel.root.append(under, over);
    over.append(back, mid, front);
    reel.until([under, over], END + .6);
    slate(reel, front, {day: 5});

    // The papers, in the order they come down: five for the first words, then every one of the app, the studio last.
    const run = PAPERS.filter(p => p.id !== LAST), RUN = b(5), STUDIO = b(12);
    const drops = [...FIRST.map((id, i) => ({at: b(i), color: color(id), drop: .32})), ...run.map((p, i) => ({at: RUN + i * b(.5), color: p.color, name: p.name, drop: .22, n: i + 1}))];
    drops.forEach((d, i) => paper(reel, {color: d.color, at: d.at, drop: d.drop, until: (drops[i + 1]?.at ?? STUDIO) + .4, onto: under, sound: i && i < FIRST.length ? 'whoosh' : null}));
    drops.forEach((d, i) => { const k = i - FIRST.length; if (d.name) reel.cue('pop', d.at, {note: 60 + [0, 2, 4, 5, 7, 9, 11][k % 7] + 12 * Math.floor(k / 7)}); });
    const studio = paper(reel, {color: color(LAST), at: STUDIO, drop: .34, onto: under});
    reel.set(studio, {s: 1});
    const lights = LIGHTS.map(([id]) => { const p = new Player(reel, `${dir}/light-${id}`, metas[`light-${id}`]); Object.assign(p.canvas.style, {left: '0px', top: '0px'}); studio.prepend(p.canvas); return p; });

    // She stands a little to the right while the first words are there, then in the middle, where the studio has her.
    const pose = new Player(reel, `${dir}/pose`, metas.pose), n = metas.pose.frames;
    Object.assign(pose.canvas.style, {left: '0px', top: '0px'});
    mid.append(pose.canvas);
    pose.play(0, {from: n - Math.round(STUDIO * 30) % n, loop: [0, n - 1]});
    reel.fromTo(pose.canvas, {x: 150}, {x: 0}, b(5) - .3, .5, E.expoIO).fromTo(pose.canvas, {ct: 0}, {ct: 103.3}, STUDIO, .34, E.out4).until(pose.canvas, STUDIO + .34);

    // 0 s
    const hook = headline(reel, back, ['15 papers.', '6 lights.'], {y: 296, size: 118, at: -1, step: 1.5});
    hook.out(b(5) - .5, {gone: .2});

    // 2.5 s: every paper, four a second. Its name stands at the top, and the rack on the left says which one it is.
    const name = h('p.head', {style: {left: '64px', top: '296px', fontSize: '160px'}}), count = h('div.count', {style: {right: `${W - 912}px`, top: '640px'}});
    const rack = h('div.rack', {style: {left: '64px', top: '650px'}}, [...run, PAPERS.find(p => p.id === LAST)].map(p => h('i', {style: {background: p.color}})));
    back.append(name, count, rack);
    reel.show([name, count], RUN, b(13)).show(rack, RUN, b(13) + .3).from([...rack.children], {sx: 0}, RUN - .1, .3, E.expo).to([...rack.children], {sx: 0}, b(13), .25, E.in3);
    reel.cue('tick', STUDIO + .3);

    // 6 s: the studio. The same paper, the same person, six lights.
    LIGHTS.forEach(([id, word], i) => {
      const from = i ? b(13 + i * 2) : STUDIO, until = i < 5 ? b(15 + i * 2) : END + .6, says = i ? from : b(13);
      lights[i].play(from, {swing: true});
      reel.show(lights[i].canvas, from, until);
      if (i) reel.cue('switch', from).fromTo(studio, {s: 1.025}, {s: 1}, from, .3, E.expo);
      const words = headline(reel, back, [word], {y: 296, size: 160, at: says});
      if (i < 5) words.out(until - .12, {gone: .14});
      else words.out(b(24) - .12, {gone: .14});
    });
    const label = h('div.count', {style: {right: `${W - 912}px`, top: '640px'}});
    back.append(label);
    reel.show(label, b(13), b(24));
    headline(reel, back, ['Every paper.', 'Every light.'], {y: 276, size: 112, at: b(24), step: b(1)});

    // The ink of everything written follows what is behind it.
    const inks = [...drops.map(d => [d.at + .04, inkOn(d.color)]), [STUDIO + .04, INK], ...LIGHTS.map(([, , ink], i) => [i ? b(13 + i * 2) : STUDIO + .05, ink])];
    let was = null, text = null, light = null;
    reel.hook(t => {
      let ink = inks[0][1];
      for (const [at, value] of inks) if (t >= at) ink = value;
      if (ink !== was) { was = ink; over.style.setProperty('--ink', ink); over.style.setProperty('--soft', ink === INK ? '#3d4447' : '#d5d9da'); over.style.setProperty('--pencil', ink === INK ? '#c4261a' : '#ff7a66'); }
      const k = t >= STUDIO ? run.length : Math.max(0, Math.min(run.length - 1, Math.floor((t - RUN) / b(.5)))), paperName = `${k < run.length ? run[k].name : 'Rose'}.`;
      if (paperName !== text) { name.textContent = text = paperName; count.textContent = `${String(k + 1).padStart(2, '0')} / 15`; [...rack.children].forEach((sw, j) => sw.classList.toggle('on', j === k)); }
      const l = `Light 0${Math.max(1, Math.min(6, Math.floor((t - b(13)) / b(2)) + 1))} / 6`;
      if (l !== light) label.textContent = light = l;
    });

    // 13.2 s: the card
    return endCard(reel, {at: END, day: 5, next: 'Take them anywhere.'});
  }
};
