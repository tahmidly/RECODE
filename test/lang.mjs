// node test/lang.mjs: is every text of RECODE there in Bangla? Needs the packages of web/ (npm install there once).
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { parseAst } = await import(new URL(`file:///${createRequire(new URL('../web/package.json', import.meta.url)).resolve('vite').replaceAll('\\', '/')}`));
const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), squeeze = s => s.trim().replace(/\s+/g, ' ');
const BENGALI = /[\u0980-\u09FF]/, dictionary = read('web/public/brand/bn.js'), window = {};
new Function('window', dictionary)(window);
const { words, patterns } = window.recodeBangla, has = t => Object.hasOwn(words, t) || patterns.some(([test]) => test.test(t));

// Texts that stay as they are: brand names, code in the drawings, and errors only the owner of the server can see
const SAME = new Set(`RECODE|RECODE Copy|Vercel|Cloudflare|DDoS-Guard|Imperva|PerimeterX|DataDome|HTML|CSS|ZIP|bKash|example.com|example|index.html|style.css|https://yourwebsite.com|01XXXXXXXXX|H|woff2|WordPress|Framer|Tailwind|Tailwind CSS|Shopify|Bootstrap|React|Webflow|Next.js|Vue|Angular|Svelte|Laravel|Astro|Wix|Elementor|BKASH_MODE must be sandbox or live|bKash did not accept the merchant keys|This one was already checked.|Write a reply first.|This kind of PNG is not supported|The build failed|The picture worker stopped|The picture could not be made|Guest|bKash answered 3|bKash could not start the payment`.split('|'));
const CODE = /^[^A-Za-z]*$|^https?:|^[.#{};]|^[\w-]+: .*;$|^(var|rgb|color|padding|border-radius|--)|^[\d.]+(px|%|rem)$/;

const found = new Map(); // text -> where
const add = (text, where) => { const t = squeeze(text.replaceAll('&amp;', '&').replaceAll('&nbsp;', ' ').replaceAll('&copy;', '©')); if (t && !SAME.has(t) && !CODE.test(t) && !found.has(t)) found.set(t, where); };

// Example values for the changing parts of a template text. The last one fits everything else.
const sample = code => (/'minutes?'/.test(code) ? 'minutes' : /^text$|VIEWS/.test(code) ? (code === 'text' ? 'Desktop' : 'Original') : /summary\(/.test(code) ? '1440px 99%, 1920px 99%, 768px 99%, 390px 99%' : /label\.toLowerCase/.test(code) ? 'amount' : /\.label/.test(code) ? 'Rebuilt page' : /host|hostname|url/i.test(code) ? 'example.com' : /day\(|starts|ends|created/.test(code) ? '16 Dec 2026' : /plan/i.test(code) && !/price|designs|used|left|amount/i.test(code) ? 'Premium' : /message|name/i.test(code) ? 'example.com' : /trx/.test(code) ? '9C71A2B3DE' : /pages?'|\bs'/.test(code) ? 'pages' : '3');
const text = (n, src) => (n.type === 'Literal' && typeof n.value === 'string' ? [n.value]
  : n.type === 'TemplateLiteral' ? [n.quasis.reduce((s, q, i) => s + q.value.cooked + (n.expressions[i] ? sample(src.slice(n.expressions[i].start, n.expressions[i].end)) : ''), '')]
  : n.type === 'ConditionalExpression' ? [...text(n.consequent, src), ...text(n.alternate, src)]
  : n.type === 'LogicalExpression' ? [...text(n.left, src), ...text(n.right, src)]
  : n.type === 'ArrayExpression' ? n.elements.flatMap(e => (e ? text(e, src) : [])) : []);
function visit(node, see, up = []) {
  if (!node || typeof node.type !== 'string') return;
  see(node, up);
  for (const [k, v] of Object.entries(node)) if (k !== 'type') for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c === 'object') visit(c, see, [...up, node]);
}
const PROPS = ['aria-label', 'placeholder', 'title', 'alt', 'label', 'text', 'note', 'heading'], SAYS = ['setError', 'setLine', 'confirm', 'refuse', 'log', 'Error', 'EditError', 't'];
function script(file) {
  const src = read(file), where = file.split('/').at(-1), ast = parseAst(src, { lang: 'jsx' }, file);
  visit(ast, (n, up) => {
    const untranslated = up.some(p => p.type === 'JSXElement' && p.openingElement.attributes.some(a => a.name?.name === 'translate' && a.value?.value === 'no'));
    if (untranslated) return;
    const put = list => list.forEach(t => add(t, where));
    if (n.type === 'JSXText') add(n.value, where);
    else if (n.type === 'JSXExpressionContainer' && up.at(-1).type !== 'JSXAttribute') put(text(n.expression, src));
    else if (n.type === 'JSXAttribute' && PROPS.includes(n.name.name) && n.value) put(n.value.type === 'Literal' ? [n.value.value] : text(n.value.expression, src));
    else if (n.type === 'Property' && ['text', 'textContent', 'error'].includes(n.key.name)) put(text(n.value, src));
    else if (n.type === 'CallExpression' || n.type === 'NewExpression') { const name = n.callee.object?.name === 'console' ? '' : n.callee.name || n.callee.property?.name; if (SAYS.includes(name)) put(n.arguments.flatMap(a => text(a, src)).filter(s => !/^(signin|upgrade|blocked|edits|stale|untouched|risk)$/.test(s))); }
    // Lists of names: const PLANS = [['free', 'Free', ...]] and const STATUS = { waiting: 'Waiting' }
    else if (n.type === 'VariableDeclarator' && /^[A-Z_]{3,}$/.test(n.id.name || '') && n.init) visit(n.init, l => { if (l.type === 'Literal' && typeof l.value === 'string' && /^([A-Z1-9][\w ,.'-]*|[A-Z].*[.?])$/.test(l.value)) add(l.value, where); });
  });
}
// report.js and the two export converters write files for developers, not texts people read in RECODE. emails.js is English only.
for (const f of fs.readdirSync(new URL('../src', import.meta.url))) if (f.endsWith('.js') && !['report.js', 'capture-worker.js', 'nextjs.js', 'tailwind.js', 'emails.js'].includes(f)) script(`src/${f}`);
// The editor: the texts of its server side and of its screens. clean.js and frame.js have none.
for (const f of fs.readdirSync(new URL('../src/edit', import.meta.url))) if (f.endsWith('.js') && f !== 'clean.js') script(`src/edit/${f}`);
// Admin.jsx is the admin panel: English only, and only the owners see it.
for (const dir of ['web/src', 'web/src/lib', 'web/src/studio']) for (const f of fs.readdirSync(new URL(`../${dir}`, import.meta.url))) if (/\.jsx?$/.test(f) && f !== 'Admin.jsx') script(`${dir}/${f}`);
// The landing page: its own texts, then what its script writes
const page = read('web/public/landing/index.html').replace(/<!--[\s\S]*?-->|<(script|style|svg)\b[\s\S]*?<\/\1>/g, '').replace(/<(\w+)\b[^>]*translate="no"[^>]*>[\s\S]*?<\/\1>/g, '');
for (const m of page.matchAll(/>([^<>]+)</g)) add(m[1], 'landing/index.html');
for (const m of page.matchAll(/(?:placeholder|aria-label|alt|title)="([^"]+)"/g)) add(m[1], 'landing/index.html');
// The public share page: its head is meta tags only, and the name, the address and the date inside it are not translated
{ const share = read('web/public/share/index.html').replace(/<head>[\s\S]*<\/head>/, '').replace(/<!--[\s\S]*?-->|<(script|style|svg)\b[\s\S]*?<\/\1>/g, '').replace(/<(\w+)\b[^>]*translate="no"[^>]*>[\s\S]*?<\/\1>/g, '');
  for (const m of share.matchAll(/>([^<>]+)</g)) add(m[1], 'share/index.html');
  for (const m of share.matchAll(/(?:placeholder|aria-label|alt|title)="([^"]+)"/g)) add(m[1], 'share/index.html'); }
{ const file = 'web/public/landing/js/landing.js', src = read(file), ast = parseAst(src, {}, file);
  visit(ast, n => { if (n.type === 'Literal' && typeof n.value === 'string' && /^[A-Z][^{}<>=[\]]*$/.test(n.value) && /[ a-z]/.test(n.value) && !/^(Enter|Escape)$/.test(n.value)) add(n.value, 'landing.js'); if (n.type === 'TemplateLiteral' || (n.type === 'Literal' && /^</.test(n.value))) for (const m of String(n.value ?? '').matchAll(/>([^<>]+)</g)) add(m[1], 'landing.js'); }); }

let bad = 0; const fail = (title, list) => { if (list.length) { bad += list.length; console.log(`\n${title}: ${list.length}\n${list.join('\n')}`); } };
// Words that are easier to read in English letters stay English on purpose.
const EMPTY_OK = new Set(['RECODE', 'Wide', 'Desktop', 'Tablet', 'Phone', 'Layout', 'Fonts', 'Hover', 'Scroll', 'Customize', 'Fast mode', 'Animations', 'Interactivity', 'Measure', 'Trash', 'Screen width']);
fail('Bangla text is empty or has no Bangla letter', Object.entries(words).filter(([k, v]) => !EMPTY_OK.has(k) && !BENGALI.test(v)).map(([k]) => `  ${k}`));
const keys = []; visit(parseAst(dictionary), (n, up) => { if (n.type === 'Property' && up.at(-2)?.key?.name === 'words') keys.push(n.key.name ?? n.key.value); });
fail('The same text twice in bn.js', [...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))].map(k => `  ${k}`));
fail('No Bangla yet', [...found].filter(([t]) => !has(t)).map(([t, where]) => `  ${where.padEnd(20)} ${t}`));
const unused = keys.filter(k => !found.has(k)); if (process.argv.includes('--unused')) console.log(`\nNot seen in the code, maybe old: ${unused.length}\n${unused.map(k => `  ${k}`).join('\n')}`);
console.log(`\n${found.size} texts, ${keys.length} translations, ${patterns.length} patterns, ${bad} problems`);
if (bad) process.exit(1);
