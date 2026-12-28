// The strand hairstyles by name, for the panel and the text parser. No three.js here;
// strands.js grows them.

/**
 * keywords: what people type. lengths: metres, for spec.strands.length. The first name in
 * `lengths` that is 'medium' is the default; styles with one length ignore the setting.
 * like: the nearest hair mesh, for browsers without WebGPU and for GLB files.
 */
export const STRAND_STYLES = [
  {id: 'locs', name: 'Locs', keywords: ['locs', 'dreadlocks', 'dreads', 'dreadlock', 'rasta hair'],
    lengths: {short: .13, medium: .25, long: .4}, like: {words: ['locs', 'dreadlocks', 'twists', 'braids'], texture: 'coily'}},
  {id: 'braids', name: 'Box braids', keywords: ['box braids', 'braids', 'braided hair', 'knotless braids', 'african braids'],
    lengths: {short: .17, medium: .3, long: .46}, like: {words: ['box braids', 'braids', 'twists', 'braid'], texture: 'coily'}},
  {id: 'cornrows', name: 'Cornrows', keywords: ['cornrows', 'cornrow', 'canerows', 'straight back braids'],
    lengths: {short: .05, medium: .14, long: .28}, like: {words: ['cornrows', 'cornrow', 'buzz'], texture: 'coily'}},
  {id: 'twists', name: 'Two-strand twists', keywords: ['twists', 'two-strand twists', 'twisted hair', 'senegalese twists', 'marley twists'],
    lengths: {short: .1, medium: .2, long: .34}, like: {words: ['twists', 'locs', 'braids', 'curls'], texture: 'coily'}},
  {id: 'chunky', name: 'Chunky twists', keywords: ['chunky twists', 'chunky locs', 'thick locs', 'freeform locs', 'jumbo twists'],
    lengths: {short: .12, medium: .22, long: .34}, like: {words: ['chunky twists', 'thick locs', 'locs', 'twists'], texture: 'coily'}},
  {id: 'afro', name: 'Afro', keywords: ['afro', 'fro', 'natural hair', 'big afro', 'picked out hair'],
    lengths: {short: .035, medium: .065, long: .1}, like: {words: ['afro'], texture: 'coily'}},
  {id: 'coily', name: 'Short coils', keywords: ['coily hair', 'short coils', 'short afro', 'teeny weeny afro', 'twa', 'kinky hair'],
    lengths: {short: .012, medium: .018, long: .026}, like: {words: ['short afro', 'coily', 'buzz'], texture: 'coily'}},
  {id: 'curls', name: 'Loose curls', keywords: ['curls', 'curly hair', 'ringlets', 'spiral curls', 'corkscrew curls'],
    lengths: {short: .1, medium: .17, long: .26}, like: {words: ['curls', 'curly'], texture: 'curly'}},
  {id: 'waves', name: 'Loose waves', keywords: ['wavy hair', 'waves', 'beach waves', 'loose waves'],
    lengths: {short: .19, medium: .32, long: .46}, like: {words: ['waves', 'wavy'], texture: 'wavy'}},
  {id: 'long', name: 'Loose and straight', keywords: ['loose hair', 'flowing hair', 'long loose hair', 'straight hair'],
    lengths: {short: .2, medium: .32, long: .46}, like: {words: ['long hair', 'long', 'straight'], texture: 'straight'}},
  {id: 'bob', name: 'Bob', keywords: ['bob', 'bob cut', 'chin-length hair', 'lob'],
    lengths: {short: .115, medium: .145, long: .18}, like: {words: ['bob'], texture: 'straight'}},
  {id: 'crop', name: 'Short crop', keywords: ['short hair', 'cropped hair', 'pixie cut', 'crop'],
    lengths: {short: .022, medium: .035, long: .05}, like: {words: ['cropped', 'short', 'pixie'], texture: 'straight'}},
  {id: 'buzz', name: 'Buzz cut', keywords: ['buzz cut', 'buzzcut', 'crew cut', 'shaved head', 'very short hair'],
    lengths: {short: .004, medium: .006, long: .01}, like: {words: ['buzz', 'cropped', 'short'], texture: 'coily'}}
];

export const strandStyle = id => STRAND_STYLES.find(s => s.id === id);

/** Whether this stage can draw strands: {ok, why}. `why` is ready to show to people. */
export function supported(stage) {
  return stage?.webgpu ? {ok: true, why: null}
    : {ok: false, why: 'These styles need WebGPU, which this browser does not offer. Recent versions of Chrome, Edge and Safari do.'};
}

/**
 * What to look for in hair/index.json when strands cannot be used: {words, texture, length}.
 * `words` run from best to worst match.
 */
export function fallbackFor(id, length = 'medium') {
  const {words, texture} = strandStyle(id)?.like ?? {words: [], texture: 'straight'};
  return {words, texture, length: {coily: 'short', crop: 'short', buzz: 'buzz', bob: 'medium'}[id] ?? length};
}

/** The entry of hair/index.json nearest to a strand style. */
export function nearestHair(id, length, index) {
  const want = fallbackFor(id, length), sizes = ['bald', 'buzz', 'short', 'medium', 'long'];
  const score = h => {
    const said = ` ${[h.id, h.name, ...(h.keywords ?? [])].join(' ').toLowerCase().replaceAll('-', ' ')} `;
    const at = want.words.findIndex(w => said.includes(` ${w} `));
    return (at < 0 ? 0 : 6 - at) + (h.texture === want.texture ? 2 : 0) - Math.abs(sizes.indexOf(h.length) - sizes.indexOf(want.length));
  };
  return index.filter(h => h.kind === 'hair' && h.length !== 'bald').sort((a, b) => score(b) - score(a))[0] ?? null;
}
