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
import { PAID } from '../src/plans.js';
import { launch } from '../src/capture.js';
import { createQueue } from '../src/queue.js';
// The line checks below are written for one build at a time; the server runs a few side by side (checked first).
process.env.BUILDS_AT_ONCE = '1';
{
  const q = createQueue(3), started = [], hold = () => new Promise(r => setTimeout(r, 150));
  const items = [1, 2, 3, 4].map(n => q.add(async () => { started.push(n); await hold(); return n; }));
  await new Promise(r => setTimeout(r, 50));
  const first = [...started], fourth = q.place(items[3]);
  await Promise.all(items.map(i => i.result));
  if (first.join() !== '1,2,3' || fourth.ahead !== 1 || started.join() !== '1,2,3,4') throw new Error('three builds should run side by side, the fourth waits');
}
import { createSignIn } from '../src/signin.js';
import { createMail } from '../src/mail.js';
import { verify as codeEmail } from '../src/emails.js';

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
const asked = [], skipped = []; // what the converter was told to leave out
const app = createApp({
  rates: { build: [1e6, 1e6] }, // the plan tests build in a row, much faster than a person
  port: PORT, appUrl: HOME, output, store, secret: 'test', pay, recheck: async n => JSON.parse(fs.readFileSync(path.join(output, n, 'report/result.json'))),
  auth: { on: false, user: async req => people[/test_user=(\w+)/.exec(req.headers.cookie || '')?.[1]] || null },
  findPages: async (url, { signal }) => (slow && await new Promise(r => setTimeout(r, slow)), signal.aborted) ? Promise.reject(new Error('replaced')) : ({ url, title: 'Example', limit: 50, pages: [url, `${url}about`, `${url}bad`, `${url}contact`].map((u, i) => ({ url: u, similar: i === 3 ? [`${url}shop/a`, `${url}shop/b`] : [] })) }),
  convert: async (url, log, show, signal, options, skipper) => { asked.push(options); log('Opening the page in Chrome'); log('Reading the page at 768px'); log('Comparing with the original'); log('Match: 1920px 99.9%, 1440px 99.8%, 768px 99.1%, 390px 98.7%'); show(PIC, 'Rebuilt page', 1440); if (slow) await new Promise((r, no) => { setTimeout(r, slow); skipper?.addEventListener('skip', e => { skipped.push(...e.detail); if (e.detail.includes('check')) r(); }); signal?.addEventListener('abort', () => no(new Error('closed'))); }); if (broken || url.endsWith('/bad')) throw new Error('The page did not open'); return design(`design-${++made}`, url); },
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
    const text = await (await v.get(`/api/jobs/${data.job}`)).text(), last = JSON.parse(text.trim().split('\n\n').at(-1).split('\n').find(l => l.startsWith('data: ')).slice(6)); return { status: res.status, ...(last.result || { failed: last.text }) };
  };
  v.buy = async plan => { const { url } = await (await v.post(`/api/pay/${plan}`)).json(); return (await fetch(url, { redirect: 'manual' })).headers.get('location'); };
  return v;
}
const check = (text, ok) => { assert.ok(ok, text); console.log('ok  ', text); };

// ---------- Guest
// Building needs an account. Visitors could make one design before that rule, so a design of that time is put in place by hand.
function oldGuestDesign(id) { const who = { id: `guest:${id}`, user: {}, admin: true }, r = design(`guest-${++made}`); store.finish(store.reserve(who), r.name); return r.name; }
const guest = visitor(), count = made, refused = await guest.convert('http://127.0.0.1:4600');
check('a guest cannot build, and nothing is looked up or started', refused.status === 401 && refused.reason === 'signin' && refused.error === 'Sign in with Google to build a page.' && made === count);
check('a guest cannot search for pages or build a website', (await guest.post('/api/site/scan', { url: 'http://127.0.0.1:4600' })).status === 401 && (await guest.post('/api/site', { url: 'http://127.0.0.1:4600', pages: [] })).status === 401);
check('a guest has no designs to use', (await guest.me()).left === 0);
oldGuestDesign(guest.jar.recode_guest); const [first] = await (await guest.get('/api/projects')).json(); check('an older guest design is still there, locked', first?.locked === true);
check('a guest reads the HTML', (await guest.get(`/api/files/${first.name}/html`)).status === 200);
const css = await guest.get(`/api/files/${first.name}/css`); check('the CSS is locked and asks for a sign-in', css.status === 401 && (await css.json()).reason === 'signin');
check('the preview address does not give the CSS away', (await guest.get(`${first.base}css/style.css`)).status === 404 && (await guest.get(first.base)).status === 404 && (await guest.get(`/output/${first.name}/css/style.css`)).status === 404);
check('the preview address gives the picture', (await guest.get(`${first.base}report/rebuilt-1440.png`)).status === 200);
check('a changed preview address is refused', (await guest.get(`${first.base.replace('/view/p', '/view/f')}css/style.css`)).status === 404);
check('a guest cannot save, measure or download', (await guest.put(`/api/files/${first.name}/html`, 'x')).status === 401 && (await guest.post(`/api/recheck/${first.name}`)).status === 401 && (await guest.get(`/api/zip/${first.name}`)).status === 401 && (await guest.get(`/api/zip/${first.name}?format=next`)).status === 401);
check('a guest cannot pay', (await guest.post('/api/pay/starter')).status === 401);

