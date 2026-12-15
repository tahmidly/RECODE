import { Worker } from 'node:worker_threads';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

function pad(img, width, height) {
  if (img.width === width && img.height === height) return img;
  const out = new PNG({ width, height });
  // Magenta padding, so a height difference always counts as a mismatch.
  for (let i = 0; i < out.data.length; i += 4) { out.data[i] = 255; out.data[i + 2] = 255; out.data[i + 3] = 255; }
  PNG.bitblt(img, out, 0, 0, Math.min(img.width, width), Math.min(img.height, height), 0, 0);
  return out;
}

export function compare(aBuf, bBuf) {
  const a = PNG.sync.read(aBuf), b = PNG.sync.read(bBuf);
  const width = Math.max(a.width, b.width), height = Math.max(a.height, b.height);
  const diff = new PNG({ width, height });
  const bad = pixelmatch(pad(a, width, height).data, pad(b, width, height).data, diff.data, width, height, { threshold: 0.1 });
  // Round down, so 100 is only ever shown for a true 100.
  return { match: Math.floor((1 - bad / (width * height)) * 10000) / 100, badPixels: bad, diff: PNG.sync.write(diff), heights: [a.height, b.height] };
}

// The same in its own thread, so several pictures are compared at once.
export const compareAside = (a, b) => new Promise((resolve, reject) => {
  const w = new Worker(new URL('./compare-worker.js', import.meta.url), { workerData: { a, b } });
  w.once('message', r => resolve({ ...r, diff: Buffer.from(r.diff) })).once('error', reject);
});
