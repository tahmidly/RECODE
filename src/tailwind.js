// Turns RECODE's style.css into Tailwind v4 for the Next.js export.
//
//   const { classes, globals } = toTailwind(css, { keep });
//   classes(['header-logo-2'])  -> 'flex items-center gap-2 md:gap-3 hover:opacity-80'
//   globals                     -> app/globals.css (fonts, keyframes, element rules, and every
//                                  rule that can't be a utility, like `.card:hover .image`)
//
// A rule becomes utilities when its selector is one class, maybe with pseudo-classes or
// ::placeholder, at top level or inside @media / @container / @supports (those turn into
// variants: md:, max-sm:, dark:, [@media_(max-width:900px)]:). Looking right comes first:
// classes() replays the cascade for the element (later rules win, a shorthand hides the
// longhands set before it) and makes sure Tailwind's own sort order lets the same
// declarations win as in the original CSS.

const BREAKPOINTS = { 640: 'sm', 768: 'md', 1024: 'lg', 1280: 'xl', 1536: '2xl' };
const CONTAINER_SIZES = { 16: '3xs', 18: '2xs', 20: 'xs', 24: 'sm', 28: 'md', 32: 'lg', 36: 'xl', 42: '2xl', 48: '3xl', 56: '4xl', 64: '5xl', 72: '6xl', 80: '7xl' };
// Tailwind v4's variant order. When two utilities tie, the one with the later variant wins.
const VARIANTS = ['placeholder', 'first', 'last', 'focus-within', 'hover', 'focus', 'focus-visible', 'active', 'disabled', 'motion-safe',
  'motion-reduce', 'max-2xl', 'max-xl', 'max-lg', 'max-md', 'max-sm', 'sm', 'md', 'lg', 'xl', '2xl', 'dark', 'print'];
const STATES = { hover: 'hover', active: 'active', focus: 'focus', 'focus-visible': 'focus-visible', 'focus-within': 'focus-within', 'first-child': 'first', 'last-child': 'last', disabled: 'disabled' };
const MEDIA_WORDS = { '(prefers-color-scheme: dark)': 'dark', '(prefers-reduced-motion: reduce)': 'motion-reduce', '(prefers-reduced-motion: no-preference)': 'motion-safe', print: 'print' };
const OPPOSITES = [['(prefers-reduced-motion: reduce)', '(prefers-reduced-motion: no-preference)'], ['(prefers-color-scheme: dark)', '(prefers-color-scheme: light)']];
// Variants that change nothing but sort after everything else, used when Tailwind's order
// would let the wrong utility win. Each one sorts after the one before it.
const BUMPS = ['@supports selector(*)', '@supports selector(:is(*))', '@supports selector(:where(*))'];
const WRAPPERS = new Set(['media', 'supports', 'container', 'layer', 'scope', 'starting-style', 'document']);
const BLOCKS = new Set([...WRAPPERS, 'keyframes', '-webkit-keyframes']);
const PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter', 'selection', 'marker', 'backdrop', 'placeholder']);

// Tailwind's property order (v4.3, without its own --tw-* variables). Same variants: the
// utility whose property comes later here wins. Properties not listed sort last.
const ORDER = new Map(`
container-type pointer-events visibility position inset inset-inline inset-block
inset-inline-start inset-inline-end inset-block-start inset-block-end top right bottom left
isolation z-index order grid-column grid-column-start grid-column-end grid-row grid-row-start
grid-row-end float clear margin margin-inline margin-block margin-inline-start
margin-inline-end margin-block-start margin-block-end margin-top margin-right margin-bottom
margin-left box-sizing display field-sizing aspect-ratio height max-height min-height width
max-width min-width flex flex-shrink flex-grow flex-basis table-layout caption-side
border-collapse border-spacing transform-origin translate scale rotate transform zoom animation
cursor touch-action resize scroll-snap-type scroll-snap-align scroll-snap-stop scroll-margin
scroll-margin-inline scroll-margin-block scroll-margin-inline-start scroll-margin-inline-end
scroll-margin-block-start scroll-margin-block-end scroll-margin-top scroll-margin-right
scroll-margin-bottom scroll-margin-left scroll-padding scroll-padding-inline
scroll-padding-block scroll-padding-inline-start scroll-padding-inline-end
scroll-padding-block-start scroll-padding-block-end scroll-padding-top scroll-padding-right
scroll-padding-bottom scroll-padding-left scrollbar-width scrollbar-color scrollbar-gutter
list-style-position list-style-type list-style-image appearance columns break-before
break-inside break-after grid-auto-columns grid-auto-flow grid-auto-rows grid-template-columns
grid-template-rows flex-direction flex-wrap place-content place-items align-content align-items
justify-content justify-items gap column-gap row-gap divide-x-width divide-y-width divide-style
divide-color place-self align-self justify-self overflow overflow-x overflow-y
overscroll-behavior overscroll-behavior-x overscroll-behavior-y scroll-behavior border-radius
border-start-radius border-end-radius border-top-radius border-right-radius
border-bottom-radius border-left-radius border-start-start-radius border-start-end-radius
border-end-end-radius border-end-start-radius border-top-left-radius border-top-right-radius
border-bottom-right-radius border-bottom-left-radius border-width border-inline-width
border-block-width border-inline-start-width border-inline-end-width border-block-start-width
border-block-end-width border-top-width border-right-width border-bottom-width
border-left-width border-style border-inline-style border-block-style border-inline-start-style
border-inline-end-style border-block-start-style border-block-end-style border-top-style
border-right-style border-bottom-style border-left-style border-color border-inline-color
border-block-color border-inline-start-color border-inline-end-color border-block-start-color
border-block-end-color border-top-color border-right-color border-bottom-color
border-left-color background-color background-image mask-image box-decoration-break
background-size background-attachment background-clip background-position background-repeat
background-origin mask-composite mask-mode mask-type mask-size mask-clip mask-position
mask-repeat mask-origin fill stroke stroke-width object-fit object-position padding
padding-inline padding-block padding-inline-start padding-inline-end padding-block-start
padding-block-end padding-top padding-right padding-bottom padding-left text-align text-indent
vertical-align font-family font-feature-settings font-size line-height font-weight
letter-spacing text-wrap overflow-wrap word-break text-overflow hyphens white-space tab-size
color text-transform font-style font-stretch font-variant-numeric text-decoration-line
text-decoration-color text-decoration-style text-decoration-thickness text-underline-offset
-webkit-font-smoothing placeholder-color caret-color accent-color color-scheme opacity
background-blend-mode mix-blend-mode box-shadow outline outline-width outline-offset
outline-color filter backdrop-filter transition-property transition-behavior transition-delay
transition-duration transition-timing-function will-change contain content forced-color-adjust
`.trim().split(/\s+/).map((p, i) => [p, i]));

