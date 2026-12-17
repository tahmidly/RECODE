// One build, started by build.js.
import fs from 'node:fs';
// If a Linux server runs out of memory, it should end this build and not another program.
try { fs.writeFileSync('/proc/self/oom_score_adj', '1000'); } catch { /* not Linux */ }
const { convert, recheck } = await import('./pipeline.js');

const stop = new AbortController(), send = m => new Promise(done => { process.connected ? process.send(m, () => done()) : done(); });
process.on('disconnect', () => process.exit()); // the website was closed
process.on('message', async m => {
  if (m.stop) return stop.abort();
  let answer;
  try { answer = { result: m.task === 'recheck' ? await recheck(...m.args) : await convert(...m.args, log => send({ log }), (...picture) => send({ picture }), stop.signal) }; }
  catch (e) { answer = { error: e.message || 'The build failed' }; }
  await send(answer); process.exit();
});
