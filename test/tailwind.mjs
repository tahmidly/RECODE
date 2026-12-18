// Checks src/tailwind.js (style.css -> Tailwind v4 classes + globals.css).
//   1. small cases: cascade and shorthands, breakpoints, hover, !important, keep, urls, globals
//   2. every output/*/css/style.css: no throw, every class well formed
//   3. when web/node_modules has Tailwind: every class compiles, globals compiles, and for
//      every element of every page the utilities cascade to the same values as the
//      original rules at many widths and hover/focus states.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { toTailwind, toUtility } from '../src/tailwind.js';

const root = join(import.meta.dirname, '..');
const tw = (css, keep = []) => toTailwind(css, { keep });
const has = (str, ...parts) => parts.forEach(p => assert.ok(str.split(' ').includes(p), `missing ${p} in: ${str}`));

// ---------- 1. Small cases ----------

// Cascade: later rule wins, shorthand hides earlier longhands, longhand after shorthand stays.
assert.equal(tw('.a { padding-top: 4px; } .b { padding: 8px; }').classes(['a', 'b']), 'p-2');
assert.equal(tw('.b { padding: 8px; } .a { padding-top: 4px; }').classes(['a', 'b']), 'p-2 pt-1');
assert.equal(tw('.a { color: #111; } .b { color: #222; }').classes(['b', 'a']), 'text-[#222]');
assert.equal(tw('.a { margin: 0 auto; margin-left: 2px; }').classes(['a']), 'm-[0_auto] ml-0.5');
assert.equal(tw('.a { overflow-x: auto; } .b { overflow: hidden; }').classes(['a', 'b']), 'overflow-hidden');
// A breakpoint rule followed by a base rule that overrides it everywhere is dead.
assert.equal(tw('@media (min-width: 48rem) { .a { display: flex; } } .b { display: block; }').classes(['a', 'b']), 'block');
// lg rule before an md rule: md wins at lg too, so the lg one is dead.
assert.equal(tw('@media (min-width: 64rem) { .a { gap: 8px; } } @media (min-width: 48rem) { .b { gap: 4px; } }').classes(['a', 'b']), 'md:gap-1');
// Tailwind would sort bg-[#fff] (background-color) before [background:...]: pushed later.
assert.equal(tw('.a { background: url("x.png") no-repeat; } .b { background-color: #fff; }').classes(['a', 'b']),
  "[background:url('x.png')_no-repeat] [@supports_selector(*)]:bg-[#fff]");
// hover then focus-visible would be fine; focus-visible then hover needs hover to win.
assert.equal(tw('.a:hover { color: #111; } .a:focus-visible { color: #222; }').classes(['a']), 'hover:text-[#111] focus-visible:text-[#222]');
assert.ok(tw('.a:focus-visible { color: #222; } .a:hover { color: #111; }').classes(['a']).includes('[@supports_selector(*)]:hover:text-[#111]'));

// Breakpoints and other media.
{
  const { classes } = tw(`.a { display: none; }
    @media (min-width: 48rem) { .a { display: flex; } }
    @media (min-width: 640px) { .a { gap: 2px; } }
    @media (width >= 1024px) { .a { gap: 1rem; } }
    @media (min-width: 80rem) { .a { color: #000; } }
    @media (min-width: 96rem) { .a { color: #111; } }`);
  assert.equal(classes(['a']), 'hidden sm:gap-0.5 md:flex lg:gap-4 xl:text-[#000] 2xl:text-[#111]');
  assert.equal(tw('@media (max-width: 639px) { .a { color: #000; } }').classes(['a']), 'max-sm:text-[#000]');
  assert.equal(tw('@media not (min-width: 48rem) { .a { color: #000; } }').classes(['a']), 'max-md:text-[#000]');
  assert.equal(tw('@media (max-width: 900px) { .a { color: #000; } }').classes(['a']), '[@media_(max-width:900px)]:text-[#000]');
  assert.equal(tw('@media (min-width: 640px) and (max-width: 1023px) { .a { color: #000; } }').classes(['a']), 'sm:max-lg:text-[#000]');
  assert.equal(tw('@media (prefers-color-scheme: dark) { .a { color: #fff; } }').classes(['a']), 'dark:text-[#fff]');
  assert.equal(tw('@media (prefers-reduced-motion: reduce) { .a { transition-duration: 0s; } }').classes(['a']), 'motion-reduce:duration-[0s]');
  assert.equal(tw('@container (min-width: 28rem) { .a { display: flex; } }').classes(['a']), '[@container_(min-width:28rem)]:flex');
}

