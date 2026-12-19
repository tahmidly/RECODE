import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, capture, shoot, setWidth, scrollThrough, WIDTHS } from './capture.js';
import { prepare } from './prepare.js';
import { render } from './render.js';
import { tidyStyles, repair } from './refine.js';
import { compareAside } from './compare.js';
import { writeReport } from './report.js';
import { scrollShots } from './scrollcheck.js';
import { leaveOut, readOptions } from './options.js';

// OUTPUT_DIR moves the designs folder, for example to look at a copy of the live data.
export const OUTPUT = process.env.OUTPUT_DIR ? path.resolve(process.env.OUTPUT_DIR) : path.resolve(import.meta.dirname, '..', 'output');
const MIME = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', js: 'text/javascript', html: 'text/html', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
  avif: 'image/avif', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' };
export const mime = f => MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream';

// Opens a rebuilt site from any file source without writing it to disk first.
async function openSite(browser, read) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: true });
  const page = await context.newPage(), origin = 'http://recode.test/';
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (!url.startsWith(origin)) return url.startsWith('data:') ? route.continue() : route.abort();
    const file = decodeURIComponent(new URL(url).pathname.slice(1)) || 'index.html';
    const body = await read(file);
    return body == null ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ body, contentType: mime(file) + (/html|css/.test(mime(file)) ? '; charset=utf-8' : '') });
  });
  let comesIn;
  const load = async w => {
    // Same order as the original capture: open on desktop, then resize.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(origin, { waitUntil: 'load' });
    await setWidth(page, w);
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    // Parts that come in when first seen, and images that load only when near the screen, were scrolled
    // into view on the original before its pictures, so here too.
    comesIn ??= await page.evaluate(async () => { if (document.querySelector('[loading="lazy"]')) return true; const s = document.querySelector('script[src*="main.js"]'); return !!s && (await (await fetch(s.src)).text()).includes('IntersectionObserver'); }).catch(() => false);
    if (comesIn) { await scrollThrough(page); await page.waitForTimeout(700); }
  };
  return { page, load, close: () => context.close() };
}

// One tab for all widths, one after the other: four tabs at once need four times the memory.
async function score(site, shots, wanted = () => true) {
  const result = {};
  for (const w of WIDTHS.filter(w => shots[w])) { // not every project has every width
    if (!wanted()) break;
    await site.load(w);
    const shot = await shoot(site.page, w);
    result[w] = { ...await compareAside(shots[w], shot), shot };
  }
  return result;
}
// Makes the same scroll moves on the rebuilt page and compares every stop.
async function scoreScroll(site, originals) {
  if (!originals?.length) return null;
  await site.load(1440);
  const mine = await scrollShots(site.page, originals.map(o => o.y));
  return Promise.all(originals.map(async (o, i) => ({ label: o.label, y: [o.y, mine[i].y], original: o.shot, rebuilt: mine[i].shot, ...await compareAside(o.shot, mine[i].shot) })));
}
const measured = r => WIDTHS.filter(w => r[w]);
const total = r => measured(r).reduce((s, w) => s + r[w].badPixels, 0);
const summary = r => measured(r).map(w => `${w}px ${r[w].match}%`).join(', ');

async function freeFolder(url) {
  const u = new URL(url);
  const stem = (u.hostname.replace(/^www\./, '') + u.pathname).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'page';
  await fs.mkdir(OUTPUT, { recursive: true });
  // Never overwrite an earlier result: it may hold hand edits.
  for (let i = 1; ; i++) { const name = i === 1 ? stem : `${stem}-${i}`; try { await fs.mkdir(path.join(OUTPUT, name)); return name; } catch (e) { if (e.code !== 'EEXIST') throw e; } }
}

