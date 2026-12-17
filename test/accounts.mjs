// node test/accounts.mjs [picture folder]: every rule about accounts, limits and payments, then the pages in a browser.
// Google, bKash and the converter are stand-ins, so nothing is charged and nothing leaves this computer.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { unzipSync } from 'fflate';
import { createApp } from '../src/app.js';
import { openStore } from '../src/store.js';
import { launch } from '../src/capture.js';

const PORT = 4655, HOME = `http://localhost:${PORT}`, DAY = 864e5, shots = process.argv[2];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-')), output = path.join(tmp, 'output'); fs.mkdirSync(output);
const PIC = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
let clock = Date.now(), made = 0, broken = false, slow = 0;

function design(name, url = 'https://example.com/') {
  const dir = path.join(output, name); for (const d of ['css', 'js', 'report']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<!DOCTYPE html>\n<html><head><link rel="stylesheet" href="css/style.css"></head>\n<body><h1>Hello</h1></body></html>');
  fs.writeFileSync(path.join(dir, 'css/style.css'), 'h1 { color: rgb(1, 2, 3); }');
  fs.writeFileSync(path.join(dir, 'report.html'), '<h1>Report</h1>');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  for (const w of [1920, 1440, 768, 390]) fs.writeFileSync(path.join(dir, `report/rebuilt-${w}.png`), png);
  const r = { name, url, title: 'Example page', checked: new Date(clock + made).toISOString(), match: { 1920: 99.9, 1440: 99.8, 768: 99.1, 390: 98.7 }, scroll: { match: 99 } };
  fs.writeFileSync(path.join(dir, 'report/result.json'), JSON.stringify(r)); return r;
}
design('older-design');

const people = { ana: { id: 'user_ana', name: 'Ana Test', email: 'ana@example.com', image: '', admin: false }, ben: { id: 'user_ben', name: 'Ben Test', email: 'ben@example.com', image: '', admin: false }, owner: { id: 'user_owner', name: 'Site Owner', email: 'owner@example.com', image: '', admin: true } };
const bank = {}; let bankMode = 'good';
const pay = {
  create: async o => { const id = `pay${Object.keys(bank).length + 1}`; bank[id] = o; return { id, url: `${HOME}/api/pay/callback?paymentID=${id}&status=success` }; },
  execute: async id => { if (bankMode === 'timeout') throw new Error('timeout'); return { done: bankMode !== 'refused', amount: bankMode === 'wrong' ? 1 : bank[id].amount, currency: 'BDT', invoice: bank[id].invoice, trxId: `TRX${id}` }; },
  query: async id => (bankMode === 'timeout' ? { done: false } : { done: bankMode === 'late', amount: bank[id].amount, currency: 'BDT', invoice: bank[id].invoice, trxId: `TRX${id}` }),
};
const store = openStore(path.join(tmp, 'test.db'), () => clock);
const app = createApp({
  port: PORT, appUrl: HOME, output, store, secret: 'test', pay, recheck: async n => JSON.parse(fs.readFileSync(path.join(output, n, 'report/result.json'))),
  auth: { key: null, user: async req => people[/test_user=(\w+)/.exec(req.headers.cookie || '')?.[1]] || null },
  findPages: async (url, { signal }) => (slow && await new Promise(r => setTimeout(r, slow)), signal.aborted) ? Promise.reject(new Error('replaced')) : ({ url, title: 'Example', limit: 50, pages: [url, `${url}about`, `${url}bad`, `${url}contact`].map((u, i) => ({ url: u, similar: i === 3 ? [`${url}shop/a`, `${url}shop/b`] : [] })) }),
  convert: async (url, log, show, signal) => { log('Opening the page in Chrome'); log('Reading the page at 768px'); log('Comparing with the original'); log('Match: 1920px 99.9%, 1440px 99.8%, 768px 99.1%, 390px 98.7%'); show(PIC, 'Rebuilt page', 1440); if (slow) await new Promise((r, no) => { setTimeout(r, slow); signal?.addEventListener('abort', () => no(new Error('closed'))); }); if (broken || url.endsWith('/bad')) throw new Error('The page did not open'); return design(`design-${++made}`, url); },
});
await new Promise(r => app.listen(PORT, '127.0.0.1', r));

// One visitor with a cookie jar
function visitor(name) {
  const jar = name ? { test_user: name } : {};
  const ask = async (method, url, body) => {
    const res = await fetch(HOME + url, { method, redirect: 'manual', headers: { origin: HOME, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) });
    const set = res.headers.get('set-cookie'); if (set) { const [k, v] = set.split(';')[0].split('='); jar[k] = v; }
    return res;
  };
  const v = { jar, get: u => ask('GET', u), post: (u, b) => ask('POST', u, b || {}), put: (u, b) => ask('PUT', u, b), me: async () => (await ask('GET', '/api/me?full')).json() };
  v.convert = async (url = 'https://example.com') => {
    const res = await v.post('/api/convert', { url }), data = await res.json(); if (!res.ok) return { status: res.status, ...data };
    const text = await (await v.get(`/api/jobs/${data.job}`)).text(), last = JSON.parse(text.trim().split('\n\n').at(-1).slice(6)); return { status: res.status, ...(last.result || { failed: last.text }) };
  };
  v.buy = async plan => { const { url } = await (await v.post(`/api/pay/${plan}`)).json(); return (await fetch(url, { redirect: 'manual' })).headers.get('location'); };
  return v;
}
const check = (text, ok) => { assert.ok(ok, text); console.log('ok  ', text); };

// ---------- Guest
const guest = visitor(), first = await guest.convert();
check('a guest makes one design', first.status === 202 && first.locked);
check('a guest reads the HTML', (await guest.get(`/api/files/${first.name}/html`)).status === 200);
const css = await guest.get(`/api/files/${first.name}/css`); check('the CSS is locked and asks for a sign-in', css.status === 401 && (await css.json()).reason === 'signin');
check('the preview address does not give the CSS away', (await guest.get(`${first.base}css/style.css`)).status === 404 && (await guest.get(first.base)).status === 404 && (await guest.get(`/output/${first.name}/css/style.css`)).status === 404);
check('the preview address gives the picture', (await guest.get(`${first.base}report/rebuilt-1440.png`)).status === 200);
check('a changed preview address is refused', (await guest.get(`${first.base.replace('/view/p', '/view/f')}css/style.css`)).status === 404);
check('a guest cannot save, measure or download', (await guest.put(`/api/files/${first.name}/html`, 'x')).status === 401 && (await guest.post(`/api/recheck/${first.name}`)).status === 401 && (await guest.get(`/api/zip/${first.name}`)).status === 401);
const second = await guest.convert(); check('a second guest design asks for a sign-in', second.status === 401 && second.reason === 'signin');
check('a guest cannot pay', (await guest.post('/api/pay/starter')).status === 401);

// ---------- Free
guest.jar.test_user = 'ana'; const ana = guest; let me = await ana.me();
check('the guest design moves into the new account', me.plan === 'free' && me.used === 1 && me.left === 2);
check('signed in, the CSS opens', (await ana.get(`/api/files/${first.name}/css`)).status === 200);
const a2 = await ana.convert(), a3 = await ana.convert(), a4 = await ana.convert();
check('free stops after 3 designs', a2.name && a3.name && a4.status === 402 && a4.reason === 'upgrade');
const zip = await ana.get(`/api/zip/${a2.name}`); check('free downloads one design', zip.status === 200 && zip.headers.get('content-type') === 'application/zip');
check('the same design can be downloaded again', (await ana.get(`/api/zip/${a2.name}`)).status === 200);
check('another design needs a plan', (await ana.get(`/api/zip/${a3.name}`)).status === 402);
const ben = visitor('ben');
check('other people cannot see or change it', (await ben.get(`/api/files/${a2.name}/html`)).status === 404 && (await ben.put(`/api/files/${a2.name}/css`, 'x')).status === 404 && (await ben.get(`/api/zip/${a2.name}`)).status === 404 && (await (await ben.get('/api/projects')).json()).length === 0);
broken = true; const bad = await ben.convert(); broken = false; check('a failed conversion costs nothing', bad.failed && (await ben.me()).used === 0);
slow = 300; const two = await Promise.all([ben.convert(), ben.convert()]); slow = 0; check('two clicks at once make one design', two.filter(x => x.name).length === 1 && two.some(x => x.status === 409));
check('addresses inside the network are refused', (await ben.convert('http://127.0.0.1:4600')).status === 400 && (await ben.convert('http://169.254.169.254/latest')).status === 400 && (await ben.convert('http://[::1]/')).status === 400);

// ---------- Payments
check('an unknown plan is refused', (await ana.post('/api/pay/gold')).status === 404);
let { url } = await (await ana.post('/api/pay/starter')).json(); const cancelled = url.replace('status=success', 'status=cancel');
check('cancelling changes nothing', (await fetch(cancelled, { redirect: 'manual' })).headers.get('location') === '/account?payment=cancelled' && (await ana.me()).plan === 'free');
check('a cancelled payment cannot be used later', (await fetch(url, { redirect: 'manual' })).headers.get('location') === '/account?payment=cancelled' && (await ana.me()).plan === 'free');
bankMode = 'refused'; check('a refused payment gives no plan', (await ana.buy('starter')) === '/account?payment=checking' && (await ana.me()).plan === 'free');
bankMode = 'wrong'; check('a wrong amount gives no plan', (await ana.buy('pro')) === '/account?payment=checking' && (await ana.me()).plan === 'free');
bankMode = 'timeout'; check('no answer from bKash shows as being checked', (await ana.buy('starter')) === '/account?payment=checking');
bankMode = 'late'; me = await ana.me(); check('it is picked up at the next visit', me.plan !== 'free'); bankMode = 'good';
check('an invented payment does nothing', (await fetch(`${HOME}/api/pay/callback?paymentID=nope&status=success`, { redirect: 'manual' })).headers.get('location') === '/account?payment=failed');

for (const [plan, amount, n] of [['starter', 99, 5], ['plus', 299, 20]]) {
  people[plan] = { id: `user_${plan}`, name: plan, email: '', image: '', admin: false }; const v = visitor(plan), before = Object.keys(bank).length; const where = await v.buy(plan); clock += 1000;
  let done = 0, last; for (let i = 0; i <= n; i++) { last = await v.convert(); if (last.name) { done++; if ((await v.get(`/api/zip/${last.name}`)).status !== 200) done = -99; } }
  check(`${plan}: ৳${amount} gives ${n} designs and every download`, where === '/account?payment=paid' && bank[`pay${before + 1}`].amount === amount && done === n && last.status === 402);
}
// ---------- Premium: no limit, and whole websites
people.pro = { id: 'user_pro', name: 'Pia Premium', email: 'pia@example.com', image: '', admin: false };
const pro = visitor('pro'), SITE = ['https://example.com/', 'https://example.com/about', 'https://example.com/bad', 'https://example.com/contact'], site = { url: SITE[0], title: 'Example', pages: SITE };
const until = async test => { for (let i = 0; i < 150; i++) { if (await test()) return true; await new Promise(r => setTimeout(r, 30)); } return false; };
const sitesOf = async v => (await v.get('/api/sites')).json(), states = async v => (await sitesOf(v))[0].pages.map(p => p.status).join(), still = async v => !/waiting|building/.test(await states(v));
check('whole websites need Premium', (await pro.post('/api/site', site)).status === 402 && (await pro.post('/api/site/scan', { url: SITE[0] })).status === 402 && (await visitor().post('/api/site', site)).status === 401);
await pro.buy('pro'); clock += 1000; let many = 0; for (let i = 0; i < 35; i++) if ((await pro.convert()).name) many++;
check('Premium has no limit', many === 35 && (await pro.me()).left === null && (await pro.me()).sites);
const scan = await (await pro.post('/api/site/scan', { url: 'example.com' })).json(); check('Premium finds the pages of a website', JSON.parse((await (await pro.get(`/api/jobs/${scan.job}`)).text()).trim().split('\n\n').at(-1).slice(6)).result.pages.length === 4);
slow = 200; const look = async u => (await (await pro.post('/api/site/scan', { url: u })).json()).job, l1 = await look('https://example.com/shop/'), l2 = await look('https://example.com/shop/'), l3 = await look('https://example.com/other/'); slow = 0;
const ending = async id => (await (await pro.get(`/api/jobs/${id}`)).text()).trim().split('\n\n').at(-1);
check('searching again joins the running search, and another website replaces it', l1 === l2 && l1 !== l3 && (await ending(l1)).includes('error') && (await ending(l3)).includes('done'));
check('pages of another website, inside the network, or too many are refused', (await pro.post('/api/site', { ...site, pages: ['https://example.org/'] })).status === 400 && (await pro.post('/api/site', { url: 'http://127.0.0.1/', pages: ['http://127.0.0.1/'] })).status === 400 && (await pro.post('/api/site', { ...site, pages: Array.from({ length: 51 }, (_, i) => `https://example.com/${i}`) })).status === 400);
slow = 150; const s1 = await (await pro.post('/api/site', site)).json(); check('a second website waits for the first', (await pro.post('/api/site', site)).status === 409);
await until(async () => (await sitesOf(pro))[0].live?.picture); const shot = (await sitesOf(pro))[0].live; check('a running build shows its steps and a picture, only to its owner', shot.log.length > 2 && (await pro.get(shot.picture.src)).headers.get('content-type') === 'image/png' && (await ben.get(shot.picture.src)).status === 404);
const between = await ben.convert(); check('other people get their turn while a website is built', between.name && (await states(pro)).includes('waiting'));
check('one bad page does not stop the website', await until(async () => await states(pro) === 'done,done,failed,done'));
check('only its owner sees a website', (await sitesOf(ben)).length === 0 && (await ben.get(`/api/site/${s1.id}/zip`)).status === 404 && (await ben.post(`/api/site/${s1.id}/stop`)).status !== 200);
const whole = unzipSync(new Uint8Array(await (await pro.get(`/api/site/${s1.id}/zip`)).arrayBuffer())); check('one ZIP holds every page', ['index.html', 'about.html', 'contact.html', 'css/about.css'].every(f => whole[f]));
await pro.post(`/api/site/${s1.id}/continue`); check('a failed page can be tried again', (await states(pro)).split(',')[2] !== 'failed' && await until(() => still(pro)));
const s2 = await (await pro.post('/api/site', site)).json(); await pro.post(`/api/site/${s2.id}/stop`); await until(() => still(pro)); check('a website can be stopped', (await sitesOf(pro)).find(x => x.id === s2.id).pages.some(p => p.status === 'stopped')); slow = 0;
check('pages of a website are marked in the list of designs', (await (await pro.get('/api/projects')).json()).filter(p => p.inSite).length >= 3);

const starter = visitor('starter'); await starter.buy('starter'); let pays = (await starter.me()).payments;
check('paying again adds 30 days after the current ones', pays.length === 2 && Math.max(...pays.map(p => p.starts)) === Math.min(...pays.map(p => p.ends)));
await starter.buy('plus'); clock += 1000; check('a bigger plan starts now', (await starter.me()).plan === 'plus' && (await starter.me()).left === 20);
const replay = Object.keys(bank).at(-1), ends = (await starter.me()).ends; await fetch(`${HOME}/api/pay/callback?paymentID=${replay}&status=success`, { redirect: 'manual' }); check('opening the payment link twice counts once', (await starter.me()).ends === ends);
const plus = visitor('plus'); clock += 31 * DAY; me = await plus.me(); check('after 30 days the plan ends', me.plan === 'free' && me.left === 0);
const mine = (await (await plus.get('/api/projects')).json())[0].name; check('designs stay, and what was downloaded can be downloaded again', (await plus.get(`/api/files/${mine}/css`)).status === 200 && (await plus.get(`/api/zip/${mine}`)).status === 200);

// ---------- Owner and other sites
const owner = visitor('owner'); me = await owner.me(); const seen = (await (await owner.get('/api/projects')).json()).map(p => p.name);
const own = await owner.convert(), list = (await (await owner.get('/api/projects')).json()).map(p => p.name);
check('the site owner has no limits and sees only their own designs', me.left === null && !seen.length && list.length === 1 && list[0] === own.name);
check('local folders without an owner stay hidden from everyone', (await ben.get('/api/files/older-design/html')).status === 404 && (await owner.get('/api/files/older-design/html')).status === 404);
check('other websites cannot use the app', (await fetch(`${HOME}/api/convert`, { method: 'POST', headers: { origin: 'http://evil.test', cookie: 'test_user=owner' }, body: '{}' })).status === 403);
check('another host name is refused', (await new Promise(ok => http.get({ port: PORT, host: '127.0.0.1', path: '/api/me', headers: { host: 'evil.test' } }, r => ok(r.statusCode)))) === 403);

// ---------- Payments by hand: Send Money, then the owner approves
people.dina = { id: 'user_dina', name: 'Dina Test', email: 'dina@example.com', image: '', admin: false };
const HAND = `http://localhost:${PORT + 1}`, hand = createApp({ port: PORT + 1, appUrl: HAND, output, store, secret: 'test', pay: null, number: '01700000000', recheck: async () => {}, auth: { key: null, user: async req => people[/test_user=(\w+)/.exec(req.headers.cookie || '')?.[1]] || null }, findPages: async () => {}, convert: async () => {} });
await new Promise(r => hand.listen(PORT + 1, '127.0.0.1', r));
const by = async (who, method, u, body) => { const r = await fetch(HAND + u, { method, headers: { origin: HAND, cookie: `test_user=${who}` }, body: body && JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
const good = { sender: '+8801711-111111', trx: '9c71a2b3de' };
check('the bKash number is shown to signed-in people', (await by('dina', 'GET', '/api/me?full')).data.payTo === '01700000000');
check('a wrong number or transaction ID is refused', (await by('dina', 'POST', '/api/pay/plus', { ...good, sender: '123' })).status === 400 && (await by('dina', 'POST', '/api/pay/plus', { ...good, trx: 'x' })).status === 400);
check('a reported payment opens nothing yet', (await by('dina', 'POST', '/api/pay/plus', good)).status === 201 && (await by('dina', 'GET', '/api/me?full')).data.plan === 'free');
check('one payment at a time, and a transaction counts once', (await by('dina', 'POST', '/api/pay/plus', { ...good, trx: 'AAAA1111BB' })).status === 409 && (await by('ana', 'POST', '/api/pay/plus', good)).status === 409);
const sale = (await by('owner', 'GET', '/api/sales')).data[0]; check('the owner sees who paid', sale.trx === '9C71A2B3DE' && sale.sender === '01711111111' && sale.buyer.includes('dina@example.com') && (await by('owner', 'GET', '/api/me')).data.toCheck === 1);
check('customers cannot see or approve payments', (await by('dina', 'GET', '/api/sales')).status === 404 && (await by('dina', 'POST', `/api/sales/${sale.id}/approve`)).status === 404 && (await by('dina', 'GET', '/api/me')).data.plan === 'free');
await by('owner', 'POST', `/api/sales/${sale.id}/reject`); check('a rejected payment opens nothing and can be sent again', (await by('dina', 'GET', '/api/me')).data.plan === 'free' && (await by('dina', 'POST', '/api/pay/plus', good)).status === 201);
const again = (await by('owner', 'GET', '/api/sales')).data.find(x => x.status === 'review'); await by('owner', 'POST', `/api/sales/${again.id}/approve`); await by('owner', 'POST', `/api/sales/${again.id}/approve`); const dina = (await by('dina', 'GET', '/api/me?full')).data; check('approving opens the plan once', dina.plan === 'plus' && dina.designs === 20 && dina.payments.filter(x => x.status === 'paid').length === 1);
check('a transaction that was approved once cannot be approved again', (await by('owner', 'POST', `/api/sales/${sale.id}/approve`)).status === 409);

// ---------- The pages
const b = await launch(), errors = [];
async function browse(user, size = { width: 1440, height: 900 }) {
  const ctx = await b.newContext({ viewport: size, reducedMotion: 'reduce' }); if (user) await ctx.addCookies([{ name: 'test_user', value: user, url: HOME }]);
  const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); return p;
}
const snap = async (p, name) => { if (shots) await p.screenshot({ path: path.join(shots, `acc-${name}.png`) }); };
clock += DAY; people.cara = { id: 'user_cara', name: 'Cara Test', email: 'cara@example.com', image: '', admin: false };

let p = await browse(); await p.goto(HOME); await p.waitForSelector('.account-sign-in'); await snap(p, 'landing-guest');
await p.fill('#page-url', 'example.com'); await p.click('.convert-form button'); await p.waitForSelector('text=Full report'); await p.waitForTimeout(400); await snap(p, 'studio-guest');
check('guest studio: CSS never reaches the page', !(await p.content()).includes('rgb(1, 2, 3)'));
await p.click('button:has-text("style.css")'); await p.waitForSelector('text=Continue with Google'); await snap(p, 'studio-locked');
await p.click('button:has-text("index.html")'); await p.click('a:has-text("ZIP")'); await p.waitForSelector('dialog[open]'); await snap(p, 'gate-signin');
await p.click('[aria-label=Close]'); await p.goto(`${HOME}/studio`); await p.waitForTimeout(500); await snap(p, 'studio-start'); await p.fill('#studio-url', 'example.com'); await p.click('button:has-text("Build page")'); await p.waitForSelector('dialog[open] >> text=Sign in to unlock');
await p.goto(`${HOME}/account?plan=plus`); await p.waitForURL('**/sign-in?next=*'); check('choosing a plan asks a guest to sign in, then returns to it', decodeURIComponent(p.url()).endsWith('/account?plan=plus')); await p.waitForTimeout(300); await snap(p, 'sign-in');
await p.click('text=Continue with Google'); await p.waitForSelector('[role=alert]'); check('without Clerk keys the button says so', (await p.textContent('[role=alert]')).includes('not connected yet'));

p = await browse('cara'); for (let i = 0; i < 3; i++) { await p.goto(`${HOME}/studio`); await p.waitForURL('**/account'); await p.fill('#site-url', 'example.com'); await p.click('button:has-text("Build page")'); await p.waitForSelector('text=Your page is ready'); } await snap(p, 'page-ready'); await p.click('text=Open in studio'); await p.waitForSelector('text=Full report');
check('signed in, the live preview has its CSS', await (async () => { await p.waitForTimeout(700); return (await p.frames()[1].evaluate(() => getComputedStyle(document.querySelector('h1')).color)) === 'rgb(1, 2, 3)'; })()); await snap(p, 'studio-free');
const [d] = await Promise.all([p.waitForEvent('download'), p.click('a:has-text("ZIP")')]); check('the first ZIP downloads', /design-\d+\.zip/.test(d.suggestedFilename())); await p.waitForTimeout(1900);
await p.goto(HOME); await p.waitForSelector('.account-badge'); await p.click('.account-badge'); await snap(p, 'landing-badge'); await p.evaluate(() => document.querySelector('#pricing').scrollIntoView({ behavior: 'instant' })); await p.waitForTimeout(600); await p.keyboard.press('Escape'); await snap(p, 'pricing');
await p.goto(`${HOME}/account`); await p.waitForSelector('text=Recent designs'); await p.waitForTimeout(500); await snap(p, 'account');
for (const [name, at] of [['Designs', 'designs'], ['Plan', 'plans'], ['Account', 'profile']]) { await p.click(`aside nav a:has-text("${name}")`); await p.waitForTimeout(300); await snap(p, `dash-${at}`); check(`dashboard: ${name} has its own page`, p.url().endsWith(`/account/${at}`) && (await p.textContent('h1')) === name); }
await p.goBack(); check('dashboard: the back button works', (await p.textContent('h1')) === 'Plan'); await p.goto(`${HOME}/account/payments`); await p.waitForSelector('[role=table]'); check('older addresses still work', (await p.textContent('h1')) === 'Plan'); await p.goto(`${HOME}/account/designs`); await p.waitForSelector('[aria-label^="Download design"]'); await p.fill('[type=search]', 'zzz'); check('dashboard: search filters the designs', (await p.locator('[aria-label^="Download design"]').count()) === 0); await p.fill('[type=search]', ''); await p.waitForTimeout(100); await p.locator('[aria-label^="Download design"]').last().click(); await p.waitForSelector('dialog[open] >> text=Choose a plan'); await snap(p, 'gate-upgrade');
await p.click('text=See plans from'); await p.waitForURL('**/account/plans'); await p.locator('button:has-text("Pay ৳99 with")').click(); await p.waitForURL('**/account?payment=paid'); await p.waitForSelector('text=Your plan is ready'); await p.waitForTimeout(300); await snap(p, 'paid');
p = await browse('cara'); await p.goto(`${HOME}/account`); await p.click('label:has-text("Whole website")'); await snap(p, 'overview-site'); await p.fill('#site-url', 'example.com'); await p.click('button:has-text("Find pages")'); await p.waitForSelector('dialog[open] >> text=Get Premium'); await snap(p, 'gate-premium');
await p.click('text=See Premium'); await p.waitForURL('**/account?plan=pro'); await p.waitForSelector('button:has-text("Pay ৳999")'); await snap(p, 'premium'); await p.click('button:has-text("Pay ৳999")'); await p.waitForURL('**/account?payment=paid'); await p.waitForSelector('text=4 pages on example.com'); await snap(p, 'choose'); await p.click('button:has-text("Cancel")'); slow = 2500; await p.fill('#site-url', 'example.com/mid/'); await p.click('button:has-text("Find pages")'); await p.waitForTimeout(600); await p.reload(); await p.waitForSelector('text=4 pages on example.com', { timeout: 8000 }); slow = 0; check('reloading during a search goes on with it', true); await p.click('button:has-text("Cancel")'); await p.fill('#site-url', 'example.com'); await p.click('button:has-text("Find pages")'); await p.waitForSelector('text=4 pages on example.com'); await p.goto(`${HOME}/account/websites`); await p.waitForSelector('text=4 pages on example.com'); check('after paying, the website the visitor wanted goes on', true);
await p.click('button:has-text("2 similar")'); await p.click('text="/shop/a"'); await p.waitForSelector('button:has-text("Build 5 pages")'); await snap(p, 'similar'); check('similar pages are folded and can be added', true); await p.click('text="/shop/a"');
slow = 2500; await p.click('button:has-text("Build 4 pages")'); await p.waitForSelector('text=Page 2 of 4', { timeout: 20000 }); await p.waitForSelector('.live-picture'); await snap(p, 'building'); check('the build is shown live', (await p.textContent('main')).includes('Compare with the original')); await p.waitForSelector('text=3 of 4 pages are ready', { timeout: 20000 }); await snap(p, 'ready'); await p.click('aside nav a:has-text("Designs")'); await p.waitForURL('**/account/designs'); await p.waitForSelector('text=3 of 4 pages'); await p.locator('tbody tr').first().locator('td').nth(2).click(); await p.waitForSelector('text=Open in studio'); check('clicking a row shows its details', await p.locator('img[alt^="Original"]').count() === 1); await p.waitForSelector('[aria-label^="Build the missing pages"]'); await snap(p, 'built'); slow = 0;
const [w] = await Promise.all([p.waitForEvent('download'), p.click('[aria-label="Download website example.com"]')]); check('the website ZIP downloads', w.suggestedFilename() === 'example.com.zip');
await p.goto(`${HOME}/account/websites`); await p.waitForSelector('#site-url'); await p.click('label:has-text("Only this link")'); await p.waitForSelector('button:has-text("Build page")'); await snap(p, 'one-link'); await p.fill('#site-url', 'example.com/one'); await p.click('button:has-text("Build page")'); await p.waitForSelector('text=Your page is ready'); check('only this link builds one page', true); await p.click('button:has-text("New build")');
slow = 6000; const before = (await (await p.request.get(`${HOME}/api/me`)).json()).used; await p.click('label:has-text("Only this link")'); await p.fill('#site-url', 'example.com/long'); await p.click('button:has-text("Build page")'); await p.waitForSelector('.live-picture'); await snap(p, 'page-building');
const other = await p.context().newPage(); await other.goto(`${HOME}/studio`); await other.waitForSelector('button:has-text("Cancel")'); check('another tab shows the running build', (await other.textContent('#building')).includes('example.com'));
await other.click('button:has-text("Cancel")'); await other.waitForSelector('#site-url', { timeout: 3000 }); await p.waitForSelector('#site-url', { timeout: 3000 }); check('a build can be cancelled and gives the design back', (await (await p.request.get(`${HOME}/api/me`)).json()).used === before); await other.close();
await p.click('label:has-text("Whole website")'); await p.fill('#site-url', 'example.com'); await p.click('button:has-text("Find pages")'); slow = 0; await p.waitForSelector('text=4 pages on example.com', { timeout: 9000 }); slow = 6000; await p.click('button:has-text("Build 4 pages")'); await p.waitForSelector('.live-picture'); await p.click('button:has-text("Cancel")'); await p.waitForSelector('#site-url', { timeout: 4000 }); check('a website can be cancelled in the middle of a page', true); slow = 0; await p.goto(`${HOME}/account/websites`); await p.waitForSelector('#site-url'); await snap(p, 'build-form');
for (const [u, n] of [['/', 'landing'], ['/account', 'account'], ['/account/designs', 'designs'], ['/account/plans', 'plans'], ['/account/websites', 'websites'], ['/account/payments', 'payments'], ['/account/profile', 'profile'], ['/sign-in', 'sign-in'], ['/studio', 'studio']]) { const m = await browse(u === '/sign-in' ? null : 'cara', { width: 390, height: 844 }); await m.goto(HOME + u); await m.waitForTimeout(900); check(`${u} fits a phone`, await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await snap(m, `phone-${n}`); if (n === 'landing') { await m.evaluate(() => document.querySelector('.plans').scrollIntoView({ behavior: 'instant' })); await m.waitForTimeout(500); await snap(m, 'phone-pricing'); } }
people.emil = { id: 'user_emil', name: 'Emil Test', email: 'emil@example.com', image: '', admin: false };
for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) { p = await browse('emil', size); const s = size.width < 500 ? 'phone-' : ''; await p.goto(`${HAND}/account/plans`); await p.click('button:has-text("Pay ৳299")'); await p.waitForSelector('dialog[open] >> text=01700000000'); await snap(p, `${s}pay`); }
await p.fill('[name=sender]', '01811111111'); await p.fill('[name=trx]', 'bad'); await p.click('text=Submit payment'); await p.waitForSelector('dialog [role=alert]'); await p.fill('[name=trx]', '8k22xy77zz'); await p.click('text=Submit payment'); await p.waitForSelector('text=We are checking your payment'); await snap(p, 'pay-sent');
const boss = await browse('owner'); await boss.goto(`${HAND}/account/sales`); await boss.waitForSelector('text=8K22XY77ZZ'); await snap(boss, 'sales'); await boss.click('button:has-text("Approve")'); await boss.waitForSelector('text=No payments to check'); await p.reload(); await p.waitForSelector('text=You have used 0 of 20 designs'); check('paying by hand works on the pages', true);
check(`no script errors ${errors.join(' | ')}`, !errors.length);
await b.close(); hand.closeAllConnections(); hand.close(); app.closeAllConnections(); app.close(); store.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log('ALL PASSED');