// ---------- Free
guest.jar.test_user = 'ana'; const ana = guest; let me = await ana.me();
check('the guest design moves into the new account', me.plan === 'free' && me.used === 1 && me.left === 4);
check('signed in, the CSS opens', (await ana.get(`/api/files/${first.name}/css`)).status === 200);
// Ana also has two designs made for her by hand. Free gives 5 a month, so two more conversions fill it.
const older = who => { const r = design(`design-${++made}`); store.finish(store.reserve({ id: who, user: {}, admin: true }), r.name); return r; };
const a2 = older('user_ana'), a3 = older('user_ana'), a4 = await ana.convert(), a5 = await ana.convert(), a6 = await ana.convert();
check('free makes 5 designs a month', !!a4.name && !!a5.name && (await ana.me()).left === 0);
check('free stops after 5 designs in a month', a6.status === 402 && a6.reason === 'upgrade' && a6.error === 'You have used your free designs for this month.');
const zip = await ana.get(`/api/zip/${a2.name}`); check('free downloads a design', zip.status === 200 && zip.headers.get('content-type') === 'application/zip');
check('the same design can be downloaded again', (await ana.get(`/api/zip/${a2.name}`)).status === 200);
{ const plain = await ana.get(`/api/zip/${a2.name}?format=html`); check('HTML and CSS is the format asked for by name too', plain.status === 200 && plain.headers.get('content-disposition').includes(`"${a2.name}.zip"`)); }
check('an unknown download format is refused and counts nothing', (await ana.get(`/api/zip/${a2.name}?format=vue`)).status === 400 && (await ana.get(`/api/zip/${a3.name}?format=vue`)).status === 400);
for (const d of [a3, a4, a5, first]) await ana.get(`/api/zip/${d.name}`);
check('free downloads 5 designs a month', (await ana.me()).downloadsLeft === 0);
check('a sixth download needs a plan', (await ana.get(`/api/zip/${older('user_ana').name}`)).status === 402);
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

