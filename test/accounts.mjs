// node test/accounts.mjs [picture folder]: every rule about accounts, limits and payments, then the pages in a browser.
// Google, bKash and the converter are stand-ins, so nothing is charged and nothing leaves this computer.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { openStore } from '../src/store.js';
import { launch } from '../src/capture.js';

const PORT = 4655, HOME = `http://localhost:${PORT}`, DAY = 864e5, shots = process.argv[2];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-')), output = path.join(tmp, 'output'); fs.mkdirSync(output);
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
  convert: async (url, log) => { log('Opening'); if (slow) await new Promise(r => setTimeout(r, slow)); if (broken) throw new Error('The page did not open'); return design(`design-${++made}`, url); },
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

for (const [plan, amount, n] of [['starter', 99, 5], ['plus', 299, 10], ['pro', 1000, 30]]) {
  people[plan] = { id: `user_${plan}`, name: plan, email: '', image: '', admin: false }; const v = visitor(plan), before = Object.keys(bank).length; const where = await v.buy(plan); clock += 1000;
  let done = 0, last; for (let i = 0; i <= n; i++) { last = await v.convert(); if (last.name) { done++; if ((await v.get(`/api/zip/${last.name}`)).status !== 200) done = -99; } }
  check(`${plan}: ৳${amount} gives ${n} designs and every download`, where === '/account?payment=paid' && bank[`pay${before + 1}`].amount === amount && done === n && last.status === 402);
}
const starter = visitor('starter'); await starter.buy('starter'); let pays = (await starter.me()).payments;
check('paying again adds 30 days after the current ones', pays.length === 2 && Math.max(...pays.map(p => p.starts)) === Math.min(...pays.map(p => p.ends)));
await starter.buy('plus'); clock += 1000; check('a bigger plan starts now', (await starter.me()).plan === 'plus' && (await starter.me()).left === 10);
const replay = Object.keys(bank).at(-1), ends = (await starter.me()).ends; await fetch(`${HOME}/api/pay/callback?paymentID=${replay}&status=success`, { redirect: 'manual' }); check('opening the payment link twice counts once', (await starter.me()).ends === ends);
const plus = visitor('plus'); clock += 31 * DAY; me = await plus.me(); check('after 30 days the plan ends', me.plan === 'free' && me.left === 0);
const mine = (await (await plus.get('/api/projects')).json())[0].name; check('designs stay, and what was downloaded can be downloaded again', (await plus.get(`/api/files/${mine}/css`)).status === 200 && (await plus.get(`/api/zip/${mine}`)).status === 200);

// ---------- Owner and other sites
const owner = visitor('owner'); me = await owner.me(); const seen = (await (await owner.get('/api/projects')).json()).map(p => p.name);
check('the site owner has no limits and keeps the older designs, not those of users', me.left === null && seen.includes('older-design') && !seen.includes(a2.name));
check('older designs stay hidden from everyone else', (await ben.get('/api/files/older-design/html')).status === 404);
check('other websites cannot use the app', (await fetch(`${HOME}/api/convert`, { method: 'POST', headers: { origin: 'http://evil.test', cookie: 'test_user=owner' }, body: '{}' })).status === 403);
check('another host name is refused', (await new Promise(ok => http.get({ port: PORT, host: '127.0.0.1', path: '/api/me', headers: { host: 'evil.test' } }, r => ok(r.statusCode)))) === 403);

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
await p.click('[aria-label=Close]'); await p.goto(`${HOME}/studio`); await p.waitForTimeout(500); await snap(p, 'studio-start'); await p.fill('#studio-url', 'example.com'); await p.click('button:has-text("Convert page")'); await p.waitForSelector('dialog[open] >> text=Sign in to unlock');
await p.goto(`${HOME}/account?plan=plus`); await p.waitForURL('**/sign-in?next=*'); check('choosing a plan asks a guest to sign in, then returns to it', decodeURIComponent(p.url()).endsWith('/account?plan=plus')); await p.waitForTimeout(300); await snap(p, 'sign-in');
await p.click('text=Continue with Google'); await p.waitForSelector('[role=alert]'); check('without Clerk keys the button says so', (await p.textContent('[role=alert]')).includes('not connected yet'));

p = await browse('cara'); for (let i = 0; i < 3; i++) { await p.goto(`${HOME}/studio`); await p.fill('#studio-url', 'example.com'); await p.click('button:has-text("Convert page")'); await p.waitForSelector('text=Full report'); }
check('signed in, the live preview has its CSS', await (async () => { await p.waitForTimeout(700); return (await p.frames()[1].evaluate(() => getComputedStyle(document.querySelector('h1')).color)) === 'rgb(1, 2, 3)'; })()); await snap(p, 'studio-free');
const [d] = await Promise.all([p.waitForEvent('download'), p.click('a:has-text("ZIP")')]); check('the first ZIP downloads', /design-\d+\.zip/.test(d.suggestedFilename())); await p.waitForTimeout(1900);
await p.goto(HOME); await p.waitForSelector('.account-badge'); await p.click('.account-badge'); await snap(p, 'landing-badge'); await p.evaluate(() => document.querySelector('#pricing').scrollIntoView({ behavior: 'instant' })); await p.waitForTimeout(600); await p.keyboard.press('Escape'); await snap(p, 'pricing');
await p.goto(`${HOME}/account`); await p.waitForSelector('text=My designs'); await p.waitForTimeout(300); await snap(p, 'account'); await p.locator('[aria-label^="Download design"]').last().click(); await p.waitForSelector('dialog[open] >> text=Choose a plan'); await snap(p, 'gate-upgrade');
await p.click('[aria-label=Close]'); await p.locator('button:has-text("Pay with bKash")').first().click(); await p.waitForURL('**/account?payment=paid'); await p.waitForSelector('text=Your plan is ready'); await p.waitForTimeout(300); await snap(p, 'paid');
for (const [u, n] of [['/', 'landing'], ['/account', 'account'], ['/sign-in', 'sign-in'], ['/studio', 'studio']]) { const m = await browse(u === '/sign-in' ? null : 'cara', { width: 390, height: 844 }); await m.goto(HOME + u); await m.waitForTimeout(900); check(`${u} fits a phone`, await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await snap(m, `phone-${n}`); if (n === 'landing') { await m.evaluate(() => document.querySelector('.plans').scrollIntoView({ behavior: 'instant' })); await m.waitForTimeout(500); await snap(m, 'phone-pricing'); } }
check(`no script errors ${errors.join(' | ')}`, !errors.length);
await b.close(); app.closeAllConnections(); app.close(); store.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log('ALL PASSED');
