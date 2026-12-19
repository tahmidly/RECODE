// node test/referral.mjs: invite codes, free builds for both people, milestones and the invite page, with nothing outside this computer.
import { DatabaseSync } from 'node:sqlite'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { openStore } from '../src/store.js';
import { createSignIn } from '../src/signin.js';
import { createApp } from '../src/app.js';
import { REFER } from '../src/plans.js';

let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-refer-')); let clock = Date.now();
const store = openStore(path.join(dir, 'recode.db'), () => clock);
let n = 0;
const google = {}, join = (ref, name = `Friend ${++n}`) => store.signIn({ google: (google[name] ||= `g-${++n}`), email: `${google[name]}@example.com`, name, image: '', ref });
const user = id => ({ id, user: {}, admin: false });
const build = id => { const place = store.reserve(user(id)); if (place) store.finish(place, `d-${++n}`); return place; };
const filled = who => { for (let i = 0; i < 5; i++) build(who); }; // free is 5 a month

// ---------- Codes
const ann = join(null, 'Ann Lee'), code = store.codeOf(ann);
check('a code is short and has no confusing letters', /^[a-hj-km-np-z2-9]{7}$/.test(code));
check('the same person always gets the same code', store.codeOf(ann) === code && store.invite(ann).code === code);
check('a guest has no code', store.codeOf('guest:x') === null && store.invite('guest:x') === null);
check('a code is found in any case, and only the first name comes out', store.inviterOf(code.toUpperCase()).name === 'Ann' && store.inviterOf('nope123') === null && store.inviterOf('../x') === null);

// ---------- Joining
const bob = join(code, 'Bob'), carol = join(code, 'Carol');
check('a new account with a link gets the free builds', store.allowance(user(bob)).bonus === REFER.gift && store.invite(bob).from === 'Ann');
check('the inviter gets nothing yet', store.allowance(user(ann)).bonus === 0 && store.invite(ann).friends === 2 && store.invite(ann).active === 0);
check('an account without a link gets nothing', store.allowance(user(join(null))).bonus === 0);
check('signing in again finds the same account and adds nothing', join(code, 'Bob') === bob && store.allowance(user(bob)).bonus === REFER.gift && store.invite(ann).friends === 2);
const old = join(null, 'Old'), before = store.allowance(user(old)).bonus;
join(code, 'Old');
check('an existing person who follows a link gets nothing', before === 0 && store.allowance(user(old)).bonus === 0 && store.invite(ann).friends === 2);
check('an unknown code gives nothing', store.allowance(user(join('zzzzzzz', 'Lost'))).bonus === 0 && store.invite(ann).friends === 2);

// ---------- Bonus builds
check('bonus builds are spent after the plan builds', (() => { filled(bob); const a = store.allowance(user(bob)); return a.left === 0 && a.used === 5 && a.bonus === 3; })());
const first = build(bob);
check('a bonus build is used when the plan is used up', !!first && store.allowance(user(bob)).bonus === 2 && store.allowance(user(bob)).used === 5);
const held = store.reserve(user(bob)); check('a reserved bonus build is held', store.allowance(user(bob)).bonus === 1);
store.release(held); check('a failed or cancelled bonus build comes back', store.allowance(user(bob)).bonus === 2);
check('bonus designs are always downloadable and use no download', (() => { const name = store.names(bob).at(-1), a = store.allowance(user(bob)); return a.downloaded.includes(name) && store.download(user(bob), name) && store.allowance(user(bob)).downloadsLeft === a.downloadsLeft; })());
build(bob); build(bob); check('nothing is left after the last bonus build', store.reserve(user(bob)) === null && store.allowance(user(bob)).bonus === 0);

// ---------- Reward
check('the inviter is rewarded when the friend finishes a first design, once', store.allowance(user(ann)).bonus === REFER.reward && store.invite(ann).active === 1 && store.invite(ann).earned === REFER.reward);
check('a second design rewards nothing more', (() => { store.finish(store.reserve(user(carol)), 'c-1'); const a = store.allowance(user(ann)).bonus; store.finish(store.reserve(user(carol)), 'c-2'); return a === 2 * REFER.reward && store.allowance(user(ann)).bonus === a; })());
check('a friend who never builds earns nothing', store.invite(ann).friends === 2 && (() => { join(code, 'Idle'); return store.invite(ann).friends === 3 && store.invite(ann).earned === 2 * REFER.reward; })());
check('a website page counts as a first design too', (() => { const f = join(code, 'Site'), e = store.invite(ann).earned; const site = store.newSite(f, { url: 'https://a.test', title: 'a', pages: ['https://a.test'] }); store.beginPage(site, 0); store.pageDone(site, 0, f, 'site-page'); return store.invite(ann).earned === e + REFER.reward; })());

