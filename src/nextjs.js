// The Next.js + Tailwind version of a design: an App Router project (plain JSX) with one component per part
// of the page. nextProject(output/<name>) answers { 'app/page.jsx': bytes, ... }, ready for fflate's zipSync.
// The CSS turns into Tailwind classes in tailwind.js; this file turns the HTML into JSX and lays out the project.
import fs from 'node:fs/promises';
import path from 'node:path';
import { parse, serializeOuter } from 'parse5';

// The packages the project asks for. npm view <name> version, December 2026.
const VERSIONS = {
  next: '^16.5.3',
  react: '^19.3.1',
  'react-dom': '^19.3.1',
  tailwindcss: '^4.3.5',
  '@tailwindcss/postcss': '^4.3.5',
  postcss: '^8.5.35',
};

const MAX = 100; // a line longer than this puts its attributes on lines of their own
const SVG = 'http://www.w3.org/2000/svg', IMG_LINT = '/* eslint-disable @next/next/no-img-element */';
const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
// Elements that sit in a line of text, so a space next to them shows on the page
const INLINE = new Set('a abbr b bdi bdo br button cite code data del dfn em i img input ins kbd label mark meter output picture progress q s samp select small span strong sub sup svg textarea time tspan u var wbr'.split(' '));
const BOOL = new Set('allowfullscreen async autofocus autoplay checked controls default defer disabled disablepictureinpicture disableremoteplayback formnovalidate hidden inert ismap itemscope loop multiple muted nomodule novalidate open playsinline readonly required reversed selected'.split(' '));
// HTML names that React spells another way. Hyphenated SVG names are camelCased by rule.
const NAMES = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', maxlength: 'maxLength', minlength: 'minLength',
  colspan: 'colSpan', rowspan: 'rowSpan', autocomplete: 'autoComplete', autofocus: 'autoFocus', autoplay: 'autoPlay', srcset: 'srcSet',
  crossorigin: 'crossOrigin', enctype: 'encType', 'accept-charset': 'acceptCharset', 'http-equiv': 'httpEquiv', contenteditable: 'contentEditable',
  spellcheck: 'spellCheck', novalidate: 'noValidate', formaction: 'formAction', formenctype: 'formEncType', formmethod: 'formMethod',
  formtarget: 'formTarget', formnovalidate: 'formNoValidate', usemap: 'useMap', cellpadding: 'cellPadding', cellspacing: 'cellSpacing',
  datetime: 'dateTime', frameborder: 'frameBorder', allowfullscreen: 'allowFullScreen', allowtransparency: 'allowTransparency',
  playsinline: 'playsInline', referrerpolicy: 'referrerPolicy', inputmode: 'inputMode', enterkeyhint: 'enterKeyHint',
  fetchpriority: 'fetchPriority', hreflang: 'hrefLang', accesskey: 'accessKey', charset: 'charSet', itemprop: 'itemProp',
  itemscope: 'itemScope', itemtype: 'itemType', itemid: 'itemID', itemref: 'itemRef', srcdoc: 'srcDoc', srclang: 'srcLang',
  nomodule: 'noModule', ismap: 'isMap', marginwidth: 'marginWidth', marginheight: 'marginHeight', popovertarget: 'popoverTarget',
  popovertargetaction: 'popoverTargetAction', imagesrcset: 'imageSrcSet', imagesizes: 'imageSizes', controlslist: 'controlsList',
  disablepictureinpicture: 'disablePictureInPicture', disableremoteplayback: 'disableRemotePlayback', radiogroup: 'radioGroup',
  'xlink:href': 'xlinkHref', 'xmlns:xlink': 'xmlnsXlink', 'xml:space': 'xmlSpace', 'xml:lang': 'xmlLang', 'xml:base': 'xmlBase',
};
const LANDMARK = { header: 'Header', footer: 'Footer', nav: 'Nav', main: 'Main', aside: 'Aside' };
// Names a component may not take: page.jsx imports Script, and items use Array.from
const TAKEN = new Set('Script Array Object Map Set String Number Boolean Symbol Promise Error JSON Math Date RegExp Image Option Text Node Element Document Window React Fragment Function Proxy Reflect Intl URL Home RootLayout'.split(' '));
const RESERVED = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield await arguments eval key ref children'.split(' '));
const FIXED_VALUE = new Set('button checkbox hidden image radio reset submit'.split(' ')); // inputs whose value React leaves alone
const SPACE = "{' '}", WS = /[ \t\n\f\r]+/g;

