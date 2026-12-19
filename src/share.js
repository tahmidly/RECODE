// The pictures of a share page: the top of the original and of the rebuilt page at the same size, and the 1200 by 630 preview for Facebook.
// Made the first time one is asked for, kept next to the report, and made again when a report picture is newer.
// Only PNG can be written without a new package, so these are PNG files.
import fs from 'node:fs/promises';
import path from 'node:path';
import { offload } from './offload.js';
import { plan, readSize } from './pixels.js';

const FILES = { before: 'share-before.png', after: 'share-after.png', og: 'share-og.png' };
const making = new Map();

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
    const work = offload('share', from, files).finally(() => making.delete(dir)); // in a worker thread, one design at a time
    making.set(dir, work);
  }
  await making.get(dir);
  return files;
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
