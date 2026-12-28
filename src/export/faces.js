// The face shapes that go into files, named as in VRM 1.0 where it has a name for them.

/** What each shape is made of, in the expressions of body.pak. `lids: true`: shut exactly this person's eyes. */
export const FACES = [
  {name: 'happy', from: {happy: 1}}, {name: 'angry', from: {angry: 1}}, {name: 'sad', from: {sad: 1}},
  {name: 'relaxed', from: {gentle: 1}}, {name: 'surprised', from: {surprise: 1}},
  {name: 'aa', from: {talk_a: 1}}, {name: 'ih', from: {talk_e: .45, talk_a: .25}}, {name: 'ou', from: {pucker: .8, talk_o: .25}},
  {name: 'ee', from: {talk_e: 1}}, {name: 'oh', from: {talk_o: 1}},
  {name: 'blink', from: {blink: 1}, lids: true}, {name: 'blinkLeft', from: {wink_left: 1}, lids: true}, {name: 'blinkRight', from: {wink_right: 1}, lids: true},
  {name: 'scared', from: {scared: 1}}, {name: 'disgusted', from: {disgust: 1}}, {name: 'tired', from: {tired: 1}},
  {name: 'laughing', from: {grin: 1}}, {name: 'mouthOpen', from: {open_wide: 1}}
];

/** Which side of the lashes turns with the lids: 1 the person's left, -1 the right, 0 both. */
export const LASHES = {blink: 0, blinkLeft: 1, blinkRight: -1};

/** How every vertex of the body (GNM order) moves in every shape. lids: how much of a blink this person needs. */
export const faceMoves = (model, lids) => FACES.map(({name, from, lids: shuts}) => ({name,
  moves: model.addExpression(new Float32Array(model.count * 3), Object.fromEntries(Object.entries(from).map(([k, w]) => [k, shuts ? w * lids : w])))}));