// ---------- Parsing ----------

// Reads CSS into nodes: comment, rule (selector + decls), at (block of nodes), atdecl
// (@font-face and friends), stmt (@import ...;).
function parse(src) {
  const nodes = [];
  let i = 0;
  const n = src.length;
  const skipString = q => { i++; while (i < n && src[i] !== q) { if (src[i] === '\\') i++; i++; } i++; };
  const skipComment = () => { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; };
  while (i < n) {
    while (i < n && /\s/.test(src[i])) i++;
    if (i >= n) break;
    if (src.startsWith('/*', i)) { const s = i; skipComment(); nodes.push({ type: 'comment', text: src.slice(s, i) }); continue; }
    const start = i;
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === '"' || c === "'") { skipString(c); continue; }
      if (c === '/' && src[i + 1] === '*') { skipComment(); continue; }
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (depth <= 0 && (c === '{' || c === ';' || c === '}')) break;
      i++;
    }
    const head = stripComments(src.slice(start, i)).trim().replace(/\s+/g, ' ');
    const ch = src[i++];
    if (ch !== '{') { if (head) nodes.push({ type: 'stmt', text: head }); continue; }
    const bodyStart = i;
    depth = 1;
    while (i < n) {
      const c = src[i];
      if (c === '"' || c === "'") { skipString(c); continue; }
      if (c === '/' && src[i + 1] === '*') { skipComment(); continue; }
      if (c === '{') depth++;
      else if (c === '}' && --depth === 0) break;
      i++;
    }
    const body = src.slice(bodyStart, Math.min(i, n));
    i++;
    if (head[0] === '@') {
      const [, name = '', prelude = ''] = head.match(/^@([\w-]+)\s*(.*)$/) || [];
      const key = name.toLowerCase();
      if (key === 'media') {
        // Chrome reads "(a) and not (b)" and "not (a) and (b)" as "not all": those rules never
        // apply, and Next.js refuses to build them, so they are left out (other queries in a list stay).
        const live = splitTop(prelude, ',').filter(q => !neverMatches(q));
        if (!live.length) continue;
        nodes.push({ type: 'at', name: key, prelude: live.join(', '), children: parse(body) });
      } else if (BLOCKS.has(key)) nodes.push({ type: 'at', name: key, prelude, children: parse(body) });
      else nodes.push({ type: 'atdecl', name: key, prelude, decls: parseDecls(body) });
    } else if (/\{/.test(stripStrings(stripComments(body)))) nodes.push({ type: 'rule', selector: head, raw: body.trim() });
    else nodes.push({ type: 'rule', selector: head, decls: parseDecls(body) });
  }
  return nodes;
}

function stripComments(s) { return s.replace(/\/\*[\s\S]*?(\*\/|$)/g, ''); }
function stripStrings(s) { return s.replace(/"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/g, '""'); }

function parseDecls(body) {
  return splitTop(stripComments(body), ';').map(part => {
    const at = part.indexOf(':');
    if (at < 1) return null;
    let prop = part.slice(0, at).trim(), value = part.slice(at + 1).trim();
    if (!prop.startsWith('--')) prop = prop.toLowerCase();
    const important = /!\s*important\s*$/i.test(value);
    if (important) value = value.replace(/\s*!\s*important\s*$/i, '');
    return { prop, value: value.replace(/\s+/g, ' '), important };
  }).filter(Boolean);
}

// Splits on `sep` outside strings, parentheses and brackets.
function splitTop(s, sep) {
  const out = [];
  let depth = 0, quote = '', last = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === sep && depth === 0) { out.push(s.slice(last, i)); last = i + 1; }
  }
  out.push(s.slice(last));
  return out.map(x => x.trim()).filter(Boolean);
}

// ---------- Printing ----------

const printDecl = (d, pad) => `${pad}${d.prop}: ${d.value}${d.important ? ' !important' : ''};`;

function printNode(node, pad) {
  if (node.type === 'comment') return pad + node.text;
  if (node.type === 'stmt') return `${pad}${node.text};`;
  const head = node.type === 'rule' ? node.selector : `@${node.name}${node.prelude ? ' ' + node.prelude : ''}`;
  let body;
  if (node.type === 'at') body = node.children.map(c => printNode(c, pad + '  ')).join(/keyframes$/.test(node.name) ? '\n' : '\n\n');
  else if (node.raw !== undefined) body = node.raw.split('\n').map(l => pad + '  ' + l.trim()).join('\n');
  else body = node.decls.map(d => printDecl(d, pad + '  ')).join('\n');
  return body ? `${pad}${head} {\n${body}\n${pad}}` : `${pad}${head} {}`;
}

// Prints items in order, reopening their @media/@supports wrappers and repeating the
// section comment ("/* ---------- Header ---------- */") before the first item of a section.
function printGroup(list, pad) {
  const blocks = [];
  let section = null, open = null;
  const flush = () => {
    if (!open) return;
    let body = open.nodes.map(node => printNode(node, pad + '  '.repeat(open.ctx.length))).join('\n\n');
    for (let k = open.ctx.length - 1; k >= 0; k--) {
      const p = pad + '  '.repeat(k);
      body = `${p}@${open.ctx[k].name} ${open.ctx[k].prelude} {\n${body}\n${p}}`;
    }
    blocks.push(body);
    open = null;
  };
  for (const it of list) {
    if (it.section && it.section !== section) { flush(); blocks.push(pad + it.section); section = it.section; }
    const key = it.ctx.map(c => `@${c.name} ${c.prelude}`).join(' ');
    if (open && open.key !== key) flush();
    if (!open) open = { key, ctx: it.ctx, nodes: [] };
    open.nodes.push(it.node);
  }
  flush();
  return blocks.join('\n\n');
}

