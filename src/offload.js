// Runs picture work in one small long-lived worker thread. Jobs go in one at a time, so a rush never decodes many big pictures together.
// The worker starts with the first job, keeps the process alive only while a job runs, and starts again if it ever dies.
import { Worker } from 'node:worker_threads';

let worker, line = Promise.resolve(), count = 0;
const pending = new Map();
function start() {
  const w = new Worker(new URL('./pixels-worker.js', import.meta.url));
  w.on('message', ({ id, error }) => { const p = pending.get(id); pending.delete(id); idle(); if (p) error ? p.fail(new Error(error)) : p.done(); });
  const end = e => { if (worker === w) worker = null; for (const [id, p] of pending) { pending.delete(id); p.fail(e || new Error('The picture worker stopped')); } };
  // Adding a message listener holds the process open, so the worker is let go of again whenever no job is waiting.
  w.on('error', end); w.on('exit', () => end());
  w.unref();
  return w;
}
const idle = () => { if (!pending.size) worker?.unref(); };
const send = (job, args) => new Promise((done, fail) => { const id = ++count; pending.set(id, { done, fail }); (worker ||= start()).ref(); worker.postMessage({ id, job, args }); });
export const offload = (job, ...args) => { const work = line.then(() => send(job, args)); line = work.catch(() => {}); return work; };
