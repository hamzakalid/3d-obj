// "Big crooked nose", "her eyes are round", "square-jawed", "انف كبير": what is said about the parts of a face,
// as the traits of spec.sculpt (docs/DATA.md). reader.js takes these words out of the text before it looks at the rest,
// because most of them mean something else elsewhere: "round glasses", "a strong man", "high heels".
const BIG = 'big, large, huge, enormous, massive, giant, oversized, كبير, كبيرة, كبار, كبيرين, ضخم, ضخمة', SMALL = 'small, tiny, little, petite, صغير, صغيرة, صغار, صغيرين';
const LONG = 'long, elongated, طويل, طويلة, طوال', SHORT = 'short, stubby, قصير, قصيرة, قصار', WIDE = 'wide, broad, عريض, عريضة, عراض', NARROW = 'narrow, ضيق, ضيقة';
const THIN = 'thin, skinny, slim, slender, lean, bony, رفيع, رفيعة, نحيف, نحيفة, رقيق, رقيقة', FULL = 'full, plump, thick, fat, fleshy, puffy, luscious, ممتلئ, ممتلئة, مليان, مليانة, غليظ, غليظة, سميك, سميكة';
const FLAT = 'flat, افطس, مسطح, مسطحة', ROUND = 'round, rounded, مدور, مدورة, دائري, دائرية, مستدير, مستديرة', SQUARE = 'square, squared, boxy, مربع, مربعة';
const POINTED = 'pointy, pointed, sharp, حاد, حادة, مدبب, مدببة', CROOKED = 'crooked, bent, broken, twisted, wonky, معوج, معوجة, اعوج, مكسور', HIGH = 'high, عالي, عالية, مرتفع, مرتفعة';
const STRONG = 'strong, prominent, pronounced, bold, بارز, بارزة, قوي, قوية', FINE = 'defined, chiseled, chiselled, angular, sculpted, chiselled looking, محدد, منحوت, منحوتة', SOFT = 'soft, gentle, delicate, ناعم, ناعمة';
const DEEP = 'deep, deep set, deepset, sunken, hollow, غائر, غائرة', OUT = 'bulging, protruding, bulgy, popping, جاحظ, جاحظة', LOW = 'low, منخفض, منخفضة';

