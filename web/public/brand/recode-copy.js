// RECODE Copy: the code behind the bookmark. The dashboard fills in RECODE's address and the three short texts on the toast (the first line below), then makes it a javascript: link.
// It runs on the page the person is looking at. It writes down what the browser shows now, opens RECODE's own /capture page,
// and hands the snapshot over with postMessage, so the page's own security rules (CSP) never get in the way and no cookie or login leaves the browser.
// What it never takes: scripts, typed text, passwords, cookies, storage. The server never visits the page.
(() => {
  const ORIGIN = '__ORIGIN__', SAY = { reading: '__READING__', blocked: '__BLOCKED__', sent: '__SENT__', collecting: '__COLLECTING__' }, MAX = 19e6, BUDGET = __BUDGET__, WIDE = 1600;
  if (location.origin === ORIGIN) return;
  const toast = text => {
    let t = document.getElementById('__recode-toast');
    if (!t) { t = document.createElement('div'); t.id = '__recode-toast'; t.setAttribute('style', 'all:initial;position:fixed;z-index:2147483647;right:16px;bottom:16px;max-width:320px;padding:12px 16px;border-radius:12px;background:#0b1510;color:#e8f5ee;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 30px #0008;border:1px solid #2ef58e55'); document.documentElement.append(t); }
    t.textContent = text; return t;
  };
  // Opened first, in the click itself, so the browser does not take it for a pop-up.
  const win = open(ORIGIN + '/capture', 'recode-capture');
  if (!win) { toast(SAY.blocked); return; }
  toast(SAY.reading);
  const abs = (u, base = document.baseURI) => { try { return new URL(u, base).href; } catch { return u; } };
  const skip = u => !u || /^(data:|blob:|about:|#|javascript:)/i.test(u.trim());
  // Pictures and fonts that were fetched by the person's own browser: complete address -> data: address. RECODE's server may be refused by the site's picture host, the person's browser is not.
  const embed = new Map();
  const absUrls = (css, base) => css.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/g, (m, q, u) => { if (skip(u)) return m; const a = abs(u, base); return `url("${embed.get(a) || a}")`; });
  const absSet = (set, base) => set.split(',').map(p => { const [u, ...rest] = p.trim().split(/\s+/); return [abs(u, base), ...rest].join(' '); }).join(', ');

  // A stylesheet as text. Cross-origin ones that cannot be read stay a link, and RECODE fetches that public file.
  const sheetText = (sheet, base, depth = 0) => {
    let out = '';
    for (const rule of sheet.cssRules) {
      if (rule.type === CSSRule.IMPORT_RULE && rule.styleSheet && depth < 5) {
        try { const inner = sheetText(rule.styleSheet, rule.styleSheet.href || base, depth + 1); out += rule.media?.mediaText ? `@media ${rule.media.mediaText}{${inner}}` : inner; continue; } catch { /* fall through to the plain @import */ }
      }
      out += absUrls(rule.cssText, base) + '\n';
    }
    return out;
  };
  const styles = () => {
    const list = [];
    for (const sheet of document.styleSheets) {
      if (sheet.disabled) continue;
      const media = sheet.media?.mediaText || '';
      try { list.push({ css: sheetText(sheet, sheet.href || document.baseURI), media }); } catch { if (sheet.href) list.push({ href: sheet.href, media }); }
    }
    for (const sheet of document.adoptedStyleSheets || []) try { list.push({ css: sheetText(sheet, document.baseURI), media: '' }); } catch { /* unreadable */ }
    return list;
  };

  // A small picture, written into the page itself: it needs no request, and works for pictures a site only gives to its own visitors.
  const smallPicture = img => {
    try {
      if (!img.complete || !img.naturalWidth || img.naturalWidth * img.naturalHeight > 40000) return null;
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      const url = c.toDataURL('image/png');
      return url.length < 60000 ? url : null;
    } catch { return null; } // a picture from another site taints the canvas
  };

  // ---- Pictures: fetched here, shrunk when very wide, and written into the copy (largest on screen first, within BUDGET).
  const asData = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
  const shrink = async blob => {
    if (!/^image\/(png|jpe?g|webp|bmp)/.test(blob.type)) return blob;
    try {
      const bmp = await createImageBitmap(blob);
      if (bmp.width <= WIDE) { bmp.close(); return blob; }
      const c = document.createElement('canvas'); c.width = WIDE; c.height = Math.max(1, Math.round(bmp.height * WIDE / bmp.width));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
      return await new Promise(r => c.toBlob(b => r(b || blob), 'image/webp', 0.82));
    } catch { return blob; }
  };
  const fromElement = img => new Promise(r => { try { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); c.toBlob(b => r(b), 'image/webp', 0.9); } catch { r(null); } }); // fails for a picture another site did not allow
  const grab = async (url, img) => {
    let blob = null;
    try {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);
      const res = await fetch(url, new URL(url).origin === location.origin ? { credentials: 'include', signal: stop.signal } : { mode: 'cors', signal: stop.signal });
      clearTimeout(timer); if (res.ok) blob = await res.blob();
    } catch { /* not readable this way */ }
    if (!blob && img?.complete && img.naturalWidth) blob = await fromElement(img);
    return blob;
  };
  const collect = async () => {
    const want = new Map(), add = (url, area, img, font) => { if (!url || skip(url) || !/^https?:/i.test(url)) return; const w = want.get(url); if (!w || area > w.area) want.set(url, { url, area, img: img || w?.img, font }); };
    for (const img of document.images) { const r = img.getBoundingClientRect(); add(img.currentSrc || img.src, r.width * r.height, img); }
    const els = document.body ? [...document.body.querySelectorAll('*')].slice(0, 5000) : [];
    for (const el of els) {
      const bg = getComputedStyle(el).backgroundImage; if (!bg || bg === 'none') continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      for (const m of bg.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)) add(abs(m[2]), r.width * r.height);
    }
    const faces = (sheet, depth = 0) => { try { for (const rule of sheet.cssRules) { if (rule.type === CSSRule.FONT_FACE_RULE) for (const m of rule.cssText.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)) { const u = abs(m[2], sheet.href || document.baseURI); if (new URL(u).origin === location.origin) add(u, 1e12, null, true); } else if (rule.styleSheet && depth < 3) faces(rule.styleSheet, depth + 1); } } catch { /* another site's sheet */ } };
    for (const sheet of document.styleSheets) faces(sheet);
    const list = [...want.values()].sort((a, b) => b.area - a.area);
    let used = 0, done = 0, next = 0; const end = Date.now() + 90000;
    const worker = async () => {
      while (next < list.length && Date.now() < end) {
        const item = list[next++];
        const blob = await grab(item.url, item.img).then(b => (b && !item.font ? shrink(b) : b), () => null);
        if (blob && blob.size) { const d = await asData(blob).catch(() => null); if (d && used + d.length <= BUDGET) { embed.set(item.url, d); used += d.length; } }
        toast(`${SAY.collecting} ${++done}/${list.length}`);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  };

  const snapshot = () => {
    const copy = document.documentElement.cloneNode(true), sheets = styles();
    // The copy and the live page have the same shape, so the facts only the live page knows are read from the same place in both.
    const live = [document.documentElement, ...document.documentElement.querySelectorAll('*')], mine = [copy, ...copy.querySelectorAll('*')];
    // Out: everything that runs, and everything that only belongs to this visit.
    const gone = new Set(copy.querySelectorAll('script, noscript, style, link[rel~="stylesheet"], link[rel~="preload"], link[rel~="modulepreload"], link[rel~="prefetch"], meta[http-equiv], meta[name*="csrf" i], meta[name*="token" i], base, object, embed'));
    mine.forEach((el, i) => {
      if (gone.has(el) || [...gone].some(g => g.contains(el))) return;
      const was = live[i];
      for (const a of [...el.attributes]) {
        const n = a.name.toLowerCase();
        if (n.startsWith('on') || n === 'nonce' || n === 'integrity' || n === 'crossorigin' || (/^(href|src|action|formaction)$/.test(n) && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name);
      }
      const tag = el.localName;
      if (tag === 'input') {
        const type = (el.getAttribute('type') || 'text').toLowerCase();
        // A button's label is its value. Anything a person could have typed or a site could have filled in is dropped: passwords and hidden fields too.
        if (!/^(submit|button|reset|image)$/.test(type)) el.removeAttribute('value');
        el.removeAttribute('autocomplete');
        if (/^(checkbox|radio)$/.test(type)) { if (was.checked) el.setAttribute('checked', ''); else el.removeAttribute('checked'); }
      } else if (tag === 'textarea') el.textContent = '';
      else if (tag === 'option') { if (was.selected) el.setAttribute('selected', ''); else el.removeAttribute('selected'); }
      else if (tag === 'iframe') {
        const r = was.getBoundingClientRect(), ph = document.createElement('div');
        ph.className = el.className; if (el.id) ph.id = el.id;
        ph.setAttribute('style', `display:inline-block;width:${Math.round(r.width)}px;height:${Math.round(r.height)}px;background:rgba(128,128,128,.12)`);
        el.replaceWith(ph); return;
      } else if (tag === 'canvas') {
        let d = null; try { d = was.toDataURL('image/png'); } catch { /* from another site */ }
        if (d) { const img = document.createElement('img'); img.className = el.className; img.id = el.id; img.setAttribute('style', el.getAttribute('style') || ''); img.setAttribute('width', was.width); img.setAttribute('height', was.height); img.src = d; el.replaceWith(img); return; }
      } else if (tag === 'img') {
        const s = was.currentSrc || was.src, got = embed.get(s), d = got || smallPicture(was);
        if (got) el.parentElement?.querySelectorAll(':scope > source').forEach(x => x.remove());
        if (d) { el.setAttribute('src', d); el.removeAttribute('srcset'); el.removeAttribute('sizes'); } else if (s) el.setAttribute('src', s);
        el.removeAttribute('loading');
        if (el.hasAttribute('srcset')) el.setAttribute('srcset', absSet(el.getAttribute('srcset'), document.baseURI));
      }
      for (const a of ['src', 'href', 'poster', 'data-src', 'data-bg', 'data-background', 'xlink:href']) {
        const v = el.getAttribute(a); if (v && !skip(v)) el.setAttribute(a, abs(v));
      }
      if (tag === 'source' && el.hasAttribute('srcset')) el.setAttribute('srcset', absSet(el.getAttribute('srcset'), document.baseURI));
      if (el.hasAttribute('data-srcset')) el.setAttribute('data-srcset', absSet(el.getAttribute('data-srcset'), document.baseURI));
      const st = el.getAttribute('style'); if (st && /url\(/.test(st)) el.setAttribute('style', absUrls(st, document.baseURI));
    });
    gone.forEach(e => e.remove());
    const head = copy.querySelector('head') || copy.insertBefore(document.createElement('head'), copy.firstChild);
    const meta = document.createElement('meta'); meta.setAttribute('charset', 'utf-8'); head.prepend(meta);
    for (const s of sheets) {
      if (s.css != null) { const el = document.createElement('style'); if (s.media) el.setAttribute('media', s.media); el.textContent = s.css; head.append(el); }
      else { const el = document.createElement('link'); el.rel = 'stylesheet'; el.href = s.href; if (s.media) el.media = s.media; head.append(el); }
    }
    const root = document.documentElement;
    return {
      type: 'recode-snapshot', v: 1, url: location.href.split('#')[0], title: document.title.slice(0, 200),
      width: innerWidth, height: Math.max(root.scrollHeight, document.body?.scrollHeight || 0), scrollY: Math.round(scrollY),
      html: '<!DOCTYPE html>\n' + copy.outerHTML,
    };
  };

  // Lazy pictures only load when they come near the screen, so the page is scrolled through once, then back to where the person was.
  const scrollThrough = async () => {
    const was = scrollY, step = Math.max(300, innerHeight * 0.8), end = Math.min(document.documentElement.scrollHeight, 60 * step);
    for (let y = 0; y < end; y += step) { scrollTo(0, y); await new Promise(r => setTimeout(r, 90)); }
    scrollTo(0, was); await new Promise(r => setTimeout(r, 250));
  };

  let ready = false, sent = false, data = null;
  const deliver = () => {
    if (!ready || !data || sent) return;
    sent = true; win.postMessage(data, ORIGIN);
    toast(SAY.sent); setTimeout(() => document.getElementById('__recode-toast')?.remove(), 4000);
    removeEventListener('message', onMessage);
  };
  // Only the window that was opened, and only from RECODE's own address, is listened to.
  const onMessage = e => { if (e.origin === ORIGIN && e.source === win && e.data?.type === 'recode-ready') { ready = true; deliver(); } };
  addEventListener('message', onMessage);
  setTimeout(() => { removeEventListener('message', onMessage); document.getElementById('__recode-toast')?.remove(); }, 180000);

  (async () => {
    try { await scrollThrough(); } catch { /* the snapshot is taken anyway */ }
    try { await collect(); } catch { /* pictures keep their addresses */ }
    const note = document.getElementById('__recode-toast'); note?.remove();
    const snap = snapshot();
    if (snap.html.length > MAX) snap.tooBig = snap.html.length, snap.html = '';
    data = snap;
    toast(SAY.reading); deliver();
  })();
})();
