// Runs INSIDE the captured page. Must stay self-contained (it is serialised by Playwright).
// For every element it works out which author declarations win the cascade, per media query
// and per hover/focus state, so the rebuilt CSS keeps the original layout intent.
export function collectPage() {
  const STATES = /^:(hover|focus|focus-visible|focus-within|active)$/;
  // Scrollbar parts too: a styled or hidden scrollbar (".rail::-webkit-scrollbar { display: none }") is part of the look.
  const PSEUDOS = new Set(['::before', '::after', '::placeholder', '::marker', '::-webkit-details-marker', '::-webkit-scrollbar',
    '::-webkit-scrollbar-track', '::-webkit-scrollbar-thumb', '::-webkit-scrollbar-button', '::-webkit-scrollbar-corner', '::-webkit-scrollbar-track-piece']);
  const SKIP_TAGS = new Set(['script', 'style', 'link', 'meta', 'noscript', 'template', 'base', 'title', 'head', 'param']);
  const LIVE_MEDIA = /width|height|orientation|aspect-ratio|prefers-color-scheme|prefers-reduced-motion/;

  // ---------- small parsers ----------
  // Split text on a separator, ignoring anything inside brackets or quotes.
  function split(text, sep) {
    const out = []; let depth = 0, quote = '', cur = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '\\') { cur += c + (text[++i] ?? ''); continue; }
      if (quote) { if (c === quote) quote = ''; cur += c; continue; }
      if (c === '"' || c === "'") { quote = c; cur += c; continue; }
      if (c === '(' || c === '[' || c === '{') depth++;
      if (c === ')' || c === ']' || c === '}') depth--;
      if (c === sep && depth === 0) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur);
    return out.map(s => s.trim()).filter(Boolean);
  }

  function parseDecls(text, base) {
    return split(text, ';').map(d => {
      const i = d.indexOf(':'); if (i < 0) return null;
      const prop = d.slice(0, i).trim();
      let value = d.slice(i + 1).trim(), important = false;
      if (/!\s*important$/i.test(value)) { important = true; value = value.replace(/\s*!\s*important$/i, ''); }
      value = value.replace(/url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)"']*))\s*\)/g, (m, a, b, c) => {
        const u = (a ?? b ?? c ?? '').trim();
        if (!u || /^(data:|#|about:|blob:)/.test(u)) return m;
        try { return `url("${new URL(u, base).href}")`; } catch { return m; }
      });
      return { prop, value, important };
    }).filter(Boolean);
  }

  // Tokenise one complex selector into compounds and combinators.
  function parseSelector(sel) {
    const parts = [{ comb: '', simple: [] }]; let i = 0;
    const ident = () => {
      let s = '';
      while (i < sel.length) {
        if (sel[i] === '\\') { s += sel[i] + (sel[i + 1] ?? ''); i += 2; }
        else if (/[\w-]|[^\x00-\x7f]/.test(sel[i])) s += sel[i++];
        else break;
      }
      return s;
    };
    const block = (open, close) => {
      let depth = 0, s = '', q = '';
      while (i < sel.length) {
        const c = sel[i];
        if (c === '\\') { s += c + (sel[i + 1] ?? ''); i += 2; continue; }
        s += c; i++;
        if (q) { if (c === q) q = ''; continue; }
        if (c === '"' || c === "'") q = c;
        else if (c === open) depth++;
        else if (c === close && --depth === 0) break;
      }
      return s;
    };
    while (i < sel.length) {
      const c = sel[i], cur = parts[parts.length - 1];
      if (/[\s>+~]/.test(c)) {
        let comb = '';
        while (i < sel.length && /[\s>+~]/.test(sel[i])) { if (sel[i].trim()) comb = sel[i]; i++; }
        if (i < sel.length) parts.push({ comb: comb || ' ', simple: [] });
      } else if (c === '.' || c === '#') { i++; cur.simple.push(c + ident()); }
      else if (c === '[') cur.simple.push(block('[', ']'));
      else if (c === ':') {
        let s = ':'; i++; if (sel[i] === ':') { s = '::'; i++; }
        s += ident(); if (sel[i] === '(') s += block('(', ')');
        cur.simple.push(s);
      } else if (c === '*') { i++; cur.simple.push('*'); }
      else { const t = ident(); if (!t) { i++; continue; } cur.simple.push(t); }
    }
    return parts;
  }

  function specificity(parts) {
    const s = [0, 0, 0];
    for (const p of parts) for (const t of p.simple) {
      if (t[0] === '#') s[0]++;
      else if (t[0] === '.' || t[0] === '[') s[1]++;
      else if (t.startsWith('::') || /^:(before|after|first-line|first-letter)$/.test(t)) s[2]++;
      else if (t[0] === ':') {
        const fn = t.match(/^:(is|not|has|where|matches|-webkit-any)\((.*)\)$/s);
        if (!fn) s[1]++;
        else if (fn[1] !== 'where') {
          const best = split(fn[2], ',').map(x => specificity(parseSelector(x)))
            .sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0] || [0, 0, 0];
          best.forEach((v, k) => { s[k] += v; });
        }
      } else if (t !== '*') s[2]++;
    }
    return s;
  }

  const join = parts => parts.map((p, i) =>
    (i ? (p.comb === ' ' ? ' ' : ` ${p.comb} `) : '') + (p.simple.join('') || '*')).join('');

  // ---------- read every stylesheet into a flat rule list ----------
  const rules = [], fontFaces = [], keyframes = {}, registered = {}, lengths = new Set();
  const layerRoot = { names: [], kids: {} };
  let unnamed = 0; // layers without a name
  function layerPath(parent, name) {
    let path = parent;
    for (const n of (name ? name.split('.') : [`anon-${unnamed += 1}`])) {
      let node = layerRoot;
      for (const k of path) node = node.kids[k];
      if (!node.kids[n]) { node.kids[n] = { names: [], kids: {} }; node.names.push(n); }
      path = [...path, n];
    }
    return path;
  }
  function layerKey(path) {
    const key = []; let node = layerRoot;
    for (const n of path) { key.push(node.names.indexOf(n)); node = node.kids[n]; }
    return [...key, 1e9];
  }
  function mediaCondition(text) {
    const t = text.trim();
    if (!t || t === 'all' || t === 'screen') return true;
    if (!LIVE_MEDIA.test(t)) return matchMedia(t).matches;
    if (/^(only\s+)?print/.test(t) && !t.includes(',')) return false;
    return '@media ' + t.replace(/\b(only\s+)?(screen|all)\s+and\s+/g, '');
  }
  function walk(list, ctx) {
    for (const r of list) {
      const kind = r.constructor.name;
      try {
        if (kind === 'CSSStyleRule') {
          let sels = split(r.selectorText, ',');
          if (ctx.parentSel) sels = sels.map(s => /&/.test(s) ? s.replace(/&/g, `:is(${ctx.parentSel})`) : `:is(${ctx.parentSel}) ${s}`);
          if (r.style.length) rules.push({ ...ctx, sels, decls: parseDecls(r.style.cssText, ctx.base) });
          if (r.cssRules?.length) walk(r.cssRules, { ...ctx, parentSel: sels.join(', ') });
        } else if (kind === 'CSSNestedDeclarations') {
          rules.push({ ...ctx, sels: split(ctx.parentSel, ','), decls: parseDecls(r.style.cssText, ctx.base) });
        } else if (kind === 'CSSMediaRule') {
          const c = mediaCondition(r.media.mediaText);
          if (c) walk(r.cssRules, c === true ? ctx : { ...ctx, cond: [...ctx.cond, c] });
        } else if (kind === 'CSSContainerRule') {
          walk(r.cssRules, { ...ctx, cond: [...ctx.cond, '@container ' + r.conditionText] });
        } else if (kind === 'CSSSupportsRule') {
          if (CSS.supports(r.conditionText)) walk(r.cssRules, ctx);
        } else if (kind === 'CSSLayerBlockRule') {
          walk(r.cssRules, { ...ctx, layer: layerPath(ctx.layer, r.name) });
        } else if (kind === 'CSSLayerStatementRule') {
          for (const n of r.nameList) layerPath(ctx.layer, n);
        } else if (kind === 'CSSImportRule') {
          const c = mediaCondition(r.media.mediaText);
          if (c) sheet(r.styleSheet, { ...ctx, cond: c === true ? ctx.cond : [...ctx.cond, c],
            layer: r.layerName != null ? layerPath(ctx.layer, r.layerName) : ctx.layer }, r.href);
        } else if (kind === 'CSSFontFaceRule') {
          fontFaces.push(parseDecls(r.style.cssText, ctx.base));
        } else if (kind === 'CSSKeyframesRule') {
          keyframes[r.name] = [...r.cssRules].map(k => ({ key: k.keyText, decls: parseDecls(k.style.cssText, ctx.base) }));
        } else if (kind === 'CSSPropertyRule') {
          registered[r.name] = r.initialValue ?? '';
          if (/<length/.test(r.syntax)) lengths.add(r.name);
        }
      } catch { /* one unreadable rule should not stop the capture */ }
    }
  }
  function sheet(s, ctx, href) {
    if (!s || s.disabled) return;
    const base = s.href || href || document.baseURI;
    let list;
    try { list = s.cssRules; } catch {
      const text = window.__recodeCss?.[s.href];
      if (!text) return;
      const copy = new CSSStyleSheet(); copy.replaceSync(text); list = copy.cssRules;
    }
    walk(list, { ...ctx, base });
  }
  function readRoot(root) {
    for (const s of [...root.styleSheets, ...(root.adoptedStyleSheets || [])]) {
      const c = mediaCondition(s.media?.mediaText || '');
      if (c) sheet(s, { root, cond: c === true ? [] : [c], layer: [], parentSel: '' });
    }
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) readRoot(el.shadowRoot);
  }
  readRoot(document);

  // ---------- match rules to elements ----------
  const matches = new Map(), reducedMotion = {};
  const add = (el, m) => { let a = matches.get(el); if (!a) matches.set(el, a = []); a.push(m); };
  rules.forEach((rule, order) => {
    const lk = layerKey(rule.layer), cond = rule.cond.join(' && ');
    // ".link:is(:hover, :focus)" is one rule per state, so each state is found like a plain ":hover".
    const states = s => {
      const m = s.match(/:(?:is|matches|where)\(\s*(:[\w-]+(?:\s*,\s*:[\w-]+)*)\s*\)/);
      if (!m) return [s];
      const list = m[1].split(/\s*,\s*/);
      return list.every(t => STATES.test(t)) ? list.flatMap(t => states(s.replace(m[0], t))) : [s];
    };
    for (let sel of rule.sels.flatMap(states)) {
      // Tailwind 4 group-hover: ".x:is(:where(.group):hover *)" -> ":where(.group):hover .x"
      sel = sel.replace(/^(.*?):is\(:where\((.+?)\)(:[a-z-]+) \*\)(.*)$/s, ':where($2)$3 $1$4');
      const parts = parseSelector(sel), spec = specificity(parts), last = parts[parts.length - 1];
      let pe = '';
      last.simple = last.simple.filter(t => {
        const n = /^:(before|after)$/.test(t) ? ':' + t : t;
        if (n.startsWith('::')) { pe = n; return false; }
        return true;
      });
      if (pe && !PSEUDOS.has(pe)) continue;
      // "Turn every animation off" rules stay one global rule instead of being copied to each class.
      if (/reduced-motion:\s*reduce/.test(cond) && rule.cond.length === 1 && /^\*?$/.test(last.simple.join('')) && rule.decls.every(d => /^(animation|transition|scroll)/.test(d.prop))) {
        for (const d of rule.decls) reducedMotion[d.prop] = d.value;
        continue;
      }
      const simple = !parts[1] && !cond && rule.root === document && last.simple.length <= 1
        && /^(\*|[a-z][a-z0-9]*)?$/.test(last.simple[0] || '') ? (last.simple[0] || '*') + pe : '';
      let state = '', at = -1, bad = false;
      parts.forEach((p, i) => {
        const st = p.simple.filter(t => STATES.test(t));
        if (st.length) { if (at >= 0) bad = true; at = i; state = st.join(''); p.simple = p.simple.filter(t => !STATES.test(t)); }
      });
      if (bad) continue;
      const onAncestor = at >= 0 && at < parts.length - 1;
      if (onAncestor && parts.slice(at + 1).some(p => p.comb === '+' || p.comb === '~')) continue;
      const query = join(parts), prefix = onAncestor ? join(parts.slice(0, at + 1)) : '';
      // A rule for the host of a web component (":host", ":host(.big)") applies only when the host matches it.
      // ":host(.flip) .inner" is about the parts inside, which the shadow root can find itself.
      const host = /^:host(\((?:[^()]|\([^()]*\))*\))?$/.test(query.trim());
      let found;
      try {
        if (!host) found = rule.root.querySelectorAll(query);
        else {
          found = [];
          const h = rule.root.host;
          if (h) {
            const stand = rule.root.firstElementChild ? null : rule.root.appendChild(document.createElement('i'));
            if (rule.root.querySelector(query + ' > *')) found = [h];
            stand?.remove();
          }
        }
      } catch { continue; }
      for (const el of found) {
        let anc = null;
        if (onAncestor) { anc = el.parentElement?.closest(prefix); if (!anc) continue; }
        add(el, { layer: host ? [-1] : lk, spec, order, cond, state, anc, pe, decls: rule.decls, simple });
      }
    }
  });

  const cmpArr = (a, b) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 1e9) - (b[i] ?? 1e9); if (d) return d; }
    return 0;
  };
  // Flat, cascade-ordered declarations for one element (lowest priority first).
  const flatCache = new Map();
  function flat(el) {
    if (flatCache.has(el)) return flatCache.get(el);
    const all = [];
    // A rule like "background: var(--x); background-clip: text" is reported with empty parts: the shorthand
    // cannot be written back once one part is set apart. What the element really uses stands in for them.
    const used = pe => { try { return getComputedStyle(el, pe || null); } catch { return null; } };
    for (const m of matches.get(el) || []) m.decls.forEach((d, i) => all.push({ ...m, ...d, i,
      ...(!d.value && !d.prop.startsWith('--') && !m.state && !m.cond && !m.anc && { value: used(m.pe)?.getPropertyValue(d.prop) || '' }) }));
    // A shorthand with var() that a script has touched is reported as empty. The computed value is what is really used.
    if (el.getAttribute('style')) parseDecls(el.style.cssText, document.baseURI).map(d => (d.value || d.prop.startsWith('--') ? d : { ...d, value: getComputedStyle(el).getPropertyValue(d.prop) })).forEach((d, i) =>
      all.push({ ...d, i, layer: [2e9], spec: [1e6, 0, 0], order: 1e9, cond: '', state: '', anc: null, pe: '', simple: '' }));
    all.sort((a, b) => (a.important - b.important)
      || (a.important ? -cmpArr(a.layer, b.layer) : cmpArr(a.layer, b.layer))
      || cmpArr(a.spec, b.spec) || a.order - b.order || a.i - b.i);
    flatCache.set(el, all);
    return all;
  }

  // ---------- resolve var() ----------
  const parentOf = el => el.assignedSlot || el.parentElement || el.getRootNode().host || null;
  const varCache = new Map();
  function ownVars(el, pe) {
    let m = varCache.get(el); if (!m) varCache.set(el, m = {});
    if (!m[pe]) {
      m[pe] = new Map();
      for (const d of flat(el)) if (d.prop.startsWith('--') && d.pe === pe) {
        if (!m[pe].has(d.prop)) m[pe].set(d.prop, []);
        m[pe].get(d.prop).push(d);
      }
    }
    return m[pe];
  }
  // Conditions are joined with " && ". A variable set under one media query applies inside a rule under another
  // only where both hold, so "(max-width: 1080px)" with "--d" from "(max-width: 820px)" is its own case.
  const condParts = c => (c ? c.split(' && ') : []);
  const condWithin = (inner, outer) => !inner || inner === outer || condParts(inner).every(x => condParts(outer).includes(x));
  const condBoth = (a, b) => [...new Set([...condParts(a), ...condParts(b)])].join(' && ');
  // Two width ranges that never meet ("min-width: 1024px" with "max-width: 640px") give no case at all.
  const condPossible = c => {
    let lo = 0, hi = Infinity;
    for (const x of condParts(c)) if (x.startsWith('@media') && !/,|\bnot\b/.test(x))
      for (const m of x.matchAll(/\((min|max)-width:\s*([\d.]+)px\)/g)) if (m[1] === 'min') lo = Math.max(lo, +m[2]); else hi = Math.min(hi, +m[2]);
    return lo <= hi;
  };
  // Best value for a variable in a context. Records other contexts that would change it.
  function lookup(name, el, pe, ctx, seen) {
    for (let e = el, p = pe; e; p ? (p = '') : (e = parentOf(e))) {
      const defs = ownVars(e, p).get(name); if (!defs) continue;
      let hit = null;
      for (const d of defs) {
        if (d.state && e !== el) continue;
        if (condWithin(d.cond, ctx.cond) && (!d.state || d.state === ctx.state)) hit = { value: d.value, el: e, pe: p };
        else seen.push({ cond: d.cond, state: d.state, anc: d.anc });
      }
      if (hit) return hit.value === 'initial' ? null : hit;
    }
    return null;
  }
  // Variables a script keeps changing as the mouse moves stay as var(), with the value they had as the fallback.
  // They are marked here and written back as var() once the value has been split into single properties.
  const live = window.__recodeLive || new Set();
  function resolve(value, el, pe, ctx, seen, depth = 0) {
    const at = value.indexOf('var('); if (at < 0) return value;
    if (depth > 40) return null;
    let i = at + 4, d = 1;
    while (i < value.length && d) { if (value[i] === '(') d++; if (value[i] === ')') d--; i++; }
    const inner = value.slice(at + 4, i - 1), comma = inner.indexOf(',');
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
    const hit = lookup(name, el, pe, ctx, seen);
    let sub = hit ? resolve(hit.value, hit.el, hit.pe, ctx, seen, depth + 1) : null;
    if (sub == null && comma >= 0) sub = resolve(inner.slice(comma + 1).trim(), el, pe, ctx, seen, depth + 1);
    if (sub == null && registered[name]) sub = registered[name];
    if (live.has(name)) {
      // Before the mouse comes, the value is the one the var() itself gives.
      const own = comma >= 0 ? resolve(inner.slice(comma + 1).trim(), el, pe, ctx, seen, depth + 1) : null;
      return resolve(value.slice(0, at) + `\uE000${name}\uE001${own ?? sub ?? ''}\uE002` + value.slice(i), el, pe, ctx, seen, depth + 1);
    }
    if (sub == null) return null;
    if (lengths.has(name) && sub.trim() === '0') sub = '0px'; // a bare 0 is not valid inside calc()
    // Minified CSS writes "var(--x)var(--y)"; the browser keeps the two values apart, and so must the copy
    // ("0px calc(-50%)", not "0pxcalc(-50%)").
    const before = value.slice(0, at), after = value.slice(i);
    const gap = sub && /[^\s(,]$/.test(before) ? ' ' : '', gap2 = sub && /^[^\s),]/.test(after) ? ' ' : '';
    return resolve(before + gap + (sub || ' ') + gap2 + after, el, pe, ctx, seen, depth + 1);
  }

  // ---------- expand shorthands so single properties can be compared ----------
  const tmp = document.createElement('div');
  const ltr = getComputedStyle(document.documentElement).direction === 'ltr';
  const SIDE = { 'inline-start': 'left', 'inline-end': 'right', 'block-start': 'top', 'block-end': 'bottom' };
  function physical(p) {
    if (!ltr) return p;
    if (/^(min-|max-)?inline-size$/.test(p)) return p.replace('inline-size', 'width');
    if (/^(min-|max-)?block-size$/.test(p)) return p.replace('block-size', 'height');
    const m = p.match(/^(margin|padding|inset|border|scroll-margin|scroll-padding)-(inline|block)-(start|end)(-.+)?$/);
    if (!m) return p;
    const side = SIDE[`${m[2]}-${m[3]}`];
    return m[1] === 'inset' ? side : `${m[1]}-${side}${m[4] || ''}`;
  }
  const LIVE = /\uE000(--[\w-]+)\uE001([^\uE002]*)\uE002/g;
  function expandLive(prop, value) {
    if (!value.includes('\uE000')) return expand(prop, value);
    const r = expand(prop, value.replace(LIVE, (m, n, f) => f ? `var(${n}, ${f})` : `var(${n})`));
    if (r.length && r.every(([, v]) => v)) return r;
    // A shorthand with var() cannot be split as it is. Each var() is split with a stand-in length and put back after.
    const stand = [];
    const marked = value.replace(LIVE, (m, n, f) => { stand.push(f ? `var(${n}, ${f})` : `var(${n})`); return `${91000 + stand.length}px`; });
    const parts = expand(prop, marked);
    if (parts.length && parts.every(([, v]) => v) && stand.every((s, k) => parts.some(([, v]) => v.includes(`${91001 + k}px`))))
      return parts.map(([p, v]) => [p, stand.reduce((t, s, k) => t.split(`${91001 + k}px`).join(s), v)]);
    // Otherwise it keeps the values it had.
    return expand(prop, value.replace(LIVE, (m, n, f) => f || 'unset'));
  }
  const expandCache = new Map();
  function expand(prop, value) {
    const k = prop + '|' + value; let r = expandCache.get(k); if (r) return r;
    tmp.style.cssText = ''; tmp.style.setProperty(prop, value); r = [];
    for (const n of tmp.style) r.push([physical(n), tmp.style.getPropertyValue(n).replace(/calc\((-?[\d.]+(?:[a-z]+|%)?)\)/g, '$1')]);
    expandCache.set(k, r); return r;
  }

  // Colour functions with fixed inputs become plain colours. Gradients are left alone,
  // because the colour format of their stops changes how they blend.
  const probe = document.createElement('span'); document.documentElement.append(probe); // outside body, so it is never captured
  const colorCache = new Map();
  function plainColor(text) {
    if (colorCache.has(text)) return colorCache.get(text);
    probe.style.color = ''; probe.style.color = `color(from ${text} srgb r g b / alpha)`;
    const m = probe.style.color && getComputedStyle(probe).color.match(/^color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([\d.]+))?\)$/);
    let out = text;
    if (m) {
      const rgb = m.slice(1, 4).map(Number).map(v => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(', ');
      out = m[4] === undefined ? `rgb(${rgb})` : `rgba(${rgb}, ${+(+m[4]).toFixed(3)})`;
    }
    colorCache.set(text, out); return out;
  }
  function simplify(value, el) {
    if (!/(light-dark|color-mix|oklch|oklab|lab|lch|hsla?|hwb|color)\(/.test(value)) return value;
    const closing = from => { let d = 0; for (let i = from; i < value.length; i++) { if (value[i] === '(') d++; else if (value[i] === ')' && --d === 0) return i + 1; } return value.length; };
    const scheme = getComputedStyle(el).colorScheme;
    if (scheme === 'light' || scheme === 'dark' || scheme === 'normal') for (let at; (at = value.indexOf('light-dark(')) >= 0;) {
      const end = closing(at), args = split(value.slice(at + 11, end - 1), ',');
      if (args.length !== 2) break;
      value = value.slice(0, at) + args[scheme === 'dark' ? 1 : 0] + value.slice(end);
    }
    if (/gradient\(|currentcolor|light-dark/i.test(value)) return value;
    const re = /(?<![\w-])(color-mix|oklch|oklab|lab|lch|hsla?|hwb|color)\(/g;
    for (let m; (m = re.exec(value));) {
      const end = closing(m.index), c = plainColor(value.slice(m.index, end));
      value = value.slice(0, m.index) + c + value.slice(end); re.lastIndex = m.index + c.length;
    }
    return value;
  }

  const INHERITS = /^(color|font|line-height|letter-spacing|word-|text-(align|transform|indent|shadow|wrap)|white-space|visibility|list-style|cursor|quotes|direction|overflow-wrap|tab-size|fill|stroke|border-(collapse|spacing)|caption-side|hyphens|-webkit-font-smoothing)/;
  const ids = new Map(); let next = window.__recodeNext || 1;
  const base = {};
  function entriesFor(el) {
    const out = {};
    const push = (d, ctx, value) => {
      if (value === 'revert-layer') return;
      // An undefined variable does not skip the declaration, it resets the property.
      if (value == null || !value.trim()) value = 'unset';
      for (let [p, v] of expandLive(d.prop, simplify(value, el))) {
        if (v === 'unset') v = INHERITS.test(p) ? 'inherit' : 'initial';
        const list = (out[d.pe] ||= {})[p] ||= [];
        if (!ctx.cond && !ctx.state) list.length = 0;
        else { const i = list.findIndex(x => x.cond === ctx.cond && x.state === ctx.state && x.anc === ctx.anc); if (i >= 0) list.splice(i, 1); }
        list.push({ ...ctx, value: v, ...(d.order === 1e9 && { inline: true }) });
        if (d.simple && !d.important && !ctx.cond && !ctx.state) (base[d.simple] ||= {})[p] = v;
      }
    };
    for (const d of flat(el)) {
      if (d.prop.startsWith('--')) continue;
      const ctx = { cond: d.cond, state: d.state, anc: d.anc }, seen = [];
      push(d, ctx, resolve(d.value, el, d.pe, ctx, seen));
      const done = new Set();
      for (const s of seen) {
        const c = { cond: condBoth(ctx.cond, s.cond), state: ctx.state || s.state, anc: ctx.anc || s.anc };
        const k = c.cond + '|' + c.state;
        if (done.has(k) || (c.cond === ctx.cond && c.state === ctx.state) || !condPossible(c.cond)) continue;
        done.add(k); push(d, c, resolve(d.value, el, d.pe, c, []));
      }
    }
    for (const pe of ['::before', '::after']) {
      if (!out[pe]) continue;
      const c = out[pe].content;
      if (!c || c.every(x => /^(none|normal|initial)$/.test(x.value))) delete out[pe];
    }
    return out;
  }

  // ---------- walk the rendered tree ----------
  const nodes = {}, usedIds = new Set();
  // A link to this same page, written as "/#about", "/" or with the full address, becomes "#about" or "#",
  // so it still jumps to that part (or to the top) in the rebuilt copy instead of opening the original site.
  const here = u => u.origin + u.pathname.replace(/\/+$/, '') + u.search;
  const inPage = a => { try { return typeof a.href === 'string' && a.hash.length > 1 && here(new URL(a.href)) === here(location) ? a.hash : null; } catch { return null; } };
  const samePage = a => { try { return typeof a.href === 'string' && here(new URL(a.href)) === here(location) ? (a.hash.length > 1 ? a.hash : '#') : null; } catch { return null; } };
  document.querySelectorAll('a[href]').forEach(a => { const h = inPage(a); if (h) usedIds.add(decodeURIComponent(h.slice(1))); });
  document.querySelectorAll('a[href^="#"],label[for],use,[aria-labelledby],[aria-controls],[aria-describedby]').forEach(e => {
    for (const a of ['href', 'xlink:href', 'for', 'aria-labelledby', 'aria-controls', 'aria-describedby'])
      (e.getAttribute(a) || '').split(/\s+/).forEach(v => v && usedIds.add(v.replace(/^#/, '')));
  });
  function kids(el) {
    if (el.shadowRoot) return el.shadowRoot.childNodes;
    if (el.localName === 'slot') { const a = el.assignedNodes(); if (a.length) return a; }
    return el.childNodes;
  }
  function visit(el, parent, inSvg) {
    const tag = el.localName;
    if (SKIP_TAGS.has(tag) && !inSvg) return null;
    const known = Number(el.getAttribute('data-rc-id')), id = known && !nodes[known] ? known : next++, svg = inSvg || tag === 'svg', attrs = {};
    ids.set(el, id);
    for (const a of el.attributes) attrs[a.name] = a.value;
    el.setAttribute('data-rc-id', id);
    const n = nodes[id] = { id, tag, parent, svg, attrs, children: [], classes: (el.getAttribute('class') || '').split(/\s+/).filter(Boolean), el };
    if (tag === 'img') { n.currentSrc = el.currentSrc || el.src; n.naturalWidth = el.naturalWidth; }
    if (tag === 'a' && el.href && !svg) attrs.href = el.getAttribute('href').startsWith('#') ? el.getAttribute('href') : samePage(el) || el.href;
    if (tag === 'input' && el.value && el.type !== 'password' && el.type !== 'hidden') attrs.value = el.value;
    if (['iframe', 'canvas', 'video', 'object', 'embed'].includes(tag)) {
      n.leaf = true; const r = el.getBoundingClientRect(); n.box = [Math.round(r.width), Math.round(r.height)];
      // Players from video and map sites stay real players in the copy.
      if (tag === 'iframe' && /^https:\/\/(www\.)?(youtube(-nocookie)?\.com\/embed\/|player\.vimeo\.com\/video\/|(www\.)?google\.com\/maps\/embed|open\.spotify\.com\/embed\/|w\.soundcloud\.com\/player)/.test(el.src)) n.embed = el.src;
      if (tag === 'video') n.media = { src: el.currentSrc || el.src || el.querySelector('source')?.src || '', loop: el.loop, playing: el.dataset.rcPlaying === '1' };
    }
    if (!n.leaf) for (const c of kids(el)) {
      if (c.nodeType === 3) { if (c.data) n.children.push(c.data); }
      else if (c.nodeType === 1) { const k = visit(c, id, svg && tag !== 'foreignObject'); if (k) n.children.push(k); }
    }
    return id;
  }
  visit(document.documentElement, 0, false);
  window.__recodeNext = next;
  for (const n of Object.values(nodes)) {
    const e = entriesFor(n.el);
    for (const pe in e) for (const p in e[pe]) for (const x of e[pe][p]) x.anc = x.anc ? ids.get(x.anc) || -1 : 0;
    n.entries = e; n.idUsed = !!n.attrs.id && usedIds.has(n.attrs.id); delete n.el;
  }

  // Author design tokens, used later to give colour variables their original names.
  const tokens = {};
  for (const el of [document.documentElement, document.body]) for (const [name, defs] of ownVars(el, '')) {
    const d = defs.filter(x => !x.cond && !x.state).pop(); if (!d) continue;
    const v = resolve(d.value, el, '', { cond: '', state: '', anc: null }, []); if (!v) continue;
    tmp.style.cssText = ''; tmp.style.setProperty('color', simplify(v, document.documentElement));
    if (tmp.style.color) tokens[name] = tmp.style.color;
  }
  // Keyframes that use var() take the values seen by the first part that runs them, since the copy keeps no such
  // variables (a clip-path that opens a frame, the gap a marquee moves by). Left as var(), they would be dropped.
  if (Object.values(keyframes).some(l => l.some(f => f.decls.some(d => d.value.includes('var('))))) {
    const users = new Map();
    for (const el of document.querySelectorAll('[data-rc-id]')) for (const pe of ['', '::before', '::after']) {
      const names = getComputedStyle(el, pe || null).animationName;
      if (names !== 'none') for (const name of names.split(/,\s*/)) if (keyframes[name] && !users.has(name)) users.set(name, [el, pe]);
    }
    for (const [name, [el, pe]] of users) for (const f of keyframes[name]) for (const d of f.decls) if (d.value.includes('var(')) {
      const v = resolve(d.value, el, pe, { cond: '', state: '', anc: null }, []);
      if (v && !v.includes('\uE000')) d.value = v;
    }
  }
  probe.remove();
  const read = (s, a) => document.querySelector(s)?.[a] || '';
  return {
    nodes, base, reducedMotion, fontFaces, keyframes, tokens, title: document.title, url: location.href,
    quirks: document.compatMode === 'BackCompat',
    description: read('meta[name="description" i]', 'content'), icon: read('link[rel~="icon" i]', 'href'),
  };
}

// Computed values used by the cleanup and repair steps, keyed by data-rc-id.
export function collectComputed() {
  const PROPS = ['display', 'position', 'float', 'color', 'background-color', 'background-image', 'background-size', 'background-position',
    'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-decoration-line',
    'white-space', 'opacity', 'visibility', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
    'border-top-style', 'border-bottom-style', 'border-left-style', 'border-right-style', 'border-top-color', 'border-bottom-color',
    'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-bottom', 'box-shadow', 'box-sizing',
    'list-style-type', 'object-fit', 'overflow-x', 'overflow-y', 'z-index', 'vertical-align', 'flex-direction', 'justify-content', 'align-items'];
  const out = {}, cache = new Map(), probe = document.createElement('span'); document.body.append(probe);
  // Same colour, same text: oklch(), lab() and friends are compared as rgb.
  const rgb = v => v.replace(/(?<![\w-])(oklch|oklab|lab|lch|color)\([^()]*\)/g, c => {
    if (cache.has(c)) return cache.get(c);
    probe.style.color = ''; probe.style.color = `color(from ${c} srgb r g b / alpha)`;
    const m = getComputedStyle(probe).color.match(/^color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([\d.]+))?\)$/);
    const t = m ? m.slice(1, 4).map(x => Math.round(Math.min(1, Math.max(0, +x)) * 255)).join(', ') : '';
    const res = !m ? c : m[4] === undefined ? `rgb(${t})` : `rgba(${t}, ${+(+m[4]).toFixed(3)})`;
    cache.set(c, res); return res;
  });
  const all = root => {
    for (const el of root.querySelectorAll('*')) {
      const id = el.getAttribute('data-rc-id');
      if (id) {
        const cs = getComputedStyle(el), r = el.getBoundingClientRect(), o = {};
        for (const p of PROPS) { const v = cs.getPropertyValue(p); o[p] = /color|shadow/.test(p) ? rgb(v) : v; }
        if (cs.animationName !== 'none') o.opacity = ''; // changes while the animation runs
        out[id] = { s: o, b: [r.x, r.y + scrollY, r.width, r.height].map(v => Math.round(v * 10) / 10), inline: el.getAttribute('style') || '' };
      }
      if (el.shadowRoot) all(el.shadowRoot);
    }
  };
  all(document); probe.remove();
  return out;
}
