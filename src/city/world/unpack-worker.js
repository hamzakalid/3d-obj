// Unpacks the surfaces away from the page.
import {unpack} from './unpack.js';

onmessage = async ({data: {id, buffer, size, bumps}}) => { const r = await unpack(buffer, size, bumps); postMessage({id, ...r}, [r.albedo.buffer, r.relief.buffer]); };
