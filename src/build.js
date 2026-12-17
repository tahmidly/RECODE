// Runs every build in its own process. Its memory goes back to the system when it ends,
// the website stays quick meanwhile, and a crash only ends that one build.
import { fork } from 'node:child_process';
import os from 'node:os';

const SECRET = /^(CLERK|BKASH)_/;
export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRET.test(k)));

function apart(task, args, { log = () => {}, show = () => {}, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Cancelled'));
    const child = fork(new URL('./build-worker.js', import.meta.url), { serialization: 'advanced', env: cleanEnv() });
    // Other programs on this computer go first. Chrome takes over this priority.
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here */ }
    let kill;
    const stop = () => { if (child.connected) child.send({ stop: true }, () => {}); kill = setTimeout(() => child.kill(), 10000); };
    const end = (done, value) => { signal?.removeEventListener('abort', stop); done(value); };
    signal?.addEventListener('abort', stop, { once: true });
    child.on('message', m => {
      if (m.log !== undefined) log(m.log);
      else if (m.picture) show(Buffer.from(m.picture[0]), ...m.picture.slice(1));
      else if (m.error) end(reject, new Error(m.error));
      else if (m.result) end(resolve, m.result);
    });
    child.on('error', e => end(reject, e));
    child.on('exit', () => { clearTimeout(kill); end(reject, new Error('The build stopped unexpectedly. Try again.')); });
    child.send({ task, args });
  });
}
export const convert = (url, log, show, signal) => apart('convert', [url], { log, show, signal });
export const recheck = name => apart('recheck', [name]);
