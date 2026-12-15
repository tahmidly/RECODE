// node test/ui.mjs <out folder> [project]: looks at the landing page while scrolling, and at the studio
import { launch } from '../src/capture.js'; import { PNG } from 'pngjs'; import fs from 'fs';
const [, , out, name] = process.argv, b = await launch(), errs = [];
for (const [w, h, tag] of [[1440, 900, 'd'], [768, 1000, 't'], [390, 844, 'm']]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => errs.push(e.message)); p.on('response', r => r.status() >= 400 && errs.push(r.url()));
  await p.goto('http://localhost:4600/'); await p.waitForTimeout(1500);
  const H = await p.evaluate(() => document.documentElement.scrollHeight), shots = []; console.log(tag, H, 'sideways', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  for (let y = 0; y < H; y += h - 60) { await p.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await p.waitForTimeout(tag === 'd' ? 2300 : 900); shots.push(PNG.sync.read(await p.screenshot())); }
  const k = tag === 'm' ? 1 : 2, cols = tag === 'm' ? 6 : 3, cw = Math.floor(w / k), ch = Math.floor(h / k), s = new PNG({ width: (cw + 8) * cols, height: (ch + 8) * Math.ceil(shots.length / cols) });
  shots.forEach((q, i) => { for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) q.data.copy(s.data, ((Math.floor(i / cols) * (ch + 8) + y) * s.width + (i % cols) * (cw + 8) + x) * 4, (y * k * w + x * k) * 4, (y * k * w + x * k) * 4 + 4); });
  fs.writeFileSync(`${out}/land-${tag}.png`, PNG.sync.write(s));
  if (name && tag !== 't') { await p.goto(`http://localhost:4600/studio#${name}`); await p.waitForTimeout(3000); await p.screenshot({ path: `${out}/studio-${tag}.png` }); }
}
console.log('errors', errs); await b.close();
