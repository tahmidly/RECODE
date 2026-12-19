// node test/share.mjs: the public "Made with RECODE" page. Private until shared, stops on request, shows pictures only, passes the invite on.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { PNG } from 'pngjs';
import { openStore } from '../src/store.js';
import { createApp } from '../src/app.js';

let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-share-')), output = path.join(dir, 'output');
const store = openStore(path.join(dir, 'recode.db'));
const people = {}, join = (key, name) => { const id = store.signIn({ google: `g-${key}`, email: `${key}@example.com`, name, image: '', ref: null }); people[key] = { id, name, email: `${key}@example.com`, image: '' }; return id; };
const ann = join('ann', 'Ann Lee'), bob = join('bob', 'Bob Roy'), code = store.codeOf(ann);

// A real page: a picture 1440 wide and 3000 tall, so the crop and the scaling are tested for real.
const picture = (file, shade) => { const png = new PNG({ width: 1440, height: 3000 }); for (let y = 0; y < 3000; y++) for (let x = 0; x < 1440; x++) { const o = (y * 1440 + x) * 4; png.data[o] = shade + (x >> 5); png.data[o + 1] = y >> 4; png.data[o + 2] = 90; png.data[o + 3] = 255; } fs.writeFileSync(file, PNG.sync.write(png)); };
function design(owner, name, pictures = true) {
  const place = store.reserve({ id: owner, user: {} }); store.finish(place, name);
  fs.mkdirSync(path.join(output, name, 'report'), { recursive: true });
  fs.writeFileSync(path.join(output, name, 'index.html'), '<p>SECRET-CODE-MARK</p>');
  fs.writeFileSync(path.join(output, name, 'report/result.json'), JSON.stringify({ name, url: 'https://www.example.com/page', title: 'Example', checked: '2026-12-18T10:00:00.000Z', match: { 1440: 99.84, 1920: 99.1 } }));
  if (pictures) { picture(path.join(output, name, 'report/original-1440.png'), 40); picture(path.join(output, name, 'report/rebuilt-1440.png'), 45); }
}
design(ann, 'example-one'); design(ann, 'example-two'); design(ann, 'no-pictures', false);

const PORT = 4795, HOME = `http://localhost:${PORT}`;
const app = createApp({ port: PORT, appUrl: HOME, output, store, secret: 't', auth: { on: false, user: async req => people[/test_user=(\w+)/.exec(req.headers.cookie || '')?.[1]] || null }, convert: async () => ({}) });
await new Promise(r => app.listen(PORT, '127.0.0.1', r));
const BROWSER = 'Mozilla/5.0 (iPhone) Safari', FB = 'facebookexternalhit/1.1';
const ask = (method, url, { as, agent = BROWSER, cookie = '' } = {}) => fetch(HOME + url, { method, redirect: 'manual', headers: { origin: HOME, 'user-agent': agent, cookie: [as && `test_user=${as}`, cookie].filter(Boolean).join('; ') } });
const png = async res => PNG.sync.read(Buffer.from(await res.arrayBuffer()));

// ---------- Turning it on
check('a guest cannot share, and cannot tell it exists', (await ask('POST', '/api/designs/example-one/share')).status === 404);
check('another account cannot share it, and cannot tell it exists', (await ask('POST', '/api/designs/example-one/share', { as: 'bob' })).status === 404);
const made = await (await ask('POST', '/api/designs/example-one/share', { as: 'ann' })).json();
check('the owner gets a short random address', /^[a-z0-9]{9}$/.test(made.slug) && made.link === `${HOME}/d/${made.slug}` && made.views === 0 && !made.slug.includes('example'));
const again = await (await ask('POST', '/api/designs/example-one/share', { as: 'ann' })).json();
check('sharing again gives the same address', again.slug === made.slug);
const other = await (await ask('POST', '/api/designs/example-two/share', { as: 'ann' })).json();
check('another design gets its own address', other.slug !== made.slug);
check('a design without pictures cannot be shared', (await ask('POST', '/api/designs/no-pictures/share', { as: 'ann' })).status === 409);
{ const list = await (await ask('GET', '/api/projects', { as: 'ann' })).json(); check('the list carries the link and views of a shared design only', list.find(p => p.name === 'example-one').share.link === made.link && list.find(p => p.name === 'no-pictures').share === null); }

// ---------- The page
const page = await ask('GET', `/d/${made.slug}`), html = await page.text();
check('the page opens without signing in', page.status === 200 && /text\/html/.test(page.headers.get('content-type')));
check('the headline names the first name and the domain', html.includes('<h1>Ann turned example.com into clean code</h1>') && html.includes('99.8% match · HTML and CSS · 18 Dec 2026'));
check('the preview tags are complete', [`<meta property="og:title" content="Ann turned example.com into clean code">`, `<meta property="og:image" content="${HOME}/d/${made.slug}/og.png">`, `<meta property="og:url" content="${HOME}/d/${made.slug}">`, '<meta name="twitter:card" content="summary_large_image">', 'og:description" content="See the before and after. Made with RECODE'].every(t => html.includes(t)));
check('the page shows pictures and the sign-up button, and nothing is left unfilled', html.includes(`/d/${made.slug}/before.png`) && html.includes(`/d/${made.slug}/after.png`) && html.includes('href="/sign-in?next=/account"') && html.includes('Get 3 free builds') && !html.includes('{{') && !html.includes('<!--'));
check('no code, no file name, no internal name, no email, no last name', !html.includes('SECRET-CODE-MARK') && !html.includes('example-one') && !html.includes('style.css') && !html.includes('index.html') && !html.includes('/view/') && !html.includes('ann@example.com') && !html.includes('Lee'));
check('the page is marked for Bangla like the landing page', html.includes('/brand/bn.js') && html.includes('/brand/lang.js') && html.includes('data-lang-switch'));

