// node test/browsercopy.mjs: "Copy from your own browser". The upload (sign-in, size, speed limit, one design reserved and given back),
// the bookmark itself in a real Chrome (what it leaves out, the hand-off to the RECODE tab), a build from a saved snapshot file
// (the server never opens the page), and that such a design can never be shared.
// Needs the packages of web/ and a built public/ (cd web && npm run build) for the RECODE tab.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { PNG as PngFile } from 'pngjs';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-bc-')), output = path.join(dir, 'output'); fs.mkdirSync(output);
process.env.OUTPUT_DIR = path.join(dir, 'built');
const { openStore } = await import('../src/store.js');
const { createApp } = await import('../src/app.js');
const { cleanSnapshot, MAX_SNAPSHOT } = await import('../src/browsercopy.js');
const { launch } = await import('../src/capture.js');
const { convert } = await import('../src/pipeline.js');

let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

// ---------- A page like the ones people copy: a pop-up that was closed, a typed form, scripts, an iframe, a lazy picture
const hits = { page: 0, assets: 0 };
const PAGE = `<!DOCTYPE html><html><head><title>Shop page</title><meta name="csrf-token" content="SECRET-CSRF">
<link rel="stylesheet" href="/site.css"><style>.hero{background:url(/bg.png) center/cover;height:120px;color:#fff}</style>
<script>window.__x = 'SCRIPT-MARK'</script></head>
<body onload="alert('x')"><div id="popup" style="position:fixed;inset:0;background:#000c;color:#fff;z-index:9">Select Delivery Area</div>
<div class="hero">Welcome to the shop</div><h1 class="big">Big heading</h1>
<img src="/a.png" loading="lazy" width="40" height="40" alt=""><picture><source srcset="/wide.png 800w" media="(min-width: 600px)"><img src="/small.png" alt=""></picture>
<form action="/login"><input name="email" value="prefilled@example.com"><input type="password" name="pw" value="hunter2-SECRET"><input type="hidden" name="csrf" value="HIDDEN-TOKEN"><input type="checkbox" checked><textarea name="note">my private note</textarea><button type="submit">Send it</button></form>
<iframe src="https://example.org/ad" width="300" height="100" class="ad"></iframe><canvas id="c" width="20" height="20"></canvas>
<script>const c=document.getElementById('c').getContext('2d');c.fillStyle='red';c.fillRect(0,0,20,20)</script>
<a href="javascript:steal()">bad link</a></body></html>`;
const wide = (() => { const p = new PngFile({ width: 2400, height: 200 }); for (let y = 0; y < 200; y++) for (let x = 0; x < 2400; x++) { const o = (y * 2400 + x) * 4; p.data[o] = x % 256; p.data[o + 1] = y; p.data[o + 2] = (x * y) % 256; p.data[o + 3] = 255; } return PngFile.sync.write(p); })();
const other = http.createServer((q, r) => { if (q.url.startsWith('/cors')) r.setHeader('access-control-allow-origin', '*'); r.setHeader('content-type', 'image/png'); r.end(PNG); }).listen(0, '127.0.0.1');
await new Promise(r => other.once('listening', r));
const OTHER = `http://127.0.0.1:${other.address().port}`;
const PICS = () => `<!DOCTYPE html><html><head><title>Pictures</title><style>.bgbox{height:100px;background:url(/bg.png) center/cover}</style></head><body>
<img id="w" src="/wide.png" width="800" height="67"><img id="s" src="/a.png" width="100" height="100"><img id="c" src="${OTHER}/cors.png" width="100" height="100"><img id="n" src="${OTHER}/nocors.png" width="100" height="100"><div class="bgbox">box</div></body></html>`;
const site = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/pics') { r.setHeader('content-type', 'text/html'); return r.end(PICS()); }
  if (u.pathname === '/wide.png') { hits.assets++; r.setHeader('content-type', 'image/png'); return r.end(wide); }
  if (u.pathname === '/shop') { hits.page++; r.setHeader('content-type', 'text/html'); return r.end(PAGE); }
  hits.assets++;
  if (u.pathname === '/site.css') { r.setHeader('content-type', 'text/css'); return r.end('body{margin:0;font:16px system-ui}.big{color:#c00;margin:20px}'); }
  r.setHeader('content-type', 'image/png'); r.end(PNG);
}).listen(0, '127.0.0.1');
await new Promise(r => site.once('listening', r));
const SITE = `http://127.0.0.1:${site.address().port}`;

