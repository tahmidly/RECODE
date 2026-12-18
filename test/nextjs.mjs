// node test/nextjs.mjs [--stub]: the Next.js export of every build in output/ (and of a small page with the hard cases).
// Every .jsx must parse, and with plain class names the rendered page must have the same elements, attributes
// and text as index.html. Uses rolldown and React from web/ (npm install there once). --stub skips src/tailwind.js.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parse, parseFragment } from 'parse5';
import { nextProject, jsClasses } from '../src/nextjs.js';

const web = createRequire(new URL('../web/package.json', import.meta.url));
const { parseAst } = await import(new URL('../web/node_modules/rolldown/dist/parse-ast-index.mjs', import.meta.url));
const { rolldown } = await import(new URL('../web/node_modules/rolldown/dist/index.mjs', import.meta.url));
const React = web('react'), { renderToStaticMarkup } = web('react-dom/server');
const OUTPUT = new URL('../output/', import.meta.url), decode = b => new TextDecoder().decode(b);

let failed = 0;
const BOOL = new Set('allowfullscreen async autofocus autoplay checked controls default defer disabled formnovalidate hidden inert ismap itemscope loop multiple muted nomodule novalidate open playsinline readonly required reversed selected'.split(' '));
const check = (ok, what) => { if (!ok) { failed++; console.log(`  FAIL ${what}`); } };

// Class names as they are, so the rendered page can be compared with index.html attribute by attribute
const stub = css => ({ classes: names => names.join(' '), globals: `@import "tailwindcss";\n\n${css.replace(/url\((['"]?)(?:\.\.\/)?assets\//g, 'url($1/assets/')}` });
const real = !process.argv.includes('--stub') && fs.existsSync(new URL('../src/tailwind.js', import.meta.url));
console.log(real ? 'Classes from src/tailwind.js (class names are not compared)' : 'Classes from the stub');

// ---- The small page with the hard cases ----
const fixture = path.join(os.tmpdir(), `recode-nextjs-${process.pid}`);
fs.mkdirSync(path.join(fixture, 'css'), { recursive: true });
fs.mkdirSync(path.join(fixture, 'js'), { recursive: true });
fs.mkdirSync(path.join(fixture, 'assets/images/deep'), { recursive: true });
fs.mkdirSync(path.join(fixture, 'report'), { recursive: true });
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 255, 128, 0]);
fs.writeFileSync(path.join(fixture, 'assets/images/a.png'), PNG);
fs.writeFileSync(path.join(fixture, 'assets/images/deep/b.png'), PNG);
fs.writeFileSync(path.join(fixture, 'report/x.png'), PNG);
fs.writeFileSync(path.join(fixture, 'report.html'), '<p>report</p>');
fs.writeFileSync(path.join(fixture, 'css/style.css'), '.hero { color: red; background: url(../assets/images/a.png); }\n');
fs.writeFileSync(path.join(fixture, 'js/main.js'), "const a = document.querySelector('.hero .card-2'), b = document.querySelectorAll(\".dot\");\na.classList.add('is-open', 'is-big'); a.closest('.page');\n");
const card = (img, title, text, href) => `<li class="card"><img src="assets/images/${img}" alt="${title}"><h3>${title}</h3><p>${text}</p><a href="${href}">More</a></li>`;
const icon = (d, label) => `<div class="icon"><svg viewBox="0 0 1 1"><path d="${d}"/></svg><span>${label}</span></div>`;
fs.writeFileSync(path.join(fixture, 'index.html'), `<!DOCTYPE html>
<html lang="bn" dir="ltr">
<head>
  <title>Fix &amp; ture</title>
  <meta name="description" content="A &quot;test&quot; page">
  <link rel="icon" href="assets/images/a.png">
  <script src="js/main.js" defer></script>
</head>
<body class="page dark">
  <!-- Hero -->
  <section class="hero" style="color: red; --gap: 4px; background-image: url('assets/images/a.png'); -webkit-line-clamp: 2">
    <h1>Hello {world} &lt;3 &amp;amp; ok&nbsp;now</h1>
    <p>Some <a href="#x">link</a> and <strong>bold</strong>, then text. It's "quoted" &#x27;</p>
    <pre class="code"><span>const a = 1;</span>
  <span>{ b }</span>   end</pre>
    <label for="q">Q</label><input id="q" type="text" value="hi" maxlength="5" readonly tabindex="-1" autocomplete="off">
    <input type="checkbox" checked disabled> <input type="submit" value="Send">
    <select name="s"><option value="1">One</option><option value="2" selected>Two</option></select>
    <textarea rows="2">some {text}</textarea>
    <table><tr><td colspan="2">cell</td></tr></table>
    <svg viewBox="0 0 10 10" xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#i"></use><path stroke-width="2" fill-rule="evenodd" d="M0 0"/><linearGradient id="g"><stop stop-color="#fff" offset="0"/></linearGradient></svg>
    <img src="./assets/images/a.png" srcset="assets/images/a.png 1x, assets/images/deep/b.png 2x" alt="x">
    <button onclick="alert(1)" data-x="1" aria-label="b" x-on:click="go">Go</button>
    <script>alert(1)</script>
  </section>
  <!-- Cards -->
  <ul class="cards">
    ${card('a.png', 'One', 'First', '/1')}
    ${card('deep/b.png', 'Two', 'Second', '/2')}
    ${card('c.png', 'Three {x}', 'Third', '/3')}
  </ul>
  <div class="icons">
    ${icon('M1', 'One')}
    ${icon('M2', 'Two')}
    ${icon('M3', 'Three')}
    <p class="same">Same</p><p class="same">Same</p><p class="same">Same</p>
  </div>
  <div class="dots"><i class="dot"></i><i class="dot"></i><i class="dot"></i></div>
  <footer><p>&copy; 2026 <a href="/">Home</a> · <a href="/p">Privacy</a></p></footer>
  <div class="shape"></div>
</body>
</html>
`);

