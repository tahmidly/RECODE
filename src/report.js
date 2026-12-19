import fs from 'node:fs/promises';
import path from 'node:path';
import { makeCover } from './pixels.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export async function writeReport(dir, info, results, originals, scroll, picture) {
  const folder = path.join(dir, 'report');
  await fs.mkdir(folder, { recursive: true });
  const match = {};
  for (const [w, shot] of Object.entries(originals || {})) await fs.writeFile(path.join(folder, `original-${w}.png`), shot);
  if (picture) await fs.writeFile(path.join(folder, 'rebuilt-1440.png'), picture); // not compared, but the lists show it
  for (const [w, r] of Object.entries(results)) {
    match[w] = r.match;
    await fs.writeFile(path.join(folder, `rebuilt-${w}.png`), r.shot);
    await fs.writeFile(path.join(folder, `diff-${w}.png`), r.diff);
  }
  if (scroll) for (const [i, s] of scroll.entries()) for (const [k, b] of [['original', s.original], ['rebuilt', s.rebuilt], ['diff', s.diff]]) await fs.writeFile(path.join(folder, `scroll-${i + 1}-${k}.png`), b);
  // The small picture for the lists is made here, in the build process, so the web server never has to decode the big one.
  await makeCover(path.join(folder, 'rebuilt-1440.png'), path.join(folder, 'cover.png')).catch(() => {}); // the web server makes it later if this fails
  const meta = { ...info, scroll: scroll && { match: Math.floor(scroll.reduce((t, s) => t + s.match, 0) / scroll.length * 100) / 100, stops: scroll.map(s => ({ label: s.label, y: s.y, match: s.match })) }, match, heights: Object.fromEntries(Object.entries(results).map(([w, r]) => [w, r.heights])), checked: new Date().toISOString() };
  await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify(meta, null, 2));
  const rows = Object.keys(match).sort((a, b) => b - a).map(w => `<h2>${w}px: ${match[w]}% match</h2>
<p>Page height: original ${meta.heights[w][0]}px, rebuilt ${meta.heights[w][1]}px</p>
<div class="row">${['original', 'rebuilt', 'diff'].map(k => `<figure><figcaption>${k}</figcaption><a href="report/${k}-${w}.png"><img src="report/${k}-${w}.png" alt="${k} at ${w}px"></a></figure>`).join('')}</div>`).join('\n');
  const stops = (scroll || []).map((s, i) => `<h2>Scroll ${i + 1}, ${s.label}: ${s.match}% match</h2>
<p>Scroll position: original ${s.y[0]}px, rebuilt ${s.y[1]}px</p>
<div class="row">${['original', 'rebuilt', 'diff'].map(k => `<figure><figcaption>${k}</figcaption><img src="report/scroll-${i + 1}-${k}.png" alt="${k}, ${s.label}"></figure>`).join('')}</div>`).join('\n');
  await fs.writeFile(path.join(dir, 'report.html'), `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>Match report: ${esc(info.name)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:32px;color:#1c2321}h2{margin:32px 0 4px}p{margin:0 0 12px;color:#5b6663}.row{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;align-items:start}figure{margin:0}figcaption{text-transform:capitalize;margin-bottom:6px}img{width:100%;border:1px solid #d5dcd9}</style></head>
<body><h1>Match report</h1><p>${esc(info.url)}</p><p>Share of pixels that are the same in both screenshots. Red areas in the diff image are different. Magenta means one page is taller.</p>
${rows || '<p>This build was made without comparing. Choose Measure in the studio to get the scores.</p>'}
${stops}</body></html>`);
  return meta;
}