for (const [plan, amount, n] of [['starter', 99, 10], ['plus', 299, 30]]) {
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
const scan = await (await pro.post('/api/site/scan', { url: 'example.com' })).json(); check('Premium finds the pages of a website', JSON.parse((await (await pro.get(`/api/jobs/${scan.job}`)).text()).trim().split('\n\n').at(-1).split('\n').find(l => l.startsWith('data: ')).slice(6)).result.pages.length === 4);
slow = 200; const look = async u => (await (await pro.post('/api/site/scan', { url: u })).json()).job, l1 = await look('https://example.com/shop/'), l2 = await look('https://example.com/shop/'), l3 = await look('https://example.com/other/'); slow = 0;
const ending = async id => (await (await pro.get(`/api/jobs/${id}`)).text()).trim().split('\n\n').at(-1);
check('searching again joins the running search, and another website replaces it', l1 === l2 && l1 !== l3 && (await ending(l1)).includes('error') && (await ending(l3)).includes('done'));
check('pages of another website, inside the network, or too many are refused', (await pro.post('/api/site', { ...site, pages: ['https://example.org/'] })).status === 400 && (await pro.post('/api/site', { url: 'http://127.0.0.1/', pages: ['http://127.0.0.1/'] })).status === 400 && (await pro.post('/api/site', { ...site, pages: Array.from({ length: 51 }, (_, i) => `https://example.com/${i}`) })).status === 400);
slow = 150; const s1 = await (await pro.post('/api/site', site)).json(); check('a second website waits for the first', (await pro.post('/api/site', site)).status === 409);
await until(async () => (await sitesOf(pro))[0].live?.picture); const shot = (await sitesOf(pro))[0].live; check('a running build shows its steps and a picture, only to its owner', shot.log.length > 2 && (await pro.get(shot.picture.src)).headers.get('content-type') === 'image/png' && (await ben.get(shot.picture.src)).status === 404);
people.eve = { id: 'user_eve', name: 'Eve Test', email: '', image: '', admin: false }; const eve = visitor('eve'); await eve.buy('starter'); const between = await eve.convert(); // a free build would wait behind Premium pages, so Eve has a paid plan too check('other paid people get their turn while a website is built', between.name && (await states(pro)).includes('waiting'));
check('one bad page does not stop the website', await until(async () => await states(pro) === 'done,done,failed,done'));
check('only its owner sees a website', (await sitesOf(ben)).length === 0 && (await ben.get(`/api/site/${s1.id}/zip`)).status === 404 && (await ben.post(`/api/site/${s1.id}/stop`)).status !== 200);
const whole = unzipSync(new Uint8Array(await (await pro.get(`/api/site/${s1.id}/zip`)).arrayBuffer())); check('one ZIP holds every page', ['index.html', 'about.html', 'contact.html', 'css/about.css'].every(f => whole[f]));
await pro.post(`/api/site/${s1.id}/continue`); check('a failed page can be tried again', (await states(pro)).split(',')[2] !== 'failed' && await until(() => still(pro)));
const s2 = await (await pro.post('/api/site', site)).json(); await pro.post(`/api/site/${s2.id}/stop`); await until(() => still(pro)); check('a website can be stopped', (await sitesOf(pro)).find(x => x.id === s2.id).pages.some(p => p.status === 'stopped')); slow = 0;
check('pages of a website are marked in the list of designs', (await (await pro.get('/api/projects')).json()).filter(p => p.inSite).length >= 3);

const starter = visitor('starter'); await starter.buy('starter'); let pays = (await starter.me()).payments;
check('paying again adds 30 days after the current ones', pays.length === 2 && Math.max(...pays.map(p => p.starts)) === Math.min(...pays.map(p => p.ends)));
await starter.buy('plus'); clock += 1000; check('a bigger plan starts now', (await starter.me()).plan === 'plus' && (await starter.me()).left === 30);
const replay = Object.keys(bank).at(-1), ends = (await starter.me()).ends; await fetch(`${HOME}/api/pay/callback?paymentID=${replay}&status=success`, { redirect: 'manual' }); check('opening the payment link twice counts once', (await starter.me()).ends === ends);
const plus = visitor('plus'); clock += 31 * DAY; me = await plus.me(); check('after 30 days the plan ends, and Free gives this month\'s designs', me.plan === 'free' && me.designs === 5 && me.left === 5 - me.used && !!me.renews);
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
const HAND = `http://localhost:${PORT + 1}`, hand = createApp({ port: PORT + 1, appUrl: HAND, output, store, secret: 'test', pay: null, number: '01700000000', recheck: async () => {}, auth: { on: false, user: async req => people[/test_user=(\w+)/.exec(req.headers.cookie || '')?.[1]] || null }, findPages: async () => {}, convert: async () => {} });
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
const again = (await by('owner', 'GET', '/api/sales')).data.find(x => x.status === 'review'); await by('owner', 'POST', `/api/sales/${again.id}/approve`); await by('owner', 'POST', `/api/sales/${again.id}/approve`); const dina = (await by('dina', 'GET', '/api/me?full')).data; check('approving opens the plan once', dina.plan === 'plus' && dina.designs === 30 && dina.payments.filter(x => x.status === 'paid').length === 1);
check('a transaction that was approved once cannot be approved again', (await by('owner', 'POST', `/api/sales/${sale.id}/approve`)).status === 409);

// ---------- The line: one build at a time for everybody
{
  for (const n of ['q1', 'q2', 'q3', 'q5', 'q6', 'q7']) people[n] = { id: `user_${n}`, name: n, email: `${n}@example.com`, image: '', admin: false };
  const [a, b, c] = ['q1', 'q2', 'q3'].map(visitor), start = async v => (await (await v.post('/api/convert', { url: 'https://example.com' })).json()).job, ahead = async (v, id) => { const r = await fetch(`${HOME}/api/jobs/${id}`), d = r.body.getReader(); let t = ''; for (let i = 0; i < 20 && !/"ahead":\d+/.test(t); i++) t += new TextDecoder().decode((await d.read()).value); await d.cancel(); return Number(/.*"ahead":(\d+)/s.exec(t)[1]); };
  slow = 2500; const ja = await start(a), jb = await start(b), jc = await start(c); await new Promise(r => setTimeout(r, 100));
  check('everybody sees how many are ahead', await ahead(a, ja) === 0 && await ahead(b, jb) === 1 && await ahead(c, jc) === 2);
  check('a second build for the same person is refused', (await b.post('/api/convert', { url: 'https://example.com/two' })).status === 409);
  await b.post(`/api/jobs/${jb}/cancel`); check('leaving the line moves the others up and gives the design back', await ahead(c, jc) === 1 && (await b.me()).used === 0);
  await (await c.get(`/api/jobs/${jc}`)).text(); check('the next one starts by itself', (await a.me()).used === 1 && (await c.me()).used === 1); 
  store.paid((() => { const id = store.newPayment('user_q2', PAID.pro); return id; })(), 'TRXQ2'); slow = 2500; await start(visitor('q5')); const site = async () => (await (await b.get('/api/sites')).json())[0];
  const made = await (await b.post('/api/site', { url: 'https://example.com/', title: 'Line', pages: ['https://example.com/', 'https://example.com/about'] })).json(); await new Promise(r => setTimeout(r, 100));
  check('a website waits in the same line', (await site()).queue?.ahead === 1 && (await b.post('/api/convert', { url: 'https://example.com' })).status === 409);
  await b.post(`/api/site/${made.id}/stop`); check('a waiting website can be cancelled and continued', (await site()).pages.every(x => x.status === 'stopped') && !(await site()).queue && (await b.post(`/api/site/${made.id}/continue`)).status === 202);
  slow = 0; for (let i = 0; i < 60 && !(await site()).pages.every(x => x.status === 'done'); i++) await new Promise(r => setTimeout(r, 100)); check('it is built when its turn comes', (await site()).pages.every(x => x.status === 'done')); slow = 0;
}

// ---------- What Cloudflare and browsers may keep
{
  const get = (u, h) => fetch(HOME + u, { headers: h }), rule = r => r.headers.get('cache-control'), home = await get('/'), html = await home.text(), link = /\/landing\/css\/recode\.css\?v=\w+/.exec(html)?.[0], hashed = /\/assets\/index-[\w-]+\.js/.exec(await (await get('/account')).text())[0];
  check('public files can be kept for a year, and a changed file gets a new address', link && rule(await get(link)).includes('immutable') && rule(await get(hashed)).includes('immutable') && !rule(await get('/landing/css/recode.css?v=old')).includes('immutable'));
  check('pages are asked for again, and an unchanged one is not sent twice', rule(home).includes('max-age=0') && (await get('/', { 'if-none-match': home.headers.get('etag') })).status === 304);
  const app = await get('/account', { cookie: 'test_user=ana' }), page = await app.text();
  check('the dashboard comes with its data and is never kept', rule(app) === 'no-store' && !app.headers.get('etag') && page.includes('window.__BOOT__') && page.includes('"projects"'));
  const away = await fetch(HOME + '/account/designs', { redirect: 'manual' });
  check('a visitor is sent to sign in by the server', away.status === 302 && away.headers.get('location') === '/sign-in?next=%2Faccount%2Fdesigns');
  const a = visitor('ana'), one = (await (await a.get('/api/projects')).json())[0], private_ = await Promise.all(['/api/me', '/api/projects', '/api/trash', `/api/files/${one.name}/html`, `${one.base}index.html`, '/nothing.css'].map(u => a.get(u)));
  check('accounts, designs and errors are never kept', private_.every(r => rule(r) === 'no-store'));
  check('files outside the website stay closed', (await get('/..%2f.env')).status === 404 && (await get('/%2e%2e/%2e%2e/.env')).status === 404 && (await get('/landing')).status === 404);
}

// ---------- Build options, skipping, and managing designs
{
  people.mia = { id: 'user_mia', name: 'Mia Test', email: 'mia@example.com', image: '', admin: false }; people.max = { id: 'user_max', name: 'Max Test', email: '', image: '', admin: false };
  const mia = visitor('mia'), max = visitor('max'), list = async v => (await (await v.get('/api/projects')).json()).map(x => x.name), bin = async v => (await (await v.get('/api/trash')).json()).list, wait = ms => new Promise(r => setTimeout(r, ms));
  store.paid(store.newPayment('user_mia', PAID.pro), 'TRXMIA');
  const start = async body => (await (await mia.post('/api/convert', { url: 'https://example.com', ...body })).json()).job, end = async id => (await (await mia.get(`/api/jobs/${id}`)).text());
  await end(await start({ options: { motion: false, check: false, other: false } })); check('turned off parts reach the converter, unknown ones do not', JSON.stringify(asked.at(-1)) === '{"motion":false,"effects":true,"sizes":true,"check":false}');
  slow = 8000; const t = Date.now(), job = await start(); await wait(100);
  check('only the owner can skip, and only real steps', (await max.post(`/api/jobs/${job}/skip`)).status === 404 && (await mia.post(`/api/jobs/${job}/skip`, { steps: ['write'] })).status === 400);
  await mia.post(`/api/jobs/${job}/skip`, { steps: ['sizes'] }); await mia.post(`/api/jobs/${job}/skip`); const log = await end(job);
  check('skipping ends the build early and keeps the design', Date.now() - t < 4000 && log.includes('"off":["sizes","effects","check"]') && log.includes('"type":"done"') && skipped.join() === 'sizes,effects,sizes,check'); slow = 0;
  const [one] = await list(mia), used = (await mia.me()).used, dir = path.join(output, one);
  check('other people cannot rename or delete a design', (await max.post(`/api/designs/${one}/rename`, { title: 'x' })).status === 404 && (await max.post(`/api/designs/${one}/delete`)).status === 404 && (await visitor().post(`/api/designs/${one}/delete`)).status === 404);
  await mia.post(`/api/designs/${one}/rename`, { title: '  My   shop ' }); check('a design can be renamed', (await (await mia.get('/api/projects')).json()).find(x => x.name === one).title === 'My shop' && (await mia.post(`/api/designs/${one}/rename`, { title: ' ' })).status === 400);
  await mia.post(`/api/designs/${one}/delete`); check('a deleted design is gone from the list, and still counts as used', !(await list(mia)).includes(one) && (await mia.me()).used === used && (await mia.get(`/api/files/${one}/html`)).status === 404 && (await mia.get(`/api/zip/${one}`)).status === 404);
  check('the trash belongs to its owner', (await bin(mia)).some(x => x.key === one && x.title === 'My shop') && !(await bin(max)).length && (await max.post(`/api/trash/${one}/restore`)).status === 404 && (await visitor().get('/api/trash')).status === 401);
  await mia.post(`/api/trash/${one}/restore`); check('a deleted design can be restored', (await list(mia)).includes(one) && !(await bin(mia)).length && (await mia.post(`/api/trash/${one}/erase`)).status === 404 && fs.existsSync(dir));
  await mia.post(`/api/designs/${one}/delete`); await mia.post(`/api/trash/${one}/erase`); check('deleting for good removes the files', !fs.existsSync(dir) && !(await bin(mia)).length && (await mia.me()).used === used);
  const site = async () => (await (await mia.get('/api/sites')).json())[0]; slow = 8000;
  const made2 = (await (await mia.post('/api/site', { url: 'https://example.com/', title: 'Shop', pages: ['https://example.com/', 'https://example.com/about'], options: { sizes: false } })).json()).id; await wait(200);
  check('a website that is being built cannot be deleted', (await mia.post(`/api/site/${made2}/delete`)).status === 409 && JSON.stringify((await site()).live.off) === '["sizes"]'); await mia.post(`/api/site/${made2}/skip`); slow = 0;
  for (let i = 0; i < 60 && !(await site()).pages.every(x => x.status === 'done'); i++) await wait(100); check('skipping works for a page of a website, and its options count for every page', (await site()).pages.every(x => x.status === 'done') && asked.slice(-2).every(x => x.sizes === false && x.check)); await wait(50);
  const names = (await site()).pages.map(x => x.name); await mia.post(`/api/site/${made2}/rename`, { title: 'My site' }); check('a website can be renamed, and its pages cannot be deleted one by one', (await site()).title === 'My site' && (await mia.post(`/api/designs/${names[0]}/delete`)).status === 409 && (await max.post(`/api/site/${made2}/delete`)).status === 404);
  await mia.post(`/api/site/${made2}/delete`); check('a deleted website takes its pages along', !(await site()) && !(await list(mia)).some(n => names.includes(n)) && (await bin(mia)).length === 1); await mia.post(`/api/trash/${made2}/restore`); check('and brings them back', (await site()).pages.length === 2 && names.every(async n => (await list(mia)).includes(n)));
  await mia.post(`/api/site/${made2}/delete`); check('the trash keeps designs for 30 days', !store.oldTrash(30).sites.includes(made2) && store.oldTrash(-1).sites.includes(made2)); await mia.post(`/api/trash/${made2}/erase`); check('a website is removed with all its files', names.every(n => !fs.existsSync(path.join(output, n))) && !(await bin(mia)).length);
  asked.length = 0;
}

// ---------- Email and password: no session until the email is confirmed with the code from the email
// The real sign-in, with an outbox in place of Resend. The store's clock makes codes old.
const MAILED = `http://localhost:${PORT + 2}`, mail = createMail({ local: true, key: '', print: () => {} });
const real = createApp({ port: PORT + 2, appUrl: MAILED, output, store, secret: 'test', pay: null, recheck: async () => {}, findPages: async () => {}, convert: async () => { throw new Error('not here'); }, auth: createSignIn({ appUrl: MAILED, adminEmail: 'boss@example.com', store, mail }) });
await new Promise(r => real.listen(PORT + 2, '127.0.0.1', r));
const codeFor = to => /\b\d{6}\b/.exec(mail.outbox.findLast(m => m.to === to)?.subject || '')?.[0];
const notCode = code => (code === '000000' ? '111111' : '000000');
async function send(u, body, cookie = '') {
  const res = await fetch(MAILED + u, { method: 'POST', headers: { origin: MAILED, 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json(), session: /recode_session=([^;,]+)/.exec(res.headers.get('set-cookie') || '')?.[1] };
}
const signedIn = async session => (await (await fetch(`${MAILED}/api/me`, { headers: { cookie: `recode_session=${session}` } })).json()).user;
{
  const pia = { email: 'pia@example.com', password: 'longenough1' }, WRONG = 'The code is not right or has expired. Check the email, or ask for a new code.';
  const made = await send('/auth/sign-up', { ...pia, name: 'Pia' }), code = codeFor(pia.email), sent = mail.outbox.at(-1);
  check('registering with a password gives no session, only the code step', made.status === 200 && made.body.verify === true && made.body.wait === 60 && !made.session);
  check('a 6-digit code is emailed, in HTML and plain text', /^\d{6}$/.test(code) && sent.subject === `${code} is your RECODE code` && sent.html.includes('https://recode.meer.men/brand/recode-icon.png') && sent.text.includes(code) && sent.text.includes('15 minutes'));
  check('only a hash of the code is kept', !store.emailCode(store.unconfirmed(pia.email).id).hash.includes(code));
  const early = await send('/auth/sign-in', pia), count = mail.outbox.length;
  check('signing in before confirming asks for the code again, without a session or a second email in the same minute', early.status === 200 && early.body.verify === true && !early.session && mail.outbox.length === count);
  const old = store.newSession(store.unconfirmed(pia.email).id);
  check('an unconfirmed account is not signed in and cannot build', !(await signedIn(old)) && (await fetch(`${MAILED}/api/convert`, { method: 'POST', headers: { origin: MAILED, cookie: `recode_session=${old}` }, body: '{"url":"https://example.com"}' })).status === 401);
  const wrong = await send('/auth/verify', { email: pia.email, code: notCode(code) }), nobody = await send('/auth/verify', { email: 'nobody@example.com', code });
  check('a wrong code is refused, and an unknown address gets the same answer', wrong.status === 400 && !wrong.session && wrong.body.error === WRONG && nobody.status === 400 && nobody.body.error === WRONG);
  check('a new code waits a minute', (await send('/auth/resend', { email: pia.email })).status === 429);
  clock += 61e3; const again = await send('/auth/resend', { email: pia.email }), fresh = codeFor(pia.email);
  check('then a new code is sent, and asking for an unknown address looks the same but sends nothing', again.status === 200 && again.body.wait === 60 && /^\d{6}$/.test(fresh) && (await send('/auth/resend', { email: 'nobody@example.com' })).body.wait === 60 && mail.outbox.every(m => m.to !== 'nobody@example.com'));
  const right = await send('/auth/verify', { email: pia.email, code: fresh });
  check('the right code starts the session', right.status === 200 && right.session && (await signedIn(right.session))?.email === pia.email);
  check('a code works once', (await send('/auth/verify', { email: pia.email, code: fresh })).status === 400);
  const back = await send('/auth/sign-in', pia);
  check('after that the password signs in at once', back.status === 200 && back.session && !back.body.verify && (await signedIn(back.session))?.email === pia.email);
  // Five wrong codes use a code up. A code ends after 15 minutes.
  const rafi = { email: 'rafi@example.com', password: 'longenough2', lang: 'bn' }; await send('/auth/sign-up', rafi); const rc = codeFor(rafi.email);
  check('the code email is in English on a Bangla page too', mail.outbox.at(-1).subject === `${rc} is your RECODE code` && mail.outbox.at(-1).html.includes('lang="en"'));
  for (let i = 0; i < 5; i++) await send('/auth/verify', { email: rafi.email, code: notCode(rc) });
  check('after 5 wrong codes even the right one is refused', (await send('/auth/verify', { email: rafi.email, code: rc })).status === 400);
  const sam = { email: 'sam@example.com', password: 'longenough3' }; await send('/auth/sign-up', sam); const sc = codeFor(sam.email); clock += 16 * 6e4;
  check('a code ends after 15 minutes', (await send('/auth/verify', { email: sam.email, code: sc })).status === 400);
  // Resend's API, and a real server without a key
  let asked; const resend = createMail({ key: 're_test', from: 'RECODE <hello@meer.men>', fetch: async (url, init) => { asked = { url, init }; return { ok: true, json: async () => ({ id: 'm1' }) }; } });
  await resend.sendCode('pia@example.com', '123456', 'en'); const sentBody = JSON.parse(asked.init.body);
  check('Resend gets the key, the sender and both versions', asked.url === 'https://api.resend.com/emails' && asked.init.headers.authorization === 'Bearer re_test' && sentBody.from === 'RECODE <hello@meer.men>' && sentBody.to === 'pia@example.com' && sentBody.subject === '123456 is your RECODE code' && sentBody.html.includes('123456') && sentBody.text.includes('123456'));
  const off = createSignIn({ appUrl: 'https://recode.test', store, mail: createMail({ key: '', local: false, print: () => {} }) });
  const noKey = await new Promise(done => { const res = { writeHead(s) { this.status = s; }, end(b) { done({ status: this.status, body: JSON.parse(b) }); } }; off.handle({ method: 'POST', headers: { 'cf-connecting-ip': '9.9.9.9' }, async *[Symbol.asyncIterator]() { yield JSON.stringify({ email: 'kai@example.com', password: 'longenough4' }); } }, res, new URL('https://recode.test/auth/sign-up')); });
  check('without RESEND_API_KEY a real server says the email could not be sent, and keeps no account', noKey.status === 503 && noKey.body.error.includes('could not be sent') && !store.unconfirmed('kai@example.com'));
  check('the email has the code in big digits and the plain-text version too', codeEmail({ code: '482913' }).html.includes('482913') && codeEmail({ code: '482913' }).text.includes('482913'));
}

// ---------- The pages
const b = await launch(), errors = [];
async function browse(user, size = { width: 1440, height: 900 }) {
  const ctx = await b.newContext({ viewport: size, reducedMotion: 'reduce' }); await ctx.addInitScript(() => { try { localStorage.setItem('recode-lang', 'en'); } catch { /* the sandboxed preview */ } }); if (user) await ctx.addCookies([{ name: 'test_user', value: user, url: HOME }]);
  const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); return p;
}
const snap = async (p, name) => { if (shots) await p.screenshot({ path: path.join(shots, `acc-${name}.png`) }); };
clock += DAY; people.cara = { id: 'user_cara', name: 'Cara Test', email: 'cara@example.com', image: '', admin: false };

let p = await browse(); await p.goto(HOME); await p.waitForSelector('.account-sign-in'); await snap(p, 'landing-guest');
await p.click('.stack-3 a:has-text("Get started")'); await p.waitForURL('**/sign-in?next=*'); check('Get started asks a guest to sign in', decodeURIComponent(p.url()).endsWith('next=/account'));
await p.goto(`${HOME}/studio`); await p.waitForURL('**/sign-in*'); check('the studio asks a guest to sign in', true);
await p.goto(HOME); await p.fill('.footer-form input', 'example.com'); await p.press('.footer-form input', 'Enter'); await p.waitForURL('**/sign-in*');
people.finn = { id: 'user_finn', name: 'Finn Test', email: 'finn@example.com', image: '', admin: false }; await p.context().addCookies([{ name: 'test_user', value: 'finn', url: HOME }]); await p.goto(`${HOME}/account`); await p.waitForSelector('text=Your page is ready'); check('the address from the landing page is built after signing in', true);
p = await browse(); await p.goto(HOME); await p.waitForSelector('.account-sign-in'); const old = oldGuestDesign((await p.context().cookies()).find(c => c.name === 'recode_guest').value); await p.goto(`${HOME}/studio#${old}`); await p.waitForSelector('text=Full report'); await p.waitForTimeout(400); await snap(p, 'studio-guest');
check('guest studio: CSS never reaches the page', !(await p.content()).includes('rgb(1, 2, 3)'));
await p.click('button:has-text("style.css")'); await p.waitForSelector('text=Continue with Google'); await snap(p, 'studio-locked');
await p.click('button:has-text("index.html")'); await p.click('button:has-text("ZIP")'); await p.waitForSelector('dialog[open]'); await snap(p, 'gate-signin');
await p.click('[aria-label=Close]');
await p.goto(`${HOME}/account?plan=plus`); await p.waitForURL('**/sign-in?next=*'); check('choosing a plan asks a guest to sign in, then returns to it', decodeURIComponent(p.url()).endsWith('/account?plan=plus')); await p.waitForTimeout(300); await snap(p, 'sign-in');
await p.click('text=Continue with Google'); await p.waitForSelector('[role=alert]'); check('without Google keys the button says so', (await p.textContent('[role=alert]')).includes('not connected yet'));

p = await browse('cara'); { await p.goto(`${HOME}/studio`); await p.waitForURL('**/account'); await p.fill('#site-url', 'example.com'); await p.click('button:has-text("Build page")'); await p.waitForSelector('text=Your page is ready'); } older('user_cara'); older('user_cara'); await snap(p, 'page-ready'); await p.click('text=Open in studio'); await p.waitForSelector('text=Full report');
check('signed in, the live preview has its CSS', await (async () => { await p.waitForTimeout(700); return (await p.frames()[1].evaluate(() => getComputedStyle(document.querySelector('h1')).color)) === 'rgb(1, 2, 3)'; })()); await snap(p, 'studio-free');
await p.click('button:has-text("ZIP")'); await p.waitForSelector('.menu.wide >> text=Next.js + Tailwind'); await snap(p, 'formats'); const [d] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Enter')]); check('the first ZIP downloads, as HTML and CSS by keyboard', /^design-\d+\.zip$/.test(d.suggestedFilename())); await p.waitForTimeout(1900);
await p.goto(HOME); await p.waitForSelector('.account-badge'); await p.click('.account-badge'); await snap(p, 'landing-badge'); await p.evaluate(() => document.querySelector('#pricing').scrollIntoView({ behavior: 'instant' })); await p.waitForTimeout(600); await p.keyboard.press('Escape'); await snap(p, 'pricing');
await p.goto(`${HOME}/account`); await p.waitForSelector('text=Recent designs'); await p.waitForTimeout(500); await snap(p, 'account');
for (const [name, at] of [['Designs', 'designs'], ['Plan', 'plans'], ['Account', 'profile']]) { await p.click(`aside nav a:has-text("${name}")`); await p.waitForTimeout(300); await snap(p, `dash-${at}`); check(`dashboard: ${name} has its own page`, p.url().endsWith(`/account/${at}`) && (await p.textContent('h1')) === name); }
await p.goBack(); check('dashboard: the back button works', (await p.textContent('h1')) === 'Plan'); await p.goto(`${HOME}/account/payments`); await p.waitForSelector('[aria-label=Plans]'); check('older addresses still work', (await p.textContent('h1')) === 'Plan'); for (let i = 0; i < 5; i++) store.download({ id: 'user_cara', user: {} }, `used-${i}`); // this month's free downloads are gone
await p.goto(`${HOME}/account/designs`); await p.waitForSelector('[aria-label^="More for"]'); await p.fill('[type=search]', 'zzz'); check('dashboard: search filters the designs', (await p.locator('[aria-label^="More for"]').count()) === 0); await p.fill('[type=search]', ''); await p.waitForTimeout(100); await p.locator('[aria-label^="More for"]').first().click(); await snap(p, 'menu'); await p.click('.menu >> text=Download ZIP'); await p.waitForSelector('dialog[open] >> text=Choose a plan'); await snap(p, 'gate-upgrade');
await p.click('text=See plans from'); await p.waitForURL('**/account/plans'); await p.locator('button:has-text("Pay ৳99 with")').click(); await p.waitForURL('**/account?payment=paid'); await p.waitForSelector('text=Your plan is ready'); await p.waitForTimeout(300); await snap(p, 'paid');
p = await browse('cara'); await p.goto(`${HOME}/account`); await p.click('label:has-text("Whole website")'); await snap(p, 'overview-site'); await p.fill('#site-url', 'example.com'); await p.click('button:has-text("Find pages")'); await p.waitForSelector('dialog[open] >> text=Get Premium'); await snap(p, 'gate-premium');
await p.click('text=See Premium'); await p.waitForURL('**/account?plan=pro'); await p.waitForSelector('button:has-text("Pay ৳999")'); await snap(p, 'premium'); await p.click('button:has-text("Pay ৳999")'); await p.waitForURL('**/account?payment=paid'); await p.waitForSelector('text=4 pages on example.com'); await snap(p, 'choose'); await p.click('button:has-text("Cancel")'); slow = 2500; await p.click('label:has-text("Whole website")'); await p.fill('#site-url', 'example.com/mid/'); await p.click('button:has-text("Find pages")'); await p.waitForTimeout(600); await p.reload(); await p.waitForSelector('text=4 pages on example.com', { timeout: 8000 }); slow = 0; check('reloading during a search goes on with it', true); await p.click('button:has-text("Cancel")'); await p.click('label:has-text("Whole website")'); await p.fill('#site-url', 'example.com'); await p.click('button:has-text("Find pages")'); await p.waitForSelector('text=4 pages on example.com'); await p.goto(`${HOME}/account/websites`); await p.waitForSelector('text=4 pages on example.com'); check('after paying, the website the visitor wanted goes on', true);
await p.click('button:has-text("2 similar")'); await p.click('text="/shop/a"'); await p.waitForSelector('button:has-text("Build 5 pages")'); await snap(p, 'similar'); check('similar pages are folded and can be added', true); await p.click('text="/shop/a"');
slow = 2500; await p.click('button:has-text("Build 4 pages")'); await p.waitForSelector('text=Page 2 of 4', { timeout: 20000 }); await p.waitForSelector('.live-picture'); await snap(p, 'building'); check('the build is shown live', (await p.textContent('main')).includes('Compare with the original')); await p.waitForSelector('text=3 of 4 pages are ready', { timeout: 20000 }); await snap(p, 'ready'); await p.click('aside nav a:has-text("Designs")'); await p.waitForURL('**/account/designs'); await p.waitForSelector('text=3 of 4 pages'); await p.locator('tbody tr').first().locator('td').nth(2).click(); await p.waitForSelector('td >> text=Edit in studio'); check('clicking a row shows its details', await p.locator('img[alt^="Original"]').count() === 1); await snap(p, 'built'); await p.click('[aria-label="More for Example"]'); await p.waitForSelector('.menu >> text=Build the missing pages'); await snap(p, 'menu-site'); slow = 0;
const [w] = await Promise.all([p.waitForEvent('download'), p.click('.menu >> text=Download ZIP')]); check('the website ZIP downloads', w.suggestedFilename() === 'example.com.zip');
await p.goto(`${HOME}/account/websites`); await p.waitForSelector('#site-url'); await p.click('label:has-text("Only this link")'); await p.waitForSelector('button:has-text("Build page")'); await snap(p, 'one-link'); await p.fill('#site-url', 'example.com/one'); await p.click('button:has-text("Build page")'); await p.waitForSelector('text=Your page is ready'); check('only this link builds one page', true); await p.click('main button:has-text("Download ZIP")'); await p.waitForSelector('.menu.wide >> text=One HTML file and one CSS file'); await p.keyboard.press('Escape'); await p.waitForSelector('.menu.wide', { state: 'hidden' }); check('a new page offers both download formats', true); await p.click('button:has-text("New build")');
slow = 6000; const before = (await (await p.request.get(`${HOME}/api/me`)).json()).used; await p.click('label:has-text("Only this link")'); await p.fill('#site-url', 'example.com/long'); await p.click('button:has-text("Build page")'); await p.waitForSelector('.live-picture'); await snap(p, 'page-building');
const other = await p.context().newPage(); await other.goto(`${HOME}/studio`); await other.waitForSelector('button:has-text("Cancel")'); check('another tab shows the running build', (await other.textContent('#building')).includes('example.com'));
await other.click('button:has-text("Cancel")'); await other.waitForSelector('#site-url', { timeout: 3000 }); await p.waitForSelector('#site-url', { timeout: 3000 }); check('a build can be cancelled and gives the design back', (await (await p.request.get(`${HOME}/api/me`)).json()).used === before); await other.close();
await p.click('label:has-text("Whole website")'); await p.fill('#site-url', 'example.com'); await p.click('button:has-text("Find pages")'); slow = 0; await p.waitForSelector('text=4 pages on example.com', { timeout: 9000 }); slow = 6000; await p.click('button:has-text("Build 4 pages")'); await p.waitForSelector('.live-picture'); await p.click('button:has-text("Cancel")'); await p.waitForSelector('#site-url', { timeout: 4000 }); check('a website can be cancelled in the middle of a page', true); slow = 0; await p.goto(`${HOME}/account/websites`); await p.waitForSelector('#site-url'); await snap(p, 'build-form');
{ // Options, skipping and managing designs, with the mouse
  slow = 9000; await p.click('label:has-text("Only this link")'); check('fast mode is off at first', !await p.isChecked('label:has-text("Fast mode") input')); await p.click('label:has-text("Fast mode")'); await p.click('button:has-text("Customize")'); await p.click('label:has-text("Animations")'); await p.click('label:has-text("Phone and tablet")'); await snap(p, 'options'); await p.click('button:has-text("Done")'); await p.reload(); await p.waitForSelector('#site-url'); await p.waitForSelector('text=2 off'); await snap(p, 'form-custom'); await p.click('label:has-text("Fast mode")'); await snap(p, 'form-fast'); await p.click('label:has-text("Fast mode")'); await p.click('button:has-text("Customize")'); check('fast turns every part off, and back on', (await p.locator('dialog[open] input:checked').count()) === 4); await p.click('label:has-text("Animations")'); await p.click('label:has-text("Phone and tablet")'); check('the build options are remembered', !(await p.isChecked('label:has-text("Animations") input')) && await p.isChecked('label:has-text("Interactivity") input')); await p.click('button:has-text("Done")');
  await p.click('label:has-text("Only this link")'); await p.fill('#site-url', 'example.com/options'); await p.click('button:has-text("Build page")'); await p.waitForSelector('button:has-text("Skip to the design")'); await snap(p, 'skip'); check('the build leaves out what was turned off', asked.at(-1).motion === false && asked.at(-1).sizes === false && (await p.textContent('main')).includes('Skipped'));
  await p.click('aside nav a:has-text("Designs")'); await p.waitForSelector('#now'); await p.waitForTimeout(1800); await snap(p, 'now'); check('the designs page shows the running build', (await p.textContent('[aria-labelledby=now]')).includes('Step ')); await p.click('button:has-text("See progress")'); await p.click('button:has-text("Skip to the design")'); await p.waitForSelector('text=Your page is ready', { timeout: 5000 }); check('skipping shows the design right away', true);
  await p.goto(`${HOME}/account`); await p.waitForSelector('#site-url'); await p.click('label:has-text("Only this link")'); await p.fill('#site-url', 'example.com/stop'); await p.click('button:has-text("Build page")'); await p.waitForSelector('.live-picture'); await p.click('aside nav a:has-text("Designs")'); await p.waitForSelector('#now'); await p.click('[aria-labelledby=now] button:has-text("Cancel")'); await p.waitForSelector('#now', { state: 'detached', timeout: 5000 }); check('a running build can be cancelled from the designs page', true); slow = 0;
  const n = await p.locator('[aria-label^="More for"]').count(); await p.locator('[aria-label^="More for"]').first().click(); await p.click('.menu >> text=Rename'); await p.fill('#new-name', 'Renamed shop'); await snap(p, 'rename'); await p.click('dialog[open] button:has-text("Save")'); await p.waitForSelector('tbody >> text=Renamed shop'); check('a design can be renamed on the page', true);
  await p.click('[aria-label="More for Renamed shop"]'); await p.click('.menu >> text=Delete'); await p.waitForSelector('dialog[open]'); await snap(p, 'delete'); await p.click('dialog[open] button:has-text("Delete")'); await p.waitForSelector('text=Design deleted'); await snap(p, 'deleted'); const less = await p.locator('[aria-label^="More for"]').count(); await p.click('button:has-text("Undo")'); await p.waitForSelector('tbody >> text=Renamed shop'); check('a deleted design can be brought back at once', less === n - 1);
  await p.locator('tbody input[type=checkbox]').nth(0).click(); await p.locator('tbody input[type=checkbox]').nth(1).click(); await p.waitForSelector('text=2 selected'); await snap(p, 'selected'); await p.click('button:has-text("Delete")'); await p.click('dialog[open] button:has-text("Delete")'); await p.waitForSelector('text=2 designs deleted'); await p.click('button:text-is("Trash")'); await p.waitForSelector('button:has-text("Restore")'); await snap(p, 'trash'); check('several designs go to the trash together', (await p.locator('button:has-text("Restore")').count()) === 2);
  await p.locator('button:has-text("Restore")').first().click(); await p.waitForFunction(() => [...document.querySelectorAll('button')].filter(x => x.textContent === 'Restore').length === 1); await p.click('button:has-text("Delete for good")'); await p.click('dialog[open] button:has-text("Delete for good")'); await p.waitForSelector('text=The trash is empty'); check('the trash can be emptied', true);
  await p.click('button:text-is("Pages")'); await p.locator('[aria-label^="More for"]').first().click(); await p.click('.menu >> text=Download ZIP'); await p.waitForSelector('.menu.wide >> text=React components styled with Tailwind'); await snap(p, 'formats-list'); await p.keyboard.press('Escape'); await p.waitForSelector('.menu.wide', { state: 'hidden' }); check('a design in the list offers HTML and CSS or Next.js + Tailwind', true);
  await p.click('button:text-is("All")'); await p.locator('[aria-label^="More for"]').first().click(); await p.click('.menu >> text=Build again'); await p.waitForSelector('#site-url'); check('building again fills in the address', (await p.inputValue('#site-url')).includes('example.com')); }
for (const [u, n] of [['/', 'landing'], ['/account', 'account'], ['/account/designs', 'designs'], ['/account/plans', 'plans'], ['/account/websites', 'websites'], ['/account/payments', 'payments'], ['/account/profile', 'profile'], ['/sign-in', 'sign-in'], ['/studio', 'studio']]) { const m = await browse(u === '/sign-in' ? null : 'cara', { width: 390, height: 844 }); await m.goto(HOME + u); await m.waitForTimeout(900); check(`${u} fits a phone`, await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await snap(m, `phone-${n}`); if (n === 'landing') { await m.evaluate(() => document.querySelector('.plans').scrollIntoView({ behavior: 'instant' })); await m.waitForTimeout(500); await snap(m, 'phone-pricing'); } }
people.emil = { id: 'user_emil', name: 'Emil Test', email: 'emil@example.com', image: '', admin: false };
for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) { p = await browse('emil', size); const s = size.width < 500 ? 'phone-' : ''; await p.goto(`${HAND}/account/plans`); await p.click('button:has-text("Pay ৳299")'); await p.waitForSelector('dialog[open] >> text=01700000000'); await snap(p, `${s}pay`); }
await p.fill('[name=sender]', '01811111111'); await p.fill('[name=trx]', 'bad'); await p.click('text=Submit payment'); await p.waitForSelector('dialog [role=alert]'); await p.fill('[name=trx]', '8k22xy77zz'); await p.click('text=Submit payment'); await p.waitForSelector('text=We are checking your payment'); await snap(p, 'pay-sent');
const boss = await browse('owner'); await boss.goto(`${HAND}/account/sales`); await boss.waitForSelector('text=8K22XY77ZZ'); await snap(boss, 'sales'); await boss.click('button:has-text("Approve")'); await boss.waitForSelector('text=No payments to check'); await p.reload(); await p.waitForSelector('text=You have used 0 of 30 designs'); check('paying by hand works on the pages', true);
people.q4 = { id: 'user_q4', name: 'Q Four', email: 'q4@example.com', image: '', admin: false }; slow = 6000;
{ const first = visitor('q6'), before = visitor('q7'); await first.post('/api/convert', { url: 'https://example.com' }); await before.post('/api/convert', { url: 'https://example.com' });
  p = await browse('q4'); await p.goto(`${HOME}/account`); await p.click('label:has-text("Only this link")').catch(() => {}); await p.fill('#site-url', 'example.com'); await p.click('button:has-text("Build page")'); await p.waitForSelector('text=2 builds ahead of you'); await snap(p, 'queue'); await p.waitForSelector('text=You are next', { timeout: 9000 }); await p.reload(); await p.waitForSelector('text=You are next'); await p.waitForSelector('text=Step ', { timeout: 9000 }); await p.waitForSelector('text=Your page is ready', { timeout: 15000 }); check('the page shows the place in the line', true); slow = 0; }
{ // Registering with a password in the browser: the code step, a wrong code, then the right one opens the dashboard
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' }); await ctx.addInitScript(() => { try { localStorage.setItem('recode-lang', 'en'); } catch { /* */ } });
  const q = await ctx.newPage(), email = 'lena@example.com'; q.on('pageerror', e => errors.push(e.message));
  await q.goto(`${MAILED}/sign-in?mode=register`); await q.fill('[placeholder="Your name"]', 'Lena'); await q.fill('[placeholder="Email"]', email);
  await q.fill('[placeholder="Password, at least 8 characters"]', 'longenough5'); await q.fill('[placeholder="Confirm password"]', 'longenough5'); await q.click('form button:has-text("Register")');
  await q.waitForSelector('text=Check your email'); await q.waitForTimeout(300); await snap(q, 'sign-in-code');
  check('registering shows the code step with a countdown', (await q.textContent('main')).includes(email) && await q.isDisabled('button:has-text("Send a new code in")'));
  await q.fill('[autocomplete="one-time-code"]', notCode(codeFor(email))); await q.waitForSelector('[role=alert]'); await snap(q, 'sign-in-code-wrong');
  check('a wrong code shows an error and stays on the step', (await q.textContent('[role=alert]')).includes('not right') && q.url().includes('/sign-in'));
  await q.fill('[autocomplete="one-time-code"]', codeFor(email)); await q.waitForURL('**/account**');
  check('the right code signs in and opens the dashboard', new URL(q.url()).pathname.startsWith('/account'));
  await ctx.close();
}
check(`no script errors ${errors.join(' | ')}`, !errors.length);
await b.close(); real.closeAllConnections(); real.close(); hand.closeAllConnections(); hand.close(); app.closeAllConnections(); app.close(); store.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log('ALL PASSED');
