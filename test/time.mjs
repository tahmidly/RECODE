// node test/time.mjs <url>: converts a page and prints how long every step took
import { convert } from '../src/pipeline.js';
const t0 = Date.now(); let last = t0;
const r = await convert(process.argv[2], t => { const n = Date.now(); console.log(`+${((n - last) / 1000).toFixed(1)}s`.padStart(8), `${((n - t0) / 1000).toFixed(0)}s`.padStart(5), t); last = n; });
console.log(`+${((Date.now() - last) / 1000).toFixed(1)}s end`, r.name, r.seconds + 's', JSON.stringify(r.match), JSON.stringify(r.heights), 'scroll', r.scroll?.match);
