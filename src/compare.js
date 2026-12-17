// Compares two screenshots. A long page unpacks to more than 100 MB, so both are read and compared in bands of rows.
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { createInflate, createDeflate, crc32 } from 'node:zlib';
import pixelmatch from 'pixelmatch';

const BAND = 400, EDGE = 2; // pixelmatch looks up to two rows further to recognise smooth edges

function open(png) {
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), [depth, color, , , interlaced] = png.subarray(24, 29), parts = [];
  if (depth !== 8 || ![2, 6].includes(color) || interlaced) throw new Error('This kind of PNG is not supported');
  for (let at = 8; at < png.length;) { const size = png.readUInt32BE(at); if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + size)); at += size + 12; }
  return { width, height, rows: rows(parts, width, height, color === 6 ? 4 : 3) };
}

// Unpacks one row after the other as RGBA
async function* rows(parts, width, height, bytes) {
  const inflate = createInflate(), size = width * bytes; let last = Buffer.alloc(size), row = Buffer.alloc(size), filter = -1, x = 0, done = 0;
  (async () => { for (const p of parts) if (!inflate.write(p)) await once(inflate, 'drain'); inflate.end(); })().catch(() => {});
  for await (const chunk of inflate) for (let at = 0; at < chunk.length && done < height;) {
    if (filter < 0) { filter = chunk[at++]; continue; }
    const n = Math.min(size - x, chunk.length - at); chunk.copy(row, x, at, at + n); x += n; at += n;
    if (x < size) continue;
    for (let i = 0; i < size && filter; i++) {
      const a = i < bytes ? 0 : row[i - bytes], b = last[i];
      if (filter === 1) row[i] += a; else if (filter === 2) row[i] += b; else if (filter === 3) row[i] += (a + b) >> 1;
      else { const c = i < bytes ? 0 : last[i - bytes], p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    }
    const out = Buffer.alloc(width * 4, 255);
    if (bytes === 4) row.copy(out); else for (let i = 0, o = 0; i < size; i += 3, o += 4) { out[o] = row[i]; out[o + 1] = row[i + 1]; out[o + 2] = row[i + 2]; }
    yield out; [last, row] = [row, last]; filter = -1; x = 0; done++;
  }
}

function chunk(type, body) {
  const out = Buffer.alloc(body.length + 12); out.writeUInt32BE(body.length); out.write(type, 4, 'latin1'); body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, body.length + 8)), body.length + 8); return out;
}

export async function compare(aPng, bPng) {
  const a = open(aPng), b = open(bPng), width = Math.max(a.width, b.width), height = Math.max(a.height, b.height), line = width * 4;
  // Magenta where one picture has nothing, so a height difference always counts as a mismatch.
  const empty = Buffer.alloc(line, Buffer.from([255, 0, 255, 255]));
  const next = async p => { const { value } = await p.rows.next(); if (!value) return empty; return value.length === line ? value : Buffer.concat([value, empty.subarray(value.length)]); };
  const deflate = createDeflate({ level: 6 }), packed = []; deflate.on('data', d => packed.push(d));
  const left = [], right = []; let first = 0, bad = 0; // the rows in memory, and the number of the first one
  for (let y = 0; y < height; y += BAND) {
    const end = Math.min(height, y + BAND), from = Math.max(0, y - EDGE), to = Math.min(height, end + EDGE);
    while (first < from) { left.shift(); right.shift(); first++; }
    while (first + left.length < to) { left.push(await next(a)); right.push(await next(b)); }
    const diff = Buffer.alloc(line * left.length);
    pixelmatch(Buffer.concat(left), Buffer.concat(right), diff, width, left.length, { threshold: 0.1 });
    const raw = Buffer.alloc((line + 1) * (end - y));
    for (let r = y; r < end; r++) {
      const at = (r - first) * line;
      for (let i = at; i < at + line; i += 4) if (diff[i] === 255 && diff[i + 1] === 0 && diff[i + 2] === 0) bad++; // red: a different pixel
      diff.copy(raw, (r - y) * (line + 1) + 1, at, at + line);
    }
    if (!deflate.write(raw)) await once(deflate, 'drain');
  }
  deflate.end(); await once(deflate, 'end');
  const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
  const diff = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', Buffer.concat(packed)), chunk('IEND', Buffer.alloc(0))]);
  // Round down, so 100 is only ever shown for a true 100.
  return { match: Math.floor((1 - bad / (width * height)) * 10000) / 100, badPixels: bad, diff, heights: [a.height, b.height] };
}

// The same in its own thread, which gives its memory back when it ends. One at a time.
let line = Promise.resolve();
export function compareAside(a, b) { const turn = line.then(() => inThread(a, b)); line = turn.catch(() => {}); return turn; }
const inThread = (a, b) => new Promise((resolve, reject) => {
  const w = new Worker(new URL('./compare-worker.js', import.meta.url), { workerData: { a, b } });
  w.once('message', r => resolve({ ...r, diff: Buffer.from(r.diff) })).once('error', reject);
});
