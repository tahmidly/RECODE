// Popups that block the page (delivery area, newsletter, app download, offer, age or language gate).
// They are closed the gentle way (Escape, then their own close control). One that stays is left out of the copy, so
// the copy opens clean. Cookie banners, headers, menus and small corner widgets are not touched here (see captureDismiss).

// Runs in the page. Finds blocking popups: { path, text } where path marks the element for the steps that follow.
function findPopups() {
  const W = innerWidth, H = innerHeight;
  const shown = e => {
    if (!e.isConnected) return false;
    const c = getComputedStyle(e), r = e.getBoundingClientRect();
    return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity > 0.05 && r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;
  };
  const NAMED = /modal|popup|pop-up|dialog|overlay|lightbox|interstitial|newsletter|backdrop|\bmask\b/i;
  // Words that only count as a hint once the popup is fixed to the screen and has a dialog role or a backdrop behind it.
  const HINT = /promo|subscribe|(^|[\s_-])gate/i;
  const COOKIE = /cookie|consent|gdpr|ccpa/i;
  const area = e => { const r = e.getBoundingClientRect(); return Math.max(0, Math.min(r.right, W) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0)); };
  const layer = e => { const z = parseInt(getComputedStyle(e).zIndex, 10); return Number.isNaN(z) ? 0 : z; };
  const dim = e => { const m = getComputedStyle(e).backgroundColor.match(/rgba?\(([^)]+)\)/); if (!m) return false; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return p.length < 4 || p[3] > 0.05; };
  const floating = e => /fixed|absolute/.test(getComputedStyle(e).position);
  // Fixed to the screen itself or inside something that is. Plain absolute parts of the page flow never block the page.
  const pinned = e => { for (let n = e; n && n !== document.documentElement; n = n.parentElement) if (getComputedStyle(n).position === 'fixed') return true; return false; };
  const label = e => `${e.id || ''} ${typeof e.className === 'string' ? e.className : ''} ${e.getAttribute('role') || ''}`;
  // A dim layer over the whole screen with nothing of its own to read.
  const isBackdrop = e => getComputedStyle(e).position === 'fixed' && shown(e) && area(e) >= W * H * 0.85 && (e.innerText || '').trim().length < 3 && !e.querySelector('img, button, input, a[href]') && (dim(e) || /mask|overlay|backdrop/i.test(label(e)));
  const all = [...document.querySelectorAll('body *')].filter(e => floating(e) && shown(e) && !e.closest('header, nav, footer') && !['HEADER', 'NAV'].includes(e.tagName));
  const backdrops = all.filter(isBackdrop);
  const cands = [];
  for (const e of all) {
    if (backdrops.includes(e) || !(pinned(e) || e.matches('dialog[open],[aria-modal=true]'))) continue;
    // A full-screen layer that holds the page's own main content is the app, not a popup.
    if (area(e) >= W * H * 0.85 && e.querySelector('main, h1') && !e.matches('[role=dialog],[role=alertdialog],[aria-modal=true]')) continue;
    const r = e.getBoundingClientRect(), a = area(e), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    if (Math.abs(cx - W / 2) > W * 0.2 || Math.abs(cy - H / 2) > H * 0.25) continue; // not in the middle of the screen
    if (a < W * H * 0.06 || r.width < 220 || r.height < 120) continue; // a small widget
    const text = (e.innerText || '').trim();
    if (text.length > 4000 || COOKIE.test(text.slice(0, 400)) || e.querySelector('nav')) continue;
    const dialog = e.matches('[role=dialog],[role=alertdialog],[aria-modal=true],dialog[open]');
    const named = NAMED.test(label(e));
    // A backdrop that lies behind it: over its box, not above it, or in the same wrapper.
    const behind = b => { if (b === e || b.contains(e) || e.contains(b)) return false; const q = b.getBoundingClientRect(); const over = Math.min(q.right, r.right) - Math.max(q.left, r.left) > 0 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 0; return over && (layer(b) <= layer(e) || b.parentElement?.contains(e)); };
    const dimmed = backdrops.some(behind) || (getComputedStyle(e).position === 'fixed' && a >= W * H * 0.85 && dim(e));
    const covers = a >= W * H * 0.6;
    if (!(dialog || named || (layer(e) >= 1000 && dimmed) || (dimmed && HINT.test(label(e))))) continue;
    if (!(covers || dimmed)) continue;
    if (!text && !e.querySelector('img, form, input')) continue;
    cands.push(e);
  }
  // Only the outer one of nested parts.
  const roots = cands.filter(e => !cands.some(o => o !== e && o.contains(e))).slice(0, 3);
  document.querySelectorAll('[data-rc-popup]').forEach(e => e.removeAttribute('data-rc-popup'));
  return roots.map((e, i) => {
    e.setAttribute('data-rc-popup', i);
    const head = e.querySelector('h1, h2, h3, h4, [class*=title], [class*=heading], [role=heading]');
    const text = ((head?.innerText || '').trim() || (e.innerText || '').trim().split('\n').find(l => l.trim().length > 1) || [...e.querySelectorAll('img[alt]')].map(i => i.alt).find(a => a.trim() && !/close|icon/i.test(a)) || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    return { i, text };
  });
}

