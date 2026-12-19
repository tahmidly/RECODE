// A worker thread for picture work: the web server hands it a job and keeps answering visitors meanwhile.
import { parentPort } from 'node:worker_threads';
import { makeCover, makeShare } from './pixels.js';

const JOBS = { cover: makeCover, share: makeShare };
parentPort.on('message', async ({ id, job, args }) => {
  try { await JOBS[job](...args); parentPort.postMessage({ id }); } catch (e) { parentPort.postMessage({ id, error: e.message || 'The picture could not be made' }); }
});
