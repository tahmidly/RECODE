// node test/tiles.mjs <url> <out folder> [width]: the whole page as readable screenshots, one per 1800px
import { launch } from '../src/capture.js';
const [, , url, out, w = 1440] = process.argv, b = await launch(), p = await b.newPage({ viewport: { width: +w, height: 900 } });
await p.goto(url); await p.waitForTimeout(1500);
const h = await p.evaluate(() => document.documentElement.scrollHeight), n = Math.ceil(h / 1800);
for (let i = 0; i < n; i++) await p.screenshot({ path: `${out}/tile-${w}-${i}.png`, fullPage: true, clip: { x: 0, y: i * 1800, width: +w, height: Math.min(1800, h - i * 1800) } });
console.log(h, n); await b.close();