// States.
{
  const { classes } = tw(`.a:hover { color: #fff; }
    @media (min-width: 48rem) { .a:hover { color: #000; } }
    .a:focus-visible { outline-width: 2px; } .a::placeholder { color: #999; }
    .a:nth-child(2) { margin-top: 0; } .a:first-child { margin-left: 0; } .a:disabled { opacity: 0.5; }
    .a:focus::placeholder { color: #333; } .a:not(:last-child) { margin-bottom: 4px; }`);
  has(classes(['a']), 'hover:text-[#fff]', 'md:hover:text-[#000]', 'focus-visible:[outline-width:2px]', 'placeholder:text-[#999]',
    '[&:nth-child(2)]:mt-0', 'first:ml-0', 'disabled:opacity-50', 'focus:placeholder:text-[#333]', '[&:not(:last-child)]:mb-1');
}

// !important, keep, urls, values.
assert.equal(tw('.a { padding: 1rem !important; }').classes(['a']), 'p-4!');
assert.equal(tw('@media (min-width: 48rem) { .a:hover { color: #fff !important; } }').classes(['a']), 'md:hover:text-[#fff]!');
{
  const r = tw('.content-5 { display: flex; } .content-5.is-scrolled .button-3 { color: red; } .button-3 { color: blue; }', ['content-5']);
  assert.equal(r.classes(['content-5']), 'content-5');
  assert.equal(r.classes(['button-3']), 'button-3 [color:blue]');
  assert.ok(r.globals.includes('.content-5 {\n    display: flex;\n  }'));
  assert.ok(r.globals.includes('.content-5.is-scrolled .button-3 {'));
}
{
  const r = tw('.a { background-image: url("../assets/images/x.png"); } .b::before { background: url("../assets/images/y_1.png"); }');
  assert.equal(r.classes(['a']), "bg-[url('/assets/images/x.png')]");
  assert.equal(r.classes(['b']), 'b');
  assert.ok(r.globals.includes('url("/assets/images/y_1.png")'));
}
assert.equal(toUtility('font-family', '"My_Font Pro", sans-serif'), "[font-family:'My\\_Font_Pro',sans-serif]");
assert.equal(toUtility('color', 'var(--brand_main)'), '[color:var(--brand_main)]');
assert.equal(toUtility('box-shadow', 'rgba(0, 0, 0, 0.1) 0px 1px 2px'), '[box-shadow:rgba(0,0,0,0.1)_0px_1px_2px]');
assert.equal(toUtility('content', '"\\201C"'), null);
assert.equal(toUtility('max-width', '1280px'), 'max-w-7xl');
assert.equal(toUtility('width', '1120px'), 'w-[1120px]');
assert.equal(toUtility('margin-top', '-8px'), '-mt-2');
assert.equal(toUtility('padding', '13px'), 'p-[13px]');
assert.equal(toUtility('font-size', '15px'), 'text-[15px]');
assert.equal(toUtility('font-weight', '600'), 'font-semibold');
assert.equal(toUtility('border-radius', '3.40282e+38px'), 'rounded-full');
assert.equal(toUtility('grid-template-columns', 'repeat(3, minmax(0px, 1fr))'), 'grid-cols-3');
assert.equal(tw('html { font-size: 62.5%; } .a { padding: 16px; margin: 1rem; }').classes(['a']), 'm-4 p-[16px]');
assert.equal(tw(':root { --spacing: 8px; } .a { padding: 1rem; }').classes(['a']), 'p-[1rem]');
assert.equal(tw('.a { color: red; }').classes(['nope']), '');
assert.equal(tw('.a { color: red; }').classes([]), '');
// A one-class rule that can't be a utility keeps its whole class as CSS, in order.
{
  const r = tw('.a { margin: 0; } @layer x { .a { color: red; } } .a { padding: 2px; }');
  assert.equal(r.classes(['a']), 'a');
  assert.ok(r.globals.indexOf('margin: 0') < r.globals.indexOf('color: red') && r.globals.indexOf('color: red') < r.globals.indexOf('padding: 2px'));
}

