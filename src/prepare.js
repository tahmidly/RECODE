// Turns the raw capture into a clean tree: junk removed, assets local, semantic tags chosen.
import { createHash } from 'node:crypto';
import { kebab } from './names.js';

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif',
  'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'font/woff2': 'woff2', 'font/woff': 'woff', 'font/ttf': 'ttf', 'font/otf': 'otf',
  'application/font-woff2': 'woff2', 'application/font-woff': 'woff', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const PICTURED = new Set(['iframe', 'canvas', 'video', 'object', 'embed']);
const HTML_TAGS = new Set(`html body a abbr address area article aside audio b bdi bdo blockquote br button caption cite code col colgroup data datalist dd del
  details dfn dialog div dl dt em fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr i img input ins kbd label legend li main map mark
  menu meter nav ol optgroup option output p picture pre progress q rp rt ruby s samp search section select small source span strong sub summary sup table
  tbody td textarea tfoot th thead time tr u ul var wbr font center tt strike big`.split(/\s+/));
const SVG_STYLE = new Set(['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit',
  'fill-rule', 'clip-rule', 'clip-path', 'mask', 'opacity', 'fill-opacity', 'stroke-opacity', 'stop-color', 'stop-opacity', 'font-size', 'font-family',
  'font-weight', 'text-anchor', 'display', 'color']);