export async function nextProject(dir, { name, tailwind } = {}) {
  const read = f => fs.readFile(path.join(dir, f), 'utf8');
  const html = await read('index.html'), css = await read('css/style.css').catch(() => ''), js = await read('js/main.js').catch(() => null);
  const toTailwind = tailwind ?? (await import('./tailwind.js')).toTailwind;
  const tw = toTailwind(css, { keep: js ? jsClasses(js) : [] });
  const doc = parse(html), root = doc.childNodes.find(n => n.tagName === 'html');
  const head = root.childNodes.find(n => n.tagName === 'head'), body = root.childNodes.find(n => n.tagName === 'body');

  // One component per part of the page, named after RECODE's comment in front of it
  const parts = chooseParts(body), used = new Set(), components = new Map(); // first element -> name
  let unnamed = 0;
  for (const [el, { nodes, mark }] of parts) {
    let base = pascal(mark) || LANDMARK[el.tagName] || pascal(firstClass(el)) || (nodes.length > 1 ? 'Content' : `Section${++unnamed}`);
    if (TAKEN.has(base)) base += 'Section';
    components.set(el, unique(base, used));
  }

  const text = s => new TextEncoder().encode(s), files = {};
  const slug = (name || path.basename(path.resolve(dir))).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^[-.]+|-+$/g, '') || 'recode-site';
  files['package.json'] = text(`${JSON.stringify({
    name: slug, version: '0.1.0', private: true,
    scripts: { dev: 'next dev', build: 'next build', start: 'next start' },
    dependencies: pick('next', 'react', 'react-dom'),
    devDependencies: pick('tailwindcss', '@tailwindcss/postcss', 'postcss'),
  }, null, 2)}\n`);
  files['README.md'] = text(readme(slug, [...components.values()], !!js));
  files['.gitignore'] = text('node_modules\n.next\nout\n.env*.local\n*.log\n.DS_Store\n');
  files['jsconfig.json'] = text(`${JSON.stringify({ compilerOptions: { paths: { '@/*': ['./*'] } } }, null, 2)}\n`);
  files['next.config.mjs'] = text("/** @type {import('next').NextConfig} */\nconst nextConfig = {};\n\nexport default nextConfig;\n");
  files['postcss.config.mjs'] = text("export default {\n  plugins: {\n    '@tailwindcss/postcss': {},\n  },\n};\n");
  files['app/layout.jsx'] = text(layoutFile(root, head, body, tw));
  files['app/globals.css'] = text(tw.globals);
  files['app/page.jsx'] = text(pageFile(body, components, new Set([...parts.values()].flatMap(p => p.nodes.slice(1))), tw, !!js));
  for (const [el, component] of components) files[`components/${component}.jsx`] = text(componentFile(component, parts.get(el).nodes, tw));
  if (js) files['public/js/main.js'] = text(js);
  const assets = path.join(dir, 'assets');
  for (const entry of await fs.readdir(assets, { recursive: true, withFileTypes: true }).catch(() => [])) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name), data = await fs.readFile(file);
    files[`public/assets/${path.relative(assets, file).split(path.sep).join('/')}`] = new Uint8Array(data.buffer, data.byteOffset, data.length);
  }
  return files;
}

const pick = (...names) => Object.fromEntries(names.map(n => [n, VERSIONS[n]]));