// Runs in the page. Is the popup still there to see?
function stillShown(i) {
  const e = document.querySelector(`[data-rc-popup="${i}"]`);
  if (!e || !e.isConnected) return false;
  const c = getComputedStyle(e), r = e.getBoundingClientRect();
  return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity > 0.05 && r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
}

// Runs in the page. Where the popup's own close control is: points to click, best first. Never an action button or a link away.
function closeSpots(i) {
  const box = document.querySelector(`[data-rc-popup="${i}"]`);
  if (!box) return [];
  const CLOSE = /close|dismiss|no,? thanks|not now|maybe later|skip/i, LONE = /^\s*[×✕✖xX]\s*$/;
  const NEVER = /submit|subscribe|continue|accept|sign ?in|log ?in|sign ?up|confirm|apply|search|select|allow|agree|join|buy|order|checkout|download|install|yes\b/i;
  const out = [];
  for (const b of box.querySelectorAll('button, [role="button"], a, [aria-label], [title], [class*="close" i], [class*="dismiss" i]')) {
    const c = getComputedStyle(b), r = b.getBoundingClientRect();
    if (c.display === 'none' || c.visibility === 'hidden' || r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    if (b.matches('input, select, textarea, [type=submit]') || b.closest('label')) continue;
    if (b.matches('a[href]') && !/^(#|javascript:)/i.test(b.getAttribute('href') || '')) continue;
    // A control with no text says what it is in its picture: the alt or title of an image inside, an svg title, a file or class name.
    const inner = [...b.querySelectorAll('img, svg, [class]')].map(k => `${k.getAttribute('alt') || ''} ${k.getAttribute('title') || ''} ${k.querySelector?.('title')?.textContent || ''} ${(k.getAttribute('src') || '').split('/').pop()} ${typeof k.className === 'string' ? k.className : ''}`).join(' ');
    const text = (b.textContent || '').trim(), words = `${text} ${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''}`;
    const klass = `${b.id} ${typeof b.className === 'string' ? b.className : ''}`;
    if (NEVER.test(`${words} ${inner}`) && !LONE.test(text)) continue;
    const lone = LONE.test(text) || LONE.test(b.getAttribute('aria-label') || '');
    const rank = lone ? 0 : CLOSE.test(`${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${inner}`) ? 1 : CLOSE.test(klass) ? 2 : text.length < 30 && CLOSE.test(text) ? 3 : -1;
    if (rank < 0) continue;
    const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
    if (!hit || !(b.contains(hit) || hit.contains(b))) continue;
    out.push({ rank, x, y });
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, 3);
}

// Runs in the page. Takes the popup and its backdrop out of the page, and frees a scroll the popup locked.
function takeOut(i) {
  const e = document.querySelector(`[data-rc-popup="${i}"]`);
  if (!e) return;
  const W = innerWidth, H = innerHeight, gone = new Set([e]);
  for (const b of document.querySelectorAll('body *')) {
    if (b === e || e.contains(b) || b.contains(e)) continue;
    const c = getComputedStyle(b), r = b.getBoundingClientRect();
    if (c.position !== 'fixed' || c.display === 'none' || r.width < W * 0.85 || r.height < H * 0.85) continue;
    if ((b.innerText || '').trim().length > 2 || b.querySelector('img, button, input, a[href]')) continue;
    if (/mask|overlay|backdrop/i.test(`${b.id} ${typeof b.className === 'string' ? b.className : ''}`) || /rgba?\([^)]*,\s*0?\.\d+\)/.test(c.backgroundColor)) gone.add(b);
  }
  // The wrapper that holds only these goes too (Ant Design keeps the mask and the box in one root).
  let top = e;
  while (top.parentElement && top.parentElement !== document.body && top.parentElement !== document.documentElement && [...top.parentElement.children].every(k => k === top || gone.has(k))) top = top.parentElement;
  for (const b of gone) if (b !== e && !top.contains(b)) b.remove();
  top.remove();
}

// Runs in the page. Frees a scroll the popup left locked (overflow hidden, body fixed, room kept for the scrollbar).
function unlock() {
  for (const e of [document.documentElement, document.body]) {
    const c = getComputedStyle(e);
    if (/hidden|clip/.test(c.overflowY) || /hidden|clip/.test(c.overflowX)) { e.style.setProperty('overflow', 'visible', 'important'); }
    if (e === document.body && c.position === 'fixed') {
      const top = parseInt(c.top, 10) || 0;
      for (const p of ['position', 'top', 'left', 'right', 'width']) e.style.removeProperty(p);
      e.style.setProperty('position', 'static', 'important');
      if (top) scrollTo({ top: -top, behavior: 'instant' });
    }
    if (parseFloat(c.paddingRight) > 0 && /padding-right/.test(e.getAttribute('style') || '')) e.style.removeProperty('padding-right');
    if (e.style.touchAction) e.style.removeProperty('touch-action');
  }
}

const locked = page => page.evaluate(() => [document.documentElement, document.body].some(e => /hidden|clip/.test(getComputedStyle(e).overflowY) || (e === document.body && getComputedStyle(e).position === 'fixed') || (e.getAttribute('style') || '').includes('padding-right'))).catch(() => false);

// Closes what blocks the page, or takes it out. Waits up to `wait` ms for one that opens late.
// Returns notes: [{ action: 'closed' | 'hidden', text }].
export async function clearPopups(page, { wait = 0 } = {}) {
  const notes = [], end = Date.now() + wait;
  const original = page.url();
  let lock = false, stop = false;
  for (let round = 0; round < 3; round++) {
    let found = await page.evaluate(findPopups).catch(() => []);
    while (!found.length && Date.now() < end) { await page.waitForTimeout(250); found = await page.evaluate(findPopups).catch(() => []); }
    if (!found.length) break;
    for (const { i, text } of found) {
      let closed = false;
      if (!stop) {
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(450);
        closed = !(await page.evaluate(stillShown, i).catch(() => true));
        if (!closed) for (const s of await page.evaluate(closeSpots, i).catch(() => [])) {
          await page.mouse.click(s.x, s.y).catch(() => {});
          await page.waitForTimeout(600);
          if (page.url() !== original) { // a press that leaves the page: go back and press nothing more
            stop = true;
            await page.goBack({ waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
            await page.waitForTimeout(500);
            break;
          }
          if (!(await page.evaluate(stillShown, i).catch(() => true))) { closed = true; break; }
        }
      }
      if (!closed) { await page.evaluate(takeOut, i).catch(() => {}); lock = true; }
      notes.push({ action: closed ? 'closed' : 'hidden', text });
    }
  }
  await page.evaluate(() => document.querySelectorAll('[data-rc-popup]').forEach(e => e.removeAttribute('data-rc-popup'))).catch(() => {});
  if (notes.length && (lock || await locked(page))) await page.evaluate(unlock).catch(() => {});
  return notes;
}