// show(picture, label, width) gets a picture of the page whenever there is a new one.
// options: what to leave out (options.js). skipped: a set of steps that can grow while this runs.
// source: a page copied in the person's own browser (see browsercopy.js). The address is then only its name.
export async function convert(url, log = () => {}, show = () => {}, signal = null, options = {}, skipped = new Set(), source = null) {
  const keep = readOptions(options), want = part => keep[part] && !skipped.has(part), check = () => want('check');
  const started = Date.now(), browser = await launch();
  let data;
  // Cancelling closes Chrome, which ends whatever step is running.
  const stop = () => browser.close().catch(() => {});
  signal?.addEventListener('abort', stop, { once: true });
  try {
    signal?.throwIfAborted();
    data = await capture(browser, url, log, show, want, 2, source);
    leaveOut(data, keep);
    const model = await prepare(data, log);
    await data.close(); // the original is not needed any more
    const helper = await (await browser.newContext()).newPage();
    let out;
    const site = await openSite(browser, f => (f === 'index.html' ? out.html : f === 'css/style.css' ? out.css : f === 'js/main.js' ? out.js : model.assets.get(f.replace(/^assets\//, ''))?.body ?? null));
    const build = async () => { out = await render(model, helper, { debug: true }); };

    log('Writing HTML and CSS');
    await build();
    log('Removing CSS that has no effect');
    const removed = await tidyStyles(site, model);
    await build();
    log(`Removed ${removed} unneeded declarations`);

    const widths = WIDTHS.filter(w => data.shots[w]);
    let best = {}, picture = null;
    if (check()) {
      log('Comparing with the original');
      best = await score(site, data.shots, check);
      if (best[1440]) { show(best[1440].shot, 'Rebuilt page', 1440); log(`Match: ${summary(best)}`); }
    }
    let only = widths;
    for (let pass = 1; check() && pass <= 3 && total(best) > 0; pass++) {
      const before = new Map(Object.values(model.nodes).map(n => [n.id, structuredClone(n.entries)]));
      const fixes = await repair(site, model, only);
      if (!fixes) break;
      log(`Repair pass ${pass}: ${fixes} corrections`);
      await build();
      const next = await score(site, data.shots, check);
      // Skipped halfway: these corrections were never measured, so the last measured version is used.
      if (measured(next).length < widths.length) { for (const [id, e] of before) model.nodes[id].entries = e; break; }
      const better = widths.filter(w => next[w].badPixels < best[w].badPixels);
      if (better.length < widths.length && widths.some(w => next[w].badPixels > best[w].badPixels * 1.02 + 50)) {
        for (const [id, e] of before) model.nodes[id].entries = e;
        // Good for some screens and bad for others: try again with only the good ones.
        if (better.length && only === widths) { only = better; await build(); continue; }
        log('No further improvement, keeping the previous version');
        break;
      }
      const gain = total(best) - total(next); best = next; show(best[1440].shot, 'Rebuilt page', 1440);
      log(`Match: ${summary(best)}`);
      if (gain < total(best) * 0.02) break; // more passes would only cost time
    }

    log('Saving files');
    out = await render(model, helper);
    if (!best[1440]) { await site.load(1440); picture = await shoot(site.page, 1440); show(picture, 'Rebuilt page', 1440); }
    let scroll = null;
    if (check() && data.scrollShots?.length) { log('Comparing while scrolling'); scroll = await scoreScroll(site, data.scrollShots); }
    signal?.throwIfAborted(); // from here on the result is saved
    const name = await freeFolder(url), dir = path.join(OUTPUT, name);
    await fs.mkdir(path.join(dir, 'css'), { recursive: true });
    await fs.writeFile(path.join(dir, 'index.html'), out.html);
    await fs.writeFile(path.join(dir, 'css', 'style.css'), out.css);
    if (out.js) { await fs.mkdir(path.join(dir, 'js')); await fs.writeFile(path.join(dir, 'js', 'main.js'), out.js); }
    for (const [file, a] of model.assets) {
      if (!`${out.html}${out.css}`.includes(file)) continue;
      const to = path.join(dir, 'assets', file);
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.writeFile(to, a.body);
    }
    const meta = await writeReport(dir, { name, url: data.url, title: model.title, ...(data.popups?.length ? { popups: data.popups } : {}), seconds: Math.round((Date.now() - started) / 1000), widths, ...(data.source && { source: data.source }), ...(data.missingImages && { missingImages: data.missingImages }) }, best, data.shots, scroll, picture);
    return meta;
  } finally {
    signal?.removeEventListener('abort', stop);
    await browser.close();
  }
}

// Measures a saved project again, for example after hand edits.
export async function recheck(name) {
  const dir = path.join(OUTPUT, name), browser = await launch();
  try {
    const shots = {};
    for (const w of WIDTHS) shots[w] = await fs.readFile(path.join(dir, 'report', `original-${w}.png`)).catch(() => null);
    const site = await openSite(browser, f => fs.readFile(path.join(dir, path.normalize('/' + f))).catch(() => null));
    const old = JSON.parse(await fs.readFile(path.join(dir, 'report', 'result.json'), 'utf8'));
    const stops = await Promise.all((old.scroll?.stops || []).map(async (s, i) => ({ label: s.label, y: s.y[0], shot: await fs.readFile(path.join(dir, 'report', `scroll-${i + 1}-original.png`)) })));
    return await writeReport(dir, old, await score(site, shots), null, await scoreScroll(site, stops));
  } finally { await browser.close(); }
}