// Class names main.js looks for or changes. Tailwind must keep them as they are.
export function jsClasses(js) {
  const found = new Set(), strings = s => [...s.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map(m => m[2]);
  for (const m of js.matchAll(/\b(?:querySelector(?:All)?|closest|matches)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g))
    for (const c of m[2].matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) found.add(c[1]);
  for (const m of js.matchAll(/\b(?:classList\s*\.\s*(?:add|remove|toggle|contains|replace)|getElementsByClassName)\s*\(([^)]*)\)/g))
    for (const s of strings(m[1])) for (const c of s.split(/\s+/)) if (/^-?[A-Za-z_][\w-]*$/.test(c)) found.add(c);
  return [...found].sort();
}

// ---- The parts of the page ----

// Tags that make a part by themselves. Text, lists, pictures... next to each other make one part together.
const BLOCKS = new Set('section header footer nav main aside article div form dialog search details'.split(' '));

// first element of a part -> { nodes: the part's nodes in order (text between them too), mark: RECODE's comment
// in front of it }. Elements around parts and small empty shapes stay in page.jsx.
function chooseParts(body) {
  const marks = new Map(), around = new Set(), parts = new Map();
  (function visit(node) {
    let mark = null;
    for (const c of kids(node)) {
      if (c.nodeName === '#comment') mark = c.data.trim();
      else if (c.nodeName === '#text') { if (c.value.trim()) mark = null; }
      else { if (mark) marks.set(c, mark); mark = null; visit(c); }
    }
  })(body);
  for (const el of marks.keys()) for (let p = el.parentNode; p && p !== body; p = p.parentNode) around.add(p);
  const split = node => {
    let run = null;
    for (const c of clean(node)) {
      if (!c.tagName) { if (run && !c.value.trim()) run.nodes.push(c); else run = null; continue; }
      if (marks.has(c)) { parts.set(c, { nodes: [c], mark: marks.get(c) }); run = null; }
      else if (around.has(c)) { split(c); run = null; }
      else if (!BLOCKS.has(c.tagName) && (run || !trivial(c))) {
        if (run) run.nodes.push(c);
        else parts.set(c, run = { nodes: [c], mark: null });
      }
      else if (trivial(c)) run = null;
      else { parts.set(c, { nodes: [c], mark: null }); run = null; }
    }
  };
  // Without comments: the children of <body>, or of the wrapper that holds everything
  let top = body;
  const elements = node => clean(node).filter(c => c.tagName);
  if (!marks.size) for (let els = elements(top); els.length === 1 && elements(els[0]).length; els = elements(top)) top = els[0];
  split(top);
  for (const part of parts.values()) while (part.nodes.at(-1).nodeName === '#text') part.nodes.pop();
  return parts;
}

// Small empty shapes (decorations, live regions) stay in page.jsx instead of getting a file of their own
function trivial(el) {
  let count = 0;
  return (function small(n) {
    for (const c of clean(n)) {
      if (c.nodeName === '#text') { if (c.value.trim()) return false; continue; }
      if (++count > 4 || /^(img|svg|video|audio|iframe|canvas|picture|input|button|select|textarea|form|a)$/.test(c.tagName)) return false;
      if (!small(c)) return false;
    }
    return true;
  })({ childNodes: [el] });
}

// ---- Files ----

function layoutFile(html, head, body, tw) {
  const find = (tag, test = () => true) => head?.childNodes.filter(n => n.tagName === tag && test(n)) ?? [];
  const attr = (n, name) => n.attrs.find(a => a.name === name)?.value;
  const title = find('title')[0] && textOf(find('title')[0]).replace(WS, ' ').trim();
  const description = find('meta', n => attr(n, 'name')?.toLowerCase() === 'description')[0];
  const links = find('link', n => /\bicon\b/i.test(attr(n, 'rel') ?? '') && attr(n, 'href'));
  const meta = [];
  if (title) meta.push(`  title: ${lit(title)},`);
  if (description) meta.push(`  description: ${lit(attr(description, 'content') ?? '')},`);
  const icon = links.filter(n => !/apple/i.test(attr(n, 'rel'))).map(n => lit(fixUrl(attr(n, 'href'))));
  const apple = links.filter(n => /apple/i.test(attr(n, 'rel'))).map(n => lit(fixUrl(attr(n, 'href'))));
  const icons = [icon.length && `icon: ${icon.length > 1 ? `[${icon.join(', ')}]` : icon[0]}`, apple.length && `apple: ${apple[0]}`].filter(Boolean);
  if (icons.length) meta.push(`  icons: { ${icons.join(', ')} },`);
  const f = file(tw), attrs = n => attrList(n, f, {}).map(a => ` ${a}`).join('');
  return [
    "import './globals.css';", '',
    ...(meta.length ? ['export const metadata = {', ...meta, '};', ''] : []),
    'export default function RootLayout({ children }) {', '  return (',
    `    <html${attrs(html)} suppressHydrationWarning>`, `      <body${attrs(body)}>{children}</body>`, '    </html>',
    '  );', '}', '',
  ].join('\n');
}

