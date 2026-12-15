// node test/responsive.mjs <out folder>: the landing page at many widths; lists sideways scroll, cut text and overlaps, saves hero and full-page pictures
import { launch } from '../src/capture.js'; const o = process.argv[2], b = await launch();
for (const [w, h] of [[320, 640], [360, 780], [414, 896], [483, 910], [600, 900], [700, 900], [820, 1180], [1024, 768], [1180, 820], [1280, 720]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }); await p.goto('http://localhost:4600/'); await p.waitForTimeout(900); await p.screenshot({ path: `${o}/r${w}-hero.png` });
  const hero = await p.evaluate(() => { const r = s => document.querySelector(s)?.getBoundingClientRect(), g = [...document.querySelectorAll('.button-3')].find(e => e.offsetWidth).getBoundingClientRect(), a = r('.row-7'), c = r('.content-3'); return { pill: g.top | 0, proofEnd: a.bottom | 0, heroTop: c.top | 0, heroEnd: document.querySelector('#who').getBoundingClientRect().top | 0 }; });
  const H = await p.evaluate(() => document.documentElement.scrollHeight); for (let y = 0; y < H; y += h / 2) { await p.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await p.waitForTimeout(70); } await p.waitForTimeout(900);
  const bad = await p.evaluate(() => { const out = [], W = document.documentElement.clientWidth;
    for (const e of document.querySelectorAll('p,h1,h2,h3,a,button,input,.label')) { if (!e.offsetWidth || e.closest('.list-2,.list-3,[aria-hidden=true],[id^=sg-pn]:not(.on)')) continue; const r = e.getBoundingClientRect(), t = e.textContent.trim().slice(0, 28); if (r.right > W + 1 || r.left < -1) out.push(`outside ${t}`);
      for (let q = e.parentElement; q && q !== document.body; q = q.parentElement) { const c = getComputedStyle(q); if (/clip|hidden/.test(c.overflowX)) { const k = q.getBoundingClientRect(); if (r.right > k.right + 2 || r.left < k.left - 2 || r.bottom > k.bottom + 3) out.push(`cut ${t} in .${q.className.split(' ').pop()}`); break; } } }
    return [...new Set(out)]; });
  console.log(w, 'sideways', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), JSON.stringify(hero), bad.slice(0, 12).join(' ; ')); await p.close();
}
await b.close();
