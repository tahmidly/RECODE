// A small cover picture for a design: the top of the rebuilt page, 480 by 300.
// The full picture can be 1440 by 12000 and more, far too heavy to show in a list of cards.
// A cover is made the first time it is asked for, kept next to the full picture,
// and made again when the full picture is newer.
import fs from 'node:fs/promises';
import { PNG } from 'pngjs';

const WIDE = 480, HIGH = 300;
const making = new Map();
let line = Promise.resolve(); // one at a time, so a page full of new covers never decodes many big pictures at once

export async function cover(full, file) {
  const [from, made] = await Promise.all([fs.stat(full), fs.stat(file).catch(() => null)]);
  if (made && made.mtimeMs >= from.mtimeMs) return file;
  if (!making.has(file)) {
    const work = line.then(() => make(full, file)).finally(() => making.delete(file));
    line = work.catch(() => {});
    making.set(file, work);
  }
  await making.get(file);
  return file;
}

async function make(full, file) {
  const bytes = await fs.readFile(full);
  const big = await new Promise((done, fail) => new PNG().parse(bytes, (e, png) => e ? fail(e) : done(png)));
  const step = big.width / WIDE, rows = Math.min(HIGH, Math.floor(big.height / step));
  const small = new PNG({ width: WIDE, height: rows, colorType: 2 });
  // Each small pixel is the average of the block of big pixels it covers, cropped from the top of the page.
  for (let y = 0; y < rows; y++) {
    const y0 = Math.floor(y * step), y1 = Math.max(y0 + 1, Math.floor((y + 1) * step));
    for (let x = 0; x < WIDE; x++) {
      const x0 = Math.floor(x * step), x1 = Math.max(x0 + 1, Math.floor((x + 1) * step));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const i = (yy * big.width + xx) * 4, a = big.data[i + 3] / 255;
        // Transparent parts show white, the way the page is shown.
        r += big.data[i] * a + 255 * (1 - a); g += big.data[i + 1] * a + 255 * (1 - a); b += big.data[i + 2] * a + 255 * (1 - a); n++;
      }
      const o = (y * WIDE + x) * 4;
      small.data[o] = r / n; small.data[o + 1] = g / n; small.data[o + 2] = b / n; small.data[o + 3] = 255;
    }
  }
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, PNG.sync.write(small, { colorType: 2 }));
  await fs.rename(temp, file);
}
