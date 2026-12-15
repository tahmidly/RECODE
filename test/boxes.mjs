// node test/boxes.mjs <url> <width>: finds the first places where heights drift by even a fraction of a pixel
import { launch, capture } from '../src/capture.js'; import { prepare } from '../src/prepare.js'; import { render } from '../src/render.js'; import { collectComputed } from '../src/collect.js';
import fs from 'fs';
const [, , url, w = 768] = process.argv, b = await launch(), d = await capture(b, url, () => {}), m = await prepare(d, () => {});
const h = await (await b.newContext()).newPage(), o = await render(m, h, { debug: true });
const c = await b.newContext({ viewport: { width: +w, height: 900 } }), p = await c.newPage();
await p.route('**/*', r => { const f = new URL(r.request().url()).pathname.slice(1) || 'index.html'; const body = f === 'index.html' ? o.html : f === 'css/style.css' ? o.css : m.assets.get(f.replace('assets/', ''))?.body; r.fulfill(body ? { body, contentType: f.endsWith('css') ? 'text/css' : f.endsWith('html') ? 'text/html; charset=utf-8' : f.endsWith('svg') ? 'image/svg+xml' : undefined } : { status: 404, body: '' }); });
await p.goto('http://recode.test/'); await p.waitForTimeout(500);
await p.evaluate(() => document.querySelectorAll('[data-rc]').forEach(e => e.setAttribute('data-rc-id', e.getAttribute('data-rc'))));
const now = await p.evaluate(collectComputed), want = d.computed[w];
let n = 0; for (const i of Object.keys(now)) { const a = want[i]?.b, g = now[i].b; if (a && a.some((v, k) => Math.abs(v - g[k]) > 0.05) && n++ < 14) console.log(m.nodes[i].outTag, (m.nodes[i].cls || []).join('.'), a.join(), '->', g.join()); }
console.log(n, 'boxes differ'); await b.close();
