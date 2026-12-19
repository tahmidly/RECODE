import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import { blockedBy } from './blocked.js';
import { friendly } from './friendly.js';
import { cleanEnv } from './build.js';
import { collectPage, collectComputed } from './collect.js';
import { scrollShots } from './scrollcheck.js';
import { captureScroll, captureFade, captureReducedMotion } from './scroll.js';
import { captureScenes } from './scenes.js';
import { clearPopups } from './popups.js';
import { captureHovers, findMouseVars, captureScrub, captureFollowers, captureToTop, captureDismiss } from './hover.js';
import { captureLoops, captureMotion, watchText } from './loops.js';
import { serveSnapshot } from './browsercopy.js';
import fs from 'node:fs/promises';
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

// Steps that bring a part into view (scrollIntoView) also scroll boxes that scroll inside the page, such as a page held
// in a scrolling div, and scrolling the window back does not undo that. Such boxes go back to where they began: the top,
// unless one already stood elsewhere when the page opened (a chat kept at its newest line).
export const homeScroll = () => {
  scrollTo({ top: 0, behavior: 'instant' });
  const kept = window.__rcScrolls || new Map();
  for (const e of document.querySelectorAll('body, body *')) {
    if (e.scrollTop <= 0 && !kept.has(e)) continue;
    const top = kept.get(e) ?? 0;
    if (e.scrollTop !== top && /auto|scroll|hidden/.test(getComputedStyle(e).overflowY)) e.scrollTo({ top, behavior: 'instant' });
  }
};
const noteScroll = () => { window.__rcScrolls = new Map([...document.querySelectorAll('body, body *')].filter(e => e.scrollTop > 0).map(e => [e, e.scrollTop])); };

export async function shoot(page, width) {
  await page.evaluate(homeScroll).catch(() => {});
  const measure = () => page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0));
  // Some pages keep growing for a moment after a resize. Wait until the height holds still.
  let height = await measure();
  for (let i = 0, still = 0; i < 20 && still < 3; i++) {
    await page.waitForTimeout(200);
    const now = await measure();
    still = now === height ? still + 1 : 0;
    height = now;
  }
  // A full-page picture paints parts far below the screen at once. Images marked decoding="async" are left blank there
  // (only their box colour shows), though a visitor sees them, so they are drawn the plain way.
  await page.evaluate(() => document.querySelectorAll('img[decoding="async"]').forEach(i => { i.decoding = 'sync'; })).catch(() => {});
  // Chrome gives the page a tiny screen for a moment while it takes a full-page picture. A part hidden on very small
  // screens ("max-width: 370px") comes back after it and plays its entrance again, so it is caught invisible, on the
  // original or the copy alike. Every entrance that starts then jumps to its end, as Playwright already does with the rest.
  await page.evaluate(() => { const s = document.createElement('style'); s.id = '__rc-shot'; s.textContent = '*, *::before, *::after { animation-delay: -99999s !important; }'; document.documentElement.append(s); }).catch(() => {});
  try {
    return await page.screenshot({
      fullPage: true, animations: 'disabled', caret: 'hide', timeout: 120000, // tall pages on a busy server
      clip: { x: 0, y: 0, width, height: Math.min(height, MAX_HEIGHT) },
    });
  } finally { await page.evaluate(() => document.getElementById('__rc-shot')?.remove()).catch(() => {}); }
}

// Scroll through the page so lazy images and reveal effects finish, then go back to the top.
export async function scrollThrough(page) {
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
  await page.evaluate(homeScroll);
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
async function pictureOf(page, id, target = `[data-rc-id="${id}"]`) {
  const alone = await page.addStyleTag({ content: `
    *, *::before, *::after { visibility: hidden !important; transition: none !important; opacity: 1 !important; filter: none !important; backdrop-filter: none !important; mix-blend-mode: normal !important; mask: none !important; }
    html, body { background: none !important; }
    ${target} { visibility: visible !important; }` });
  try {
    return await page.locator(target).screenshot({ animations: 'disabled', omitBackground: true, timeout: 4000 });
  } catch { return null; } finally { await alone.evaluate(e => e.remove()); }
}

// want(part) tells if a part is still wanted. The answer can change while this runs.
// A page that reloads or moves itself while it is read (a late redirect, a reload after a setting) is read again once.
const MOVED = /Execution context was destroyed|Cannot find context with specified id|frame was detached|navigat/i;

// source: { file, allowPrivate }. The page was copied from the person's own browser: it is read from that file and the live address is never opened.
export async function capture(browser, url, log, show = () => {}, want = () => true, tries = 2, source = null) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true, serviceWorkers: 'block' });
  try {
    return await run(context, url, log, show, want, source);
  } catch (e) {
    await context.close();
    if (tries > 1 && MOVED.test(e.message) && want()) {
      log('The page reloaded itself while it was read. Reading it again');
      return capture(browser, url, log, show, want, tries - 1, source);
    }
    throw friendly(e);
  }
}

