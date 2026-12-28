// Does the jobs of jobs.js off the page's hands. See reader.js.
import {photoJobs} from './jobs.js';

let jobs = null, last = Promise.resolve();
self.onmessage = ({data: {id, kind, item, data}}) => {
  if (data) { jobs = photoJobs(data); return; }
  last = last.then(async () => {
    try {
      const made = await jobs[kind](item, part => self.postMessage({id, part}));
      self.postMessage({id, made}, made?.sheet ? [made.sheet.buffer] : []);
    } catch (error) {
      console.warn(error);
      self.postMessage({id, error: String(error?.message ?? error)});
    }
  });
};
