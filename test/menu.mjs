// Offline test: a "priority+" menu whose script moves the items that do not fit under "More".
// It decides by the room there is, not by a media query, so every item moves at a width of its own.
// The rebuilt page must show the same items in the bar and under "More" at every width, and "More" must still open.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
import { convert, OUTPUT } from '../src/pipeline.js';
import { launch } from '../src/capture.js';

const PAGE = `<!DOCTYPE html><html><head><title>Menu</title><style>
body { margin: 0; font: 16px/1.5 sans-serif; }
header { display: flex; align-items: center; height: 80px; padding: 0 200px; background: #fff; border-bottom: 1px solid #ddd; }
nav { width: calc(100vw - 400px); }
.bar { display: flex; margin: 0; padding: 0; list-style: none; }
.bar > li { flex: none; width: 150px; }
.bar a { color: rgb(20, 20, 20); text-decoration: none; }
.more { position: relative; width: 100px; }
.more button { font: inherit; background: none; border: 0; cursor: pointer; }
.more-list { display: none; position: absolute; top: 100%; right: 0; width: 200px; margin: 0; padding: 8px; list-style: none; background: rgb(240, 240, 250); }
.more:hover .more-list { display: block; }
main { height: 1200px; background: rgb(230, 236, 245); }
</style></head><body>
<header><nav><ul class="bar">
${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => `<li class="item"><a href="#item-${i}">Item ${i}</a></li>`).join('')}
<li class="more"><button type="button">More</button><ul class="more-list"></ul></li>
</ul></nav></header>
<main></main>
<script>
const nav = document.querySelector('nav'), bar = document.querySelector('.bar'), more = document.querySelector('.more'), list = document.querySelector('.more-list');
const items = [...document.querySelectorAll('.item')];
const fit = () => {
  const room = Math.max(0, Math.floor((nav.clientWidth - 100) / 150));
  items.forEach((li, i) => { if (i < room) bar.insertBefore(li, more); else list.append(li); });
  more.style.display = room >= items.length ? 'none' : '';
};
fit(); addEventListener('resize', fit);
</script></body></html>`;

const serve = dir => http.createServer((q, r) => {
  const file = path.join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/$/, '/index.html'));
  if (!file.startsWith(dir) || !fs.existsSync(file)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');

const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(PAGE); }).listen(0, '127.0.0.1');
await new Promise(r => s.once('listening', r));
let dir, browser, site;
try {
  const result = await convert(`http://127.0.0.1:${s.address().port}/menu`, () => {}, () => {}, null, { check: false, motion: false }); // effects stay: "More" opens on :hover
  dir = path.join(OUTPUT, result.name);
  site = serve(dir); await new Promise(r => site.once('listening', r));
  browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // The items shown in the bar, and those under "More".
  const menu = () => page.evaluate(() => {
    const bar = document.querySelector('nav ul'), shown = e => getComputedStyle(e).display !== 'none';
    const name = li => li.textContent.trim();
    return {
      bar: [...bar.children].filter(li => shown(li) && li.querySelector(':scope > a')).map(name).join(', '),
      more: [...bar.querySelectorAll(':scope li li')].filter(shown).map(name).join(', '),
      button: [...bar.children].some(li => shown(li) && li.querySelector(':scope > button')),
    };
  });
  const original = `http://127.0.0.1:${s.address().port}/menu`, rebuilt = `http://127.0.0.1:${site.address().port}/`;
  for (const w of [390, 700, 900, 1440, 1600, 1750, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(original); const a = await menu();
    await page.goto(rebuilt); const b = await menu();
    assert.deepEqual(b, a, `the menu at ${w}px is the same as the original`);
  }
  // "More" still opens, and holds only what does not fit.
  for (const w of [1440, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(rebuilt); await page.hover('nav button'); await page.waitForTimeout(200);
    const open = await page.evaluate(() => [...document.querySelectorAll('nav li li')].filter(li => li.getBoundingClientRect().width > 0).map(li => li.textContent.trim()).join(', '));
    assert.equal(open, w === 1440 ? 'Item 7, Item 8, Item 9, Item 10' : 'Item 10', `More opens at ${w}px`);
  }
  console.log('All menu checks passed');
} finally { s.close(); site?.close(); await browser?.close(); if (dir) fs.rmSync(dir, { recursive: true }); }
