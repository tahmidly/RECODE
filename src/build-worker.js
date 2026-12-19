// One build, started by build.js.
import fs from 'node:fs';
// If a Linux server runs out of memory, it should end this build and not another program.
try { fs.writeFileSync('/proc/self/oom_score_adj', '1000'); } catch { /* not Linux */ }
const { convert, recheck } = await import('./pipeline.js');

const stop = new AbortController(), skipped = new Set(), send = m => new Promise(done => { if (process.connected) process.send(m, () => done()); else done(); });
process.on('disconnect', () => process.exit()); // the website was closed
process.on('message', async m => {
  if (m.stop) return stop.abort();
  if (m.skip) return m.skip.forEach(s => skipped.add(s));
  let answer;
  try { answer = { result: m.task === 'recheck' ? await recheck(...m.args) : await convert(m.args[0], log => send({ log }), (...picture) => send({ picture }), stop.signal, m.args[1], skipped, m.args[2]) }; }
  catch (e) { answer = { error: e.message || 'The build failed' }; }
  await send(answer); process.exit();
});