// globals: order of groups, base layer, section comments, url rewrite, no preflight.
{
  const css = `/* ---------- Fonts ---------- */

@font-face {
  font-family: Inter;
  src: url("../assets/fonts/inter.woff2") format("woff2");
}

/* ---------- Variables ---------- */

:root {
  --brand: #49af56;
}

/* ---------- Base ---------- */

*, *::before {
  box-sizing: border-box;
}

a {
  color: inherit;
}

a:hover {
  color: red;
}

@media (min-width: 48rem) {
  html {
    font-size: 17px;
  }
}

/* ---------- Cards ---------- */

.card {
  display: flex;
}

.card:hover .image, .card-2 {
  scale: 1.05;
}

.card::before {
  content: "";
}

/* ---------- Animations ---------- */

@keyframes spin {
  0% {
    rotate: 0deg;
  }
  100% {
    rotate: 360deg;
  }
}
`;
  const { globals, classes } = tw(css);
  const at = s => { const i = globals.indexOf(s); assert.ok(i >= 0, `globals lacks ${s}`); return i; };
  assert.ok(!globals.includes('preflight'));
  assert.ok(at('@layer theme, base, components, utilities;') < at('@import "tailwindcss/theme.css" layer(theme);'));
  assert.ok(at('@import "tailwindcss/utilities.css" layer(utilities);') < at('@font-face'));
  assert.ok(at('@font-face') < at('@keyframes spin') && at('@keyframes spin') < at('@layer base {'));
  assert.ok(at('@layer base {') < at('  :root {') && at('  :root {') < at('  *, *::before {') && at('  a {') < at('  @media (min-width: 48rem) {\n    html {'));
  assert.ok(at('@layer utilities {') < at('  a:hover {') && at('  a:hover {') < at('  .card:hover .image {') && at('.card:hover .image') < at('  .card::before {'));
  assert.ok(at('url("/assets/fonts/inter.woff2")'));
  assert.ok(at('/* ---------- Fonts ---------- */') < at('@font-face') && at('/* ---------- Animations ---------- */') < at('@keyframes'));
  assert.ok(at('  /* ---------- Cards ---------- */') < at('.card:hover .image'));
  assert.equal(globals.match(/---------- Base ----------/g).length, 2); // once per layer it has rules in
  assert.ok(!globals.includes('.card {'), 'converted rule left in globals');
  assert.ok(globals.includes('    rotate: 0deg;\n  }\n  100% {'), 'keyframes keep their compact form');
  assert.equal(classes(['card']), 'card flex');
  assert.equal(classes(['card-2']), '[scale:1.05]');
  assert.equal(classes(['image']), 'image');
}
console.log('unit cases ok');

// ---------- 2. Every output ----------