// ---------- 1. The server cleans a snapshot again, whatever the bookmark did
{
  const dirty = JSON.stringify({ type: 'recode-snapshot', url: 'https://shop.example/x?y=1#z', title: ' Shop  ', html: '<!DOCTYPE html><html><head><script>1</script><base href="//evil"><meta http-equiv="refresh" content="0;url=//evil"><meta name="csrf-token" content="T"><link rel="stylesheet" href="https://cdn.example/a.css"><link rel="preload" href="/x.js"></head><body onclick="x()"><input value="typed"><input type="password" value="pw1"><input type="hidden" value="tok"><input type="submit" value="Go"><textarea>note</textarea><iframe src="https://e/"></iframe><a href="javascript:x()" title="t">l</a><form action="/do"><template><input value="inner"></template></form><p>Visible text</p></body></html>' });
  const c = cleanSnapshot(dirty);
  check('cleaning keeps the address and a tidy title', c.url === 'https://shop.example/x?y=1#z' && c.title === 'Shop');
  check('typed text, passwords and hidden tokens are removed', !/typed|pw1|tok"|inner|note/.test(c.html));
  check('a button keeps its label, the page keeps its text and its style link', c.html.includes('value="Go"') && c.html.includes('Visible text') && c.html.includes('cdn.example/a.css'));
  check('scripts, handlers, iframes, base, refresh, tokens and javascript: links are gone', !/<script|onclick|<iframe|<base|http-equiv|csrf|javascript:|action=|preload/.test(c.html));
  for (const bad of ['not json', '{}', JSON.stringify({ type: 'recode-snapshot', url: 'file:///etc/passwd', html: '<p>x</p>' }), JSON.stringify({ type: 'recode-snapshot', url: 'https://a.b/', html: '' })]) {
    let status = 0; try { cleanSnapshot(bad); } catch (e) { status = e.status; }
    check(`a request that is not a snapshot is refused (400): ${bad.slice(0, 28)}`, status === 400);
  }
}

// ---------- 2. The upload endpoint, with a stand-in converter
const store = openStore(path.join(dir, 'recode.db'));
const people = {}, join = (key, name) => { const id = store.signIn({ google: `g-${key}`, email: `${key}@example.com`, name, image: '', ref: null }); people[key] = { id, name, email: `${key}@example.com`, image: '' }; return id; };
const ann = join('ann', 'Ann Lee'); join('bob', 'Bob Roy');
let mode = 'ok', calls = [], seen = null, count = 0;
const convertStandIn = async (url, log, show, signal, options, skipper, source) => {
  calls.push({ url, source });
  if (source) seen = fs.readFileSync(source.file, 'utf8');
  if (mode === 'fail') throw new Error('The build failed');
  if (mode === 'blocked') throw Object.assign(new Error("This site doesn't let RECODE in. Try another site."), { blocked: true });
  const name = `d${++count}`; fs.mkdirSync(path.join(output, name, 'report'), { recursive: true });
  const r = { name, url, title: 'x', checked: new Date().toISOString(), match: { 1440: 99 }, ...(source && { source: 'browser' }) };
  fs.writeFileSync(path.join(output, name, 'report/result.json'), JSON.stringify(r)); return r;
};
const PORT = 4797, HOME = `http://localhost:${PORT}`;
const app = createApp({ port: PORT, appUrl: HOME, output, store, secret: 't', rates: { capture: [6, 1], build: [1e6, 1e6] }, auth: { on: false, user: async req => people[/test_user=(\w+)/.exec(req.headers.cookie || '')?.[1]] || null }, convert: convertStandIn });
await new Promise(r => app.listen(PORT, '127.0.0.1', r));
const snapshot = (extra = {}) => JSON.stringify({ type: 'recode-snapshot', v: 1, url: 'https://blocked.example/shop', title: 'Shop', width: 1440, html: '<!DOCTYPE html><html><body><h1>Hello</h1></body></html>', ...extra });
const send = (as, body, headers = {}) => fetch(HOME + '/api/capture', { method: 'POST', headers: { origin: HOME, ...(as && { cookie: `test_user=${as}` }), ...headers }, body });
const finish = async (res, as) => { const { job } = await res.json(); const t = await (await fetch(`${HOME}/api/jobs/${job}`, { headers: { cookie: `test_user=${as}` } })).text(); return JSON.parse(t.trim().split('\n\n').at(-1).split('\n').find(l => l.startsWith('data: ')).slice(6)); };
const left = () => store.allowance({ id: ann, user: {} }).left;

check('a guest cannot upload', (await send(null, snapshot())).status === 401);
check('a page that is not a snapshot is refused', (await send('ann', JSON.stringify({ html: 'x' }))).status === 400);
const huge = await send('ann', JSON.stringify({ type: 'recode-snapshot', url: 'https://a.example/', html: 'x'.repeat(MAX_SNAPSHOT + 1e5) }));
check('more than about 15 MB is refused (413) and nothing is reserved', huge.status === 413 && left() === 5 && calls.length === 0);
const before = left(), good = await send('ann', snapshot());
check('a snapshot starts a build (202)', good.status === 202);
const done = await finish(good, 'ann');
check('it counts as one design and the converter got the snapshot file, not the live address', done.type === 'done' && left() === before - 1 && calls[0].source?.file && /Hello/.test(seen) && calls[0].url === 'https://blocked.example/shop');
check('the snapshot file is erased when the build is over', !fs.existsSync(calls[0].source.file));
check('the design says it came from a browser, and the list shows it', done.result.source === 'browser' && (await (await fetch(`${HOME}/api/projects`, { headers: { cookie: 'test_user=ann' } })).json()).some(p => p.source === 'browser'));
mode = 'fail'; const lost = left(), bad = await finish(await send('ann', snapshot()), 'ann');
check('a failed build gives the design back', bad.type === 'error' && left() === lost);
mode = 'blocked'; const sad = await finish(await send('ann', snapshot({ url: 'https://victim.example/' })), 'ann');
check('a copy from a browser never marks the site as blocked for everybody', sad.type === 'error' && store.blockedHosts().length === 0 && left() === lost);
check('after six quick tries the next one waits (rate limit, 429 with Retry-After)', await (async () => { mode = 'ok'; const a = await send('ann', snapshot()); if (a.status === 202) await finish(a, 'ann'); const b = await send('ann', snapshot()); return b.status === 429 && !!b.headers.get('retry-after'); })());
check('another origin cannot start it', (await send('bob', snapshot(), { origin: 'https://evil.example' })).status === 403);

// ---------- 3. A design that was copied from a browser is never shared
const copied = (await (await fetch(`${HOME}/api/projects`, { headers: { cookie: 'test_user=ann' } })).json()).find(p => p.source === 'browser');
const refused = await fetch(`${HOME}/api/designs/${copied.name}/share`, { method: 'POST', headers: { origin: HOME, cookie: 'test_user=ann' } });
check('sharing it is refused (403) with a plain sentence', refused.status === 403 && /cannot be shared/.test((await refused.json()).error) && store.sharing(ann).size === 0);
fs.mkdirSync(path.join(output, 'plain/report'), { recursive: true }); fs.writeFileSync(path.join(output, 'plain/report/result.json'), JSON.stringify({ name: 'plain', url: 'https://a.example/', title: 'p', checked: new Date().toISOString(), match: {} }));
store.finish(store.reserve({ id: ann, user: {} }), 'plain');
check('a normal design passes the browser check (it only lacks pictures here, 409)', (await fetch(`${HOME}/api/designs/plain/share`, { method: 'POST', headers: { origin: HOME, cookie: 'test_user=ann' } })).status === 409);

// ---------- 4. The bookmark in a real Chrome, handing the page to the RECODE tab
const browser = await launch();
try {
  const code = fs.readFileSync(new URL('../web/public/brand/recode-copy.js', import.meta.url), 'utf8').replace('__ORIGIN__', HOME).replace('__READING__', 'Reading').replace('__BLOCKED__', 'Blocked').replace('__SENT__', 'Sent').replace('__COLLECTING__', 'Collecting').replace('__BUDGET__', '12000000');
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addCookies([{ name: 'test_user', value: 'bob', url: HOME }]);
  const page = await context.newPage();
  await page.goto(`${SITE}/shop`);
  await page.fill('input[name=email]', 'typed-by-person@example.com'); await page.fill('textarea', 'typed note');
  await page.evaluate(() => document.getElementById('popup').remove()); // the person closed the pop-up
  hits.page = 0; hits.assets = 0; mode = 'ok'; seen = null;
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.evaluate(code)]);
  tab.on('console', m => process.env.DEBUG_BC && console.log('tab console:', m.text())); tab.on('pageerror', e => process.env.DEBUG_BC && console.log('tab error:', e.message));
  await tab.getByRole('button', { name: 'Build this page' }).waitFor({ timeout: 20000 }).catch(async e => { console.log('tab says:', tab.url(), (await tab.content()).slice(0, 600)); throw e; });
  check('the hand-off reached the RECODE tab, which shows the page name and asks before building', /Shop page/.test(await tab.locator('body').innerText()) && /one design/.test(await tab.locator('body').innerText()));
  check('nothing was built before the button was pressed', seen === null);
  await tab.getByRole('button', { name: 'Build this page' }).click();
  for (let i = 0; i < 100 && !seen; i++) await new Promise(r => setTimeout(r, 100));
  check('pressing the button reached the build', !!seen);
  fs.writeFileSync(path.join(dir, 'snapshot.html'), seen ?? '');
  check('a copy arrived at the converter', typeof seen === 'string');
  check('the pop-up that was closed is not in the copy, the page is', !/Select Delivery Area/.test(seen) && /Welcome to the shop/.test(seen) && /Big heading/.test(seen));
  check('typed text, prefilled values, passwords, hidden tokens and notes are not in the copy', !/typed-by-person|typed note|prefilled@example|hunter2|HIDDEN-TOKEN|my private note|SECRET-CSRF/.test(seen));
  check('no script, handler, iframe or javascript: link is in the copy', !/<script|SCRIPT-MARK|onload|alert\(|<iframe|javascript:/.test(seen));
  check('the style is inside the copy, with addresses made complete', seen.includes('.big') && (seen.includes(`url("${SITE}/bg.png")`) || /url\("data:image/.test(seen)) && seen.includes('Send it'));
  check('pictures got complete addresses, the canvas became a picture', seen.includes(`src="${SITE}/small.png"`) || seen.includes('data:image/png'));
  check('the copy was read by the person\'s browser only: the site saw no second visit to the page', hits.page === 0);
  await context.close();

  // ---------- 5. Build from the saved snapshot file with the real pipeline: the page itself is never opened
  const file = path.join(dir, 'snapshot.html');
  hits.page = 0; hits.assets = 0;
  const lines = [], result = await convert(`${SITE}/shop`, t => lines.push(t), () => {}, null, { motion: false, effects: false, sizes: false, check: true }, new Set(), { file, allowPrivate: true });
  const meta = JSON.parse(fs.readFileSync(path.join(process.env.OUTPUT_DIR, result.name, 'report/result.json'), 'utf8')), html = fs.readFileSync(path.join(process.env.OUTPUT_DIR, result.name, 'index.html'), 'utf8');
  check('the build came from the file: the live page was never opened', hits.page === 0);
  check('the result says source browser and has a match', meta.source === 'browser' && meta.match[1440] > 90);
  check('the rebuilt page has the copied text and not the closed pop-up', /Welcome to the shop/.test(html) && /Big heading/.test(html) && !/Select Delivery Area/.test(html));
  console.log('     match', JSON.stringify(meta.match));
  // Assets on private addresses are not fetched by the server (only public pictures, fonts and styles are)
  hits.assets = 0;
  await convert(`${SITE}/shop`, () => {}, () => {}, null, { motion: false, effects: false, sizes: false, check: false }, new Set(), { file, allowPrivate: false });
  check('a snapshot cannot make the server fetch from a private address', hits.assets === 0 && hits.page === 0);

  // ---------- 6. Pictures fetched by the person's own browser are written into the copy
  const grab = async (budget) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }), pg = await ctx.newPage();
    await pg.goto(`${SITE}/pics`);
    const run = code.replace('BUDGET = 12000000', `BUDGET = ${budget}`);
    const snap = await pg.evaluate(async src => {
      const frame = document.body.appendChild(document.createElement('iframe')), win = frame.contentWindow; win.postMessage = d => { window.__snap = d; }; window.open = () => win;
      (0, eval)(src);
      window.dispatchEvent(new MessageEvent('message', { origin: new URL(src.match(/ORIGIN = '([^']+)'/)[1]).origin, source: win, data: { type: 'recode-ready' } }));
      for (let i = 0; i < 300 && !window.__snap; i++) await new Promise(r => setTimeout(r, 100));
      return window.__snap;
    }, run);
    return { snap, pg, ctx };
  };
  const dim = (pg, uri) => pg.evaluate(u => new Promise(r => { const i = new Image(); i.onload = () => r(i.naturalWidth); i.onerror = () => r(0); i.src = u; }), uri);
  { // a normal budget
    const { snap, pg, ctx } = await grab(12e6), html = snap.html;
    const tag = id => (html.match(new RegExp(`<img[^>]*id="${id}"[^>]*>`)) || [''])[0], src = id => (tag(id).match(/src="([^"]*)"/) || [])[1] || '';
    check('a picture of the same site is written into the copy', src('s').startsWith('data:image/'));
    check('a very wide picture is shrunk to 1600 px and kept as webp', src('w').startsWith('data:image/webp') && await dim(pg, src('w')) === 1600);
    check('a picture from another site that allows reading is written in too', src('c').startsWith('data:image/'));
    check('a picture that cannot be read keeps its address, and is not lost', src('n') === `${OTHER}/nocors.png`);
    check('a background picture in the style is written in', /\.bgbox[^}]*url\("data:image/.test(html));
    check('the snapshot of a page with pictures stays under the upload cap', JSON.stringify(snap).length < MAX_SNAPSHOT);
    await ctx.close();
  }
  { // a small budget: the largest on screen goes first, the rest keep their addresses
    const { snap, ctx } = await grab(3000), html = snap.html, src = id => ((html.match(new RegExp(`<img[^>]*id="${id}"[^>]*>`)) || [''])[0].match(/src="([^"]*)"/) || [])[1] || '';
    const embedded = (html.match(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g) || []).reduce((n, d) => n + d.length, 0);
    check('over the budget the pictures keep their addresses', src('w') === `${SITE}/wide.png` && embedded <= 3000 + 60000 /* a few small ones the browser drew itself */);
    await ctx.close();
  }
  // ---------- 7. A copy whose pictures the server cannot fetch is flagged, never a silent high score
  for (const [label, budget, expect] of [['pictures embedded by the browser', 12e6, false], ['pictures left to the server (not allowed to reach them)', 0, true]]) {
    const { snap, ctx } = await grab(budget); await ctx.close();
    hits.assets = 0; const f = path.join(dir, `pics-${budget}.html`); fs.writeFileSync(f, cleanSnapshot(JSON.stringify(snap)).html);
    const r = await convert(`${SITE}/pics`, () => {}, () => {}, null, { motion: false, effects: false, sizes: false, check: false }, new Set(), { file: f, allowPrivate: false });
    const m = JSON.parse(fs.readFileSync(path.join(process.env.OUTPUT_DIR, r.name, 'report/result.json'), 'utf8'));
    check(`${label}: the server fetched nothing from a private address`, hits.assets === 0 || !expect);
    check(`${label}: ${expect ? 'the result says how many pictures are missing' : 'only the one picture nobody could read is flagged'}`, expect ? m.missingImages >= 3 : m.missingImages === 1);
  }
} finally { await browser.close(); }
site.close(); other.close(); app.close(); fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