// ---------- Milestones
const paidNow = who => store.admin.users().find(u => u.id === who).plan;
check('before 5 friends there is no free plan', paidNow(ann) === null && store.invite(ann).next.at === 5 && store.invite(ann).next.planName === 'Plus');
for (let i = 0; i < 2; i++) { const f = join(code, `M${i}`); build(f); }
const plus = paidNow(ann);
check('5 friends give Plus for 30 days, counted as given, not income', plus?.plan === 'plus' && plus.given === 'referral' && Math.round((plus.ends - clock) / 864e5) === REFER.days && store.admin.overview(0).income === 0);
check('the next milestone is Premium at 20', store.invite(ann).active === 5 && store.invite(ann).next.at === 20 && store.invite(ann).next.plan === 'pro');
for (let i = 0; i < 3; i++) build(join(code, `N${i}`));
check('Plus is given only once', store.admin.subscriptions().filter(p => p.owner === ann && p.plan === 'plus').length === 1);
for (let i = 0; i < 12; i++) build(join(code, `P${i}`));
check('20 friends give Premium once', store.invite(ann).active === 20 && store.admin.subscriptions().filter(p => p.owner === ann && p.plan === 'pro').length === 1 && store.invite(ann).next === null);

// ---------- Cap
const big = join(null, 'Big'), bigCode = store.codeOf(big);
for (let i = 0; i < REFER.cap + 3; i++) build(join(bigCode, `B${i}`));
check('the reward per friend stops after 50 friends, the friends still count', store.invite(big).earned === REFER.cap * REFER.reward && store.invite(big).active === REFER.cap + 3);
check('the overview counts invited friends', store.admin.overview(0).referrals >= 70 && store.admin.overview(0).referralsWeek >= 70);