const outDir = join(root, 'output');
const sites = existsSync(outDir) ? readdirSync(outDir).filter(d => existsSync(join(outDir, d, 'css', 'style.css'))) : [];
const classesIn = sel => [...sel.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map(m => m[1]);

function keepFromJs(js) {
  const keep = new Set();
  for (const m of js.matchAll(/(?:querySelector(?:All)?|closest|matches)\(\s*(['"`])(.*?)\1/g)) classesIn(m[2]).forEach(c => keep.add(c));
  for (const m of js.matchAll(/(?:classList\.\w+|getElementsByClassName)\(([^)]*)\)/g)) for (const s of m[1].matchAll(/['"`]([\w-]+)['"`]/g)) keep.add(s[1]);
  return [...keep];
}

function wellFormed(token) {
  if (!token || /\s|"|`/.test(token)) return false;
  let depth = 0;
  for (const c of token.replace(/'[^']*'/g, "''")) {
    if (c === '[' || c === '(') depth++;
    if (c === ']' || c === ')') depth--;
    if (depth < 0) return false;
  }
  return depth === 0;
}

const runs = [];
for (const site of sites) {
  const dir = join(outDir, site);
  const css = readFileSync(join(dir, 'css', 'style.css'), 'utf8');
  const js = existsSync(join(dir, 'js', 'main.js')) ? readFileSync(join(dir, 'js', 'main.js'), 'utf8') : '';
  const html = existsSync(join(dir, 'index.html')) ? readFileSync(join(dir, 'index.html'), 'utf8') : '';
  const keep = keepFromJs(js);
  const result = toTailwind(css, { keep });
  assert.ok(typeof result.globals === 'string' && result.globals.startsWith('@layer theme'), site);
  const lists = [...new Set([...html.matchAll(/\sclass="([^"]*)"/g)].map(m => m[1].trim()).filter(Boolean))].map(l => l.split(/\s+/));
  const elements = lists.map(names => ({ names, out: result.classes(names) }));
  for (const { names, out } of elements) {
    for (const t of out.split(' ').filter(t => t && !names.includes(t))) assert.ok(!result.stats.kept.includes(t), `${site}: utility "${t}" is also a kept class name`);
    for (const token of out.split(' ').filter(Boolean)) assert.ok(wellFormed(token), `${site}: bad class "${token}" for ${names.join(' ')}`);
    for (const k of keep) if (names.includes(k)) assert.ok(out.split(' ').includes(k), `${site}: lost kept class ${k}`);
  }
  assert.ok(!/url\(['"]?\.\.\/assets/.test(result.globals), `${site}: asset url not rewritten`);
  runs.push({ site, css, result, elements, keep });
}
console.log(`${sites.length} outputs converted`);

// ---------- Mini cascade (independent of src/tailwind.js) ----------

function simpleRules(css, offset, generated = false) {
  const rules = [];
  let index = 0;
  const walk = (text, ctx) => {
    let i = 0;
    while (i < text.length) {
      const open = nextBrace(text, i);
      if (open < 0) break;
      const head = text.slice(i, open).replace(/\/\*[\s\S]*?\*\//g, '').trim();
      const close = matchBrace(text, open);
      const body = text.slice(open + 1, close);
      i = close + 1;
      if (head.startsWith('@')) {
        const [, name, prelude] = head.match(/^@([\w-]+)\s*(.*)$/s);
        if (/^(media|supports|container|layer)$/.test(name)) walk(body, name === 'layer' ? ctx : [...ctx, { name, prelude: prelude.trim() }]);
        continue;
      }
      const decls = body.split(/;(?![^(]*\))/).map(d => d.trim()).filter(d => d.includes(':')).map(d => {
        const at = d.indexOf(':');
        let value = d.slice(at + 1).trim();
        const imp = /!important$/.test(value);
        if (imp) value = value.replace(/\s*!important$/, '');
        return { prop: d.slice(0, at).trim(), value, imp };
      }).filter(d => !d.prop.startsWith('--tw-') && d.prop !== '-webkit-user-select');
      const order = offset + index++;
      for (const sel of head.split(/(?<!\\),(?![^(]*\))/).map(s => s.trim())) {
        const m = generated
          ? sel.match(/^\.(?:\\[0-9a-f]{1,6} ?|\\.|[^:\\\s.])+((?::[\w-]+(?:\([^()]*\))?)*)(::placeholder)?$/)
          : sel.match(/^\.([\w-]+)((?::[\w-]+(?:\([^()]*\))?)*)(::placeholder)?$/);
        if (!m) continue;
        const pseudos = [...(m[generated ? 1 : 2] || '').matchAll(/:[\w-]+(?:\([^()]*\))?/g)].map(x => x[0]);
        if (pseudos.some(p => /^:(before|after)$/.test(p))) continue;
        rules.push({ cls: generated ? null : m[1], pseudos, placeholder: !!m[generated ? 2 : 3], ctx, decls, order, spec: 1 + pseudos.length });
      }
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ''), []);
  return rules;
}

function nextBrace(text, i) {
  for (let q = ''; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === q) q = ''; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '{') return i;
  }
  return -1;
}

function matchBrace(text, open) {
  let depth = 0, q = '';
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return text.length;
}

const WIDTHS = [360, 639, 640, 700, 767, 768, 900, 1023, 1024, 1100, 1279, 1280, 1440, 1535, 1536, 1920];
const STATE_SETS = [[], [':hover'], [':focus', ':focus-visible'], [':hover', ':active'], [':focus-within'], [':first-child'], [':last-child'],
  [':first-child', ':last-child'], [':disabled'], [':hover', ':focus', ':focus-visible', ':active', ':focus-within']];

// Does one condition hold at this width? Unknown ones are false on both sides alike.
function holds({ name, prelude }, width) {
  if (name === 'supports') return true;
  if (name !== 'media') return false;
  let p = prelude.toLowerCase().replace(/\s+/g, ' ').trim().replace(/^only /, '').replace(/^(screen|all) and /, '');
  if (p === 'screen' || p === 'all') return true;
  let not = false;
  if (p.startsWith('not all and ')) { not = true; p = p.slice(12); } else if (p.startsWith('not ')) { not = true; p = p.slice(4); }
  const ok = p.split(' and ').every(part => {
    let m = part.match(/^\((min|max)-width: ?([\d.]+)(px|r?em)\)$/);
    if (m) { const px = m[3] === 'px' ? +m[2] : m[2] * 16; return m[1] === 'min' ? width >= px : width <= px; }
    m = part.match(/^\(width ?(>=|<=|>|<) ?([\d.]+)(px|r?em)\)$/);
    if (m) { const px = m[3] === 'px' ? +m[2] : m[2] * 16; return { '>=': width >= px, '<=': width <= px, '>': width > px, '<': width < px }[m[1]]; }
    m = part.match(/^\(([\w-]+): ?([\w-]+)\)$/);
    if (m) return ['prefers-reduced-motion:no-preference', 'prefers-color-scheme:light', 'hover:hover', 'pointer:fine'].includes(`${m[1]}:${m[2]}`);
    return false;
  });
  return not ? !ok : ok;
}

function matches(rule, width, states, placeholder) {
  if (rule.placeholder !== placeholder) return false;
  if (!rule.ctx.every(c => holds(c, width))) return false;
  return rule.pseudos.every(p => {
    const not = p.match(/^:not\((:[\w-]+)\)$/);
    return not ? !states.includes(not[1]) : states.includes(p);
  });
}

const SIDES = ['top', 'right', 'bottom', 'left'];
const EXPAND = {
  margin: SIDES.map(s => `margin-${s}`), padding: SIDES.map(s => `padding-${s}`), inset: SIDES,
  'margin-inline': ['margin-left', 'margin-right'], 'margin-block': ['margin-top', 'margin-bottom'], 'margin-inline-start': ['margin-left'], 'margin-inline-end': ['margin-right'],
  'padding-inline': ['padding-left', 'padding-right'], 'padding-block': ['padding-top', 'padding-bottom'], 'padding-inline-start': ['padding-left'], 'padding-inline-end': ['padding-right'],
  'inset-inline': ['left', 'right'], 'inset-block': ['top', 'bottom'], 'inset-inline-start': ['left'], 'inset-inline-end': ['right'],
  border: SIDES.flatMap(s => ['width', 'style', 'color'].map(k => `border-${s}-${k}`)),
  ...Object.fromEntries(SIDES.map(s => [`border-${s}`, ['width', 'style', 'color'].map(k => `border-${s}-${k}`)])),
  ...Object.fromEntries(['width', 'style', 'color'].map(k => [`border-${k}`, SIDES.map(s => `border-${s}-${k}`)])),
  'border-radius': ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map(c => `border-${c}-radius`),
  background: ['color', 'image', 'position', 'size', 'repeat', 'attachment', 'origin', 'clip'].map(k => `background-${k}`),
  overflow: ['overflow-x', 'overflow-y'], gap: ['row-gap', 'column-gap'], flex: ['flex-grow', 'flex-shrink', 'flex-basis'],
  font: ['font-style', 'font-weight', 'font-size', 'line-height', 'font-family', 'font-stretch', 'font-variant'],
  transition: ['property', 'duration', 'timing-function', 'delay', 'behavior'].map(k => `transition-${k}`),
  'grid-template': ['grid-template-rows', 'grid-template-columns', 'grid-template-areas'],
  'text-decoration': ['line', 'color', 'style', 'thickness'].map(k => `text-decoration-${k}`),
  'place-items': ['align-items', 'justify-items'], 'place-content': ['align-content', 'justify-content'], 'place-self': ['align-self', 'justify-self'],
  outline: ['outline-color', 'outline-style', 'outline-width'], 'list-style': ['list-style-type', 'list-style-position', 'list-style-image'],
};
const expand = p => (EXPAND[p] || [p]);

const WEIGHT = { thin: 100, extralight: 200, light: 300, normal: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, black: 900 };
const CONTAINER = { '3xs': 16, '2xs': 18, xs: 20, sm: 24, md: 28, lg: 32, xl: 36, '2xl': 42, '3xl': 48, '4xl': 56, '5xl': 64, '6xl': 72, '7xl': 80 };
// One spelling per value, so `calc(var(--spacing) * 4)` equals `16px`.
function canon(prop, value) {
  let s = value.trim().replace(/"/g, "'");
  if (!prop.startsWith('--')) s = s.toLowerCase();
  s = s.replace(/var\(--aspect-video\)/g, '16 / 9').replace(/var\(--font-weight-(\w+)\)/g, (_, w) => WEIGHT[w]).replace(/var\(--container-(\w+)\)/g, (_, c) => `${CONTAINER[c]}rem`)
    .replace(/calc\(var\(--spacing\) \* (-?[\d.]+)\)/g, (_, n) => `${n * 0.25}rem`).replace(/var\(--spacing\)/g, '0.25rem')
    .replace(/calc\((\d+) \/ (\d+) \* 100%\)/g, (_, a, b) => `${(a / b) * 100}%`).replace(/calc\(infinity \* 1px\)/g, '3.40282e+38px')
    .replace(/calc\((-?[\d.]+[a-z%]*) \* -1\)/g, '-$1')
    .replace(/url\(\s*['"]?(?:\.\.)?([^'")]*)['"]?\s*\)/g, 'url($1)')
    .replace(/(-?\d*\.?\d+)rem\b/g, (_, n) => `${n * 16}px`).replace(/\s*([,/()])\s*/g, '$1').replace(/\s+/g, ' ')
    .replace(/-?\d*\.?\d+(e[+-]?\d+)?/g, n => String(+n)).replace(/\b0px\b/g, '0');
  if (prop === 'opacity' && s.endsWith('%')) s = String(parseFloat(s) / 100);
  if (prop === 'font-weight') s = { bold: '700', normal: '400' }[s] || s;
  return s;
}

function effective(rules, width, states, placeholder) {
  const decls = rules.filter(r => matches(r, width, states, placeholder))
    .flatMap(r => r.decls.map((d, k) => ({ ...d, spec: r.spec, order: r.order * 1000 + k })))
    .sort((a, b) => a.imp - b.imp || a.spec - b.spec || a.order - b.order);
  const out = new Map();
  for (const d of decls) for (const h of expand(d.prop)) out.set(h, `${d.prop}: ${canon(d.prop, d.value)}`);
  return out;
}

// ---------- 3. Against the real Tailwind compiler ----------

const twDir = join(root, 'web', 'node_modules', 'tailwindcss');
if (!existsSync(join(twDir, 'dist', 'lib.mjs'))) {
  console.log('tailwindcss not installed in web/node_modules, skipping compile checks');
} else {
  const lib = await import(pathToFileURL(join(twDir, 'dist', 'lib.mjs')).href);
  const loadStylesheet = async id => {
    const file = join(twDir, id.replace(/^tailwindcss\/?/, '') || 'index.css');
    return { path: file, base: twDir, content: readFileSync(file, 'utf8') };
  };
  const ds = await lib.__unstable__loadDesignSystem('@import "tailwindcss/theme.css" layer(theme);\n@custom-variant hover (&:hover);', { base: twDir, loadStylesheet });

  let checked = 0, failures = 0, elementsChecked = 0;
  for (const run of runs) {
    // globals must compile.
    const compiler = await lib.compile(run.result.globals, { base: twDir, loadStylesheet });
    assert.ok(compiler.build([]).includes('@layer'), `${run.site}: globals did not compile`);

    const kept = new Set(run.result.stats.kept);
    const tokens = [...new Set(run.elements.flatMap(e => e.out.split(' ').filter(t => t && !kept.has(t))))];
    const css = ds.candidatesToCss(tokens);
    const byToken = new Map(tokens.map((t, i) => [t, css[i]]));
    for (const t of tokens) assert.ok(byToken.get(t), `${run.site}: Tailwind can't compile "${t}"`);

    // Cascade: original single-class rules vs utilities (+ the rules left in globals).
    const original = simpleRules(run.css, 0);
    const left = simpleRules(run.result.globals, 1e9);
    const generated = new Map();
    for (const t of tokens) if (byToken.get(t)) generated.set(t, simpleRules(byToken.get(t), 0, true));
    for (const { names, out } of run.elements) {
      const list = out.split(' ').filter(t => t && !kept.has(t));
      const order = new Map(ds.getClassOrder(list).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)).map(([t], i) => [t, i]));
      const genRules = [
        ...list.flatMap(t => (generated.get(t) || []).map(r => ({ ...r, order: order.get(t) }))),
        ...left.filter(r => names.includes(r.cls)),
      ];
      const origRules = original.filter(r => names.includes(r.cls));
      if (!origRules.length && !genRules.length) continue;
      elementsChecked++;
      let bad = null;
      // Only the states these rules mention can change anything.
      const rules = [...origRules, ...genRules];
      const used = new Set(rules.flatMap(r => r.pseudos.map(p => p.replace(/^:not\((.*)\)$/, '$1'))));
      const stateSets = [...new Map(STATE_SETS.map(set => set.filter(p => used.has(p))).map(set => [set.join(), set])).values()];
      const targets = rules.some(r => r.placeholder) ? [false, true] : [false];
      for (const width of WIDTHS) {
        for (const states of stateSets) {
          for (const placeholder of targets) {
            checked++;
            const a = effective(origRules, width, states, placeholder), b = effective(genRules, width, states, placeholder);
            const diff = [...new Set([...a.keys(), ...b.keys()])].find(k => a.get(k) !== b.get(k));
            if (diff && !bad) bad = `${run.site} <${names.join(' ')}> at ${width}px ${states.join('') || '(no state)'}${placeholder ? ' ::placeholder' : ''}: ${diff} is "${a.get(diff)}" in the original but "${b.get(diff)}" with: ${out}`;
          }
        }
      }
      if (bad) { failures++; if (failures <= 10) console.log('MISMATCH ' + bad); }
    }
  }
  console.log(`cascade: ${elementsChecked} elements, ${checked} situations compared, ${failures} elements differ`);
  assert.equal(failures, 0, 'utilities cascade differently from the original CSS');
}

console.log('ALL PASSED');