// ---------- The invite travels with the page
const set = page.headers.get('set-cookie');
check('the owner\'s invite code is remembered for 30 days', new RegExp(`^recode_ref=${code}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`).test(set));
check('an earlier link is never replaced', (await ask('GET', `/d/${made.slug}`, { cookie: 'recode_ref=zzzzzzz' })).headers.get('set-cookie') === null);

// ---------- Counting
await ask('GET', `/d/${made.slug}`, { agent: FB }); await ask('GET', `/d/${made.slug}`, { agent: 'Googlebot/2.1' }); await ask('GET', `/d/${made.slug}`, { agent: 'Mozilla/5.0 spider' });
const views = async () => (await (await ask('GET', '/api/projects', { as: 'ann' })).json()).find(p => p.name === 'example-one').share.views;
check('people count, bots do not (3 visits by people so far)', await views() === 2);
check('the admin numbers count shared designs and views', (() => { const o = store.admin.overview(0); return o.shared === 2 && o.shareViews === 2; })());

// ---------- The pictures
let t = Date.now(); const og = await ask('GET', `/d/${made.slug}/og.png`), ogTime = Date.now() - t, ogPng = await png(og);
check('og.png is 1200 by 630 and made on the first request', og.status === 200 && og.headers.get('content-type') === 'image/png' && ogPng.width === 1200 && ogPng.height === 630);
t = Date.now(); const before = await ask('GET', `/d/${made.slug}/before.png`), beforeTime = Date.now() - t, b = await png(before), a = await png(await ask('GET', `/d/${made.slug}/after.png`));
check('before and after are the same size, 1200 wide, cut at the top', b.width === 1200 && a.width === 1200 && b.height === a.height && b.height === 1200 && html.includes('width="1200" height="1200"'));
check('the two pictures differ and the preview is not empty', b.data[0] !== a.data[0] && ogPng.data[(300 * 1200 + 300) * 4 + 1] > 0);
console.log(`     first og.png ${ogTime} ms, then before.png ${beforeTime} ms`);
check('only the three pictures are served', (await ask('GET', `/d/${made.slug}/index.html`)).status === 404 && (await ask('GET', `/d/${made.slug}/report/original-1440.png`)).status === 404 && (await ask('GET', '/d/nothere1/og.png')).status === 404);
check('the pictures are kept next to the report', ['share-before.png', 'share-after.png', 'share-og.png'].every(f => fs.existsSync(path.join(output, 'example-one/report', f))));
check('the pictures do not go into the ZIP', !fs.readFileSync(path.join(output, 'example-one/index.html'), 'utf8').includes('share-'));

// ---------- Turning it off
check('only the owner can turn it off', (await ask('DELETE', '/api/designs/example-one/share', { as: 'bob' })).status === 404 && (await ask('GET', `/d/${made.slug}`)).status === 200);
check('the owner turns it off', (await ask('DELETE', '/api/designs/example-one/share', { as: 'ann' })).status === 200);
const gone = await ask('GET', `/d/${made.slug}`), goneHtml = await gone.text();
check('a stopped page says so with 410, sets no cookie and is not indexed', gone.status === 410 && goneHtml.includes('This design is no longer shared') && gone.headers.get('set-cookie') === null && goneHtml.includes('content="noindex"') && !goneHtml.includes('Ann') && !goneHtml.includes('before.png'));
check('its pictures stop too', (await ask('GET', `/d/${made.slug}/og.png`)).status === 410 && (await ask('GET', `/d/${made.slug}/before.png`)).status === 410);
check('a stopped design shows no link in the list', (await (await ask('GET', '/api/projects', { as: 'ann' })).json()).find(p => p.name === 'example-one').share === null);
check('turning it on again gives the same address back', (await (await ask('POST', '/api/designs/example-one/share', { as: 'ann' })).json()).slug === made.slug && (await ask('GET', `/d/${made.slug}`)).status === 200);

// ---------- Deleting
check('a deleted design is no longer served', (await ask('POST', '/api/designs/example-one/delete', { as: 'ann' })).status === 200 && (await ask('GET', `/d/${made.slug}`)).status === 410);
check('restoring it does not turn the link back on', (await ask('POST', `/api/trash/example-one/restore`, { as: 'ann' })).status === 200 && (await ask('GET', `/d/${made.slug}`)).status === 410);
check('the owner can share it again and the address is the same', (await (await ask('POST', '/api/designs/example-one/share', { as: 'ann' })).json()).slug === made.slug);
await ask('POST', '/api/designs/example-two/delete', { as: 'ann' });
check('an erased design is gone for good', (await ask('POST', '/api/trash/example-two/erase', { as: 'ann' })).status === 200 && (await ask('GET', `/d/${other.slug}`)).status === 404);

app.close(); store.close(); fs.rmSync(dir, { recursive: true, force: true });
if (failed) { console.log(`${failed} failed`); process.exit(1); } console.log('All share checks passed');
