// node test/guard.mjs: a build that hangs or grows too big is ended, and its Chrome goes with it.
import http from 'node:http';
import { tree, treeMB, watchMemory, readProcs, procMB } from '../src/guard.js';
let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };

// ---------- The memory guard, with a made-up process list: 10 -> 11 -> 12, 10 -> 13, and 99 apart
const procs = new Map([[10, { ppid: 1, mb: 100 }], [11, { ppid: 10, mb: 300 }], [12, { ppid: 11, mb: 400 }], [13, { ppid: 10, mb: 50 }], [99, { ppid: 1, mb: 5000 }]]);
check('the tree holds children at any depth and nothing else', tree(procs, 10).sort().join() === '10,11,12,13');
check('the memory is the sum of the whole tree', treeMB(procs, 10) === 850);
let heavy = null; const stop = watchMemory(10, { maxMB: 800, every: 10, read: () => procs, onHeavy: mb => { heavy = mb; } });
await new Promise(r => setTimeout(r, 60)); stop();
check('over the limit calls onHeavy once with the size', heavy === 850);
heavy = null; const quiet = watchMemory(10, { maxMB: 900, every: 10, read: () => procs, onHeavy: mb => { heavy = mb; } });
await new Promise(r => setTimeout(r, 60)); quiet();
check('under the limit does nothing', heavy === null);
check('a reader that fails does not stop the build', await new Promise(r => { let n = 0; const s = watchMemory(10, { maxMB: 1, every: 10, read: () => { n++; throw new Error('gone'); }, onHeavy: () => r(false) }); setTimeout(() => { s(); r(n > 1); }, 60); }));
check('the real reader sees this process', readProcs().has(process.pid));

// ---------- Memory per process: PSS when present, RSS when not
const files = { '/proc/7/smaps_rollup': 'Rss:   900000 kB\nPss:   204800 kB\nShared_Clean: 5 kB\n', '/proc/7/statm': '1000 256000 0 0 0 0 0' };
check('PSS is used when smaps_rollup is readable', procMB(7, f => { if (f in files) return files[f]; throw new Error('no'); }) === 200);
const rssOnly = { '/proc/8/statm': '1000 256000 0 0 0 0 0' };
check('RSS is the fallback when smaps_rollup cannot be read', procMB(8, f => { if (f in rssOnly) return rssOnly[f]; throw new Error('EACCES'); }) === 1000);
check('RSS is the fallback when smaps_rollup has no Pss line', procMB(7, f => f.endsWith('smaps_rollup') ? 'Rss: 1 kB\n' : files['/proc/7/statm']) === 1000);

// ---------- A build of a page that never answers is stopped by the time limit
process.env.BUILD_MINUTES = '0.1';
const { convert } = await import('../src/build.js');
const site = http.createServer(() => {}).listen(0, '127.0.0.1'); await new Promise(r => site.once('listening', r));
const started = Date.now(); let seen = [];
const spy = setTimeout(() => { seen = tree(readProcs(), process.pid).filter(p => p !== process.pid); }, 4500); // the build and its Chrome, both running
const result = await convert(`http://127.0.0.1:${site.address().port}/`).then(() => null, e => e);
const took = (Date.now() - started) / 1000; clearTimeout(spy);
check('it stops at the limit (6 s here), not at the page timeout', took > 5 && took < 12);
check('the person gets the plain sentence', result?.message === 'This page took too long to copy, so we stopped. Try again, or try another page.');
check('the admin detail says the limit', result?.raw === 'time limit 0.1 min' && !result?.blocked);
check('the build and Chrome were running', seen.length >= 2);
await new Promise(r => setTimeout(r, 3500));
const alive = seen.filter(p => { try { process.kill(p, 0); return true; } catch { return false; } });
check('after a short grace the build and its Chrome are gone', alive.length === 0);
site.close(); process.exit(failed ? 1 : 0);