async function run(context, url, log, show, want, source) {
  const publicHost = source && await serveSnapshot(context, url, await fs.readFile(source.file, 'utf8'), source);
  const page = await context.newPage();
  const files = new Map(), pending = [];
  page.on('response', r => {
    if (!['image', 'font', 'stylesheet'].includes(r.request().resourceType()) || !r.ok()) return;
    pending.push(r.body().then(body => files.set(r.url(), { body, type: r.headers()['content-type'] || '' })).catch(() => {}));
  });
  // The site's own scripts that failed to load. Without them a page that builds itself stays empty.
  const site = new URL(url).hostname.replace(/^www\./, ''), broken = new Set();
  const own = u => { try { const h = new URL(u).hostname.replace(/^www\./, ''); return h === site || h.endsWith('.' + site) || site.endsWith('.' + h); } catch { return false; } };
  page.on('requestfailed', r => { if (r.resourceType() === 'script' && own(r.url())) broken.add(r.url()); });
  page.on('response', r => { if (r.request().resourceType() === 'script' && r.status() >= 400 && own(r.url())) broken.add(r.url()); });

  log(source ? 'Opening the page you copied' : 'Opening the page in Chrome');
  // Some sites drop a connection now and then. Up to two more tries save the whole build.
  const DROPPED = /net::ERR_(TIMED_OUT|CONNECTION_(RESET|CLOSED|TIMED_OUT)|EMPTY_RESPONSE|NETWORK_CHANGED)|chrome-error:/;
  const open = async (tries = 3) => {
    try { return await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) {
      if (tries <= 1 || !DROPPED.test(e.message)) throw e;
      log('The site did not answer. Trying again');
      await page.goto('about:blank').catch(() => {}); await page.waitForTimeout(1500);
      return open(tries - 1);
    }
  };
  const res = await open().catch(e => {
    if (/Timeout/.test(e.message) && page.url() !== 'about:blank') return null;
    throw new Error(`Could not open the page: ${e.message.split('\n')[0]}`);
  });
  // A block page is named before anything else, so the person is told why instead of getting a bare HTTP code (or a design of it).
  const blocked = async () => {
    const [title, text] = await Promise.all([page.title().catch(() => ''), page.evaluate(() => (document.body?.innerText || '').slice(0, 2000)).catch(() => '')]);
    const by = blockedBy({ status: res?.status() ?? 200, headers: res?.headers() ?? {}, title, text });
    // A copy from the person's browser says nothing about what RECODE's server would meet, so the site is not marked.
    if (by) throw Object.assign(new Error(source ? 'The page you copied is a check page, not the real page. Open the real page first, then copy it again.' : `This site doesn't let RECODE in. Try another site. (${by})`), source ? {} : { blocked: true });
  };
  // The load event never comes on pages with endless ads or long-polling. It gets 20 seconds, then the build goes on if the page has content.
  const loaded = await page.waitForLoadState('load', { timeout: 20000 }).then(() => true, () => false);
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  // A page that sends the visitor on (script redirect, meta refresh, sign-in redirect) is read only where it ends up.
  let lastMove = Date.now(); const moved = f => { if (f === page.mainFrame()) lastMove = Date.now(); };
  page.on('framenavigated', moved);
  for (const end = Date.now() + 8000; Date.now() - lastMove < 1500 && Date.now() < end;) await page.waitForTimeout(150);
  page.off('framenavigated', moved);
  // blocked: true marks a refusal the site will repeat, so the app remembers the site for a day (see store.block).
  const signIn = Object.assign(new Error("This page needs you to sign in, so RECODE can't open it."), { blocked: true });
  if (!loaded && !(await page.evaluate(() => (document.body?.innerText || '').trim().length > 0 || document.images.length > 0).catch(() => false))) throw new Error('The site took too long to open. Try again.');
  await blocked();
  const status = res?.status() ?? 200;
  if (status === 401) throw signIn;
  // No codes in what the person reads. The code goes to the admin report as the raw text.
  if (status >= 400) throw Object.assign(new Error(status === 404 || status === 410 ? "We couldn't find this page. Check the link." : status >= 500 ? 'The site has a problem right now. Try again in a minute.' : "This site doesn't let RECODE in. Try another site."), { raw: `HTTP ${status}`, blocked: status === 403 });
  // A login page someone pastes on purpose is built like any page. Only content that sent the visitor to a sign-in page is out of reach.
  const SIGN_IN = /(^|\/)(log-?in|sign-?in|auth|account\/login)(\/|$|\.)/i, there = new URL(page.url());
  if (there.pathname !== new URL(url).pathname && SIGN_IN.test(there.pathname) && !SIGN_IN.test(new URL(url).pathname)) throw signIn;
  if (broken.size) {
    log('The site did not answer. Trying again');
    broken.clear();
    await page.reload({ waitUntil: 'load', timeout: 60000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  }

  // A popup that blocks the page is closed (or left out) before anything is read from it. Some open later, so there is a second look before reading.
  const popups = [];
  popups.push(...await clearPopups(page).catch(() => []));
  log('Scrolling to load images and fonts');
  await page.evaluate(noteScroll).catch(() => {});
  await page.screenshot({ type: 'jpeg', quality: 70, timeout: 5000 }).then(p => show(p, 'The page as it opens', 1440), () => {});
  // Parts that wait hidden or moved aside until they come into view. They are noted before scrolling shows them.
  if (want('effects')) await page.evaluate(async () => {
    // What moves by itself meanwhile is not waiting.
    const now = () => new Map([...document.querySelectorAll('body [style]')].map(e => [e, e.getAttribute('style')]));
    const a = now(); await new Promise(r => setTimeout(r, 300));
    for (const [e, style] of now()) {
      if (a.get(e) !== style) continue;
      const s = e.style, hidden = s.opacity !== '' && parseFloat(s.opacity) < 0.05;
      // A slider strip moved by whole slides is not waiting to come in.
      const tx = new DOMMatrix(getComputedStyle(e).transform).m41, pw = e.parentElement?.clientWidth || 0;
      const strip = pw > 0 && Math.abs(tx) >= pw - 1 && Math.abs(tx / pw - Math.round(tx / pw)) < 0.01;
      const moved = !strip && (/[1-9]/.test((s.transform.match(/translate[^)]*\)/g) || []).join('')) || /scale\(0(\.0*)?[,)]/.test(s.transform) || /blur\([^)]*[1-9]/.test(s.filter));
      if (hidden || moved) e.setAttribute('data-rc-pre', JSON.stringify({ opacity: s.opacity, transform: s.transform, filter: s.filter }));
    }
  }).catch(() => {});
  // Parts a script switches on with a class once they are scrolled to (steps that light up one by one). Their look at the
  // top is kept, and the class changes are watched with the scroll position at which they happen.
  if (want('effects')) await page.evaluate(() => {
    const P = ['opacity', 'transform', 'translate', 'scale', 'rotate', 'filter', 'color', 'background-color', 'border-top-color', 'box-shadow', 'visibility'];
    const base = new Map();
    for (const e of document.querySelectorAll('body *')) { if (base.size >= 6000) break; const c = getComputedStyle(e); base.set(e, P.map(p => c.getPropertyValue(p))); }
    const turned = new Map(), at = { now: scrollY, before: scrollY };
    // The page is scrolled in jumps, so a class turned somewhere between the place before the last jump and this one.
    const moved = () => { if (scrollY !== at.now) { at.before = at.now; at.now = scrollY; } };
    addEventListener('scroll', moved, { passive: true });
    const watch = new MutationObserver(list => {
      for (const m of list) { const t = turned.get(m.target) || { y: scrollY, before: scrollY === at.now ? at.before : at.now, count: 0, was: m.oldValue || '' }; t.count++; turned.set(m.target, t); }
    });
    watch.observe(document.body, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
    window.__rcTurn = { P, base, turned, watch, moved };
  }).catch(() => {});
  // A canvas is pictured as it looks when the page opens, before scrolling paints more into it (particles, dust).
  // One that is empty then stays empty in the copy.
  const opening = {};
  const canvases = await page.evaluate(() => [...document.querySelectorAll('body canvas')].slice(0, 8).map((c, k) => { c.dataset.rcCanvas = k; return k; })).catch(() => []);
  for (const k of canvases) {
    const shot = await pictureOf(page, 0, `[data-rc-canvas="${k}"]`);
    let empty = false;
    try { const png = PNG.sync.read(shot); empty = true; for (let i = 3; i < png.data.length; i += 16) if (png.data[i] > 8) { empty = false; break; } } catch {}
    if (empty) await page.evaluate(k => document.querySelector(`[data-rc-canvas="${k}"]`)?.setAttribute('data-rc-empty', '1'), k);
    else if (shot) opening[k] = shot;
  }
  await scrollThrough(page);
  await page.waitForTimeout(600);
  await page.evaluate(() => { const T = window.__rcTurn; if (T) T.mark = new Map([...T.turned].map(([e, t]) => [e, t.count])); }).catch(() => {});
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
  // A class that kept changing after the scroll stopped, or went back, was changed by time (a carousel), not by scrolling.
  await page.evaluate(() => {
    const T = window.__rcTurn; if (!T) return;
    T.watch.disconnect(); removeEventListener('scroll', T.moved);
    for (const [e, t] of T.turned) {
      if (!T.mark || T.mark.get(e) !== t.count || t.count > 3 || e.className === t.was || typeof e.className !== 'string') continue;
      e.setAttribute('data-rc-turn', `${Math.round(t.y)} ${Math.round(t.before)}`);
    }
  }).catch(() => {});
  // Stop carousels and tickers so every screenshot shows the same state.
  const texts = want('effects') ? await watchText(page) : [];
  await page.evaluate(() => {
    const top = setTimeout(() => {}, 0);
    for (let i = Math.max(0, top - 50000); i <= top; i++) { clearInterval(i); clearTimeout(i); }
    document.querySelectorAll('video').forEach(v => { if (!v.paused) v.dataset.rcPlaying = '1'; v.pause(); });
    // Sliders go back to their first slide. A slider that pauses while hovered starts its timer again when the mouse
    // leaves, so repeating timers stay off from here on (single timers still serve resize handlers).
    const $ = window.jQuery;
    try { if ($?.fn?.slick) $('.slick-initialized').each((_, e) => { try { $(e).slick('slickPause').slick('slickGoTo', 0, true); } catch {} }); } catch {}
    try { if ($?.fn?.owlCarousel) $('.owl-carousel').trigger('stop.owl.autoplay').trigger('to.owl.carousel', [0, 0]); } catch {}
    document.querySelectorAll('.swiper, .swiper-container').forEach(e => { try { const s = e.swiper; if (s) { s.autoplay?.stop(); if (s.params.loop) s.slideToLoop(0, 0); else s.slideTo(0, 0); } } catch {} });
    document.querySelectorAll('.splide').forEach(e => { try { e.splide?.Components?.Autoplay?.pause(); } catch {} });
    window.setInterval = () => 0;
  });
  await inlineSprites(page);
  await Promise.all(pending);
  // A copy from the person's browser can lose pictures the server could not fetch. They are counted, so a high score never hides it.
  const lost = source ? await page.evaluate(() => {
    const shown = [...document.images].filter(i => { const r = i.getBoundingClientRect(), c = getComputedStyle(i); return r.width >= 4 && r.height >= 4 && c.visibility !== 'hidden' && c.display !== 'none'; });
    return { total: shown.length, failed: shown.filter(i => !(i.complete && i.naturalWidth > 0)).length };
  }).catch(() => null) : null;
  const css = Object.fromEntries([...files].filter(([, f]) => /css/.test(f.type)).map(([u, f]) => [u, f.body.toString('utf8')]));
  await page.evaluate(c => { window.__recodeCss = c; }, css);

  // Glows that follow the mouse keep their variables, so they must be found before the styles are read.
  const probed = { moved: false };
  const mouse = want('effects') ? await findMouseVars(page, probed).catch(() => []) : [];
  // Back to the top, and time for values that ease with the scroll to come back too.
  if (probed.moved) { await page.mouse.move(3, 3); await page.evaluate(homeScroll); await page.waitForTimeout(1500); }
  popups.push(...await clearPopups(page, { wait: 2500 }).catch(() => []));
  log('Reading layout and styles');
  const data = await page.evaluate(collectPage);
  data.popups = popups;
  // The noted parts that are now in place came in when they were first seen.
  const reveals = await page.evaluate(() => [...document.querySelectorAll('[data-rc-pre][data-rc-id]')].flatMap(e => {
    const pre = JSON.parse(e.dataset.rcPre), s = e.style, c = getComputedStyle(e), from = {};
    for (const p of ['opacity', 'transform', 'filter']) if (pre[p] && pre[p] !== s.getPropertyValue(p)) from[p] = pre[p];
    e.removeAttribute('data-rc-pre');
    return Object.keys(from).length && parseFloat(c.opacity) > 0.9 && c.visibility !== 'hidden' ? [{ id: Number(e.dataset.rcId), from }] : [];
  })).catch(() => []);
  // Parts switched on by a class: their look before, and where in the screen their top was when it happened.
  const turns = await page.evaluate(() => {
    const T = window.__rcTurn, out = [], seen = new Set(), found = [];
    if (!T) return out;
    for (const e of document.querySelectorAll('[data-rc-turn]')) {
      const [y, before = y] = e.dataset.rcTurn.split(' ').map(Number); e.removeAttribute('data-rc-turn');
      if (e.closest('header, nav')) continue;
      let up = e, stays = false;
      for (; up && up !== document.body; up = up.parentElement) if (/fixed|sticky/.test(getComputedStyle(up).position)) { stays = true; break; }
      if (stays) continue;
      // Where in the screen its top was: somewhere between lo (after the jump) and hi (before it).
      const top = e.getBoundingClientRect().top + scrollY;
      found.push({ e, top, lo: (top - Math.max(y, before)) / innerHeight, hi: (top - Math.min(y, before)) / innerHeight });
    }
    for (const { e, top, lo, hi } of found) {
      // The scroll place at which it turned. Most scripts switch a part as its top comes a little way into the screen,
      // so that line is taken where the jump allows it: a part then never comes in a whole jump late. Each part inside
      // gets its own line from that place, as its top is further down.
      const turnY = top - Math.min(hi, Math.max(lo, 0.85)) * innerHeight, eTop = top;
      for (const d of [e, ...[...e.querySelectorAll('[data-rc-id]')].slice(0, 40)]) {
        const was = T.base.get(d);
        if (!d.dataset.rcId || seen.has(d) || !was) continue;
        const c = getComputedStyle(d), from = {};
        T.P.forEach((p, i) => { if (c.getPropertyValue(p) !== was[i]) from[p] = was[i]; });
        const r = d.getBoundingClientRect(), dTop = r.width || r.height ? r.top + scrollY : eTop; // one not laid out goes with its box
        const line = Math.round((dTop - turnY) / innerHeight * 1000) / 1000;
        if (Object.keys(from).length) { seen.add(d); out.push({ id: Number(d.dataset.rcId), from, line }); }
      }
      if (out.length >= 200) break;
    }
    delete window.__rcTurn;
    return out;
  }).catch(() => []);
  const textIds = texts.length ? await page.evaluate(() => [...document.querySelectorAll('[data-rc-text]')].map(e => [Number(e.dataset.rcText), Number(e.dataset.rcId)])) : [];
  const mouseIds = mouse.length ? await page.evaluate(() => [...document.querySelectorAll('[data-rc-mouse]')].map(e => [Number(e.dataset.rcMouse), Number(e.dataset.rcId)])) : [];
  data.baseIds = Object.keys(data.nodes).map(Number);
  await remember(page); await relabel(page);
  data.shots = {}; data.computed = {}; data.snapshots = {};
  // Canvas, video and embeds cannot be rebuilt as HTML, so keep a picture of them.
  const pictures = async nodes => {
    for (const n of Object.values(nodes)) if (PICTURED.includes(n.tag) && n.box[0] >= 2 && n.box[1] >= 2 && !data.snapshots[n.id] && !n.attrs?.['data-rc-empty']) data.snapshots[n.id] = opening[n.attrs?.['data-rc-canvas']] || await pictureOf(page, n.id);
  };
  log('Taking the original screenshot at 1440px');
  data.shots[1440] = await shoot(page, 1440); show(data.shots[1440], 'Original on a desktop', 1440);
  data.computed[1440] = await page.evaluate(collectComputed);
  await pictures(data.nodes);

  // Everything that needs the desktop page comes before the first resize.
  const effects = () => want('effects');
  if (effects()) {
    await captureScroll(page, data, log, effects).catch(e => effects() && log(`Scroll behaviour skipped: ${e.message.split('\n')[0]}`));
    if (effects()) await captureScenes(page, data, log, effects).catch(e => effects() && log(`Scrolling scenes skipped: ${e.message.split('\n')[0]}`));
    for (const [i, id] of mouseIds) if (data.nodes[id] && mouse[i]?.length) data.behaviours.push({ mouse: true, id, vars: mouse[i] });
    const changing = textIds.map(([k, id]) => ({ id, steps: texts.find(t => t.k === k)?.steps })).filter(t => data.nodes[t.id] && t.steps);
    if (changing.length) data.behaviours.push({ text: true, items: changing });
    const shown = [...reveals, ...turns.filter(t => !reveals.some(r => r.id === t.id))].filter(r => data.nodes[r.id]).slice(0, 300);
    if (shown.length) data.behaviours.push({ reveal: true, items: shown });
    if (effects()) await captureScrub(page, data).catch(() => {});
    if (effects()) await captureFollowers(page, data, log).catch(() => {});
    if (effects()) await captureToTop(page, data).catch(() => {});
    if (effects()) await captureHovers(page, data, log, effects).catch(e => effects() && log(`Hover effects skipped: ${e.message.split('\n')[0]}`));
    if (effects() && want('check')) { log('Scrolling the original step by step'); data.scrollShots = await scrollShots(page, null, () => effects() && want('check')).catch(() => []); }
    if (effects()) await captureFade(page, data, pictureOf).catch(() => {});
    // After the scroll recording, which reads the page again and would take these for changes made by scrolling.
    if (effects()) await captureLoops(page, data).catch(() => {});
    if (effects()) await captureMotion(page, data, effects).catch(() => {});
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
  // Last, as it presses buttons on the original: notices that close when pressed (a cookie banner).
  if (want('effects')) await captureDismiss(page, data).catch(() => {});
  await Promise.all(pending);
  data.wasLoaded = u => files.has(u);
  // Videos are large and some hosts are slow, so they get more time and a second try.
  data.fetchFile = async (u, tries = /\.(mp4|webm|mov)(\?|$)/i.test(u) ? 3 : 1) => {
    if (files.has(u)) return files.get(u);
    const video = tries > 1;
    try {
      if (publicHost && !await publicHost(new URL(u).hostname)) return null;
      const r = await context.request.get(u, { timeout: video ? 60000 : 15000, headers: { referer: data.url } });
      if (!r.ok()) return tries > 1 ? data.fetchFile(u, tries - 1) : null;
      const f = { body: await r.body(), type: r.headers()['content-type'] || '' };
      files.set(u, f);
      return f;
    } catch { return tries > 1 ? data.fetchFile(u, tries - 1) : null; }
  };
  if (source) data.source = 'browser';
  if (lost?.total && lost.failed / lost.total > 0.1) data.missingImages = lost.failed;
  data.close = () => context.close();
  unmark(data);
  return data;
}

// A menu link the original left marked while the page was read (it was scrolled to the end and back to load
// everything) gets its usual look, and the pictures of the original are told the same, so nothing puts it back.
function unmark(data) {
  for (const b of data.behaviours || []) if (b.spy) for (const l of b.items) {
    const n = data.nodes[l.id]; if (!n) continue;
    const shot = data.computed[1440]?.[l.id]?.s;
    if (!shot || !Object.entries(l.on).every(([p, v]) => shot[p] === undefined || shot[p] === v)) continue;
    for (const [p, v] of Object.entries(l.rest)) {
      const list = (n.entries[''] ||= {})[p] ||= [];
      n.entries[''][p] = [{ cond: '', state: '', anc: 0, value: v }, ...list.filter(x => x.state)];
    }
    for (const w of Object.keys(data.computed)) { const s = data.computed[w]?.[l.id]?.s; if (s) for (const [p, v] of Object.entries(l.rest)) if (p in s && s[p] === l.on[p]) s[p] = v; }
  }
}