// skip: the nodes of parts after their first element, which the part's component renders
function pageFile(body, components, skip, tw, script) {
  const f = file(tw), lines = kidLines(body, 3, f, { parts: components, skip });
  if (script) lines.push('      <Script src="/js/main.js" strategy="afterInteractive" />');
  const imports = [...new Set(components.values())].map(c => `import ${c} from '@/components/${c}';`);
  return [
    ...(f.img ? [IMG_LINT, ''] : []),
    ...(script ? ["import Script from 'next/script';"] : []), ...imports, '',
    'export default function Home() {', '  return (', '    <>', ...lines, '    </>', '  );', '}', '',
  ].join('\n');
}

function componentFile(name, nodes, tw) {
  const f = file(tw);
  f.names.add(name);
  const lines = nodes.length === 1 ? render(nodes[0], 2, f, { group: true })
    : ['    <>', ...kidLines({ childNodes: nodes }, 3, f, { group: true }), '    </>'];
  return [
    ...(f.img ? [IMG_LINT, ''] : []), ...f.data, ...f.items,
    `export default function ${name}() {`, '  return (', ...lines, '  );', '}', '',
  ].join('\n');
}

function readme(slug, components, script) {
  return `# ${slug}

A Next.js (App Router) and Tailwind CSS version of the page, made by RECODE.

## Run it

\`\`\`bash
npm install
npm run dev
\`\`\`

Then open http://localhost:3000. \`npm run build\` and \`npm start\` run the production version.

## Where things are

- \`app/page.jsx\`: the page. It puts the parts below in order.
- \`app/layout.jsx\`: the \`<html>\` and \`<body>\` tags, the title and the description.
- \`app/globals.css\`: Tailwind, the fonts and the styles that have no Tailwind class.
- \`components/\`: one file for each part of the page (${components.join(', ') || 'none'}). Lists that repeat (cards, links) are an array of data and a small component in the same file.
- \`public/assets/\`: pictures and fonts, served from \`/assets/...\`.
${script ? '- `public/js/main.js`: the scroll effects, loaded by `app/page.jsx`.\n' : ''}`;
}

// ---- HTML to JSX ----

// What one .jsx file collects while it is written: the data and item components above the main one
const file = tw => ({ tw, img: false, data: [], items: [], names: new Set(), vars: new Set(), templates: new Map() });
const pad = depth => '  '.repeat(depth);

// Lines of JSX for an element. o: { group: find repeated items, slots: the parts of an item that change,
// parts: element -> component name (page.jsx), pre: inside <pre> }
function render(node, depth, f, o) {
  const tag = node.tagName, ind = pad(depth), slot = o.slots?.get(node);
  if (o.parts?.has(node)) return [`${ind}<${o.parts.get(node)} />`];
  if (slot?.icon && !slot.inner) return [`${ind}{${slot.icon}}`];
  if (tag === 'img') f.img = true;
  const attrs = attrList(node, f, o);
  let lines = [];
  if (slot?.inner) lines = [`${pad(depth + 1)}{${slot.icon}}`]; // the same <svg>, other shapes inside
  else if (tag === 'textarea') { const t = textOf(node); if (t) attrs.push(`defaultValue={${lit(t)}}`); }
  else if (tag === 'style') { const t = textOf(node); if (t) lines = [`${pad(depth + 1)}{${lit(t)}}`]; }
  else if (!VOID.has(tag)) lines = kidLines(node, depth + 1, f, { ...o, pre: o.pre || tag === 'pre' });
  const open = `<${tag}${attrs.map(a => ` ${a}`).join('')}`;
  const tall = (ind + open).length + 3 > MAX && attrs.length > 1; // attributes one per line
  const openLines = end => (tall ? [`${ind}<${tag}`, ...attrs.map(a => `${ind}  ${a}`), `${ind}${end}`] : [`${ind}${open}${end === '/>' ? ' />' : '>'}`]);
  if (!lines.length) return openLines('/>');
  if (lines.length === 1 && !tall && !lines[0].trimStart().startsWith('<')) {
    const one = `${ind}${open}>${lines[0].trim()}</${tag}>`;
    if (one.length <= MAX + 20) return [one];
  }
  return [...openLines('>'), ...lines, `${ind}</${tag}>`];
}

