// The six ways to light the studio. Places are metres in the studio: the person stands at 0, 0, 0,
// the camera is towards +z, the paper hangs behind.

/** What stays in all of them: the shapes that the eyes and shiny things mirror. */
const box = (color, power, w, h, place, look) => ({color, power, w, h, place, look});
const FLOOR = box('#f3ece4', .5, 12, 12, [0, -1.4, 0], [0, 5, .01]); // light coming back off the floor

/**
 * key, rim, left, right: lamps on the person, {color, power, place}; only the key throws a shadow.
 * around: the room that lights everything a little and is mirrored in eyes, {color, power, boxes}.
 * paper: how the same lamps light the paper, as [colour, power], where 1 in all shows the paper in its own colour.
 * left, right: the light all over it, from one side to the other; key: what the key lamp adds, missing in the person's shadow;
 * far: what is left of all of it away from the middle; reach: metres until then; cone: [inner, outer] angle of a beam in degrees;
 * panes: how clearly a window shows in it; tint: 0..1, how much of the light's colour the paper takes on, whatever its own.
 */
export const SETUPS = {
  soft: {
    name: 'Soft', key: {color: '#fff4e8', power: 2, place: [1.9, 3.5, 2.9]}, rim: {color: '#dce8ff', power: 1.5, place: [-2.4, 2.8, -2.6]},
    around: {power: .78, color: '#8b9092', dim: .34, boxes: [
      box('#fff6ec', 9, 2.4, 3.2, [3.2, 3.0, 4.2]), // key softbox, front left of the person
      box('#eaf1ff', 1.7, 3.0, 4.0, [-5.0, 1.8, 2.6]), // wide fill
      box('#ffffff', 5, .7, 4.2, [-4.2, 2.2, -3.6]), // strip behind, for a clean edge
      box('#ffffff', 5, .7, 4.2, [4.4, 2.2, -3.4]),
      box('#ffffff', 2.4, 5, 5, [0, 6.5, 0], [0, 0, .01]), // overhead
      FLOOR]},
    paper: {left: ['#ffffff', .6], right: ['#ffffff', .6], key: ['#fff8f0', .54], far: .45, reach: 1.65}
  },
  window: {
    name: 'Window', key: {color: '#fff1d8', power: 3.2, place: [-2.9, 2.6, 2.7]}, rim: {color: '#cfe0ff', power: .8, place: [2.6, 2.4, -2.4]},
    around: {power: .85, color: '#8b95a3', dim: .34, boxes: [
      box('#fff3dc', 11, 1.5, 2.2, [-3.8, 2.4, 3]), box('#dfe9f8', 1.4, 3, 4, [5, 1.6, 2.4]), box('#e8f0ff', 1.4, 5, 5, [0, 6.5, 0], [0, 0, .01]), FLOOR]},
    paper: {left: ['#f3f1ff', .5], right: ['#d5dcf2', .3], key: ['#fff5e4', .72], far: .62, reach: 2.2, panes: .85}
  },
  sunset: {
    name: 'Sunset', key: {color: '#ffa25a', power: 3.1, place: [2.7, 1.95, 3]}, rim: {color: '#ff7f8f', power: 1.8, place: [-2.6, 2.2, -2.2]},
    left: {color: '#b99ae6', power: 1.1, place: [-2.6, 1.8, 3]},
    around: {power: .92, color: '#94707f', dim: .42, boxes: [
      box('#ffb878', 12, 1.6, 1.6, [3.4, 2, 3.4]), box('#c3abea', 2.2, 3, 4, [-5, 1.8, 2.4]), box('#ff9db0', 2.4, .7, 4.2, [-4.2, 2.2, -3.6]), box('#ffdcc2', 1.5, 5, 5, [0, 6.5, 0], [0, 0, .01]), FLOOR]},
    paper: {left: ['#ff9cc4', .6], right: ['#ffb277', .8], key: ['#ffb476', .36], far: .72, reach: 2.3, tint: .78}
  },
  moonlight: {
    name: 'Moonlight', key: {color: '#b9cdff', power: 3, place: [-1.9, 3.4, 3]}, rim: {color: '#d5e3ff', power: 3, place: [2.6, 3, -2.4]},
    right: {color: '#8aa5f0', power: 1.1, place: [2.6, 1.8, 3]},
    around: {power: .9, color: '#46608f', dim: .5, boxes: [
      box('#d2e0ff', 10, 1.6, 1.6, [-2.6, 3.4, 3.8]), box('#9db8ff', 1.6, 3, 4, [5, 1.8, 2.6]), box('#ffffff', 3, .7, 4.2, [4.4, 2.2, -3.4]), FLOOR]},
    paper: {left: ['#8ba4ee', .3], right: ['#7488d8', .2], key: ['#b4c6ff', .3], far: .42, reach: 1.9, tint: .55}
  },
  spotlight: {
    name: 'Spotlight', key: {color: '#fff2dc', power: 3.7, place: [.9, 3.7, 3.9]}, rim: {color: '#ffffff', power: 2.2, place: [-2, 3.2, -2.6]},
    around: {power: .64, color: '#7a746e', dim: .32, boxes: [
      box('#fff6e6', 14, 1.2, 1.2, [1, 3.5, 4.2]), box('#ffffff', 3, .7, 4.2, [-4.2, 2.2, -3.6]), box('#ffffff', 3, .7, 4.2, [4.4, 2.2, -3.4]), FLOOR]},
    paper: {left: ['#d9d2cc', .12], right: ['#d9d2cc', .12], key: ['#fff4e2', .85], far: .5, reach: 1.8, cone: [9.5, 17]}
  },
  party: {
    name: 'Party', key: {color: '#ff74bd', power: 2.4, place: [2.5, 2.5, 2.8]}, rim: {color: '#b48bff', power: 2.4, place: [-1.4, 3.2, -2.6]},
    left: {color: '#5c8dff', power: 2.2, place: [-3, 2.2, 2.2]}, right: {color: '#ffe6da', power: 1.1, place: [-.4, 2, 4]},
    around: {power: .8, color: '#6b4f9a', dim: .45, boxes: [
      box('#ff7cc0', 9, 1.6, 2.4, [3.8, 2.4, 3]), box('#6d9cff', 8, 1.6, 2.4, [-4, 2.4, 2.8]), box('#ffffff', 1.8, 5, 5, [0, 6.5, 0], [0, 0, .01]), FLOOR]},
    paper: {left: ['#5b8dff', .85], right: ['#ff5aae', .85], key: ['#ff7cc4', .24], far: .6, reach: 2.1, tint: .6}
  }
};

export const LIGHTS = Object.entries(SETUPS).map(([id, {name}]) => ({id, name}));
