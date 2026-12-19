// node test/queue.mjs: who starts first in the line. Priority skips the line but never stops a build that runs.
import { createQueue } from '../src/queue.js';
let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const tick = () => new Promise(r => setTimeout(r, 5));
const q = createQueue(1), order = [], gates = {};
const job = (name, priority) => q.add(() => new Promise(r => { order.push(name); gates[name] = r; }), undefined, { priority });
const running = job('running'); await tick();
const a = job('free-a'), b = job('free-b'), p1 = job('paid-1', true), c = job('free-c'), p2 = job('paid-2', true), plain = q.add(async () => {}); await tick();
check('a running build is never interrupted', order.join() === 'running');
check('place() follows the real order', q.place(p1).ahead === 1 && q.place(p2).ahead === 2 && q.place(a).ahead === 3 && q.place(b).ahead === 4 && q.place(c).ahead === 5 && q.place(plain).ahead === 6);
for (const n of ['running', 'paid-1', 'paid-2', 'free-a', 'free-b', 'free-c']) { gates[n](); await tick(); }
check('priority goes first, first come first served within each group', order.join() === 'running,paid-1,paid-2,free-a,free-b,free-c');
await plain.result; check('add(work) without options still works', true);
process.exit(failed ? 1 : 0);
