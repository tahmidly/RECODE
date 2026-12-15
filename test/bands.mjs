// Lists the vertical bands of a page where the rebuilt version differs most.
import fs from 'fs'; import { PNG } from 'pngjs';
const [, , name, w = '1440'] = process.argv, d = PNG.sync.read(fs.readFileSync(`output/${name}/report/diff-${w}.png`));
const H = 200, out = [];
for (let y = 0; y < d.height; y += H) { let n = 0; for (let j = y; j < Math.min(y + H, d.height); j++) for (let x = 0; x < d.width; x++) { const i = (j * d.width + x) * 4; if (d.data[i] === 255 && d.data[i + 1] === 0) n++; } if (n > 200) out.push(`${y}: ${n}`); }
console.log(out.join('\n'));
