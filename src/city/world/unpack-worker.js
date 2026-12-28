// Unpacks the surfaces away from the page.
import {unpack} from './unpack.js';

onmessage = async ({data: {buffer, size, bumps}}) => { const r = await unpack(buffer, size, bumps); postMessage(r, [r.albedo.buffer, r.relief.buffer]); };
