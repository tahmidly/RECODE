// node test/eyes.mjs <project> <out.png> [width] [height]: original site and copy side by side at several scroll positions
import { launch } from '../src/capture.js'; import { PNG } from 'pngjs'; import fs from 'fs';
const [, , name, out, w = 1905, h = 950] = process.argv, W = +w, H = +h, url = JSON.parse(fs.readFileSync(`output/${name}/report/result.json`)).url, b = await launch(), parts = [0, 0.04, 0.09, 0.11, 0.3, 0.6, 1];
const run = async u => { const p = await b.newPage({ viewport: { width: W, height: H } }); await p.goto(u); await p.waitForTimeout(3000); await p.mouse.move(3, 400); const l = [];
  for (const q of parts) { const to = await p.evaluate(q => Math.round(q * (document.documentElement.scrollHeight - innerHeight)), q); for (let i = 0; i < 90; i++) { const y = await p.evaluate(() => scrollY); if (Math.abs(to - y) < 2) break; await p.mouse.wheel(0, Math.min(200, to - y)); await p.waitForTimeout(25); } await p.waitForTimeout(1300); l.push(PNG.sync.read(await p.screenshot())); } return l; };
const [A, B] = await Promise.all([run(url), run(`http://localhost:4600/output/${name}/index.html`)]), k = W > 1000 ? 3 : 2, cw = Math.floor(W / k), ch = Math.floor(H / k), sheet = new PNG({ width: cw * 2 + 10, height: (ch + 8) * parts.length });
[A, B].forEach((l, j) => l.forEach((p, i) => { for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) p.data.copy(sheet.data, ((i * (ch + 8) + y) * sheet.width + j * (cw + 10) + x) * 4, (y * k * W + x * k) * 4, (y * k * W + x * k) * 4 + 4); }));
fs.writeFileSync(out, PNG.sync.write(sheet)); await b.close();
