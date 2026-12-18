import { chromium } from 'playwright-core';
import { cleanEnv } from './build.js';
import { collectPage, collectComputed } from './collect.js';
import { scrollShots } from './scrollcheck.js';
import { captureScroll, captureFade, captureReducedMotion } from './scroll.js';
import { remember, relabel, volatile, readWidth, findRanges, mergeWidths } from './widths.js';

export const WIDTHS = [1440, 1920, 768, 390];
const HEIGHTS = { 1920: 1080, 1440: 900, 768: 1024, 390: 844 };
const MAX_HEIGHT = 15000;
const PICTURED = ['iframe', 'canvas', 'video', 'object', 'embed'];

// CHROME=light uses Playwright's small Chrome without a window, made for servers. Otherwise the installed Chrome is used.
export const launch = () => chromium.launch({ ...(process.env.CHROME === 'light' ? {} : { channel: 'chrome' }), headless: true, env: cleanEnv(), args: ['--disable-dev-shm-usage'] });

export async function setWidth(page, width) {
  await page.setViewportSize({ width, height: HEIGHTS[width] });
  await page.waitForTimeout(300);
}

export async function shoot(page, width) {
  const measure = () => page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0));
  // Some pages keep growing for a moment after a resize. Wait until the height holds still.
  let height = await measure();
  for (let i = 0, still = 0; i < 20 && still < 3; i++) {
    await page.waitForTimeout(200);
    const now = await measure();
    still = now === height ? still + 1 : 0;
    height = now;
  }
  return page.screenshot({
    fullPage: true, animations: 'disabled', caret: 'hide', timeout: 120000, // tall pages on a busy server
    clip: { x: 0, y: 0, width, height: Math.min(height, MAX_HEIGHT) },
  });
}

// Scroll through the page so lazy images and reveal effects finish, then go back to the top.
async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = innerHeight * 0.7;
    for (let y = 0, i = 0; y < document.documentElement.scrollHeight && i < 60; y += step, i++) {
      scrollTo({ top: y, behavior: 'instant' });
      await new Promise(r => setTimeout(r, 120));
    }
    scrollTo({ top: 0, behavior: 'instant' });
    await Promise.race([
      Promise.all([document.fonts.ready, ...[...document.images].map(i => i.complete || new Promise(r => { i.onload = i.onerror = r; }))]),
      new Promise(r => setTimeout(r, 6000)),
    ]);
  });
}

// Icons taken from an external SVG sprite cannot work offline, so copy them into the page.
async function inlineSprites(page) {
  await page.evaluate(async () => {
    const ref = u => u.getAttribute('href') || u.getAttribute('xlink:href') || '';
    const uses = [...document.querySelectorAll('use')].filter(u => /^[^#].*#/.test(ref(u)));
    if (!uses.length) return;
    const holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    holder.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
    holder.setAttribute('aria-hidden', 'true');
    const docs = {};
    for (const u of uses) {
      const [file, id] = ref(u).split('#');
      try {
        docs[file] ||= new DOMParser().parseFromString(await (await fetch(file)).text(), 'image/svg+xml');
        const symbol = docs[file].getElementById(id);
        if (!symbol) continue;
        if (!holder.querySelector('#' + CSS.escape(id))) holder.append(document.importNode(symbol, true));
        u.removeAttribute('xlink:href');
        u.setAttribute('href', '#' + id);
      } catch { /* leave this icon as it is */ }
    }
    document.body.append(holder);
  });
}

// A picture of one element only. Everything in front of it or behind it is hidden first,
// otherwise the text on top of a background canvas would end up inside the picture.
async function pictureOf(page, id) {
  const target = `[data-rc-id="${id}"]`;
  const alone = await page.addStyleTag({ content: `
    *, *::before, *::after { visibility: hidden !important; transition: none !important; opacity: 1 !important; filter: none !important; backdrop-filter: none !important; mix-blend-mode: normal !important; mask: none !important; }
    html, body { background: none !important; }
    ${target} { visibility: visible !important; }` });
  try {
    return await page.locator(target).screenshot({ animations: 'disabled', omitBackground: true, timeout: 4000 });
  } catch { return null; } finally { await alone.evaluate(e => e.remove()); }
}

// want(part) tells if a part is still wanted. The answer can change while this runs.
export async function capture(browser, url, log, show = () => {}, want = () => true) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true, serviceWorkers: 'block' });
  try {
    return await run(context, url, log, show, want);
  } catch (e) {
    await context.close();
    throw e;
  }
}