/** Parts of a face: words for them, and what can be said of them. paint: they can have a colour as well, which is left to the rest of the reader. */
const PARTS = [
  {name: 'Nose', words: 'nose, nosed, انف, خشم, منخار, مناخير', paint: true, kinds: [
    [BIG, {nose_long: .5, nose_wide: .5, nose_out: .7, nose_tip_size: .3}], [SMALL, {nose_long: -.6, nose_wide: -.3, nose_out: -.4}], [LONG, {nose_long: .9, nose_out: .3}], [SHORT, {nose_long: -.8}],
    [WIDE, {nose_wide: .8, nostrils: .2}], [`${NARROW}, ${THIN}`, {nose_wide: -.6, bridge_wide: -.5}], [FULL, {nose_wide: .7, nose_tip_size: .7}], [FLAT, {bridge_high: -.8, nose_out: -.4}],
    [CROOKED, {nose_bent: .7, nose_hump: .3}], ['hooked, hook, hawk, hawkish, eagle, beaked, beaky, معقوف, معكوف', {nose_hump: .7, nose_tip_up: -.7, nose_long: .3}],
    ['roman, aquiline, humped, bumpy, اقنى', {nose_hump: .8, bridge_high: .5}], ['straight, greek, مستقيم', {bridge_high: .5, nose_wide: -.2}], ['turned up, upturned, snub, perky, مرفوع', {nose_tip_up: .8, nose_hump: -.4, nose_long: -.2}],
    ['button', {nose_long: -.6, nose_tip_size: .5, nose_tip_up: .3, bridge_high: -.4}], [`bulbous, ${ROUND}`, {nose_tip_size: .9}], [POINTED, {nose_tip_size: -.8, nose_out: .4}], [`${STRONG}, ${HIGH}`, {nose_out: .6, bridge_high: .6}], [SOFT, {nose_tip_size: -.2, nose_wide: -.2, nose_long: -.3}]]},
  {name: 'Nostrils', words: 'nostril, nostrils', kinds: [[`${WIDE}, ${BIG}, flared, flaring`, {nostrils: .9}], [`${NARROW}, ${SMALL}, ${THIN}, pinched`, {nostrils: -.8}]]},
  {name: 'Eyes', words: 'eye, eyes, eyed, عين, عيون, عينين, عينان', paint: true, kinds: [
    [`${BIG}, واسع, واسعة, وساع`, {eye_size: .7, eye_open: .3}], [`${SMALL}, beady`, {eye_size: -.7}], [`${ROUND}, doe, puppy`, {eye_open: .7, eye_wide: -.4, eye_size: .3}], ['almond, almond shaped, لوزي, لوزية', {eye_wide: .7, eye_tilt: .35}],
    [`${NARROW}, thin`, {eye_open: -.8, eye_wide: .3}], ['wide, wide open', {eye_open: .7, eye_size: .3}], ['hooded, heavy lidded, droopy, مبطن', {eye_hooded: .9, eye_open: -.2}], [DEEP, {eye_deep: .9}], [`${OUT}, bug`, {eye_deep: -.9, eye_open: .5}],
    ['wide set, far apart, wide apart, متباعدة', {eye_apart: .8}], ['close set, close together, متقاربة', {eye_apart: -.8}], ['upturned, cat, cat like, fox, foxy, مسحوبة', {eye_tilt: .9, eye_wide: .4}], ['downturned, down turned', {eye_tilt: -.8}],
    ['puffy, baggy', {eye_bags: .9}], ['uneven, asymmetrical', {eye_uneven: .8}]]},
  {name: 'Eyes', words: 'monolid, monolids, single eyelids, hooded eyelids', always: ['hooded', {eye_hooded: .8, eye_open: -.3, eye_wide: .2}]},
  {name: 'Eyes', words: 'eye bags, bags under eyes, bags under his eyes, bags under her eyes, bags under the eyes, bags under their eyes', always: ['bags below', {eye_bags: .9}]},
  {name: 'Lips', words: 'lip, lips, lipped, شفايف, شفاه, شفة', paint: true, kinds: [
    [`${FULL}, ${BIG}`, {lip_upper: .7, lip_lower: .7, mouth_out: .1}], [`${THIN}, ${SMALL}, ${NARROW}`, {lip_upper: -.8, lip_lower: -.8}], ['pouty, pouting', {mouth_out: .8, lip_upper: .5, lip_lower: .6}], [WIDE, {mouth_wide: .7}], ['heart shaped, bow shaped, bow', {lip_bow: 1, lip_upper: .3}]]},
  {name: 'Mouth', words: 'mouth, mouthed, فم, بوز', paint: true, kinds: [[`${BIG}, ${WIDE}, واسع`, {mouth_wide: .8}], [`${SMALL}, ${NARROW}`, {mouth_wide: -.8}], [CROOKED, {mouth_tilted: .8}]]},
  {name: 'Teeth', words: 'tooth, teeth, toothed, اسنان', paint: true, kinds: [[`${BIG}, ${LONG}, buck, rabbit, bunny`, {teeth_long: .9}], [`${SMALL}, ${SHORT}`, {teeth_long: -.7}], [`${CROOKED}, uneven`, {teeth_crooked: .9}], ['gap, gapped, متباعدة', {teeth_gap: .9}]]},
  {name: 'Jaw', words: 'jaw, jawline, jaw line, jawed, فك', kinds: [
    [SQUARE, {jaw_square: .9, jaw_wide: .3, chin_wide: .5}], [`${STRONG}, ${BIG}, ${WIDE}, heavy, thick`, {jaw_wide: .7, jaw_square: .6, chin_wide: .3}], [`${NARROW}, ${SMALL}, ${THIN}`, {jaw_wide: -.7}], [`${POINTED}, ${FINE}`, {jaw_line: .9, jaw_square: .4}],
    [`${SOFT}, ${ROUND}, weak`, {jaw_square: -.6, jaw_line: -.6}], [`${CROOKED}, uneven`, {jaw_side: .7}]]},
  {name: 'Chin', words: 'chin, chinned', kinds: [
    ['double', {double_chin: .9, jaw_line: -.5}], ['cleft, dimpled, dimple, butt, split', {chin_cleft: 1}], [LONG, {chin_long: .9}], [`${SMALL}, ${SHORT}, weak, receding`, {chin_out: -.7, chin_long: -.5}],
    [`${STRONG}, ${BIG}, ${OUT}, jutting`, {chin_out: .7, chin_wide: .5, chin_long: .2}], [`${POINTED}, ${NARROW}`, {chin_wide: -.8, chin_long: .3}], [`${WIDE}, ${SQUARE}`, {chin_wide: .8}], [`${ROUND}, ${SOFT}`, {chin_wide: .3, chin_long: -.3}]]},
  {name: 'Chin', words: 'ذقن, دقن', kinds: [['double, مزدوج', {double_chin: .9, jaw_line: -.5}], [WIDE, {chin_wide: .8}], [POINTED, {chin_wide: -.8, chin_long: .3}]]}, // a long one is a beard
  {name: 'Cheeks', words: 'cheek, cheeks, cheeked, خد, خدود', paint: true, kinds: [[`${FULL}, ${BIG}, ${ROUND}, chubby`, {cheek_full: .8, cheek_apples: .4}], [`hollow, sunken, ${THIN}, gaunt, غائر, غائرة`, {cheek_full: -.9, cheek_bones: .3}]]},
  {name: 'Cheekbones', words: 'cheekbone, cheekbones, cheek bone, cheek bones, وجنات, عظام الخد', kinds: [
    [HIGH, {cheek_high: .8, cheek_bones: .8}], [`${STRONG}, ${BIG}, ${POINTED}, ${FINE}, ${WIDE}`, {cheek_bones: 1, cheek_full: -.2}], [`${LOW}, ${FLAT}, ${SOFT}, ${SMALL}`, {cheek_bones: -.8}]]},
  {name: 'Forehead', words: 'forehead, جبهة, جبين', kinds: [
    [`${BIG}, ${HIGH}, ${LONG}, tall`, {forehead_tall: .8, forehead_out: .3}], [`${SMALL}, ${LOW}, ${SHORT}`, {forehead_tall: -.8}], [WIDE, {forehead_wide: .8, forehead_tall: .2}], [NARROW, {forehead_wide: -.8}], ['sloping, sloped', {forehead_out: -.8}], [`${ROUND}, ${OUT}`, {forehead_out: .8}]]},
  {name: 'Ears', words: 'ear, ears, eared, اذن, اذان, اذنين, ودان', kinds: [
    [`${BIG}, ${LONG}`, {ear_size: .9, ear_out: .2}], [SMALL, {ear_size: -.8}], ['sticking out, stick out, sticks out, protruding, jug, floppy, بارزة', {ear_out: .9}], [FLAT, {ear_out: -.35}], ['pointy, pointed, elf, elven, elvish, elfin, vulcan, مدببة', {ear_pointed: 1}]]},
  {name: 'Earlobes', words: 'earlobe, earlobes, ear lobes', kinds: [[`${BIG}, ${LONG}`, {ear_lobes: .9}], [`${SMALL}, ${SHORT}`, {ear_lobes: -.8}]]},
  {name: 'Face', words: 'face, faced, وجه, وش', paint: true, kinds: [
    [`${LONG}, horse`, {face_long: .9, chin_long: .3}], [SHORT, {face_long: -.8}], [`${ROUND}, moon`, {face_long: -.5, face_full: .6, cheek_full: .4, chin_long: -.4, jaw_square: -.4, chin_wide: .3}], [SQUARE, {jaw_wide: .6, jaw_square: .8, chin_wide: .8, forehead_wide: .4}],
    ['oval, egg shaped, بيضاوي', {face_long: .3, cheek_bones: .2, jaw_wide: -.25, chin_wide: -.2}], ['heart shaped, heart, triangular', {forehead_wide: .7, cheek_bones: .4, jaw_wide: -.7, chin_wide: -.7}], ['diamond, diamond shaped', {forehead_wide: -.6, cheek_bones: .7, jaw_wide: -.6, chin_wide: -.5}],
    [WIDE, {head_wide: .6, jaw_wide: .5}], [`${THIN}, ${NARROW}, gaunt`, {face_full: -.4, jaw_wide: -.4, head_wide: -.4}], [`${FULL}, chubby`, {face_full: .7, cheek_full: .6, double_chin: .2}], [SMALL, {jaw_wide: -.4, chin_long: -.4, face_long: -.3}], [BIG, {head_size: .5, jaw_wide: .3}],
    ['baby, babyish', {face_long: -.5, face_full: .4, cheek_full: .5, eye_size: .3, nose_long: -.4, chin_long: -.4}], [`${FINE}, sharp`, {jaw_square: .6, jaw_line: .6, cheek_bones: .8, cheek_full: -.5}], [SOFT, {face_full: .4, jaw_square: -.5, cheek_bones: -.3}], [CROOKED, {jaw_side: .6, mouth_tilted: .4, nose_bent: .4}]]},
  {name: 'Features', words: 'feature, features, facial features, ملامح', kinds: [
    [`${POINTED}, ${FINE}, ${STRONG}`, {jaw_square: .6, jaw_line: .6, cheek_bones: .8, cheek_full: -.4, bridge_high: .4, nose_tip_size: -.3}], [`${SOFT}, ${ROUND}`, {face_full: .4, jaw_square: -.5, cheek_bones: -.3, nose_tip_size: .2, bridge_high: -.2}], [`${SMALL}, fine, dainty`, {nose_long: -.4, nose_wide: -.3, mouth_wide: -.3, jaw_wide: -.3}]]},
  {name: 'Head', words: 'head, headed, راس', kinds: [[BIG, {head_size: .8}], [SMALL, {head_size: -.8}], [LONG, {head_tall: .7, face_long: .4}], [`${WIDE}, ${ROUND}`, {head_wide: .7}], [NARROW, {head_wide: -.7}], ['egg shaped, pointy', {head_tall: .9}]]}
];
/** What goes less far down than -1 without looking wrong, as in src/app/faces.js. */
export const LEAST = {nose_wide: -.8, eye_bags: -.5, teeth_gap: 0, teeth_crooked: 0, jaw_square: -.7, chin_cleft: 0, double_chin: -.5, ear_out: -.35, ear_pointed: 0};
const AWAY = -.45; // "not a big nose" is a rather small one