check(jsClasses(fs.readFileSync(path.join(fixture, 'js/main.js'), 'utf8')).join() === 'card-2,dot,hero,is-big,is-open,page', 'class names from main.js');
const fx = await test(fixture, 'fixture');
const page = decode(fx['app/page.jsx']), hero = decode(fx['components/Hero.jsx'] ?? new Uint8Array()), cards = decode(fx['components/Cards.jsx'] ?? new Uint8Array());
const icons = decode(fx['components/Icons.jsx'] ?? new Uint8Array()), layout = decode(fx['app/layout.jsx']);
for (const [text, want] of [
  [page, "import Script from 'next/script';"], [page, '<Script src="/js/main.js" strategy="afterInteractive" />'], [page, '<Hero />'],
  [page, '<Footer />'], [page, real ? '<div' : '<div className="dots">'], [layout, 'lang="bn" dir="ltr"'], [layout, "title: 'Fix & ture'"],
  [layout, "icons: { icon: '/assets/images/a.png' }"], [layout, real ? '<body className="page' : '<body className="page dark">'], // real Tailwind keeps "page" (main.js uses it) and turns the rest into utilities
  [hero, 'htmlFor="q"'], [hero, 'defaultValue="hi"'], [hero, 'maxLength="5"'], [hero, 'readOnly'], [hero, 'tabIndex="-1"'],
  [hero, 'autoComplete="off"'], [hero, 'defaultChecked'], [hero, 'value="Send"'], [hero, 'defaultValue="2"'], [hero, 'colSpan="2"'],
  [hero, 'strokeWidth="2"'], [hero, 'fillRule="evenodd"'], [hero, 'xlinkHref="#i"'], [hero, 'xmlnsXlink='], [hero, 'stopColor="#fff"'],
  [hero, '<linearGradient'], [hero, "'--gap': '4px'"], [hero, 'WebkitLineClamp'], [hero, "url(\\'/assets/images/a.png\\')"],
  [hero, 'src="/assets/images/a.png"'], [hero, 'srcSet="/assets/images/a.png 1x, /assets/images/deep/b.png 2x"'],
  [hero, "{'Hello {world} <3 &amp; ok\\u00a0now'}"], [hero, IMG_LINT()], [cards, 'const cards = ['], [cards, 'function Card({'],
  [cards, "image: '/assets/images/deep/b.png'"], [cards, '<Card key={item.href} {...item} />'], [cards, "title: 'Three {x}'"],
  [icons, "icon: <path d=\"M2\" />"], [icons, '<svg viewBox="0 0 1 1">{icon}</svg>'], [icons, 'Array.from({ length: 3 }'],
]) check(text.includes(want), `fixture has ${want}`);
check(!hero.includes('onclick') && !hero.includes('onClick') && !hero.includes('alert') && !hero.includes('x-on'), 'fixture drops scripts and event code');
check(!Object.keys(fx).some(k => k.includes('report')), 'fixture leaves the report out');
check(fx['public/assets/images/deep/b.png']?.join() === PNG.join(), 'fixture copies pictures byte for byte');
fs.rmSync(fixture, { recursive: true, force: true });

// ---- Every build in output/ ----
for (const name of fs.readdirSync(OUTPUT).sort()) {
  const dir = new URL(`${name}/`, OUTPUT);
  if (fs.existsSync(new URL('index.html', dir)) && fs.existsSync(new URL('css/style.css', dir))) await test(dir.pathname.replace(/^\/(\w:)/, '$1'), name);
}

console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);

function IMG_LINT() { return '/* eslint-disable @next/next/no-img-element */'; }