async function run(context, url, log, show, want) {
  const page = await context.newPage();
  const files = new Map(), pending = [];
  page.on('response', r => {
    if (!['image', 'font', 'stylesheet'].includes(r.request().resourceType()) || !r.ok()) return;
    pending.push(r.body().then(body => files.set(r.url(), { body, type: r.headers()['content-type'] || '' })).catch(() => {}));
  });

  log('Opening the page in Chrome');
  const res = await page.goto(url, { waitUntil: 'load', timeout: 60000 }).catch(e => {
    if (/Timeout/.test(e.message) && page.url() !== 'about:blank') return null;
    throw new Error(`Could not open the page: ${e.message.split('\n')[0]}`);
  });
  if (res && res.status() >= 400) throw new Error(`The site answered with HTTP ${res.status()}. It may block automated visits or need a login.`);
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

  log('Scrolling to load images and fonts');
  await page.screenshot({ type: 'jpeg', quality: 70, timeout: 5000 }).then(p => show(p, 'The page as it opens', 1440), () => {});
  await scrollThrough(page);
  await page.waitForTimeout(600);
  // Wait for an intro or loading screen to leave: it covers the page and usually locks scrolling.
  // A cookie wall looks the same but never leaves, so there is a limit.
  let intro = true; const asked = Date.now();
  await page.waitForFunction(() => {
    const locked = [document.documentElement, document.body].some(e => /hidden|clip/.test(getComputedStyle(e).overflowY));
    const cover = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).some(e => {
      const c = getComputedStyle(e), r = e.getBoundingClientRect();
      return c.position === 'fixed' && Number(c.zIndex) > 0 && r.width >= innerWidth && r.height >= innerHeight && c.opacity > 0;
    });
    return !(locked && cover);
  }, null, { timeout: 9000, polling: 250 }).then(async () => { intro = Date.now() - asked > 400; if (intro) await page.waitForTimeout(700); }).catch(() => {});
  if (intro) await scrollThrough(page);
  // A header that changed on the way down needs a moment to open up again at the top.
  await page.waitForTimeout(900);
  // Stop carousels and tickers so every screenshot shows the same state.
  await page.evaluate(() => {
    const top = setTimeout(() => {}, 0);
    for (let i = Math.max(0, top - 50000); i <= top; i++) { clearInterval(i); clearTimeout(i); }
    document.querySelectorAll('video').forEach(v => v.pause());
  });
  await inlineSprites(page);
  await Promise.all(pending);
  const css = Object.fromEntries([...files].filter(([, f]) => /css/.test(f.type)).map(([u, f]) => [u, f.body.toString('utf8')]));
  await page.evaluate(c => { window.__recodeCss = c; }, css);

  log('Reading layout and styles');
  const data = await page.evaluate(collectPage);
  data.baseIds = Object.keys(data.nodes).map(Number);
  await remember(page); await relabel(page);
  data.shots = {}; data.computed = {}; data.snapshots = {};
  // Canvas, video and embeds cannot be rebuilt as HTML, so keep a picture of them.
  const pictures = async nodes => {
    for (const n of Object.values(nodes)) if (PICTURED.includes(n.tag) && n.box[0] >= 2 && n.box[1] >= 2 && !data.snapshots[n.id]) data.snapshots[n.id] = await pictureOf(page, n.id);
  };
  log('Taking the original screenshot at 1440px');
  data.shots[1440] = await shoot(page, 1440); show(data.shots[1440], 'Original on a desktop', 1440);
  data.computed[1440] = await page.evaluate(collectComputed);
  await pictures(data.nodes);

  // Everything that needs the desktop page comes before the first resize.
  const effects = () => want('effects');
  if (effects()) {
    await captureScroll(page, data, log, effects).catch(e => effects() && log(`Scroll behaviour skipped: ${e.message.split('\n')[0]}`));
    if (effects() && want('check')) { log('Scrolling the original step by step'); data.scrollShots = await scrollShots(page, null, () => effects() && want('check')).catch(() => []); }
    if (effects()) await captureFade(page, data, pictureOf).catch(() => {});
    if (!effects()) { data.behaviours = []; await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.waitForTimeout(700); }
  }

  await relabel(page);
  const loose = await volatile(page), here = new Set(loose.here), ignore = new Set([...loose.added, ...data.baseIds.filter(i => !here.has(i))]);
  for (const w of WIDTHS.slice(1)) {
    if (!want('sizes')) break;
    log(`Reading the page at ${w}px`);
    await setWidth(page, w);
    await scrollThrough(page);
    await page.waitForTimeout(500);
    await readWidth(page, data, w);
    data.shots[w] = await shoot(page, w); show(data.shots[w], `Original at ${w}px`, w);
    data.computed[w] = await page.evaluate(collectComputed);
    await pictures(data.widths[w].nodes);
  }
  await findRanges(page, data, setWidth, !!data.widths);
  const { swapped } = mergeWidths(data, ignore);
  if (swapped) log(`Reading done: ${swapped} parts are different on small screens`);
  await setWidth(page, 1440);
  await relabel(page);
  if (want('motion')) await captureReducedMotion(page, data).catch(() => {});
  await Promise.all(pending);
  data.wasLoaded = u => files.has(u);
  data.fetchFile = async u => {
    if (files.has(u)) return files.get(u);
    try {
      const r = await context.request.get(u, { timeout: 15000, headers: { referer: data.url } });
      if (!r.ok()) return null;
      const f = { body: await r.body(), type: r.headers()['content-type'] || '' };
      files.set(u, f);
      return f;
    } catch { return null; }
  };
  data.close = () => context.close();
  return data;
}
