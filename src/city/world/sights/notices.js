// A small board beside the way into every place: its name and one sentence, in English and in Arabic. Here is what they say, where they
// stand and how they are built; notice-text.js paints the one that is near.
import {BOTTOM, FRONT, LEFT, LOOK, Mason, ON, RIGHT, TOP, sheets, tinted} from './mason.js';

export const PANEL = {wide: 1.3, high: .86, from: .8}; // metres
const POST = tinted(LOOK.steel, '#24464a'), PAPER = tinted(LOOK.steel, '#f3ecdc');

/** place: of the plan, which gives the name; site: whose own u, v (and turn) are used, or world metres and a heading. */
const LIST = [
  {place: 'fountain', site: 'fountain', at: [5, 19], en: 'The middle of the town. Sit down on the edge and listen to the water.', ar: 'قلب المدينة. اجلس على الحافة واستمع إلى صوت الماء.'},
  {place: 'market', at: [-249.9, -1], heading: .7, en: 'Fruit, vegetables and spices. In the evening the lamps over the stalls are lit.', ar: 'فواكه وخضروات وتوابل. وفي المساء تُضاء المصابيح فوق الأكشاك.'},
  {place: 'mosque', site: 'mosque', at: [6.4, 21], en: 'Visitors are welcome in the courtyard. There are seats in the shade of the arches. Please be quiet here.', ar: 'أهلًا بالزوار في الصحن. توجد مقاعد في ظل الأروقة. نرجو المحافظة على الهدوء.'},
  {place: 'lighthouse', site: 'lighthouse', at: [3.4, 5.4], en: 'Climb up through the door. From above you see the whole town, and the sea on three sides.', ar: 'اصعد من الباب. من الأعلى ترى المدينة كلها والبحر من ثلاث جهات.'},
  {place: 'harbour', site: 'harbour', at: [-2.6, -11.8], heading: Math.PI, en: 'Four wooden docks with small boats. Walk to the end of one and look back at the town.', ar: 'أربعة أرصفة خشبية وقوارب صغيرة. امشِ إلى نهاية أحدها وانظر إلى المدينة.'},
  {place: 'lake', site: 'pavilion', at: [3.6, 6.4], en: 'The pavilion has benches in the shade, and the lake is a short walk away.', ar: 'في الجناح مقاعد في الظل، والبحيرة على بعد خطوات.'},
  {place: 'museum', site: 'museum', at: [6, 20], en: 'The halls are closed for now. The steps and the benches behind the columns are open to everyone.', ar: 'القاعات مغلقة حاليًا. الدرج والمقاعد خلف الأعمدة مفتوحة للجميع.'},
  {place: 'sky', site: 'tower', at: [7, 22.6], en: 'The lift takes you to the terrace, 160 metres above the street. There are telescopes on all sides.', ar: 'يأخذك المصعد إلى الشرفة على ارتفاع 160 مترًا فوق الشارع. توجد مناظير في كل الجهات.'},
  {place: 'wheel', site: 'wheel', at: [3.6, 10.8], en: 'Go up the steps, get on and take a seat. One turn lasts less than three minutes.', ar: 'اصعد الدرج واركب واجلس. تستغرق الدورة الواحدة أقل من ثلاث دقائق.'},
  {place: 'pier', at: [187.7, 328], heading: Math.PI, en: 'A walk of 130 metres over the water. At the end you see the whole beach.', ar: 'نزهة طولها 130 مترًا فوق الماء. وفي نهايتها ترى الشاطئ كله.'},
  {place: 'beach', at: [43, 349.4], heading: Math.PI, en: 'White sand and shallow water. The loungers under the umbrellas are free.', ar: 'رمل أبيض ومياه ضحلة. الكراسي تحت المظلات مجانية.'},
  {place: 'pitch', site: 'pitch', at: [3, 25.6], en: 'Everybody may come onto the grass. The steps on the far side are the best seats.', ar: 'الملعب مفتوح للجميع. والمدرج في الجهة المقابلة هو أفضل مكان للجلوس.'},
  {name: 'Playground', arabic: 'ساحة اللعب', site: 'playground', at: [-10.5, 7.5], en: 'Up the stairs, over the wall and down again. The two swings are for big people too.', ar: 'اصعد الدرج ثم انزل من جديد. والأرجوحتان للكبار أيضًا.'}
];

/** [{name: {en, ar}, text: {en, ar}, x, y, z, heading}] for a plan and its sights; high(x, z): what one stands on there. */
export function noticesOf(plan, sites, high = plan.ground) {
  return LIST.map(({place, site: id, at: [u, w], heading = 0, name, arabic, en, ar}) => {
    const p = plan.places.find(p => p.id === place), site = sites.find(s => s.id === id), c = site && Math.cos(site.turn), s = site && Math.sin(site.turn), [x, z] = site ? [site.at[0] + c * u + s * w, site.at[1] - s * u + c * w] : [u, w];
    return {name: {en: name ?? p.name, ar: arabic ?? p.arabic}, text: {en, ar}, x, z, y: high(x, z), heading: heading + (site?.turn ?? 0)};
  });
}

/** Two posts and an empty board for each of them: {solid: arrays, solids}. */
export function buildNotices(list) {
  const out = sheets(true), m = new Mason({id: 'notice', at: [0, 0]}, true, out), half = PANEL.wide / 2 + .03, {from, high} = PANEL;
  for (const {x, y, z, heading} of list) m.within(x, y, z, 0, () => m.within(0, 0, 0, heading, () => {
    m.sky(0, 6).paint(POST); for (const s of [-1, 1]) { m.box(s * half - .03, s * half + .03, -.5, from + high + .06, -.03, .03, ON); m.box(s * half - .06, s * half + .06, -.05, .03, -.06, .06, ON); }
    m.box(-half, half, from - .04, from + high + .04, -.022, .012, ON | BOTTOM); m.paint(PAPER).box(-PANEL.wide / 2, PANEL.wide / 2, from, from + high, .012, .018, FRONT | LEFT | RIGHT | TOP);
    m.bump(-half - .05, half + .05, -.5, from + high + .06, -.07, .07);
  }));
  return {solid: out.solid.done(), solids: out.solids};
}