// Lines for the children of an element: text with HTML's spaces, repeated items as data + map
function kidLines(node, depth, f, o) {
  const list = clean(node), out = [], inlineParent = INLINE.has(node.tagName), pre = o.pre;
  for (let i = 0; i < list.length; i++) {
    const n = list[i], prev = list[i - 1], next = list[i + 1];
    if (o.skip?.has(n)) continue;
    if (n.nodeName === '#text') {
      const slot = o.slots?.get(n)?.text;
      if (pre) { // spaces count here; text without new lines or spaces at its ends reads the same as JSX text
        const plain = !slot && n.value && !n.value.includes('\n') && n.value === n.value.trim();
        if (n.value) out.push(pad(depth) + (plain ? textCode(n.value) : `{${slot ?? lit(n.value)}}`));
        continue;
      }
      const t = n.value.replace(WS, ' ');
      if (!t.trim()) { if (prev && next && inline(prev) && inline(next)) out[out.length - 1] += SPACE; continue; }
      let code = slot ? `{${slot}}` : textCode(t.trim());
      // A space at the edge of an inline element shows; a new line there is only the indenting of index.html
      if (t[0] === ' ' && (prev ? inline(prev) : inlineParent && !/^\s*\n/.test(n.value))) { if (out.length) out[out.length - 1] += SPACE; else code = SPACE + code; }
      if (t.at(-1) === ' ' && (next ? inline(next) : inlineParent && !/\n\s*$/.test(n.value))) code += SPACE;
      out.push(pad(depth) + code);
      continue;
    }
    const run = o.group && runAt(list, i, pre), lines = run && repeat(run.items, depth, f, o);
    if (lines) { out.push(...lines); i = run.end; continue; }
    out.push(...render(n, depth, f, o));
  }
  return out;
}

const inline = n => n.nodeName === '#text' || INLINE.has(n.tagName);

function attrList(node, f, o) {
  const tag = node.tagName, out = [], slots = o.slots?.get(node)?.attrs;
  for (const a of node.attrs) {
    const full = fullName(a);
    if (dropped(full) || (full === 'selected' && tag === 'option')) continue;
    const key = jsxName(node, full), slot = slots?.[full];
    if (full === 'class') { const cls = f.tw.classes(a.value.split(/\s+/).filter(Boolean)); if (cls) out.push(`className=${attrString(cls)}`); continue; }
    if (full === 'style') { const style = styleObject(a.value); if (style) out.push(`style={${style}}`); continue; }
    if (BOOL.has(full) && !(full === 'hidden' && a.value === 'until-found')) { out.push(key); continue; }
    out.push(slot ? `${key}={${slot}}` : `${key}=${attrString(fixAsset(full, a.value))}`);
  }
  if (tag === 'select') { // React marks the chosen option through the select
    const chosen = descendants(node).filter(n => n.tagName === 'option' && n.attrs.some(a => a.name === 'selected'));
    const value = n => n.attrs.find(a => a.name === 'value')?.value ?? textOf(n).replace(WS, ' ').trim();
    if (node.attrs.some(a => a.name === 'multiple')) { if (chosen.length) out.push(`defaultValue={[${chosen.map(n => lit(value(n))).join(', ')}]}`); }
    else if (chosen.length) out.push(`defaultValue=${attrString(value(chosen.at(-1)))}`);
  }
  return out;
}

