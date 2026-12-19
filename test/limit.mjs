// node test/limit.mjs: the token bucket that limits tries per person or address.
import { createLimit } from '../src/limit.js';
let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
let t = 0; const l = createLimit({ burst: 3, perMinute: 6, now: () => t }); // one try every 10 seconds
check('the first tries up to the burst pass', [1, 2, 3].every(() => l.take('a') === 0));
const wait = l.take('a');
check('the next try is refused with seconds to wait', wait === 10);
check('another key has its own bucket', l.take('b') === 0);
t += 9000; check('still refused just before a token is back', l.take('a') > 0);
t += 1000; check('allowed again once a token is back', l.take('a') === 0 && l.take('a') > 0);
t += 10 * 60000; check('a long wait only refills to the burst', [1, 2, 3].every(() => l.take('a') === 0) && l.take('a') > 0);
t += 10 * 60000; l.clean(); check('full buckets are forgotten, so memory stays small', l.size() === 0);
for (let i = 0; i < 1000; i++) l.take(`ip${i}`);
check('many keys fill buckets', l.size() === 1000);
t += 60000; l.clean(); check('they are forgotten when full again', l.size() === 0);
l.stop(); process.exit(failed ? 1 : 0);
