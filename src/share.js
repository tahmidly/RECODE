// The pictures of a share page: the top of the original and of the rebuilt page at the same size, and the 1200 by 630 preview for Facebook.
// Made the first time one is asked for, kept next to the report, and made again when a report picture is newer.
// Only PNG can be written without a new package, so these are PNG files.
import fs from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';

const WIDE = 1200, FILES = { before: 'share-before.png', after: 'share-after.png', og: 'share-og.png' };
const OG = { wide: 1200, high: 630, edge: 36 }, GROUND = [7, 11, 9], GREEN = [46, 245, 142];
const making = new Map();
let line = Promise.resolve(); // one design at a time, so a rush of new pages never decodes many big pictures at once

export const shareFiles = dir => Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, path.join(dir, 'report', f)]));

// Both pictures of the widest size that has both. Rebuilt and original are the same width, so the slider lines up.
async function sources(dir) {
  for (const w of [1440, 1920, 768]) {
    const a = path.join(dir, 'report', `original-${w}.png`), b = path.join(dir, 'report', `rebuilt-${w}.png`);
    const [x, y] = await Promise.all([fs.stat(a).catch(() => null), fs.stat(b).catch(() => null)]);
    if (x && y) return { before: a, after: b, time: Math.max(x.mtimeMs, y.mtimeMs) };
  }
  return null;
}

const readSize = async file => { const h = await fs.open(file, 'r'); try { const b = Buffer.alloc(24); await h.read(b, 0, 24, 0); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; } finally { await h.close(); } };
// How the two pictures are shrunk. The top as tall as the page is wide is about a screen and a half at desktop size.
// Read from the file headers only, so a page can say how big its pictures will be without making them.
function plan(a, b) {
  const narrow = Math.min(a.w, b.w), width = Math.min(WIDE, narrow), step = narrow / width;
  return { width, step, rows: Math.max(1, Math.min(Math.floor(narrow / step), Math.floor(Math.min(a.h, b.h) / step))) };
}
export async function shareSize(dir) {
  const from = await sources(dir); if (!from) return null;
  const { width, rows } = plan(await readSize(from.before), await readSize(from.after));
  return { width, height: rows };
}

// The three pictures of one design, or null when it has no pair of pictures to compare.
export async function shareImages(dir) {
  const from = await sources(dir); if (!from) return null;
  const files = shareFiles(dir), made = await Promise.all(Object.values(files).map(f => fs.stat(f).catch(() => null)));
  if (made.every(m => m && m.mtimeMs >= from.time)) return files;
  if (!making.has(dir)) {
    const work = line.then(() => make(from, files)).finally(() => making.delete(dir));
    line = work.catch(() => {});
    making.set(dir, work);
  }
  await making.get(dir);
  return files;
}

const read = async file => { const bytes = await fs.readFile(file); return new Promise((done, fail) => new PNG().parse(bytes, (e, png) => (e ? fail(e) : done(png)))); };

// Fills a box of `out` with the part of `big` that starts at (sx, sy), shrunk by `step`.
// Each new pixel is the average of the block it covers. Transparent parts show white, the way the page is shown.
function paint(out, dx, dy, w, h, big, sx, sy, step) {
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(sy + y * step), y1 = Math.max(y0 + 1, Math.floor(sy + (y + 1) * step));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(sx + x * step), x1 = Math.max(x0 + 1, Math.floor(sx + (x + 1) * step));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1 && yy < big.height; yy++) for (let xx = x0; xx < x1 && xx < big.width; xx++) {
        const i = (yy * big.width + xx) * 4, a = big.data[i + 3] / 255;
        r += big.data[i] * a + 255 * (1 - a); g += big.data[i + 1] * a + 255 * (1 - a); b += big.data[i + 2] * a + 255 * (1 - a); n++;
      }
      const o = ((dy + y) * out.width + dx + x) * 4;
      if (n) { out.data[o] = r / n; out.data[o + 1] = g / n; out.data[o + 2] = b / n; }
      out.data[o + 3] = 255;
    }
  }
}
const fill = (png, color) => { for (let i = 0; i < png.data.length; i += 4) { png.data[i] = color[0]; png.data[i + 1] = color[1]; png.data[i + 2] = color[2]; png.data[i + 3] = 255; } };
const put = (png, x, y, c) => { const o = (y * png.width + x) * 4; png.data[o] = c[0]; png.data[o + 1] = c[1]; png.data[o + 2] = c[2]; png.data[o + 3] = 255; };
const save = async (file, png) => { const temp = `${file}.${process.pid}.tmp`; await fs.writeFile(temp, PNG.sync.write(png, { colorType: 2, deflateLevel: 4 })); await fs.rename(temp, file); };

async function make(from, files) {
  const [a, b] = await Promise.all([read(from.before), read(from.after)]);
  const { width, step, rows } = plan({ w: a.width, h: a.height }, { w: b.width, h: b.height });
  for (const [key, big] of [['before', a], ['after', b]]) {
    const png = new PNG({ width, height: rows, colorType: 2 }); paint(png, 0, 0, width, rows, big, 0, 0, step); await save(files[key], png);
  }
  // The preview: left half original, right half rebuilt, one green line between, inside a thin green frame.
  const { wide, high, edge } = OG, inner = { w: wide - 2 * edge, h: high - 2 * edge }, og = new PNG({ width: wide, height: high, colorType: 2 });
  const scale = Math.min(a.width, b.width) / inner.w, half = Math.floor(inner.w / 2);
  fill(og, GROUND);
  for (let y = edge - 3; y < high - edge + 3; y++) for (let x = edge - 3; x < wide - edge + 3; x++) if (y < edge || y >= high - edge || x < edge || x >= wide - edge) put(og, x, y, GREEN);
  paint(og, edge, edge, half, inner.h, a, 0, 0, scale);
  paint(og, edge + half, edge, inner.w - half, inner.h, b, half * scale, 0, scale);
  for (let y = edge; y < high - edge; y++) for (let x = edge + half - 2; x < edge + half + 2; x++) put(og, x, y, GREEN);
  await save(files.og, og);
}

const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// The page is one file with a block for each state. live: the before and after. Otherwise: "no longer shared".
// A block <!--match--> is kept only when the value has something in it. {{key}} is filled in with text that is made safe first.
export function fillPage(html, live, values) {
  const drop = live ? 'gone' : 'live';
  return html.replace(new RegExp(`<!--${drop}-->[\\s\\S]*?<!--/${drop}-->`, 'g'), '')
    .replace(/<!--match-->([\s\S]*?)<!--\/match-->/g, (_, inside) => (values.match == null ? '' : inside))
    .replace(/<!--\/?(?:live|gone)-->/g, '')
    .replace(/\{\{(\w+)\}\}/g, (all, key) => (key in values ? esc(values[key]) : all));
}