// ---------- Google sign-in reads and uses up the cookie
const token = claims => `x.${Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'id-1', exp: Date.now() / 1000 + 600, email_verified: true, ...claims })).toString('base64url')}.y`;
let claims = {};
const auth = createSignIn({ clientId: 'id-1', clientSecret: 's', appUrl: 'https://recode.test', store, fetch: async () => ({ json: async () => ({ id_token: token(claims) }) }) });
async function viaGoogle(sub, ref) {
  const call = (address, cookies = {}) => { const req = { method: 'GET', headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') } }, res = { headers: {}, writeHead(s, h) { this.headers = h; }, end() {} }; return auth.handle(req, res, new URL(address, 'https://recode.test')).then(() => res.headers); };
  const start = await call('/auth/google'), trip = start['set-cookie'][0].split(';')[0].split('=')[1], state = new URL(start.location).searchParams.get('state');
  claims = { sub, email: `${sub}@example.com`, name: 'Dee Dee' };
  return call(`/auth/google/callback?code=c&state=${state}`, { recode_signin: trip, ...(ref ? { recode_ref: ref } : {}) });
}
const back = await viaGoogle('g-dee', code), dee = store.admin.users().find(u => u.email === 'g-dee@example.com');
check('signing in with the invite cookie gives the gift and clears the cookie', store.allowance(user(dee.id)).bonus === REFER.gift && back['set-cookie'].some(c => /^recode_ref=;.*Max-Age=0/.test(c)));
await viaGoogle('g-dee', code); check('signing in again does not give it twice', store.allowance(user(dee.id)).bonus === REFER.gift);

// ---------- Same browser: no self-invites from a second Google account
const raw1 = 'aaaaaaaa-1111-4111-8111-111111111111', raw2 = 'bbbbbbbb-2222-4222-8222-222222222222', H = store.browserHash;
const sign = (g, ref, raw) => store.signIn({ google: g, email: `${g}@example.com`, name: g, image: '', ref, browser: raw ? H(raw) : undefined });
const sam = sign('g-sam', null, raw1), samCode = store.codeOf(sam), blockedBefore = store.admin.overview(0).referralsBlocked;
const twin = sign('g-twin', samCode, raw1), tw = id => store.admin.users().find(u => u.id === id);
check('same browser: no gift, no referred_by', store.allowance(user(twin)).bonus === 0 && store.invite(sam).friends === 0);
check('same browser: the block is recorded for the admin', store.admin.overview(0).referralsBlocked === blockedBefore + 1 && store.admin.activity(sam).events.some(e => e.kind === 'referral-blocked' && e.detail === 'same browser'));
build(twin); check('same browser: building pays nobody', store.invite(sam).earned === 0);
const pal = sign('g-pal', samCode, raw2);
check('different browser: gift and link work as before', store.allowance(user(pal)).bonus === REFER.gift && store.invite(sam).friends === 1);
build(pal); check('different browser: the inviter is paid', store.invite(sam).earned === REFER.reward);
const sneak = sign('g-sneak', samCode, 'cccccccc-3333-4333-8333-333333333333');
check('a new account elsewhere is linked and gets the gift', store.allowance(user(sneak)).bonus === REFER.gift);
store.noteBrowser(sneak, H(raw1)); clock += 2 * 864e5; // later used in the inviter's browser, before its first build
build(sneak);
check('used in the inviter\'s browser before the first build: counted as done but not rewarded', store.invite(sam).earned === REFER.reward && store.invite(sam).active === 2 && store.admin.activity(sam).events.filter(e => e.kind === 'referral-blocked').length === 2);
const peek = new DatabaseSync(path.join(dir, 'recode.db')), rows = ['browsers', 'users', 'events', 'sessions'].flatMap(t => peek.prepare(`SELECT * FROM ${t}`).all());
check('the browsers table keeps a hash, never the raw cookie', peek.prepare('SELECT count(*) n FROM browsers').get().n >= 4 && !JSON.stringify(rows).includes(raw1)); peek.close();
const gcall = (address, cookies = {}) => { const req = { method: 'GET', headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') } }, res = { headers: {}, writeHead(s, h) { this.headers = h; }, end() {} }; return auth.handle(req, res, new URL(address, 'https://recode.test')).then(() => res.headers); };
const st = await gcall('/auth/google'), cb = n => st['set-cookie'].find(c => c.startsWith(n));
check('sign-in start sets a recode_guest cookie when there is none, and not when there is', /^recode_guest=[0-9a-f-]{36}; .*HttpOnly/.test(cb('recode_guest') || '') && !(await gcall('/auth/google', { recode_guest: raw1 }))['set-cookie'].some(c => c.startsWith('recode_guest')));

// ---------- The invite page and the preview
const PORT = 4657, HOME = `http://localhost:${PORT}`;
const app = createApp({ port: PORT, appUrl: HOME, output: dir, store, secret: 't', auth: { on: false, user: async req => (/test_user=(\w+)/.test(req.headers.cookie || '') ? { id: ann, name: 'Ann Lee', email: 'ann@example.com', image: '' } : null) }, convert: async () => ({}) });
await new Promise(r => app.listen(PORT, '127.0.0.1', r));
const get = (u, headers = {}) => fetch(HOME + u, { redirect: 'manual', headers });
const page = await get(`/r/${code}`), html = await page.text();
check('/r/<code> sets no cookie and can be kept for a minute', !page.headers.get('set-cookie') && /s-maxage=60/.test(page.headers.get('cache-control')));
const post = (c, headers = {}) => fetch(HOME + '/api/ref', { method: 'POST', headers: { 'content-type': 'application/json', origin: HOME, ...headers }, body: JSON.stringify({ code: c }) });
const refd = await post(code.toUpperCase());
check('POST /api/ref sets the cookie for 30 days', new RegExp(`recode_ref=${code}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`).test(refd.headers.get('set-cookie')));
check('an existing cookie is not overwritten', !(await post(code, { cookie: 'recode_ref=other12' })).headers.get('set-cookie'));
check('an unknown code sets no cookie', !(await post('nothere')).headers.get('set-cookie'));
check('the preview names the friend and uses the invite picture', html.includes('<meta property="og:title" content="Ann gave you 3 free builds on RECODE">') && html.includes(`<meta property="og:image" content="${HOME}/brand/og-invite.png">`) && html.includes(`<meta property="og:url" content="${HOME}/r/${code}">`));
check('the page carries the first name for the banner', html.includes('window.__BOOT__={"invite":{"name":"Ann","gift":3}}') && !html.includes('Lee') && !html.includes('ann@example.com'));
const plain = await (await get('/')).text(), unknown = await get('/r/nothere');
check('the plain landing sends no cookie and can be kept', !(await get('/')).headers.get('set-cookie') && /s-maxage=60/.test((await get('/')).headers.get('cache-control')));
check('the normal landing has preview tags with the real address', plain.includes(`<meta property="og:image" content="${HOME}/brand/og.png">`) && plain.includes('twitter:card') && !plain.includes('__APP_URL__') && !plain.includes('__BOOT__'));
check('an unknown code gives the normal page and no cookie', unknown.status === 200 && !unknown.headers.get('set-cookie') && !(await unknown.text()).includes('__BOOT__'));
const mine = await (await get('/api/me?full', { cookie: 'test_user=ann' })).json(), api = await (await get('/api/invite', { cookie: 'test_user=ann' })).json();
check('/api/me and /api/invite carry the invite and the bonus', mine.invite.link === `${HOME}/r/${code}` && mine.invite.gift === 3 && mine.invite.reward === 3 && typeof mine.bonus === 'number' && api.code === code);
check('guests get no invite', (await get('/api/invite')).status === 401 && (await (await get('/api/me?full')).json()).invite === undefined);

// ---------- Limits: 300 a minute for each address (the one nginx passes on), then 429 with Retry-After
let last; for (let i = 0; i < 400; i++) last = await post('nothere', { 'x-real-ip': '9.9.9.9' });
check('invite calls past 300 in a minute from one address is refused with Retry-After', last.status === 429 && +last.headers.get('retry-after') > 0 && (await last.json()).error.startsWith('Too many'));
check('another address is not affected', (await post('nothere', { 'x-real-ip': '9.9.9.10' })).status === 200);

app.close(); store.close(); fs.rmSync(dir, { recursive: true, force: true });
if (failed) { console.log(`${failed} failed`); process.exit(1); } console.log('All referral checks passed');