const fullName = a => (a.prefix ? `${a.prefix}:${a.name}` : a.name);
const dropped = name => /^on/i.test(name) || !(/^[A-Za-z_][\w-]*$/.test(name) || NAMES[name]); // event code, framework syntax (x-on:click, @click)

function jsxName(node, name) {
  const tag = node.tagName;
  if (tag === 'input' && name === 'checked') return 'defaultChecked';
  if (tag === 'input' && name === 'value' && !FIXED_VALUE.has(node.attrs.find(a => a.name === 'type')?.value?.toLowerCase())) return 'defaultValue';
  if (name.startsWith('aria-') || name.startsWith('data-')) return name;
  if (NAMES[name]) return NAMES[name];
  return node.namespaceURI === SVG ? name.replace(/[-:]([a-z])/g, (_, c) => c.toUpperCase()) : name;
}

// style="a: b; --x: 1" -> { a: 'b', '--x': '1' }
function styleObject(css) {
  const parts = [];
  for (const decl of splitTop(css)) {
    const at = decl.indexOf(':'), prop = decl.slice(0, at).trim(), value = decl.slice(at + 1).trim();
    if (at < 0 || !prop || !value) continue;
    const key = prop.startsWith('--') ? lit(prop) : prop.toLowerCase().replace(/^-ms-/, 'ms-').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    parts.push(`${key}: ${lit(fixUrls(value))}`);
  }
  return parts.length ? `{ ${parts.join(', ')} }` : '';
}

function splitTop(css) { // split on ; outside brackets and quotes
  const out = [];
  let depth = 0, quote = null, start = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ';' && depth <= 0) { out.push(css.slice(start, i)); start = i + 1; }
  }
  return [...out, css.slice(start)];
}

