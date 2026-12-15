// node test/hover.mjs <out folder> [project]: hovers every button and link; lists those that do not react, saves before/after pictures
import { launch } from '../src/capture.js'; const [, , o, name] = process.argv, b = await launch(), shots = [];
const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); p.on('pageerror', e => console.log(e.message)); await p.goto('http://localhost:4600/'); await p.waitForTimeout(900);
const all = await p.$$('a, button, .card-card-3, .question'), same = [], skipped = []; let n = 0;
for (const e of all) {
  if (!await e.isVisible()) continue; const t = (await e.innerText()).trim().replace(/\s+/g, ' ').slice(0, 30) || await e.getAttribute('class');
  await e.evaluate(x => x.closest('header, .stack-3') ? scrollTo({ top: 0, behavior: 'instant' }) : x.scrollIntoView({ block: 'center', behavior: 'instant' })); await p.mouse.move(2, 450); await p.waitForTimeout(900);
  const r = await e.boundingBox(); if (!r || !r.width) { skipped.push(t); continue; } n++;
  const clip = { x: Math.max(0, r.x - 12), y: Math.max(0, r.y - 12), width: Math.min(420, r.width + 24), height: Math.min(110, r.height + 24) };
  const style = () => e.evaluate(x => [x, ...x.querySelectorAll('*')].flatMap(k => [k, '::after'].map((z, i) => { const c = getComputedStyle(k, i ? '::after' : null); return [c.translate, c.scale, c.color, c.backgroundColor, c.opacity, c.filter].join(); })).join('|'));
  const a = await p.screenshot({ clip }), s = await style(); await p.mouse.move(r.x + Math.min(r.width / 2, 200), r.y + Math.min(r.height / 2, 30)); await p.waitForTimeout(330); const c = await p.screenshot({ clip }); if (s === await style()) same.push(t); shots.push([a, c]);
}
console.log(n, 'tested; no reaction:', same, 'skipped:', skipped);
if (name) { const s = await b.newPage({ viewport: { width: 1440, height: 900 } }), clip = { x: 1000, y: 0, width: 440, height: 78 }; await s.goto(`http://localhost:4600/studio#${name}`); await s.waitForTimeout(2200); for (const t of ['a[aria-label="New page"]', 'button[aria-label=Measure]', 'header a.btn-green']) { await s.mouse.move(500, 500); await s.waitForTimeout(400); const a = await s.screenshot({ clip }); await s.hover(t); await s.waitForTimeout(330); shots.push([a, await s.screenshot({ clip })]); } }
const d = x => `data:image/png;base64,${x.toString('base64')}`; await p.setContent(`<body style="margin:0;background:#777;columns:4;column-gap:6px">${shots.map(([a, c]) => `<div style="break-inside:avoid;margin-bottom:8px"><img style="max-width:100%;display:block" src="${d(a)}"><img style="max-width:100%;display:block;margin-top:2px" src="${d(c)}"></div>`).join('')}`); await p.waitForTimeout(400); await p.screenshot({ path: `${o}/hover.png`, fullPage: true }); await b.close();