const rewriteUrls = s => s.replace(/url\(\s*(['"]?)\.\.\/assets\//gi, 'url($1/assets/');

// ---------- Media and selectors ----------

// True for a query the media query grammar rejects, which browsers then read as "not all":
// "not" after "and", or "not (...)" followed by more conditions.
function neverMatches(q) {
  const s = q.trim().toLowerCase();
  if (/\b(and|or) not\s*\(/.test(s)) return true;
  if (!/^not\s*\(/.test(s)) return false;
  let depth = 0, i = s.indexOf('(');
  for (; i < s.length; i++) { if (s[i] === '(') depth++; else if (s[i] === ')' && --depth === 0) break; }
  return s.slice(i + 1).trim() !== '';
}

const toPx = (num, unit) => (unit === 'px' ? +num : +num * 16);

// Reads a media query into whole-pixel width bounds plus other conditions ("atoms").
// Anything it doesn't understand becomes one opaque atom, so it only equals itself.
function parseMedia(prelude) {
  const out = { lo: -Infinity, hi: Infinity, atoms: [], words: [] };
  const raw = prelude.trim().toLowerCase().replace(/\s+/g, ' ');
  const opaque = () => ({ lo: -Infinity, hi: Infinity, atoms: [`media ${raw}`], words: null });
  if (raw.includes(',')) return opaque();
  let p = raw.replace(/^only /, '').replace(/^(screen|all)( and |$)/, '');
  let not = false;
  if (p.startsWith('not all and ')) { not = true; p = p.slice(12); } else if (p.startsWith('not (')) { not = true; p = p.slice(4); }
  const parts = p ? p.split(' and ') : [];
  if (not && parts.length !== 1) return opaque();
  for (const part of parts) {
    let m = part.match(/^\((min|max)-width: ?([\d.]+)(px|r?em)\)$/);
    let op = m && (m[1] === 'min' ? '>=' : '<=');
    if (!m) { m = part.match(/^\(width ?(>=|<=|>|<) ?([\d.]+)(px|r?em)\)$/); op = m && m[1]; }
    if (m) {
      if (not) op = { '>=': '<', '<=': '>', '>': '<=', '<': '>=' }[op];
      const px = toPx(m[2], m[3]);
      if (op === '>=') out.lo = Math.max(out.lo, Math.ceil(px - 1e-9));
      else if (op === '>') out.lo = Math.max(out.lo, Math.floor(px) + 1);
      else if (op === '<=') out.hi = Math.min(out.hi, Math.floor(px + 1e-9));
      else out.hi = Math.min(out.hi, Math.ceil(px - 1e-9) - 1);
      continue;
    }
    if (not) return opaque();
    const f = part.match(/^\(([a-z-]+): ?([a-z-]+)\)$/);
    if (f) out.atoms.push(`(${f[1]}: ${f[2]})`);
    else if (part === 'print') out.atoms.push('print');
    else return opaque();
  }
  // Tailwind's own names when they mean exactly this (for whole-pixel widths).
  const words = [];
  if (out.lo > -Infinity) words.push(BREAKPOINTS[out.lo]);
  if (out.hi < Infinity) words.push(BREAKPOINTS[out.hi + 1] && `max-${BREAKPOINTS[out.hi + 1]}`);
  for (const a of out.atoms) words.push(MEDIA_WORDS[a]);
  out.words = words.every(Boolean) ? words : null;
  return out;
}

// An arbitrary variant like [@media_(max-width:900px)] or [&:nth-child(2)].
function arbitraryVariant(text) {
  if (/[_[\]"'\\{};]/.test(text)) return null;
  return { text: `[${text.replace(/ /g, '_')}]`, rank: [1, text] };
}
const named = name => ({ text: name, rank: [0, VARIANTS.indexOf(name)] });
const tidyPrelude = s => s.trim().replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s*:\s*/g, ':').replace(/\s*(>=|<=|>|<|=)\s*/g, '$1');

// What a stack of at-rules around a rule means: variants to write, and the condition.
function contextInfo(ctx) {
  const info = { ok: true, variants: [], lo: -Infinity, hi: Infinity, atoms: new Set() };
  for (const c of ctx) {
    if (c.name === 'media') {
      const m = parseMedia(c.prelude);
      info.lo = Math.max(info.lo, m.lo);
      info.hi = Math.min(info.hi, m.hi);
      m.atoms.forEach(a => info.atoms.add(a));
      if (m.words) { info.variants.push(...m.words.map(named)); continue; }
    } else if (c.name === 'container' || c.name === 'supports') {
      info.atoms.add(`${c.name} ${tidyPrelude(c.prelude)}`);
    } else { info.ok = false; continue; }
    const v = arbitraryVariant(`@${c.name} ${tidyPrelude(c.prelude)}`);
    if (v) info.variants.push(v); else info.ok = false;
  }
  return info;
}

// `.name`, `.name:hover`, `.name:focus::placeholder`... -> { cls, states, placeholder, variants }
// (variants is null when a pseudo-class can't be written as a variant). Anything else -> null.
function parseSimple(sel) {
  const m = sel.match(/^\.(-?[_a-zA-Z][\w-]*)((?::[\w-]+(?:\([^()]*\))?)*)(::placeholder)?$/);
  if (!m) return null;
  const states = [], variants = [];
  let ok = true;
  for (const [state, name, args] of m[2].matchAll(/:([\w-]+)(\([^()]*\))?/g)) {
    if (PSEUDO_ELEMENTS.has(name)) return null;
    states.push(state);
    if (STATES[name] && !args) { variants.push(named(STATES[name])); continue; }
    const fine = /^(nth-[\w-]+|not|lang|dir)$/.test(name) ? /^\((?:[\w\s+-]+|:[\w-]+)\)$/.test(args || '') : !args && !/^(is|where|has|host|global|local)$/.test(name);
    const v = fine && arbitraryVariant('&' + state.replace(/\s+/g, ' '));
    if (v) variants.push(v); else ok = false;
  }
  if (m[3]) variants.push(named('placeholder'));
  return { cls: m[1], states, placeholder: !!m[3], variants: ok ? variants : null };
}

// Selectors below one class (elements, *, ::placeholder on elements) go in @layer base.
function isBase(sel) {
  if (sel === ':root') return true;
  const s = sel.replace(/::?[\w-]+(\([^()]*\))?/g, p => (/^::|^:(before|after|first-line|first-letter)$/.test(p) ? '' : p));
  return !/[.#[:]/.test(s);
}
const classesIn = sel => [...stripStrings(sel).matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map(m => m[1]);

// ---------- Values ----------

// Writes a CSS value for use inside [...] in a class: spaces -> _, a literal _ -> \_,
// strings in single quotes. Returns null when it can't be written safely.
function encode(value) {
  const s = rewriteUrls(value.trim().replace(/\s+/g, ' '));
  if (!s || /[`{}\\[\]]/.test(s)) return null;
  let out = '', depth = 0;
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (/^url\(/i.test(s.slice(i, i + 4))) {
      const end = s.indexOf(')', i);
      if (end < 0) return null;
      const url = s.slice(i + 4, end).trim().replace(/^(['"])(.*)\1$/, '$2');
      if (!url || /[\s'"()]/.test(url)) return null;
      out += `url('${url}')`;
      i = end + 1;
      continue;
    }
    if (c === '"' || c === "'") {
      const end = s.indexOf(c, i + 1);
      const str = end < 0 ? null : s.slice(i + 1, end);
      if (str === null || /['"<;]/.test(str)) return null;
      out += `'${str.replace(/_/g, '\\_').replace(/ /g, '_')}'`;
      i = end + 1;
      continue;
    }
    if (c === ' ') {
      const prev = out[out.length - 1], next = s[i + 1];
      if (!(prev === ',' || prev === '(' || next === ',' || next === ')')) out += '_';
      i++;
      continue;
    }
    if (c === ';' || c === '<') return null;
    if (c === '(') depth++;
    if (c === ')' && --depth < 0) return null;
    // Tailwind keeps _ as is inside custom property names like var(--font_main).
    out += c === '_' && !/--[\w-]*$/.test(out) ? '\\_' : c;
    i++;
  }
  return depth ? null : out;
}

const arbitraryProperty = (prop, value) => {
  const v = encode(value);
  return v && /^-{0,2}[a-zA-Z][\w-]*$/.test(prop) ? `[${prop}:${v}]` : null;
};
const hasVar = v => /var\(/i.test(v);
const isColor = v => /^#[0-9a-f]{3,8}$/i.test(v) || /^(rgba?|hsla?)\([^()]*\)$/i.test(v);
const num = n => String(+n.toFixed(4));

const KEYWORDS = {
  display: { block: 'block', 'inline-block': 'inline-block', inline: 'inline', flex: 'flex', 'inline-flex': 'inline-flex', grid: 'grid', 'inline-grid': 'inline-grid', contents: 'contents', table: 'table', 'table-row': 'table-row', 'table-cell': 'table-cell', 'flow-root': 'flow-root', 'list-item': 'list-item', none: 'hidden' },
  position: { static: 'static', fixed: 'fixed', absolute: 'absolute', relative: 'relative', sticky: 'sticky' },
  'flex-direction': { row: 'flex-row', 'row-reverse': 'flex-row-reverse', column: 'flex-col', 'column-reverse': 'flex-col-reverse' },
  'flex-wrap': { wrap: 'flex-wrap', nowrap: 'flex-nowrap', 'wrap-reverse': 'flex-wrap-reverse' },
  'align-items': { 'flex-start': 'items-start', 'flex-end': 'items-end', center: 'items-center', baseline: 'items-baseline', stretch: 'items-stretch' },
  'justify-content': { 'flex-start': 'justify-start', 'flex-end': 'justify-end', center: 'justify-center', 'space-between': 'justify-between', 'space-around': 'justify-around', 'space-evenly': 'justify-evenly', stretch: 'justify-stretch', normal: 'justify-normal' },
  'align-content': { center: 'content-center', 'flex-start': 'content-start', 'flex-end': 'content-end', 'space-between': 'content-between', 'space-around': 'content-around', 'space-evenly': 'content-evenly', stretch: 'content-stretch' },
  'align-self': { auto: 'self-auto', 'flex-start': 'self-start', 'flex-end': 'self-end', center: 'self-center', stretch: 'self-stretch', baseline: 'self-baseline' },
  'text-align': { left: 'text-left', center: 'text-center', right: 'text-right', justify: 'text-justify', start: 'text-start', end: 'text-end' },
  'object-fit': { contain: 'object-contain', cover: 'object-cover', fill: 'object-fill', none: 'object-none', 'scale-down': 'object-scale-down' },
  'pointer-events': { none: 'pointer-events-none', auto: 'pointer-events-auto' },
  'white-space': { normal: 'whitespace-normal', nowrap: 'whitespace-nowrap', pre: 'whitespace-pre', 'pre-line': 'whitespace-pre-line', 'pre-wrap': 'whitespace-pre-wrap', 'break-spaces': 'whitespace-break-spaces' },
  'text-decoration-line': { underline: 'underline', 'line-through': 'line-through', overline: 'overline', none: 'no-underline' },
  'font-style': { italic: 'italic', normal: 'not-italic' },
  'text-transform': { uppercase: 'uppercase', lowercase: 'lowercase', capitalize: 'capitalize', none: 'normal-case' },
  'box-sizing': { 'border-box': 'box-border', 'content-box': 'box-content' },
  visibility: { visible: 'visible', hidden: 'invisible', collapse: 'collapse' },
  'vertical-align': { baseline: 'align-baseline', top: 'align-top', middle: 'align-middle', bottom: 'align-bottom', 'text-top': 'align-text-top', 'text-bottom': 'align-text-bottom', sub: 'align-sub', super: 'align-super' },
  'text-overflow': { ellipsis: 'text-ellipsis', clip: 'text-clip' },
  'list-style-type': { none: 'list-none', disc: 'list-disc', decimal: 'list-decimal' },
  appearance: { none: 'appearance-none', auto: 'appearance-auto' },
  'user-select': { none: 'select-none', text: 'select-text', all: 'select-all', auto: 'select-auto' },
  'border-style': { solid: 'border-solid', dashed: 'border-dashed', dotted: 'border-dotted', double: 'border-double', none: 'border-none', hidden: 'border-hidden' },
  'flex-shrink': { 0: 'shrink-0', 1: 'shrink' },
  'flex-grow': { 0: 'grow-0', 1: 'grow' },
  flex: { none: 'flex-none', auto: 'flex-auto', 1: 'flex-1' },
  isolation: { isolate: 'isolate', auto: 'isolation-auto' },
  cursor: Object.fromEntries('auto default pointer wait text move help not-allowed none progress crosshair grab grabbing zoom-in zoom-out'.split(' ').map(c => [c, `cursor-${c}`])),
  'word-break': { 'break-all': 'break-all', 'keep-all': 'break-keep' },
  'aspect-ratio': { '1 / 1': 'aspect-square', '16 / 9': 'aspect-video', auto: 'aspect-auto' },
  'z-index': { auto: 'z-auto' },
  'background-repeat': { 'no-repeat': 'bg-no-repeat', repeat: 'bg-repeat' },
  'background-size': { cover: 'bg-cover', contain: 'bg-contain', auto: 'bg-auto' },
  'background-image': { none: 'bg-none' },
  'border-radius': { 0: 'rounded-none', '3.40282e+38px': 'rounded-full', 'calc(infinity * 1px)': 'rounded-full' },
  'grid-template-columns': { none: 'grid-cols-none' },
  'grid-template-rows': { none: 'grid-rows-none' },
  'grid-column': { '1 / -1': 'col-span-full' },
};
for (const p of ['overflow', 'overflow-x', 'overflow-y']) KEYWORDS[p] = Object.fromEntries(['auto', 'hidden', 'visible', 'scroll', 'clip'].map(v => [v, `${p}-${v}`]));
for (const [p, prefix] of [['color', 'text'], ['background-color', 'bg'], ['border-color', 'border']]) {
  KEYWORDS[p] = { transparent: `${prefix}-transparent`, currentcolor: `${prefix}-current`, inherit: `${prefix}-inherit` };
}

const SPACING = {
  padding: 'p', 'padding-inline': 'px', 'padding-block': 'py', 'padding-top': 'pt', 'padding-right': 'pr', 'padding-bottom': 'pb', 'padding-left': 'pl', 'padding-inline-start': 'ps', 'padding-inline-end': 'pe',
  margin: 'm', 'margin-inline': 'mx', 'margin-block': 'my', 'margin-top': 'mt', 'margin-right': 'mr', 'margin-bottom': 'mb', 'margin-left': 'ml', 'margin-inline-start': 'ms', 'margin-inline-end': 'me',
  gap: 'gap', 'column-gap': 'gap-x', 'row-gap': 'gap-y',
  inset: 'inset', 'inset-inline': 'inset-x', 'inset-block': 'inset-y', top: 'top', right: 'right', bottom: 'bottom', left: 'left', 'inset-inline-start': 'start', 'inset-inline-end': 'end',
  width: 'w', height: 'h', 'min-width': 'min-w', 'max-width': 'max-w', 'min-height': 'min-h', 'max-height': 'max-h',
};
const SIZES = new Set(['width', 'height', 'min-width', 'max-width', 'min-height', 'max-height']);
const COLORS = { color: 'text', 'background-color': 'bg', 'border-color': 'border', 'border-top-color': 'border-t', 'border-right-color': 'border-r', 'border-bottom-color': 'border-b', 'border-left-color': 'border-l', 'outline-color': 'outline', 'text-decoration-color': 'decoration', fill: 'fill', stroke: 'stroke' };
const RADII = { 'border-radius': 'rounded', 'border-top-left-radius': 'rounded-tl', 'border-top-right-radius': 'rounded-tr', 'border-bottom-right-radius': 'rounded-br', 'border-bottom-left-radius': 'rounded-bl' };
const WEIGHTS = { 100: 'thin', 200: 'extralight', 300: 'light', 400: 'normal', 500: 'medium', 600: 'semibold', 700: 'bold', 800: 'extrabold', 900: 'black', normal: 'normal', bold: 'bold' };

function spacing(prop, prefix, v, o) {
  const size = SIZES.has(prop), inset = /inset|^(top|right|bottom|left)$/.test(prop), negative = inset || prop.startsWith('margin');
  if (/^-?0(px|rem|em)?$/.test(v)) return `${prefix}-0`;
  if (v === 'auto' && (size || inset || prop.startsWith('margin')) && !prop.startsWith('max')) return `${prefix}-auto`;
  if (v === 'none' && prop.startsWith('max')) return `${prefix}-none`;
  if (size || inset) {
    const fraction = { '100%': 'full', '50%': '1/2', '25%': '1/4', '75%': '3/4' }[v];
    if (fraction) return `${prefix}-${fraction}`;
  }
  if (size) {
    const word = { 'fit-content': 'fit', 'min-content': 'min', 'max-content': 'max' }[v];
    if (word) return `${prefix}-${word}`;
    if ((v === '100vw' && prop.endsWith('width')) || (v === '100vh' && prop.endsWith('height'))) return `${prefix}-screen`;
    if (v === '100dvh' && prop.endsWith('height')) return `${prefix}-dvh`;
  }
  const m = v.match(/^(-?)(\d*\.?\d+)(px|rem)$/);
  if (m && (!m[1] || negative)) {
    if (m[2] === '1' && m[3] === 'px') return `${m[1]}${prefix}-px`;
    const rem = m[3] === 'rem' ? +m[2] : o.px ? +m[2] / 16 : NaN;
    if (prop === 'max-width' && !m[1] && o.containers && CONTAINER_SIZES[rem]) return `max-w-${CONTAINER_SIZES[rem]}`;
    const steps = rem * 4;
    if (o.scale && Number.isInteger(steps * 2) && (!size || steps <= 96)) return `${m[1]}${prefix}-${num(steps)}`;
  }
  const e = encode(v);
  return e && `${prefix}-[${e}]`;
}

/** One declaration -> one Tailwind class (no variants), or null when it can't be written. */
export function toUtility(prop, value, opt = {}) {
  const o = { px: true, scale: true, weights: true, containers: true, ...opt };
  const v = value.trim().replace(/\s+/g, ' '), low = v.toLowerCase();
  if (!v) return null;
  const keyword = KEYWORDS[prop]?.[low];
  if (keyword) return keyword;
  if (SPACING[prop] && !hasVar(v)) return spacing(prop, SPACING[prop], low, o);
  if (SPACING[prop]) { const e = encode(v); return e && `${SPACING[prop]}-[${e}]`; }
  if (prop === 'font-weight' && WEIGHTS[low] && o.weights) return `font-${WEIGHTS[low]}`;
  if (prop === 'font-weight' && /^\d{1,3}$/.test(v)) return `font-[${v}]`;
  if (prop === 'z-index' && /^-?\d+$/.test(v)) return v[0] === '-' ? `-z-${v.slice(1)}` : `z-${v}`;
  if (prop === 'order' && /^-?\d+$/.test(v)) return v[0] === '-' ? `-order-${v.slice(1)}` : `order-${v}`;
  if (prop === 'opacity') {
    const p = /%$/.test(v) ? parseFloat(v) : parseFloat(v) * 100;
    if (/^(\d*\.?\d+)%?$/.test(v) && Number.isInteger(+p.toFixed(6)) && p <= 100) return `opacity-${+p.toFixed(6)}`;
  }
  if (prop === 'font-size' && /^\d*\.?\d+(px|r?em)$/.test(low)) return `text-[${low}]`;
  if ((prop === 'line-height' || prop === 'letter-spacing') && !hasVar(v)) {
    const e = encode(v);
    return e && `${prop === 'line-height' ? 'leading' : 'tracking'}-[${e}]`;
  }
  if (COLORS[prop] && isColor(v)) return `${COLORS[prop]}-[${encode(v)}]`;
  if (RADII[prop] && /^\d*\.?\d+(px|r?em|%)$/.test(low)) return `${RADII[prop]}-[${low}]`;
  if (prop === 'background-image' && !hasVar(v) && /^(url|(repeating-)?(linear|radial|conic)-gradient)\(/i.test(v)) {
    const e = encode(v);
    if (e) return `bg-[${e}]`;
  }
  if (prop === 'grid-template-columns' || prop === 'grid-template-rows') {
    const prefix = prop.endsWith('columns') ? 'grid-cols' : 'grid-rows';
    const m = low.match(/^repeat\((\d+), ?minmax\(0(px)?, ?1fr\)\)$/);
    if (m) return `${prefix}-${m[1]}`;
    const e = !hasVar(v) && encode(v);
    if (e) return `${prefix}-[${e}]`;
  }
  if (prop === 'grid-column' || prop === 'grid-row') {
    const m = low.match(/^span (\d+) \/ span \1$/);
    if (m) return `${prop === 'grid-column' ? 'col' : 'row'}-span-${m[1]}`;
  }
  if (prop === 'aspect-ratio' && /^\d*\.?\d+( ?\/ ?\d*\.?\d+)?$/.test(v)) return `aspect-[${v.replace(/ /g, '')}]`;
  if (prop === 'flex' && /^[\d.]+ [\d.]+ [\w.%]+$/.test(v)) return `flex-[${v.replace(/ /g, '_')}]`;
  const timing = { 'transition-duration': 'duration', 'transition-delay': 'delay', 'transition-timing-function': 'ease' }[prop];
  if (timing && !hasVar(v)) { const e = encode(v); if (e) return `${timing}-[${e}]`; }
  return arbitraryProperty(prop, v);
}

// ---------- Cascade ----------

const SIDES = ['top', 'right', 'bottom', 'left'];
const SHORTHANDS = {
  inset: SIDES, 'inset-inline': ['left', 'right'], 'inset-block': ['top', 'bottom'],
  border: [...SIDES.map(s => `border-${s}`), 'border-image'], 'border-inline': ['border-left', 'border-right'], 'border-block': ['border-top', 'border-bottom'],
  'border-radius': ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map(c => `border-${c}-radius`),
  background: ['background-color', 'background-image', 'background-position', 'background-size', 'background-repeat', 'background-attachment', 'background-origin', 'background-clip'],
  'background-position': ['background-position-x', 'background-position-y'],
  overflow: ['overflow-x', 'overflow-y'], gap: ['row-gap', 'column-gap'], 'grid-gap': ['row-gap', 'column-gap'],
  flex: ['flex-grow', 'flex-shrink', 'flex-basis'], 'flex-flow': ['flex-direction', 'flex-wrap'],
  font: ['font-style', 'font-variant', 'font-weight', 'font-stretch', 'font-size', 'line-height', 'font-family', 'font-size-adjust', 'font-kerning', 'font-feature-settings', 'font-variation-settings', 'font-language-override', 'font-optical-sizing'],
  'font-variant': ['ligatures', 'caps', 'numeric', 'east-asian', 'alternates', 'position', 'emoji'].map(k => `font-variant-${k}`),
  transition: ['property', 'duration', 'timing-function', 'delay', 'behavior'].map(k => `transition-${k}`),
  animation: ['name', 'duration', 'timing-function', 'delay', 'iteration-count', 'direction', 'fill-mode', 'play-state', 'timeline'].map(k => `animation-${k}`),
  grid: ['grid-template', 'grid-auto-rows', 'grid-auto-columns', 'grid-auto-flow'], 'grid-template': ['grid-template-rows', 'grid-template-columns', 'grid-template-areas'],
  'grid-area': ['grid-row', 'grid-column'], 'grid-row': ['grid-row-start', 'grid-row-end'], 'grid-column': ['grid-column-start', 'grid-column-end'],
  'place-items': ['align-items', 'justify-items'], 'place-content': ['align-content', 'justify-content'], 'place-self': ['align-self', 'justify-self'],
  'text-decoration': ['line', 'color', 'style', 'thickness'].map(k => `text-decoration-${k}`),
  outline: ['outline-color', 'outline-style', 'outline-width'], 'list-style': ['list-style-type', 'list-style-position', 'list-style-image'],
  columns: ['column-width', 'column-count'], 'column-rule': ['column-rule-width', 'column-rule-style', 'column-rule-color'],
  mask: ['image', 'position', 'size', 'repeat', 'origin', 'clip', 'composite', 'mode'].map(k => `mask-${k}`),
  container: ['container-type', 'container-name'],
};
for (const box of ['margin', 'padding', 'scroll-margin', 'scroll-padding']) {
  SHORTHANDS[box] = SIDES.map(s => `${box}-${s}`);
  SHORTHANDS[`${box}-inline`] = [`${box}-left`, `${box}-right`];
  SHORTHANDS[`${box}-block`] = [`${box}-top`, `${box}-bottom`];
}
for (const k of ['width', 'style', 'color']) {
  SHORTHANDS[`border-${k}`] = SIDES.map(s => `border-${s}-${k}`);
  SHORTHANDS[`border-inline-${k}`] = [`border-left-${k}`, `border-right-${k}`];
  SHORTHANDS[`border-block-${k}`] = [`border-top-${k}`, `border-bottom-${k}`];
  for (const s of SIDES) (SHORTHANDS[`border-${s}`] ||= []).push(`border-${s}-${k}`);
}

// The longhands a property sets, with logical sides read as left-to-right physical ones.
const longhandCache = new Map();
function longhands(prop) {
  if (longhandCache.has(prop)) return longhandCache.get(prop);
  const p = prop.replace(/^inset-inline-start$/, 'left').replace(/^inset-inline-end$/, 'right').replace(/^inset-block-start$/, 'top').replace(/^inset-block-end$/, 'bottom')
    .replace('-inline-start', '-left').replace('-inline-end', '-right').replace('-block-start', '-top').replace('-block-end', '-bottom')
    .replace(/^border-start-start-/, 'border-top-left-').replace(/^border-start-end-/, 'border-top-right-').replace(/^border-end-end-/, 'border-bottom-right-').replace(/^border-end-start-/, 'border-bottom-left-');
  const set = new Set(SHORTHANDS[p] ? SHORTHANDS[p].flatMap(x => [...longhands(x)]) : [p]);
  longhandCache.set(prop, set);
  return set;
}

const subset = (a, b) => { for (const x of a) if (!b.has(x)) return false; return true; };
const intersects = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };
// a's condition can only hold where b's holds too.
// (:focus-visible only matches a focused element, so it implies :focus.)
const withImplied = states => (states.has(':focus-visible') && !states.has(':focus') ? new Set([...states, ':focus']) : states);
const implies = (a, b) => subset(b.states, withImplied(a.states)) && a.lo >= b.lo && a.hi <= b.hi && subset(b.atoms, a.atoms);
const overlaps = (a, b) => Math.max(a.lo, b.lo) <= Math.min(a.hi, b.hi)
  && !OPPOSITES.some(([x, y]) => (a.atoms.has(x) && b.atoms.has(y)) || (a.atoms.has(y) && b.atoms.has(x)));
// Which declaration wins where both apply, in the original CSS.
const beats = (w, l) => (w.imp !== l.imp ? w.imp : w.spec !== l.spec ? w.spec > l.spec : w.src > l.src);

const compareRank = (a, b) => a[0] - b[0] || (a[0] === 0 ? a[1] - b[1] : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
const byRankDesc = (a, b) => compareRank(b, a);
// Tailwind sorts utilities by a bitmask of their variants, so the highest variant decides first.
function compareMasks(a, b) {
  for (let i = 0; ; i++) {
    if (i >= a.length || i >= b.length) return (i < a.length) - (i < b.length);
    const c = compareRank(a[i], b[i]);
    if (c) return c;
  }
}
const maskOf = (e, level) => (level ? [[1, BUMPS[level - 1]], ...e.ranks].sort(byRankDesc) : e.ranks);
// < 0 when Tailwind surely puts a before b; 0 when it can't be told.
function twCompare(a, la, b, lb) {
  const c = compareMasks(maskOf(a, la), maskOf(b, lb));
  if (c) return c;
  return a.propIdx === b.propIdx ? 0 : a.propIdx - b.propIdx;
}

// Replays the cascade for one element's declarations and returns its utilities.
function resolve(entries, stats) {
  const alive = entries.filter(l => {
    const covered = new Set();
    for (const w of entries) if (w !== l && w.target === l.target && beats(w, l) && implies(l.cond, w.cond)) w.longhands.forEach(h => covered.add(h));
    return !subset(l.longhands, covered);
  }).sort((a, b) => a.src - b.src);
  const levels = new Map();
  alive.forEach((b, j) => {
    const fights = alive.slice(0, j).filter(a => a.src !== b.src && a.target === b.target && a.imp === b.imp && a.spec === b.spec
      && intersects(a.longhands, b.longhands) && overlaps(a.cond, b.cond));
    let level = 0;
    while (level <= BUMPS.length && !fights.every(a => twCompare(a, levels.get(a), b, level) < 0)) level++;
    if (level > BUMPS.length) { stats.unresolved++; level = 0; }
    if (level) stats.bumped++;
    levels.set(b, level);
  });
  const tokens = new Map();
  for (const e of alive) {
    const level = levels.get(e);
    const variants = [...(level ? [arbitraryVariant(BUMPS[level - 1]).text] : []), ...e.variants.map(v => v.text)];
    const token = [...variants, e.utility].join(':') + (e.imp ? '!' : '');
    if (!tokens.has(token)) tokens.set(token, { token, group: e.hasState ? 2 : variants.length ? 1 : 0, mask: maskOf(e, level), propIdx: e.propIdx });
  }
  return [...tokens.values()]
    .sort((a, b) => a.group - b.group || compareMasks(a.mask, b.mask) || (a.propIdx === b.propIdx ? 0 : a.propIdx < b.propIdx ? -1 : 1) || (a.token < b.token ? -1 : 1))
    .map(t => t.token);
}

// ---------- Main ----------

function flatten(nodes) {
  const items = [];
  let section = null;
  const walk = (list, ctx) => {
    for (const node of list) {
      if (node.type === 'comment') { if (!ctx.length) section = node.text; continue; }
      if (node.type === 'at' && WRAPPERS.has(node.name)) { walk(node.children, [...ctx, { name: node.name, prelude: node.prelude }]); continue; }
      const kind = node.type === 'rule' ? (node.decls ? 'rule' : 'other') : ctx.length ? 'other' : node.type === 'stmt' ? 'stmt' : 'def';
      items.push({ kind, node, ctx, section, src: items.length });
    }
  };
  walk(nodes, []);
  return items;
}

// Which Tailwind shortcuts are safe: px -> spacing scale only with a 16px root, and no
// theme variable the page itself defines (--spacing, --font-weight-*, --container-*).
function options(items) {
  const decls = items.flatMap(it => (it.node.decls || []).map(d => [it.node.selector || '', d]));
  const vars = decls.filter(([, d]) => d.prop.startsWith('--')).map(([, d]) => d.prop);
  const odd = decls.some(([sel, d]) => d.prop === 'font-size' && splitTop(sel, ',').some(s => s === 'html' || s === ':root') && !/^(100%|16px|1rem|medium)$/i.test(d.value));
  return { px: !odd, scale: !vars.includes('--spacing'), weights: !vars.some(v => v.startsWith('--font-weight-')), containers: !vars.some(v => v.startsWith('--container-')) };
}

export function toTailwind(css, { keep = [] } = {}) {
  const items = flatten(parse(String(css || '')));
  const opt = options(items);
  const pinned = new Set(keep), keepSet = new Set(keep);
  const contexts = new Map();
  const contextOf = ctx => {
    const key = JSON.stringify(ctx);
    if (!contexts.has(key)) contexts.set(key, contextInfo(ctx));
    return contexts.get(key);
  };

  // Pass 1: what each selector is. A one-class rule that can't be written as utilities
  // (odd at-rule, odd pseudo-class, value that won't fit in a class) keeps its whole class
  // as CSS, so that class's rules stay in their original order.
  for (const it of items) {
    if (it.kind !== 'rule') continue;
    const info = contextOf(it.ctx);
    it.parts = splitTop(it.node.selector, ',').map(sel => {
      const simple = parseSimple(sel);
      if (!simple) return { sel };
      const utilities = it.node.decls.map(d => toUtility(d.prop, d.value, opt));
      if (!info.ok || !simple.variants || utilities.includes(null)) { pinned.add(simple.cls); return { sel }; }
      return { sel, simple, utilities, info };
    });
  }

  // Pass 2: declarations per class, and what stays as CSS.
  const byClass = new Map();
  const imports = [], defs = [], base = [], rest = [];
  const stats = { rules: 0, converted: 0, partial: 0, left: 0, pinned: [], bumped: 0, unresolved: 0 };
  for (const it of items) {
    if (it.kind === 'stmt') { if (/^@import /i.test(it.node.text)) imports.push(it.node.text + ';'); continue; }
    if (it.kind === 'def') { defs.push(it); continue; }
    if (it.kind === 'other') { rest.push(it); if (it.node.selector) classesIn(it.node.selector).forEach(c => keepSet.add(c)); continue; }
    const left = [];
    for (const part of it.parts) {
      if (!part.simple || pinned.has(part.simple.cls)) { left.push(part.sel); continue; }
      const { cls, states, placeholder, variants } = part.simple, info = part.info;
      const all = [...info.variants, ...variants];
      const cond = { states: new Set(states), lo: info.lo, hi: info.hi, atoms: info.atoms };
      if (!byClass.has(cls)) byClass.set(cls, []);
      it.node.decls.forEach((d, k) => byClass.get(cls).push({
        src: it.src * 1000 + k, prop: d.prop, value: d.value, imp: d.important, target: placeholder ? 'placeholder' : 'element', spec: 1 + states.length, cond,
        variants: all, ranks: all.map(v => v.rank).sort(byRankDesc), utility: part.utilities[k],
        longhands: longhands(d.prop), propIdx: ORDER.get(d.prop) ?? Infinity, hasState: states.length > 0 || placeholder,
      }));
    }
    stats.rules++;
    if (!left.length) { stats.converted++; continue; }
    if (left.length < it.parts.length) stats.partial++; else stats.left++;
    left.flatMap(classesIn).forEach(c => keepSet.add(c));
    const b = left.filter(isBase), r = left.filter(s => !isBase(s));
    if (b.length) base.push({ ...it, node: { ...it.node, selector: b.join(', ') } });
    if (r.length) rest.push({ ...it, node: { ...it.node, selector: r.join(', ') } });
  }
  pinned.forEach(c => keepSet.add(c));
  stats.pinned = [...pinned].filter(c => !keep.includes(c));
  stats.kept = [...keepSet];
  // A kept class name must not double as a utility: an element keeping `grid` for a
  // `.grid .x` rule would get display: grid too. Such utilities use [prop:value] instead,
  // and globals tells Tailwind not to build the kept names.
  for (const list of byClass.values()) {
    for (const e of list) if (!e.variants.length && !e.imp && keepSet.has(e.utility)) e.utility = arbitraryProperty(e.prop, e.value) || e.utility;
  }
  const notUtilities = [];
  for (const name of keepSet) {
    const last = notUtilities[notUtilities.length - 1];
    if (last && last.length + name.length < 80) notUtilities[notUtilities.length - 1] = `${last} ${name}`;
    else notUtilities.push(name);
  }

  const globals = rewriteUrls([
    ['@layer theme, base, components, utilities;', '@import "tailwindcss/theme.css" layer(theme);', '@import "tailwindcss/utilities.css" layer(utilities);', ...imports].join('\n'),
    '/* hover: works on touch screens too, like the original :hover rules */\n@custom-variant hover (&:hover);',
    notUtilities.length && ['/* Original class names kept for js/main.js and the rules below, not utilities */', ...notUtilities.map(l => `@source not inline("${l}");`)].join('\n'),
    defs.length && printGroup(defs, ''),
    base.length && `@layer base {\n${printGroup(base, '  ')}\n}`,
    // Same layer as the utilities and after them: these win ties like they did before,
    // and lose to utilities with more specific selectors (hover:) like they did before.
    rest.length && `@layer utilities {\n${printGroup(rest, '  ')}\n}`,
  ].filter(Boolean).join('\n\n') + '\n');

  const cache = new Map();
  function classes(names) {
    const list = [...new Set([].concat(names || []).flatMap(n => String(n).split(/\s+/)).filter(Boolean))];
    const key = list.join(' ');
    if (!cache.has(key)) {
      const entries = list.flatMap(n => (pinned.has(n) ? [] : byClass.get(n) || []));
      cache.set(key, [...list.filter(n => keepSet.has(n)), ...resolve(entries, stats)].join(' '));
    }
    return cache.get(key);
  }
  return { classes, globals, stats };
}