async function test(dir, name) {
  const started = Date.now(), before = failed;
  const files = await nextProject(dir, real ? {} : { tailwind: stub });
  const keys = Object.keys(files);
  for (const need of ['package.json', 'README.md', '.gitignore', 'jsconfig.json', 'next.config.mjs', 'postcss.config.mjs', 'app/layout.jsx', 'app/globals.css', 'app/page.jsx'])
    check(files[need] instanceof Uint8Array, `${name}: ${need}`);
  check(keys.every(k => !k.includes('\\') && !k.startsWith('/') && !k.split('/').includes('..') && !/^(report|public\/report)/.test(k)), `${name}: paths`);
  const pkg = JSON.parse(decode(files['package.json']));
  check(pkg.dependencies.next && pkg.devDependencies['@tailwindcss/postcss'] && pkg.scripts.dev === 'next dev', `${name}: package.json`);
  JSON.parse(decode(files['jsconfig.json']));
  for (const k of keys.filter(k => /\.(jsx|mjs)$/.test(k))) {
    try { parseAst(decode(files[k]), { lang: 'jsx' }); } catch (e) { check(false, `${name}: ${k} does not parse: ${e.message.split('\n')[0]}`); }
  }
  const page = decode(files['app/page.jsx']), components = keys.filter(k => k.startsWith('components/'));
  for (const c of components) check(page.includes(`from '@/components/${path.basename(c, '.jsx')}';`), `${name}: page imports ${c}`);
  const assets = path.join(dir, 'assets'), count = fs.existsSync(assets) ? fs.readdirSync(assets, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).length : 0;
  check(keys.filter(k => k.startsWith('public/assets/')).length === count, `${name}: all ${count} assets copied`);
  if (failed === before) await same(files, fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), name);
  console.log(`${failed === before ? 'ok  ' : 'FAIL'} ${name}: ${components.length} components, ${keys.length} files, ${Date.now() - started} ms`);
  return files;
}

// Renders app/page.jsx with React and compares it with the <body> of index.html
async function same(files, html, name) {
  const bundle = await rolldown({
    input: '/v/app/page.jsx', logLevel: 'silent',
    plugins: [{
      name: 'memory',
      resolveId(id) {
        if (id === 'next/script') return '\0script';
        if (id.startsWith('@/')) return `/v/${id.slice(2)}.jsx`;
        if (id.startsWith('/v/')) return id;
        if (/^react(-dom)?(\/|$)/.test(id)) return { id, external: true };
        return null;
      },
      load(id) {
        if (id === '\0script') return { code: 'export default function Script() { return null; }', moduleType: 'js' };
        if (id.startsWith('/v/')) return { code: decode(files[id.slice(3)]), moduleType: 'jsx' };
        return null;
      },
    }],
  });
  const { output } = await bundle.generate({ format: 'cjs', exports: 'named' });
  await bundle.close();
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output[0].code)(web, module, module.exports);
  const rendered = parseFragment(renderToStaticMarkup(React.createElement(module.exports.default)));
  const body = parse(html).childNodes.find(n => n.tagName === 'html').childNodes.find(n => n.tagName === 'body');
  const want = elements(body), got = elements(rendered);
  const text = n => (n.nodeName === '#text' ? n.value : n.nodeName === '#comment' || /^(script|noscript)$/.test(n.tagName) ? '' : (n.tagName === 'template' ? n.content : n).childNodes.map(text).join(''));
  check(text(body).replace(/\s+/g, '') === text(rendered).replace(/\s+/g, ''), `${name}: same text`);
  check(want.length === got.length, `${name}: ${got.length} elements, index.html has ${want.length}`);
  let shown = 0;
  for (let i = 0; i < Math.min(want.length, got.length) && shown < 5; i++) {
    const a = describe(want[i], true), b = describe(got[i], false);
    if (a !== b) { check(false, `${name}: element ${i}\n    want ${a.slice(0, 300)}\n    got  ${b.slice(0, 300)}`); shown++; }
  }
}

function elements(root) {
  const out = [];
  (function walk(n) {
    for (const c of n.tagName === 'template' ? n.content.childNodes : n.childNodes ?? []) {
      if (!c.tagName || /^(script|noscript)$/.test(c.tagName)) continue;
      if (c.tagName === 'link' && c.attrs.some(a => a.name === 'rel' && a.value === 'preload')) continue; // React's own image preloads
      out.push(c); walk(c);
    }
  })(root);
  return out;
}

function describe(el, original) {
  const attrs = [];
  for (const a of el.attrs) {
    const name = a.prefix ? `${a.prefix}:${a.name}` : a.name;
    if (original && (/^on/i.test(name) || !/^([A-Za-z_][\w-]*|xlink:\w+|xml:\w+|xmlns:xlink)$/.test(name))) continue;
    if (real && name === 'class') continue;
    let value = a.value;
    if (name === 'class') value = value.trim().split(/\s+/).join(' ');
    else if (name === 'style') value = value.replace(/\s+/g, '').replace(/;$/, '').replace(/url\((['"]?)(?:\.\/)?assets\//g, 'url($1/assets/').toLowerCase();
    else if (BOOL.has(name) && !(name === 'hidden' && value === 'until-found')) value = '';
    else if (original && /^(src|href|poster|xlink:href)$/.test(name)) value = value.replace(/^\s*(?:\.\/)?assets\//, '/assets/');
    else if (original && name === 'srcset') value = value.split(',').map(c => c.replace(/^(\s*)(?:\.\/)?assets\//, '$1/assets/')).join(',');
    attrs.push(`${name}=${JSON.stringify(value)}`);
  }
  return `<${el.tagName} ${attrs.sort().join(' ')}>`;
}
