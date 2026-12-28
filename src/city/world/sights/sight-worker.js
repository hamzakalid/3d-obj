// Builds sights away from the page. Asked with {key, near, site}; answers the arrays of its meshes, without copying.
import {buildSight, handOver} from './build.js';

onmessage = ({data: {key, site, near}}) => {
  try { const made = buildSight(site, near); postMessage({key, made}, handOver(made)); }
  catch (error) { postMessage({key, error: `${site.id}: ${error.stack ?? error}`}); }
};