export async function prepare(data, log) {
  const { nodes } = data;
  const get = id => nodes[id];
  const kids = n => n.children.filter(c => typeof c === 'number').map(get);
  const list = (n, p) => n.entries['']?.[p] || [];
  const plain = (n, p) => list(n, p).find(x => !x.cond && !x.state)?.value;
  const shown = n => Object.values(data.computed).map(c => c[n.id]?.s.display).filter(Boolean);

  // ---------- local copies of images and fonts ----------
  const assets = new Map(), byUrl = new Map(), used = new Set();
  function store(body, name, ext, dir) {
    const hash = createHash('sha1').update(body).digest('hex');
    for (const [p, a] of assets) if (a.hash === hash) return p;
    const stem = (kebab(name).slice(0, 40).replace(/-$/, '') || dir.replace(/s$/, ''));
    let file = `${dir}/${stem}.${ext}`, i = 2;
    while (used.has(file)) file = `${dir}/${stem}-${i++}.${ext}`;
    used.add(file); assets.set(file, { body, hash });
    return file;
  }
  async function localise(url, dir = 'images') {
    if (byUrl.has(url)) return byUrl.get(url);
    let out = url;
    if (/^data:/.test(url)) {
      const m = url.match(/^data:([^;,]+)?((?:;[^;,]+)*),(.*)$/s);
      if (m && url.length > 1200) {
        const body = /base64/.test(m[2]) ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]));
        out = 'asset:' + store(body, dir.replace(/s$/, ''), EXT[m[1]] || 'png', dir);
      }
    } else if (/^https?:/.test(url)) {
      const f = await data.fetchFile(url);
      if (f?.body?.length) {
        const u = new URL(url);
        // Image proxies (Next.js and similar) keep the real file name in a query parameter.
        const real = u.searchParams.get('url') || u.pathname;
        const file = decodeURIComponent(real.split('?')[0].split('/').filter(Boolean).pop() || '');
        const fromName = (file.match(/\.([a-z0-9]{2,5})$/i) || [])[1]?.toLowerCase();
        const type = f.type.split(';')[0].trim();
        out = 'asset:' + store(f.body, file.replace(/\.[a-z0-9]+$/i, ''), EXT[type] || fromName || 'bin', dir);
      }
    }
    byUrl.set(url, out);
    return out;
  }
  async function localiseCss(value, dir) {
    for (const m of [...value.matchAll(/url\("((?:[^"\\]|\\.)*)"\)/g)]) {
      const local = await localise(m[1].replace(/\\(.)/g, '$1'), dir);
      if (local.startsWith('asset:')) value = value.replace(m[0], `url("${local}")`);
    }
    return value;
  }

  // Scripts often write sizes into style="" per screen. Keep the value seen at each width.
  const SCRIPTED = /^(width|height|max-width|max-height|min-height|transform|transform-origin|object-position|clip-path|left|top|right|bottom)$/;
  const inlineOf = (n, w) => Object.fromEntries((data.computed[w]?.[n.id]?.inline || '').split(';').map(d => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).replace(/!important/, '').trim()]; }).filter(([p, v]) => SCRIPTED.test(p) && v && !v.includes('var(')));
  for (const n of Object.values(nodes)) {
    if (n.svg) continue;
    const wide = inlineOf(n, 1440);
    for (const [w, cond] of [[1920, '@media (min-width: 1680px)'], [768, '@media (max-width: 1023px)'], [390, '@media (max-width: 639px)']]) for (const [p, v] of Object.entries(inlineOf(n, w))) {
      if (v !== wide[p]) ((n.entries[''] ||= {})[p] ||= []).push({ cond, state: '', anc: 0, value: v });
    }
  }

  // Sliders write px sizes for the current screen: slides 1440px wide, the track at translate3d(-1440px, 0, 0).
  // A value that is the same share of a nearby box at every measured width becomes that share in cqw,
  // so it stays right between the measured widths too.
  const WS = [390, 768, 1440, 1920].filter(w => data.computed[w]), mid = WS.indexOf(1440);
  const cmp = (n, w) => data.computed[w]?.[n?.id];
  const edges = (c, a, b) => ['padding-' + a, 'padding-' + b, `border-${a}-width`, `border-${b}-width`].reduce((s, p) => s + (parseFloat(c.s[p]) || 0), 0);
  const innerW = c => c.b[2] - edges(c, 'left', 'right'), innerH = c => c.b[3] - edges(c, 'top', 'bottom');
  const FIRST_PX = { transform: /^translate(?:3d|X)?\(\s*(-?[\d.]+)px/, width: /^(-?[\d.]+)px$/, left: /^(-?[\d.]+)px$/ };
  const pxAt = (n, w, p) => { const m = inlineOf(n, w)[p]?.match(FIRST_PX[p]); return m ? +m[1] : null; };
  const only = (n, p, value) => { (n.entries[''] ||= {})[p] = [{ cond: '', state: '', anc: 0, value }, ...(n.entries[''][p] || []).filter(x => x.state)]; };
  // Containment makes a box ignore its children for its own width: only blocks that fill their parent or have a CSS width.
  const fills = a => WS.every(w => cmp(a, w)?.s.display === 'block') && (WS.every(w => cmp(nodes[a.parent], w) && Math.abs(cmp(a, w).b[2] - innerW(cmp(nodes[a.parent], w))) < 1.5)
    || list(a, 'width').some(x => !x.inline && !x.state && !/auto|content/.test(x.value)));
  if (WS.length > 1 && mid >= 0) for (const n of Object.values(nodes)) {
    if (n.svg) continue;
    for (const p of ['width', 'transform', 'left']) {
      const v = WS.map(w => pxAt(n, w, p)), tpl = inlineOf(n, 1440)[p];
      if (v.some(x => x == null || x === 0) || v.every(x => x === v[0])) continue;
      if (p === 'transform' && !WS.every(w => inlineOf(n, w)[p].replace(/-?[\d.]+px/, '#') === tpl.replace(/-?[\d.]+px/, '#'))) continue;
      for (let a = nodes[n.parent], up = 0; a && a.tag !== 'body' && a.tag !== 'html' && up < 3; a = nodes[a.parent], up++) {
        if (WS.some(w => inlineOf(a, w).width)) continue;
        const b = WS.map(w => (cmp(a, w) ? innerW(cmp(a, w)) : 0));
        if (b.some(x => x <= 0)) break;
        const r = v[mid] / b[mid];
        if (!WS.every((_, i) => Math.abs(v[i] - r * b[i]) < 1.5) || !fills(a)) continue;
        const cq = `${+(r * 100).toFixed(3)}cqw`;
        only(n, p, p === 'transform' ? tpl.replace(/-?[\d.]+px/, cq) : cq);
        (a.entries[''] ||= {})['container-type'] = [{ cond: '', state: '', anc: 0, value: 'inline-size' }];
        break;
      }
    }
  }
  // Scripts also place a covering video or image in px for the current screen (object-position: -160px 0), and set
  // transform-origin in px. When one percentage explains the px at every measured width, write the percentage.
  const TOK = /^-?[\d.]+(px)?$/;
  const pair = (n, p) => { const t = WS.map(w => (inlineOf(n, w)[p] || '').split(/\s+/)); return t.every(x => x.length >= 2 && TOK.test(x[0]) && TOK.test(x[1])) ? t : null; };
  // The share k with offset = k * room at every width; k is NaN when there is never room, so any share fits.
  const share = (offs, rooms) => {
    const used = rooms.map((e, i) => [e, offs[i]]).filter(([e]) => Math.abs(e) > 1);
    const k = used.length ? used.reduce((s, [e, o]) => s + e * o, 0) / used.reduce((s, [e]) => s + e * e, 0) : NaN;
    const err = Math.max(...rooms.map((e, i) => Math.abs(offs[i] - (used.length ? k * e : 0))));
    return err < 1.5 && (!used.length || (k > -0.01 && k < 1.01)) ? { k, err } : null;
  };
  if (WS.length > 1 && mid >= 0) for (const n of Object.values(nodes)) {
    // A scale or rotation changes the measured box, so the shares would be wrong.
    if (n.svg || WS.some(w => /scale|rotate|matrix|skew|perspective/.test(inlineOf(n, w).transform || ''))) continue;
    for (const p of ['object-position', 'transform-origin']) {
      const t = pair(n, p), cs = WS.map(w => cmp(n, w));
      if (!t || t.every(x => x.join(' ') === t[0].join(' '))) continue;
      const off = t.map(x => [parseFloat(x[0]), parseFloat(x[1])]);
      let fit = null;
      if (p === 'transform-origin') {
        const kx = share(off.map(o => o[0]), cs.map(c => c.b[2])), ky = share(off.map(o => o[1]), cs.map(c => c.b[3]));
        if (kx && ky) fit = [kx.k, ky.k];
      } else if (cs.every(c => c.s['object-fit'] === 'cover')) {
        // Under cover the picture is scaled to fill the box, so one axis has no room and the other overflows.
        // The picture's own proportions are not recorded: try them all and keep the one that fits best.
        const box = cs.map(c => [innerW(c), innerH(c)]);
        if (box.some(([w, h]) => w <= 0 || h <= 0)) continue;
        let best = Infinity;
        for (let i = 0; i <= 20000; i++) {
          const A = 0.2 * 25 ** (i / 20000), room = box.map(([w, h]) => (w / h > A ? [0, h - w / A] : [w - h * A, 0]));
          const kx = share(off.map(o => o[0]), room.map(r => r[0])), ky = share(off.map(o => o[1]), room.map(r => r[1]));
          if (kx && ky && kx.err + ky.err < best) { best = kx.err + ky.err; fit = [kx.k, ky.k]; }
        }
      }
      if (!fit) continue;
      const pct = (k, raw) => (Number.isNaN(k) ? raw : `${+(k * 100).toFixed(2)}%`);
      only(n, p, [pct(fit[0], t[mid][0]), pct(fit[1], t[mid][1]), ...t[mid].slice(2)].join(' '));
    }
  }

  // ---------- remove what nobody sees ----------
  log('Cleaning the structure');
  const sprite = n => n.svg && (n.tag === 'symbol' || n.tag === 'defs' || kids(n).some(sprite));
  const root = Object.values(nodes).find(n => n.tag === 'html');
  const body = kids(root).find(n => n.tag === 'body');
  root.children = [body.id];
  (function prune(n) {
    n.children = n.children.filter(c => {
      if (typeof c === 'string') return true;
      const k = get(c), d = shown(k);
      if (k.tag === 'input' && k.attrs.type === 'hidden') return false;
      if (n.svg || !d.length || d.some(x => x !== 'none')) return true;
      if (k.tag === 'source' || k.tag === 'option' || k.tag === 'area' || k.tag === 'map' || k.tag === 'datalist') return true;
      return list(k, 'display').some(x => x.state) || sprite(k);
    });
    kids(n).forEach(prune);
  })(body);

  // ---------- tags and media ----------
  const ROLE_TAG = { navigation: 'nav', banner: 'header', contentinfo: 'footer', main: 'main' };
  for (const n of walk(body)) {
    n.outTag = n.tag;
    if (n.svg) continue;
    if (n.tag === 'div' && ROLE_TAG[n.attrs.role]) n.outTag = ROLE_TAG[n.attrs.role];
    else if (!HTML_TAGS.has(n.tag) && !PICTURED.has(n.tag)) n.outTag = shown(n)[0] === 'inline' ? 'span' : 'div';
    if (n.tag === 'iframe' && n.embed) {
      n.leaf = true; n.children = [];
      n.attrs = { src: n.embed, title: n.attrs.title || 'Embedded player', allow: n.attrs.allow || 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
        allowfullscreen: '', loading: 'lazy', referrerpolicy: n.attrs.referrerpolicy || 'strict-origin-when-cross-origin', frameborder: '0', width: n.box[0], height: n.box[1] };
      continue;
    }
    if (PICTURED.has(n.tag)) {
      const shot = data.snapshots[n.id];
      // A video file is saved and kept as a video, with the picture as its poster.
      const film = n.tag === 'video' && /^https?:/.test(n.media?.src || '') ? await localise(n.media.src, 'media') : '';
      const video = film.startsWith('asset:');
      n.outTag = video ? 'video' : shot ? 'img' : 'div';
      n.leaf = true; n.children = [];
      const poster = shot && 'asset:' + store(shot, `${n.tag}-preview`, 'png', 'images');
      n.attrs = video ? { src: film, ...(poster && { poster }), muted: '', playsinline: '', preload: 'auto', ...(n.media.loop && { loop: '' }), ...(n.media.playing && { autoplay: '' }), width: n.box[0], height: n.box[1] }
        : shot ? { src: poster, alt: n.attrs.title || `${n.tag} preview`, width: n.box[0], height: n.box[1] } : {};
      if (shot) {
        // Scripts size these per screen, so write the size seen at each width.
        const at = w => data.computed[w]?.[n.id]?.b || [0, 0, ...n.box], set = (p, i) => {
          const px = v => ({ cond: '', state: '', anc: 0, value: `${Math.round(v * 10) / 10}px` });
          const sizes = [390, 768, 1440, 1920].map(w => at(w)[i]);
          (n.entries[''] ||= {})[p] = [px(sizes[0]), ...(sizes[1] !== sizes[0] ? [{ ...px(sizes[1]), cond: '@media (min-width: 640px)' }] : []), ...(sizes[2] !== sizes[1] ? [{ ...px(sizes[2]), cond: '@media (min-width: 1024px)' }] : []), ...(sizes[3] !== sizes[2] ? [{ ...px(sizes[3]), cond: '@media (min-width: 1680px)' }] : [])];
        };
        set('width', 2); set('height', 3);
        n.entries['']['max-width'] = [{ cond: '', state: '', anc: 0, value: 'none' }];
      }
      if (!shot) for (const [p, v] of [['width', n.box[0] + 'px'], ['height', n.box[1] + 'px']])
        if (!list(n, p).length) (n.entries[''] ||= {})[p] = [{ cond: '', state: '', anc: 0, value: v }];
      continue;
    }
    if (n.tag === 'img' && n.currentSrc) {
      const hadSet = n.attrs.srcset || get(n.parent)?.tag === 'picture';
      n.attrs.src = await localise(n.currentSrc);
      delete n.attrs.srcset; delete n.attrs.sizes;
      if (hadSet && !n.attrs.width && n.naturalWidth && !list(n, 'width').length && !list(n, 'height').length) n.attrs.width = n.naturalWidth;
    }
    if (n.tag === 'picture') n.children = n.children.filter(c => typeof c === 'string' || get(c).tag !== 'source' || get(c).attrs.media);
    if (n.tag === 'source' && n.attrs.srcset) {
      const best = n.attrs.srcset.split(/,\s+/).map(s => s.trim().split(/\s+/)).sort((a, b) => parseFloat(b[1] || 0) - parseFloat(a[1] || 0))[0][0];
      n.attrs = { media: n.attrs.media, srcset: await localise(new URL(best, data.url).href) };
    }
    if (n.attrs.background) n.attrs.background = await localise(new URL(n.attrs.background, data.url).href);
    if (n.tag === 'input' && n.attrs.type === 'image' && n.attrs.src) n.attrs.src = await localise(new URL(n.attrs.src, data.url).href);
    if (n.tag === 'form' && n.attrs.action) n.attrs.action = new URL(n.attrs.action, data.url).href;
  }
  root.outTag = 'html';
  // Icon sprites: keep only the symbols this page really uses.
  const usedRefs = new Set([...walk(body)].flatMap(n => Object.values(n.attrs)).flatMap(v => [...String(v).matchAll(/^#(.+)$|url\(["']?#([^"')]+)/g)].map(m => m[1] || m[2])));
  for (const n of [...walk(body)]) if (n.svg) n.children = n.children.filter(c => typeof c === 'string' || get(c).tag !== 'symbol' || usedRefs.has(get(c).attrs.id));

  // ---------- SVG: style rules become plain attributes, big drawings become files ----------
  for (const n of walk(body)) {
    if (!n.svg || n.tag === 'svg') continue;
    for (const [p, l] of Object.entries(n.entries[''] || {})) {
      const v = l.find(x => !x.cond && !x.state)?.value;
      if (v && SVG_STYLE.has(p) && v !== 'initial') n.attrs[p] = v;
    }
    n.entries = {};
    if (n.tag === 'image') for (const a of ['href', 'xlink:href']) if (n.attrs[a]) n.attrs[a] = await localise(new URL(n.attrs[a], data.url).href);
  }
  for (const n of walk(body)) {
    if (n.tag !== 'svg' || get(n.parent)?.svg || n.externalised) continue;
    const all = [...walk(n)];
    if (sprite(n) || all.some(k => k.tag === 'use' || k.tag === 'foreignObject')) continue;
    const attrs = k => Object.entries(k.attrs).filter(([a]) => !/^(class|style|data-|on|id$)/.test(a) || a === 'id').map(([a, v]) => ` ${a}="${String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"`).join('');
    const text = k => `<${k.tag}${k === n ? attrs({ attrs: { xmlns: 'http://www.w3.org/2000/svg', ...k.attrs } }) : attrs(k)}>${k.children.map(c => (typeof c === 'string' ? c.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;') : text(get(c)))).join('')}</${k.tag}>`;
    const fill = plain(n, 'fill'); if (fill) n.attrs.fill = fill;
    let out = text(n);
    if (out.length < 2500) continue;
    // Gradients, patterns and filters it fills with from another svg on the page come along into the file.
    const own = new Set(all.map(k => k.attrs.id).filter(Boolean));
    const wanted = new Set(all.flatMap(k => Object.values(k.attrs)).flatMap(v => [...String(v).matchAll(/url\(["']?#([^"')]+)/g)].map(m => m[1])).filter(id => !own.has(id)));
    const borrowed = wanted.size ? [...walk(body)].filter(k => k.svg && wanted.has(k.attrs.id)) : [];
    const open = `<${n.tag}${attrs({ attrs: { xmlns: 'http://www.w3.org/2000/svg', ...n.attrs } })}>`;
    if (borrowed.length && out.startsWith(open)) out = `${open}<defs>${borrowed.map(text).join('')}</defs>${out.slice(open.length)}`;
    const c = [1440, 768, 390, 1920].map(w => data.computed[w]?.[n.id]).find(x => x?.b[2]);
    out = out.replace(/currentcolor/gi, c?.s.color || '#000');
    const box = c?.b || [0, 0, 24, 24];
    const name = n.attrs['aria-label'] || kids(n).find(k => k.tag === 'title')?.children[0] || get(n.parent).attrs['aria-label'] || 'graphic';
    n.attrs = { src: 'asset:' + store(Buffer.from(out), String(name), 'svg', 'images'), alt: n.attrs['aria-label'] || '', width: n.attrs.width, height: n.attrs.height };
    for (const [a, i] of [['width', 2], ['height', 3]]) if (/em|auto/.test(n.attrs[a] || '')) n.attrs[a] = Math.round(box[i]);
    // An inline svg without a width fills its container, an image does not.
    if (!n.attrs.width && !list(n, 'width').length) (n.entries[''] ||= {}).width = [{ cond: '', state: '', anc: 0, value: '100%' }];
    n.outTag = 'img'; n.svg = false; n.leaf = true; n.children = []; delete n.entries['']?.fill;
  }

  // ---------- unwrap elements that change nothing ----------
  const INLINE = /^(inline|contents)/;
  const bare = n => !Object.keys(n.entries).some(pe => Object.keys(n.entries[pe]).length) && !n.idUsed
    && !Object.keys(n.attrs).some(a => /^(role|aria-|lang|dir|title|hidden|align|tabindex)/.test(a));
  const flatEmpty = n => Object.values(data.computed).every(c => !c[n.id] || c[n.id].b[3] === 0);
  const always = (n, test) => { const d = shown(n); return d.length > 0 && d.every(test); };
  // Declarations that only repeat what a div already does are not a reason to keep it.
  const baseOnly = n => Object.entries(n.entries).every(([pe, props]) => Object.entries(props).every(([p, l]) =>
    l.length === 1 && !l[0].cond && !l[0].state && data.base['*' + pe]?.[p] === l[0].value && !/^(display|position|width|height|font|color|text)/.test(p)
    && /^(0px|0|initial|none|border-box|content-box|solid|currentcolor|rgb\(.*\)|#.*)$/i.test(l[0].value)));
  const referenced = new Set(Object.values(nodes).flatMap(n => Object.values(n.entries).flatMap(pe => Object.values(pe).flatMap(l => l.map(x => x.anc)))));
  (function unwrap(n) {
    for (let i = 0; i < n.children.length; i++) {
      const c = n.children[i]; if (typeof c === 'string') continue;
      const k = get(c);
      const ok = !k.svg && !k.leaf && (k.outTag === 'div' || k.outTag === 'span') && (bare(k) || (baseOnly(k) && !k.idUsed && !k.attrs.role)) && !referenced.has(k.id) && (
        (k.outTag === 'span' && always(k, d => d === 'inline') && always(n, d => !/flex|grid/.test(d)))
        || (always(k, d => d === 'block') && always(n, d => d === 'block' || d === 'list-item' || d === 'flow-root') && (kids(k).length > 0 || flatEmpty(k))
          && k.children.every(x => (typeof x === 'string' ? !x.trim() : always(get(x), d => !INLINE.test(d))
            && !/%/.test(plain(get(x), 'height') || '') && !list(get(x), 'float').length && plain(get(x), 'position') !== 'absolute'))));
      if (!ok) continue;
      kids(k).forEach(g => { g.parent = n.id; });
      n.children.splice(i, 1, ...k.children); i--;
    }
    kids(n).forEach(unwrap);
  })(body);

  // ---------- semantic sections ----------
  const box = n => data.computed[1440][n.id]?.b || [0, 0, 0, 0];
  const h1Safe = n => [...walk(n)].every(k => k.outTag !== 'h1' || (list(k, 'font-size').length && list(k, 'margin-top').length));
  const retag = (n, tag) => { if (n.outTag === 'div' && !data.base[tag] && (tag === 'header' || tag === 'footer' || h1Safe(n))) n.outTag = tag; };
  const big = n => box(n)[2] >= 1000 && box(n)[3] >= 40 && !n.svg && /^(div|section|header|footer|main|nav|article|aside|form|center)$/.test(n.outTag);
  const links = n => [...walk(n)].filter(k => k.outTag === 'a').length;
  const sections = [];
  (function split(n, depth) {
    const ks = kids(n).filter(big);
    for (const k of ks) {
      const inner = kids(k).filter(big);
      const landmark = /^(header|footer|nav|section|article)$/.test(k.outTag);
      if (!landmark && depth < 8 && (inner.length > 1 || (inner.length === 1 && box(inner[0])[3] > 1500))) split(k, depth + 1);
      else sections.push(k);
    }
  })(body, 0);
  sections.forEach((n, i) => {
    const [, y, , h] = box(n), has = t => [...walk(body)].some(k => k.outTag === t);
    if (n.outTag === 'div') {
      if (i < 2 && y < 200 && h < 220 && links(n) >= 3 && !has('header')) retag(n, 'header');
      else if (i === sections.length - 1 && i > 1 && links(n) >= 3 && !has('footer')) retag(n, 'footer');
      else if (h > 120) retag(n, 'section');
    }
    n.isSection = true;
  });

  // ---------- tags the HTML parser would break apart ----------
  // A page's scripts can put blocks inside a <p> (text split into lines as divs). Written out as HTML, the parser closes
  // the <p> at the first block, so its class and every line after it fall outside. Such a <p> is written as a div.
  const P_CLOSERS = /^(address|article|aside|blockquote|center|details|dialog|dir|div|dl|fieldset|figcaption|figure|footer|form|h[1-6]|header|hgroup|hr|li|dd|dt|main|menu|nav|ol|p|pre|search|section|summary|table|ul|xmp|listing|plaintext)$/;
  const SCOPE = /^(button|table|caption|td|th|object|template|marquee|applet)$/;
  const breaksP = n => kids(n).some(k => !k.svg && (P_CLOSERS.test(k.outTag) || (!SCOPE.test(k.outTag) && breaksP(k))));
  for (const n of walk(body)) if (n.outTag === 'p' && !n.svg && breaksP(n)) {
    n.outTag = 'div';
    // A div has no default margins, so keep the 1em a <p> gets from the browser unless the author set them.
    for (const p of ['margin-top', 'margin-bottom']) if (!list(n, p).length && Object.values(data.computed).some(c => c[n.id] && c[n.id].s[p] !== '0px'))
      (n.entries[''] ||= {})[p] = [{ cond: '', state: '', anc: 0, value: '1em' }];
  }

  // ---------- assets inside CSS values ----------
  log('Saving images and fonts');
  for (const n of [root, ...walk(body)]) for (const props of Object.values(n.entries)) for (const l of Object.values(props)) for (const x of l)
    if (x.value.includes('url(')) x.value = await localiseCss(x.value, 'images');
  for (const props of Object.values(data.base)) for (const p in props) if (props[p].includes('url(')) props[p] = await localiseCss(props[p], 'images');

  const fonts = [];
  for (const decls of data.fontFaces) {
    const src = decls.find(d => d.prop === 'src'); if (!src) continue;
    const urls = [...src.value.matchAll(/url\("([^"]+)"\)(?:\s+format\(([^)]*)\))?/g)];
    const hit = urls.find(u => data.wasLoaded(u[1])) || (/^data:/.test(urls[0]?.[1] || '') ? urls[0] : null);
    if (!hit) continue; // a font file the page never needed
    const local = await localise(hit[1], 'fonts');
    fonts.push(decls.map(d => [d.prop, d === src ? `url("${local}")${hit[2] ? ` format(${hit[2]})` : ''}` : d.value]));
  }
  for (const frames of Object.values(data.keyframes)) for (const f of frames) for (const d of f.decls) if (d.value.includes('url(')) d.value = await localiseCss(d.value, 'images');
  const icon = data.icon ? await localise(data.icon) : '';

  function* walk(n) { yield n; for (const k of kids(n)) yield* walk(k); }
  return { nodes, root: root.id, body: body.id, base: data.base, fonts, keyframes: data.keyframes, tokens: data.tokens, assets, icon, computed: data.computed, behaviours: data.behaviours || [], cuts: data.cuts, reducedMotion: data.reducedMotion,
    title: data.title, description: data.description, url: data.url, quirks: data.quirks, lang: root.attrs.lang || 'en' };
}
