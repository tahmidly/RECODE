// node test/crop.mjs <project> <width> <y> <height> <out.png>: original | rebuilt, side by side
import fs from 'fs'; import { PNG } from 'pngjs';
const [, , name, w, y, h, to] = process.argv;
const [a, b] = ['original', 'rebuilt'].map(k => PNG.sync.read(fs.readFileSync(`output/${name}/report/${k}-${w}.png`)));
const out = new PNG({ width: +w * 2 + 10, height: +h });
[a, b].forEach((p, i) => { const hh = Math.min(+h, p.height - y); if (hh > 0) PNG.bitblt(p, out, 0, +y, +w, hh, i * (+w + 10), 0); });
fs.writeFileSync(to, PNG.sync.write(out));
