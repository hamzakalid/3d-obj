// Makes the pictures of water away from the page.
import {makeWaves} from './wave-maker.js';

onmessage = ({data: {n}}) => { const made = makeWaves(n); postMessage(made, [made.waves.buffer, made.light.buffer]); };
