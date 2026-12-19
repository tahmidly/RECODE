// node test/edit-load.mjs: the editor under load. Twenty saves at once never block the server, a rush answers 503 with Retry-After
// instead of piling up work, and the rate limit says 429. Prints the save times.
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { buildTable } from '../src/edit/index.js';
import { kit } from './edit-kit.mjs';

let failed = 0; const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`); if (!ok) failed++; };
process.env.EDITOR = 'on';
// A big page: about 600 KB of paragraphs, cards and links
const paragraph = i => `<div class="card"><h3 class="t">Card number ${i}</h3><p class="x">Some text for card ${i} with <b>bold</b> and <a href="/p/${i}">a link</a>, long enough to look like a real page, বাংলা লেখা ${i}.</p><img src="assets/a.png" alt="Card ${i}"></div>\n`;
const BIG = `<!DOCTYPE html>\n<html lang="en"><head><meta charset="UTF-8"><title>Big</title><link rel="stylesheet" href="css/style.css"></head>\n<body>\n${Array.from({ length: 2600 }, (_, i) => paragraph(i)).join('')}</body></html>\n`;
// A page of its own: the same size, but never one the editor has already parsed
const unique = i => BIG.replace('<title>Big</title>', `<title>Big ${i}-${Math.random()}</title>`);
const pct = (list, p) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))];
console.log(`page: ${Math.round(BIG.length / 1024)} KB, ${buildTable(BIG).length} elements`);

const k = await kit({ port: 4783, rates: { edit: [1e6, 1e6] } }), { ask, j } = k;
const h = BIG.length && 'e' + buildTable(BIG).findIndex(e => e.k.includes('t'));
const loop = monitorEventLoopDelay({ resolution: 5 });
try {
  const names = Array.from({ length: 20 }, () => k.design(k.ids.ana, BIG)), state = {};
  // Warm: the first open makes the original and parses the page
  const t0 = performance.now();
  for (const n of names) state[n] = await j(await ask('GET', `/api/edit/${n}`, { as: 'ana' }));
  console.log(`first open of 20 big pages one after the other: ${Math.round(performance.now() - t0)} ms`);

  loop.enable();
  const t1 = performance.now();
  const results = await Promise.all(names.map(async n => { const t = performance.now(), r = await ask('PUT', `/api/edit/${n}`, { as: 'ana', body: { baseRev: state[n].rev, ops: [{ t: 'text', id: h, html: `Saved <b>${n}</b>` }] } }); return { status: r.status, ms: performance.now() - t }; }));
  const batch = performance.now() - t1; loop.disable();
  check('20 saves at once all succeed', results.every(r => r.status === 200) && names.every(n => k.read(n).includes(`Saved <b>${n}</b>`)), results.map(r => r.status).join());
  const p99 = loop.percentile(99) / 1e6;
  check('the server stays responsive: event loop delay p99 under 50 ms', p99 < 50, `p99 ${p99.toFixed(1)} ms, max ${(loop.max / 1e6).toFixed(1)} ms, the 20 saves took ${Math.round(batch)} ms together`);
  loop.reset();

  // Twenty saves of the same design from the same revision: one wins, the others are told it changed
  const same = k.design(k.ids.ana, BIG), s = await j(await ask('GET', `/api/edit/${same}`, { as: 'ana' }));
  const race = await Promise.all(Array.from({ length: 20 }, (_, i) => ask('PUT', `/api/edit/${same}`, { as: 'ana', body: { baseRev: s.rev, ops: [{ t: 'text', id: h, html: `Racer ${i}` }] } }).then(r => r.status)));
  const win = k.store.edits.get(same);
  check('20 saves of one design from the same revision: one wins, 19 get 409, the files match the winner', race.filter(x => x === 200).length === 1 && race.filter(x => x === 409).length === 19 && win.rev === 1 && k.read(same).includes(JSON.parse(win.ops)[0].html));

  // Save times for one person typing: one save after the other on the big page
  const times = [], typist = names[0]; let rev = (await j(await ask('GET', `/api/edit/${typist}`, { as: 'ana' }))).rev;
  for (let i = 0; i < 40; i++) { const t = performance.now(), r = await j(await ask('PUT', `/api/edit/${typist}`, { as: 'ana', body: { baseRev: rev, ops: [{ t: 'text', id: h, html: `Typing ${i} <i>x</i>` }] } })); times.push(performance.now() - t); rev = r.rev; }
  console.log(`save on a ${Math.round(BIG.length / 1024)} KB page: p50 ${pct(times, 0.5).toFixed(0)} ms, p95 ${pct(times, 0.95).toFixed(0)} ms, max ${Math.max(...times).toFixed(0)} ms`);
  check('saves: p50 under 250 ms and p95 under 600 ms', pct(times, 0.5) < 250 && pct(times, 0.95) < 600);

  // The first save of a page nobody has parsed yet (a new design, or the server just started)
  const cs = []; for (let i = 0; i < 8; i++) { const n = k.design(k.ids.ana, unique(100 + i)), st = await j(await ask('GET', `/api/edit/${n}`, { as: 'ana' })), t = performance.now(); await ask('PUT', `/api/edit/${n}`, { as: 'ana', body: { baseRev: st.rev, ops: [{ t: 'text', id: h, html: 'First save' }] } }); cs.push(performance.now() - t); }
  console.log(`first save of a page that was never parsed (cold): p50 ${pct(cs, 0.5).toFixed(0)} ms, max ${Math.max(...cs).toFixed(0)} ms`);
  check('cold save under 600 ms', Math.max(...cs) < 600);

  // The page for the editor: cold (parse in the worker) and warm (kept)
  const fresh = k.design(k.ids.ana, unique(0)), c0 = performance.now(); const cold = await ask('GET', `/api/edit/${fresh}/page`, { as: 'ana' }); await cold.text(); const coldMs = performance.now() - c0;
  const w = []; for (let i = 0; i < 20; i++) { const t = performance.now(); await (await ask('GET', `/api/edit/${fresh}/page`, { as: 'ana' })).text(); w.push(performance.now() - t); }
  const f = []; for (let i = 0; i < 10; i++) { const n = k.design(k.ids.ana, unique(i)), t = performance.now(); await (await ask('GET', `/api/edit/${n}/page`, { as: 'ana' })).text(); f.push(performance.now() - t); }
  console.log(`page for the editor: first ever (cold) ${coldMs.toFixed(0)} ms, other new designs (parse each) p50 ${pct(f, 0.5).toFixed(0)} ms, kept (warm) p50 ${pct(w, 0.5).toFixed(0)} ms, p95 ${pct(w, 0.95).toFixed(0)} ms`);
  check('page: warm under 150 ms, cold under 400 ms', pct(w, 0.95) < 150 && pct(f, 0.5) < 400 && coldMs < 1500);

  // A rush of pages nobody has opened yet: the line is short, the rest are told to come back
  const rush = Array.from({ length: 70 }, (_, i) => k.design(k.ids.ana, unique(i)));
  const answers = await Promise.all(rush.map(n => ask('GET', `/api/edit/${n}/page`, { as: 'ana' }).then(r => ({ status: r.status, retry: r.headers.get('retry-after') }))));
  const busy = answers.filter(a => a.status === 503), done = answers.filter(a => a.status === 200);
  check('a rush of opens: some are answered 503 with Retry-After, the others are served', busy.length > 0 && busy.every(a => +a.retry > 0) && done.length > 0 && busy.length + done.length === 70, `${done.length} served, ${busy.length} told to wait`);
  await new Promise(r => setTimeout(r, 2000));
  check('afterwards the same pages open', (await ask('GET', `/api/edit/${rush[answers.findIndex(a => a.status === 503)]}/page`, { as: 'ana' })).status === 200);
} finally { loop.disable(); k.close(); }

// The rate limit, with the normal numbers: 60 in a burst, then 60 a minute
{
  const l = await kit({ port: 4784 }), name = l.design(l.ids.ana);
  const codes = []; for (let i = 0; i < 75; i++) { const r = await l.ask('GET', `/api/edit/${name}`, { as: 'ana' }); codes.push([r.status, r.headers.get('retry-after')]); }
  const first = codes.findIndex(([s]) => s === 429);
  check('the 61st request in a minute is answered 429 with Retry-After, the first 60 are fine', first === 60 && codes.slice(0, 60).every(([s]) => s === 200) && +codes[first][1] > 0, `first 429 at ${first + 1}`);
  check('another person is not slowed down by it', (await l.ask('GET', `/api/edit/${l.design(l.ids.ben)}`, { as: 'ben' })).status === 200);
  l.close();
}
console.log(failed ? `\n${failed} FAILED` : '\nAll edit-load checks passed');
process.exit(failed ? 1 : 0);
