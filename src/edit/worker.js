// Parsing a page and writing edits into it takes a few hundred milliseconds for a big page, so it runs in a worker thread, never in the web server's own thread.
// At most two jobs run at once. More wait in a short line, and a full line answers 503 with Retry-After, so a rush never stacks up work or memory.
// The same file is the thread: the first half is the line, the second half runs inside the worker.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { EditError, buildTable, materialize } from './index.js';
import { LIMITS, noMoreRisk, normalise } from './ops.js';

// ---------- inside the worker
const tables = new Map(); // base sha -> element table, the newest 6
function tableOf(key, base) {
  let t = tables.get(key);
  if (t) { tables.delete(key); } else t = buildTable(base);
  tables.set(key, t); if (tables.size > 6) tables.delete(tables.keys().next().value);
  return t;
}
const jobs = {
  // ops (as sent by a browser) written into the base html. Returns the checked ops and the new html.
  apply({ key, base, ops, annotate = false, steps }) {
    const els = tableOf(key, base), checked = normalise(ops, base, els, { steps });
    const out = materialize(base, els, checked, { annotate });
    if (!out.same) throw new EditError('The page could not be saved safely.', 500, 'untouched');
    if (!annotate) {
      if (out.html.length > base.length + LIMITS.grow || out.html.length > LIMITS.size) throw new EditError('The page would become too large.', 413);
      if (!noMoreRisk(base, out.html)) throw new EditError('That edit cannot be saved.', 422, 'risk');
    }
    return { ops: checked, html: out.html };
  },
};
if (!isMainThread) {
  parentPort.on('message', ({ id, job, args }) => {
    try { parentPort.postMessage({ id, value: jobs[job](args) }); }
    catch (e) { parentPort.postMessage({ id, error: { message: e.message, status: e.status || 500, reason: e.reason } }); }
  });
}

// ---------- the line, in the web server
const SIZE = 2, WAITING = 24;
const slots = [], line = []; let count = 0;
const fail = (message, status, retry) => Object.assign(new Error(message), { status, retry });
function start() {
  const slot = { w: new Worker(new URL(import.meta.url)), task: null };
  slot.w.unref();
  const end = e => { const i = slots.indexOf(slot); if (i >= 0) slots.splice(i, 1); const t = slot.task; slot.task = null; if (t) t.fail(fail(e?.message || 'The editor stopped. Try again.', 500)); pump(); };
  slot.w.on('message', ({ id, value, error }) => {
    const t = slot.task; if (!t || t.id !== id) return;
    slot.task = null; slot.w.unref();
    if (error) t.fail(Object.assign(new EditError(error.message, error.status, error.reason))); else t.done(value);
    pump();
  });
  slot.w.on('error', end); slot.w.on('exit', () => end());
  slots.push(slot);
  return slot;
}
function pump() {
  while (line.length) {
    const slot = slots.find(s => !s.task) || (slots.length < SIZE ? start() : null);
    if (!slot) return;
    const task = line.shift(); slot.task = task; slot.w.ref();
    slot.w.postMessage({ id: task.id, job: task.job, args: task.args });
  }
}
export function editJob(job, args) {
  if (line.length >= WAITING) return Promise.reject(fail('The editor is busy right now. Try again in a moment.', 503, 2));
  return new Promise((done, failed) => { line.push({ id: ++count, job, args, done, fail: failed }); pump(); });
}
export const busy = () => ({ running: slots.filter(s => s.task).length, waiting: line.length });