const list = text => text.split(',').map(s => s.trim()).filter(Boolean), IS = new Set(['is', 'are', 'look', 'looks', 'looking', 'that', 'which', 'seem', 'seems', 'ones', 'one', 'هي', 'هو']), AND = new Set(['and', 'و', 'n']);
const FORMS = new Set(['shape', 'shaped', 'looking']); // "oval shaped face"

/** Prepares the tables; plain(word): a word as the reader's tokens have it. */
export class Features {
  constructor(plain) {
    this.vocabulary = new Set([...FORMS, ...IS].map(plain));
    const phrase = text => { const words = text.split(' ').map(plain); for (const w of words) this.vocabulary.add(w); return words; };
    this.parts = PARTS.flatMap(part => {
      const kinds = part.kinds?.flatMap(([words, set]) => list(words).map(text => ({words: phrase(text), set, label: /^[a-z ]+$/.test(text) ? text : list(words)[0]}))).sort((a, b) => b.words.length - a.words.length);
      return list(part.words).map(text => ({...part, words: phrase(text), arabic: /\p{Script=Arabic}/u.test(text), kinds}));
    }).sort((a, b) => b.words.length - a.words.length);
  }

  /**
   * Takes what is said about faces out of `tokens`. find(tokens, i): what the lexicon knows there.
   * Returns {tokens: the rest, features: [{name, label, set, not, from, to}], fixes}.
   */
  take(tokens, find) {
    const gone = new Set(), features = [], fixes = [];
    const at = (words, i) => i >= 0 && words.every((w, k) => tokens[i + k]?.word === w && !gone.has(i + k));
    const glue = i => { const hit = tokens[i]?.word && find(tokens, i); return hit?.sense.k === 'glue' ? {...hit.sense.glue, end: hit.end} : null; };
    /** A colour, or something about the skin that takes the noun along: "red nose", "dry lips". */
    const colour = i => {
      const hit = tokens[i]?.word && !gone.has(i) && find(tokens, i);
      return hit?.sense.k === 'color' || (hit?.sense.k === 'skin' && hit.end > i + 1);
    };
    /** The word for a degree that ends before token i: {from, degree}. */
    const degree = i => { for (let k = i - 3; k < i; k++) { const g = k >= 0 && !gone.has(k) && glue(k); if (g && g.end === i && g.degree) return {from: k, degree: g.degree}; } return null; };

    for (let i = 0; i < tokens.length; i++) {
      const part = !gone.has(i) && this.parts.find(p => at(p.words, i));
      if (!part) continue;
      const end = i + part.words.length, said = [], used = [];
      const use = (from, to) => { for (let k = from; k < to; k++) used.push(k); };
      let first = i, last = end, tinted = colour(end), not = false;
      if (part.always) said.push({label: part.always[0], set: part.always[1], degree: degree(i)?.degree ?? 1});
      else {
        // What stands before the noun: "a very big, brown eyes".
        for (let j = i; !part.arabic && j > 0;) {
          const back = FORMS.has(tokens[j - 1].word) ? 1 : 0, kind = part.kinds.find(k => at(k.words, j - back - k.words.length) && !gone.has(j - 1));
          if (kind) {
            const from = j - back - kind.words.length, much = degree(from);
            said.unshift({...kind, degree: much?.degree ?? 1});
            first = much?.from ?? from;
            use(first, j);
            j = first;
          } else if (part.paint && colour(j - 1)) { tinted = true; j--; } else if (AND.has(tokens[j - 1].word) && said.length && part.kinds.some(k => at(k.words, j - 1 - k.words.length))) { use(j - 1, j); j--; } else break;
        }
        // What follows it: "her nose is big and crooked".
        for (let j = end, link = false; !said.length || last > end;) {
          while (IS.has(tokens[j]?.word)) { link = true; j++; }
          let k = j;
          if (said.length && AND.has(tokens[k]?.word)) k++;
          const none = !said.length && link && glue(k), start = none?.not ? none.end : k, much = glue(start), from = much?.degree ? much.end : start;
          const kind = part.kinds.find(k => at(k.words, from)), to = from + (kind?.words.length ?? 0);
          if (!kind) { tinted ||= colour(k) || colour(j); break; }
          // "Face long hair": long is the hair's.
          if (!link && !part.arabic && (['part', 'garment', 'cut', 'beard', 'person', 'missing', 'role'].includes(find(tokens, to)?.sense.k) || colour(to))) break;
          not ||= Boolean(none?.not);
          let done = to, after = glue(to);
          if (part.arabic && after?.degree) done = after.end; // "كبير جدا"
          else after = null;
          said.push({...kind, degree: much?.degree ?? after?.degree ?? 1});
          use(said.length > 1 ? j : end, done);
          last = j = done;
        }
      }
      if (!said.length) continue;
      // "No double chin", "not a big nose".
      const det = tokens[first - 1]?.word === 'a' ? 1 : 0;
      for (const k of [first - 1 - det, first - 2 - det]) {
        const no = glue(k);
        if (!no?.not || no.end !== first - det || gone.has(k)) continue;
        not = true;
        use(k, first);
        first = k;
        break;
      }
      if (!part.paint || !tinted) use(i, end); // else its colour is still to be read
      for (const k of used) gone.add(k);
      for (const k of used) if (tokens[k].fixed) fixes.push([tokens[k].raw, tokens[k].fixed]);
      const set = {};
      for (const {set: own, degree} of said) for (const [trait, v] of Object.entries(own)) {
        const by = Math.max(LEAST[trait] ?? -1, Math.min(1, Math.round(v * degree * (not ? AWAY : 1) * 100) / 100));
        if (by && Math.abs(by) > Math.abs(set[trait] ?? 0)) set[trait] = by;
      }
      const strong = d => (d >= 1.6 ? 'extremely ' : d > 1.2 ? 'very ' : d < .6 ? 'slightly ' : '');
      features.push({name: part.name, label: (not ? 'not ' : '') + said.map(s => strong(s.degree) + s.label).join(', '), set, from: tokens[Math.min(first, i)].from, to: tokens[Math.max(last, end) - 1].to});
    }
    return {tokens: tokens.filter((_, i) => !gone.has(i)), features, fixes};
  }
}
