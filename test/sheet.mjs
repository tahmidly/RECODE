// node test/sheet.mjs <project> <out.png>: every scroll stop, original | rebuilt, at a third of the size
import fs from 'fs'; import { PNG } from 'pngjs';
const [, , name, to] = process.argv, W = 480, H = 300, n = 8, out = new PNG({ width: (W * 2 + 10) * 2 + 20, height: (H + 10) * n / 2 });
for (let i = 0; i < n; i++) ['original', 'rebuilt'].forEach((k, j) => { const p = PNG.sync.read(fs.readFileSync(`output/${name}/report/scroll-${i + 1}-${k}.png`)), ox = (i % 2) * (W * 2 + 30) + j * (W + 10), oy = Math.floor(i / 2) * (H + 10);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) p.data.copy(out.data, ((oy + y) * out.width + ox + x) * 4, (y * 3 * p.width + x * 3) * 4, (y * 3 * p.width + x * 3) * 4 + 4); });
fs.writeFileSync(to, PNG.sync.write(out));
