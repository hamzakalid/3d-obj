// What somebody can show with their body. over: a name of GESTURES in people/mover.js, done with the arms while walking on; clip: a movement of the whole body; stay: until they walk on.
// hold: [from, to] seconds of the clip that go to and fro while it is kept for a picture.
export const GESTURES = [
  {id: 'wave', name: 'Wave', arabic: 'تلويح', over: 'wave', clip: 'wave', hold: [1.1, 2]},
  {id: 'dance', name: 'Dance', arabic: 'رقص', clip: 'dance', stay: true},
  {id: 'cheer', name: 'Cheer', arabic: 'هتاف', over: 'cheer', clip: 'cheer-fist', hold: [.9, 1.2]},
  {id: 'clap', name: 'Clap', arabic: 'تصفيق', over: 'clap', clip: 'clap', hold: [.3, 1.2]},
  {id: 'point', name: 'Point', arabic: 'إشارة', over: 'point', clip: 'point', hold: [.8, 1.2]},
  {id: 'thumbs', name: 'Thumbs up', arabic: 'ممتاز', over: 'thumbs', clip: 'thumbs-up', hold: [.6, 1.4]},
  {id: 'bow', name: 'Bow', arabic: 'انحناء', clip: 'bow', hold: [1.5, 1.8]},
  {id: 'ground', name: 'Sit on the ground', arabic: 'جلوس على الأرض', clip: 'sit-floor', stay: true},
  {id: 'phone', name: 'Phone', arabic: 'هاتف', over: 'phone', clip: 'phone-call', stay: true},
  {id: 'groove', name: 'Groove', arabic: 'إيقاع', clip: 'dance-groove', stay: true},
  {id: 'charleston', name: 'Charleston', arabic: 'تشارلستون', clip: 'dance-charleston', stay: true},
  {id: 'disco', name: 'Disco', arabic: 'ديسكو', clip: 'dance-disco', stay: true},
  {id: 'moonwalk', name: 'Moonwalk', arabic: 'مشية القمر', clip: 'moonwalk', stay: true},
  {id: 'stretch', name: 'Stretch', arabic: 'تمدد', clip: 'relaxed-stand', stay: true},
  {id: 'yes', name: 'Nod', arabic: 'نعم', clip: 'nod'},
  {id: 'no', name: 'Shake your head', arabic: 'لا', clip: 'refuse'}
];
/** What belongs to a fight, or is done by the boss of the city (agent/): not in the player's own list. keep: seconds between which the clip stays, as with hold. */
export const ROUGH = [
  {id: 'punch', clip: 'punch'}, {id: 'hook', clip: 'punch-cross'}, {id: 'kick', clip: 'kick-front'}, {id: 'aim', clip: 'point', stay: true, keep: [1, 1.15]}, {id: 'stance', clip: 'fight-stance', stay: true},
  {id: 'threat', clip: 'angry', stay: true}, {id: 'folds', clip: 'arms-crossed', stay: true}, {id: 'around', clip: 'look-around', stay: true}, {id: 'speech', clip: 'explain'}, {id: 'grabs', clip: 'throw'},
  {id: 'cross', clip: 'punch-cross'}, {id: 'side', clip: 'kick-side'}, {id: 'round', clip: 'kick-roundhouse'}, {id: 'spin', clip: 'kick-spin'}, {id: 'block', clip: 'shield', stay: true}, {id: 'lies', clip: 'sleep', stay: true}, {id: 'rises', clip: 'burpees'}, {id: 'reels', clip: 'hurt'}
];
export const gestureOf = id => GESTURES.find(g => g.id === id) ?? ROUGH.find(g => g.id === id) ?? null;

/** Goes to a moment of a layer of the Mover and stays about there: moved to and fro between two seconds, so that nobody turns to stone. */
export function keepBetween(layer, [a, b], clock) { if (layer.time > a) layer.time = (a + b) / 2 + (b - a) / 2 * Math.sin(clock); }

/** Keeps a gesture until the function that comes back is called; its hold(dt) goes with every frame. Null when it cannot be done now. */
export function holdGesture(play, id) {
  const g = gestureOf(id), {body} = play, {mover} = body ?? {}, sits = mover?.state === 'sit'; if (!g || !mover || sits && !g.over) return null;
  const layers = g.over ? 'over' : 'layers', start = () => (g.over ? mover.gesture(g.over) : mover.act(g.clip));
  if (!start()) body.learn([mover.name(g.clip)]);
  let own = mover[layers].at(-1), clock = -Math.PI / 2;
  const stop = () => { if (g.over) mover.quiet(); else mover.stop(); };
  stop.hold = dt => {
    if (own?.id !== g.clip || !mover[layers].includes(own)) { own = start() ? mover[layers].at(-1) : null; return; }
    if (!g.hold) return;
    clock += dt * 2.2; keepBetween(own, g.hold, clock);
  };
  return stop;
}