// The files sit in public/, so assets/x.png becomes /assets/x.png
const fixUrl = v => v.replace(/^\s*(?:\.\/)?assets\//, '/assets/');
const fixUrls = v => v.replace(/url\(\s*(['"]?)(?:\.\/)?assets\//g, 'url($1/assets/');
function fixAsset(name, value) {
  if (/^(?:srcset|imagesrcset|data-srcset)$/.test(name)) return value.split(',').map(c => c.replace(/^(\s*)(?:\.\/)?assets\//, '$1/assets/')).join(',');
  if (/^(?:src|href|poster|xlink:href|data-src|data-bg|background)$/.test(name)) return fixUrl(value);
  return value;
}

// A JS string in single quotes
const lit = s => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')
  .replace(/\u00a0/g, '\\u00a0').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}'`;
const ENTITY = /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/i;
const attrString = v => (/["\n\r\\]/.test(v) || ENTITY.test(v) ? `{${lit(v)}}` : `"${v}"`);
// Text as JSX text when it reads the same there, else as a string
const textCode = s => (/[{}<>]/.test(s) || ENTITY.test(s) ? `{${lit(s)}}` : s.replace(/\u00a0/g, '&nbsp;'));

// ---- Repeated items -> data + map ----

// From list[i]: three or more elements in a row with the same shape. Spaces between inline items show
// on the page, and map would lose them, so those rows are left as they are.
function runAt(list, i, pre) {
  const first = list[i], items = [first], shape = sig(first);
  let end = i;
  for (let k = i + 1; k < list.length; k++) {
    let j = k;
    if (list[j].nodeName === '#text') { if (pre || sig(list[j]) !== 'W' || INLINE.has(first.tagName)) break; j++; }
    if (!list[j]?.tagName || sig(list[j]) !== shape) break;
    items.push(list[j]); end = k = j;
  }
  return items.length >= 3 && first.namespaceURI !== SVG ? { items, end } : null; // shapes inside an <svg> stay as they are
}

const sigs = new WeakMap();
// The shape of a node: tags, attribute names, classes and children. Text and attribute values may differ.
function sig(n) {
  if (n.nodeName === '#text') { const t = n.value.replace(WS, ' '); return t.trim() ? `T${t[0] === ' ' ? '<' : ''}${t.at(-1) === ' ' ? '>' : ''}` : 'W'; }
  if (sigs.has(n)) return sigs.get(n);
  const cls = (n.attrs.find(a => a.name === 'class')?.value ?? '').trim().split(/\s+/).join(' ');
  const inner = n.tagName === 'svg' ? '' : clean(n).map(sig).join(',');
  const s = `${n.tagName}[${n.attrs.map(fullName).sort().join(',')}]{${cls}}(${inner})`;
  sigs.set(n, s);
  return s;
}

const TEXT_PROP = { h1: 'title', h2: 'title', h3: 'title', h4: 'title', h5: 'title', h6: 'title', p: 'text', span: 'label', strong: 'label', b: 'label', em: 'label', button: 'label', a: 'label' };

// The lines that render the items through a small component, or null when a changing part is not clear
function repeat(items, depth, f, o) {
  const changes = [], slots = new Map();
  let clear = true;
  (function walk(nodes, parent, pre) {
    const n = nodes[0];
    if (n.nodeName === '#text') {
      const values = nodes.map(x => (pre ? x.value : x.value.replace(WS, ' ').trim()));
      if (values.every(v => v === values[0])) return;
      if (/^(textarea|style|option|title)$/.test(parent)) { clear = false; return; }
      changes.push({ node: n, kind: 'text', base: TEXT_PROP[parent] ?? 'text', values });
      return;
    }
    if (n.tagName === 'svg') {
      const html = nodes.map(x => serializeOuter(x)), own = nodes.map(x => JSON.stringify(x.attrs));
      if (html.some(h => h !== html[0])) changes.push({ node: n, kind: 'icon', base: 'icon', nodes, inner: own.every(a => a === own[0]) });
      return;
    }
    for (const a of n.attrs) {
      const name = fullName(a), values = nodes.map(x => x.attrs.find(b => fullName(b) === name).value);
      if (values.every(v => v === values[0]) || dropped(name)) continue;
      if (BOOL.has(name) && name !== 'hidden') continue; // written without a value anyway
      if (/^(class|style|hidden|checked|selected|value)$/.test(name) && (name !== 'value' || n.tagName !== 'input') || n.tagName === 'option') { clear = false; return; }
      changes.push({ node: n, kind: 'attr', attr: name, values: values.map(v => fixAsset(name, v)),
        base: n.tagName === 'img' && name === 'src' ? 'image' : n.tagName === 'a' && name === 'href' ? 'href' : camel(jsxName(n, name)) });
    }
    const lists = nodes.map(clean);
    for (let i = 0; i < lists[0].length; i++) walk(lists.map(l => l[i]), n.tagName, pre || n.tagName === 'pre');
  })(items, null, o.pre);
  if (!clear || changes.length > 12) return null;

  const props = new Set();
  for (const c of changes) {
    let base = camel(c.base) || 'value';
    if (RESERVED.has(base)) base += 'Value';
    c.prop = unique(base, props);
    const slot = slots.get(c.node) ?? {};
    if (c.kind === 'text') slot.text = c.prop;
    else if (c.kind === 'icon') Object.assign(slot, { icon: c.prop, inner: c.inner });
    else (slot.attrs ??= {})[c.attr] = c.prop;
    slots.set(c.node, slot);
  }
  const lines = render(items[0], 2, f, { slots, pre: o.pre });
  const key = `${[...props].join(',')}\n${lines.join('\n')}`;
  let name = f.templates.get(key);
  if (!name) { // a new item component, or the same one as a list above
    const parent = pascal(firstClass(items[0].parentNode ?? {}));
    name = unique(pascal(firstClass(items[0])) || (parent && !parent.endsWith('Item') ? `${parent}Item` : 'Item'), f.names);
    if (TAKEN.has(name)) name = unique(`${name}Item`, f.names);
    f.templates.set(key, name);
    f.items.push(`function ${name}(${props.size ? `{ ${[...props].join(', ')} }` : ''}) {`, '  return (', ...lines, '  );', '}', '');
  }
  const ind = pad(depth);
  if (!changes.length) return [`${ind}{Array.from({ length: ${items.length} }, (_, i) => (`, `${ind}  <${name} key={i} />`, `${ind}))}`];

  const list = unique(plural(name[0].toLowerCase() + name.slice(1)), f.vars);
  const rows = items.map((item, k) => {
    const fields = changes.map(c => {
      if (c.kind !== 'icon') return [`${c.prop}: ${lit(c.values[k])}`];
      // A whole <svg>, or only the shapes inside it (more than one go in a fragment)
      const shapes = c.inner && clean(c.nodes[k]).filter(x => x.tagName).length;
      const jsx = !c.inner ? render(c.nodes[k], 3, f, {}) : shapes === 1 ? kidLines(c.nodes[k], 3, f, {})
        : [`${pad(3)}<>`, ...kidLines(c.nodes[k], 4, f, {}), `${pad(3)}</>`];
      return jsx.length === 1 ? [`${c.prop}: ${jsx[0].trim()}`] : [`${c.prop}: (`, ...jsx.map(l => l.slice(4)), ')'];
    });
    const one = `  { ${fields.map(x => x[0]).join(', ')} },`;
    return fields.every(x => x.length === 1) && one.length <= MAX ? [one] : ['  {', ...fields.flatMap(x => x.map((l, i) => `    ${l}${i === x.length - 1 ? ',' : ''}`)), '  },'];
  });
  f.data.push(`const ${list} = [`, ...rows.flat(), '];', '');
  // A field whose values are all different makes a steady key, else the place in the list
  const field = ['href', 'id', 'title', 'image', 'label', 'text'].map(p => changes.find(c => c.prop === p)).concat(changes)
    .find(c => c && c.kind !== 'icon' && new Set(c.values).size === items.length && c.values.every(Boolean));
  return [
    `${ind}{${list}.map((item${field ? '' : ', i'}) => (`,
    `${ind}  <${name} key={${field ? `item.${field.prop}` : 'i'}} {...item} />`,
    `${ind}))}`,
  ];
}

// ---- Small helpers ----

const cleaned = new WeakMap();
// The children that become JSX: no comments or scripts, and the text on both sides of them joined
function clean(node) {
  if (cleaned.has(node)) return cleaned.get(node);
  const out = [];
  for (const c of kids(node)) {
    if (c.nodeName === '#comment' || c.tagName === 'script' || c.tagName === 'noscript') continue;
    if (c.nodeName === '#text' && out.at(-1)?.nodeName === '#text') out[out.length - 1] = { nodeName: '#text', value: out.at(-1).value + c.value };
    else out.push(c);
  }
  cleaned.set(node, out);
  return out;
}

const kids = n => (n.tagName === 'template' ? n.content.childNodes : n.childNodes ?? []);
const descendants = n => kids(n).flatMap(c => (c.tagName ? [c, ...descendants(c)] : []));
const textOf = n => kids(n).map(c => (c.nodeName === '#text' ? c.value : c.tagName ? textOf(c) : '')).join('');
const firstClass = el => el.attrs?.find(a => a.name === 'class')?.value.trim().split(/\s+/)[0] ?? '';
const camel = s => s.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : '')).replace(/^[^A-Za-z_]+/, '');
const plural = s => (/[^aeiou]y$/.test(s) ? `${s.slice(0, -1)}ies` : /(s|x|ch|sh)$/.test(s) ? `${s}es` : `${s}s`);

// "Max container 2", "common-card" -> MaxContainer2, CommonCard
function pascal(s) {
  const name = (s ?? '').split(/[^A-Za-z0-9]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join('');
  return /^\d/.test(name) ? `Part${name}` : name;
}

// base, base2, base3 ... the first one not used yet. Content5 goes on with Content5B, not Content52.
function unique(base, used) {
  let name = base;
  for (let k = 2; used.has(name); k++) name = /\d$/.test(base) ? `${base}${String.fromCharCode(64 + k)}` : `${base}${k}`;
  used.add(name);
  return name;
}
