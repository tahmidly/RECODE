// Runs every build in its own process. Its memory goes back to the system when it ends,
// the website stays quick meanwhile, and a crash only ends that one build.
import { fork } from 'node:child_process';
import os from 'node:os';
import { BUILD_MAX_MB, BUILD_MINUTES, hasProc, readProcs, tree, watchMemory } from './guard.js';

const SECRET = /^(CLERK|BKASH|GOOGLE)_/;
export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRET.test(k)));

function apart(task, args, { log = () => {}, show = () => {}, signal, skipper } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Cancelled'));
    const child = fork(new URL('./build-worker.js', import.meta.url), { serialization: 'advanced', env: cleanEnv() });
    // Other programs on this computer go first. Chrome takes over this priority.
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here */ }
    let kill, settled = false; const guards = [];
    const stop = () => { if (child.connected) child.send({ stop: true }, () => {}); kill = setTimeout(() => ends(), 10000); };
    // The build and everything it started (Chrome). The list is read again at the last moment, so nothing new is missed.
    const ends = (before = []) => { let now = []; try { now = tree(readProcs(), child.pid); } catch { /* ps missing */ } for (const p of new Set([...before, ...now, child.pid])) try { process.kill(p, 'SIGKILL'); } catch { /* gone */ } };
    const skip = e => { if (child.connected) child.send({ skip: e.detail }, () => {}); };
    const end = (done, value) => { settled = true; for (const g of guards) g(); signal?.removeEventListener('abort', stop); skipper?.removeEventListener('skip', skip); done(value); };
    skipper?.addEventListener('skip', skip);
    signal?.addEventListener('abort', stop, { once: true });
    child.on('message', m => {
      if (m.log !== undefined) log(m.log);
      else if (m.picture) show(Buffer.from(m.picture[0]), ...m.picture.slice(1));
      else if (m.error) end(reject, new Error(m.error));
      else if (m.result) end(resolve, m.result);
    });
    child.on('error', e => end(reject, e));
    child.on('exit', () => { clearTimeout(kill); end(reject, new Error('The build stopped unexpectedly. Try again.')); });
    // A build that runs too long or grows too big is ended for good (Chrome too), so one page cannot take the server down.
    // The time counts from here, when the build really starts, not from the wait in the line.
    const give = (text, raw) => {
      if (settled) return; guards.forEach(g => g()); end(reject, Object.assign(new Error(text), { raw }));
      let pids = [child.pid]; try { pids = tree(readProcs(), child.pid); } catch { /* ps missing */ }
      if (child.connected) child.send({ stop: true }, () => {}); // a short chance to close Chrome by itself
      setTimeout(() => ends(pids), 2000);
    };
    if (task === 'convert') {
      const minutes = BUILD_MINUTES(), max = BUILD_MAX_MB(), late = setTimeout(() => give('This page took too long to copy, so we stopped. Try again, or try another page.', `time limit ${+minutes.toFixed(2)} min`), minutes * 60000);
      guards.push(() => clearTimeout(late));
      if (hasProc()) guards.push(watchMemory(child.pid, { maxMB: max, onHeavy: mb => give('This page is too heavy to copy right now. Try another page.', `memory limit ${max} MB, used ${mb} MB`) }));
    }
    child.send({ task, args });
  });
}
// skipper: an EventTarget. A 'skip' event with a list of steps in its detail leaves those steps out from then on.
export const convert = (url, log, show, signal, options, skipper, source) => apart('convert', [url, options, source], { log, show, signal, skipper });
export const recheck = name => apart('recheck', [name]);
