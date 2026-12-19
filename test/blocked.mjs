// node test/blocked.mjs: block and challenge pages are recognised, a build of one fails cleanly, and old designs made from one are refunded once.
import assert from 'node:assert/strict';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { blockedBy, cleanBlocked } from '../src/blocked.js';
import { friendly } from '../src/friendly.js';
import { openStore } from '../src/store.js';
import { convert, OUTPUT } from '../src/pipeline.js';
let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const LOT = 'A real page with plenty to read. '.repeat(40);

// ---------- Detection
const yes = [
  ['Vercel header', { status: 200, headers: { 'x-vercel-mitigated': 'challenge' } }, 'Vercel'],
  ['Vercel deny header', { status: 403, headers: { 'X-Vercel-Mitigated': 'deny' } }, 'Vercel'],
  ['Vercel page', { title: 'Vercel Security Checkpoint', text: 'Failed to verify your browser Code 21' }, 'Vercel'],
  ['Vercel text only', { title: 'x', text: 'Failed to verify your browser' }, 'Vercel'],
  ['Cloudflare header', { headers: { 'cf-mitigated': 'challenge' } }, 'Cloudflare'],
  ['Cloudflare Just a moment', { status: 403, headers: { server: 'cloudflare' }, title: 'Just a moment...', text: 'Enable JavaScript and cookies to continue' }, 'Cloudflare'],
  ['Cloudflare Attention Required', { title: 'Attention Required! | Cloudflare', text: 'Sorry, you have been blocked' }, 'Cloudflare'],
  ['Cloudflare Please Wait', { title: 'Please Wait... | Cloudflare', text: '' }, 'Cloudflare'],
  ['Cloudflare refused with server header', { status: 503, headers: { server: 'cloudflare' }, title: 'Site check', text: 'Checking your browser' }, 'Cloudflare'],
  ['DataDome', { status: 403, headers: { 'x-dd-b': '1' }, title: '', text: '' }, 'DataDome'],
  ['DDoS-Guard', { title: 'DDoS-Guard', text: 'Checking your browser' }, 'DDoS-Guard'],
  ['Imperva title', { title: 'Pardon Our Interruption', text: 'As you were browsing something about your browser made us think you were a bot.' }, 'Imperva'],
  ['Imperva text', { title: '', text: 'Request unsuccessful. Incapsula incident ID: 1' }, 'Imperva'],
  ['PerimeterX', { title: 'Access to this page has been denied', text: 'Access to this page has been denied because we believe you are using automation tools' }, 'PerimeterX'],
  ['Access Denied', { title: 'Access Denied', text: 'You do not have permission to access this server.' }, 'bot protection'],
  ['403 Forbidden', { title: '403 Forbidden', text: 'nginx' }, 'bot protection'],
  ['Human Verification', { title: 'Human Verification', text: 'Verifying you are human' }, 'bot protection'],
];
for (const [name, input, want] of yes) check(`blocked: ${name}`, blockedBy(input) === want);
check('a help page titled "Access denied" with lots of text is fine', blockedBy({ title: 'Access denied \u2013 Help Center', text: LOT }) === null);
check('even the exact title is fine on a page full of text', blockedBy({ title: 'Access Denied', text: LOT }) === null);
check('wording inside a long page is fine', blockedBy({ title: 'Blog', text: `${LOT} Failed to verify your browser, checking your browser` }) === null);
check('a normal Cloudflare page is fine', blockedBy({ status: 200, headers: { server: 'cloudflare' }, title: 'Shop', text: 'Welcome' }) === null);
check('a refused Cloudflare page that is not a challenge is fine', blockedBy({ status: 403, headers: { server: 'cloudflare' }, title: 'Login required', text: 'Please sign in' }) === null);
check('DataDome headers on a normal page are fine', blockedBy({ status: 200, headers: { 'x-datadome': 'protected' }, title: 'Shop', text: LOT }) === null);
check('a Vercel page with other mitigation values is fine', blockedBy({ headers: { 'x-vercel-mitigated': 'log' }, title: 'Shop', text: LOT }) === null);
check('nothing at all is fine', blockedBy() === null);

// ---------- A build of a block page
const before = fs.existsSync(OUTPUT) ? fs.readdirSync(OUTPUT).sort().join() : '';
const PAGE = '<!DOCTYPE html><html><head><title>Vercel Security Checkpoint</title></head><body><p>Failed to verify your browser</p><p>Code 21</p></body></html>';
const site = http.createServer((q, r) => {
  if (q.url === '/header') { r.writeHead(200, { 'content-type': 'text/html', 'x-vercel-mitigated': 'challenge' }); return r.end('<html><head><title>Hello</title></head><body>hi</body></html>'); }
  r.writeHead(q.url === '/denied' ? 403 : 200, { 'content-type': 'text/html' }); r.end(PAGE);
}).listen(0, '127.0.0.1');
await new Promise(r => site.once('listening', r));
const base = `http://127.0.0.1:${site.address().port}`;
const fails = async p => { try { await convert(base + p); return ''; } catch (e) { return e.message; } };
for (const p of ['/page', '/header', '/denied']) {
  const msg = await fails(p);
  check(`building ${p} fails with the block message`, msg === "This site doesn't let RECODE in. Try another site. (Vercel)");
}
site.close();
check('no design folder was saved', (fs.existsSync(OUTPUT) ? fs.readdirSync(OUTPUT).sort().join() : '') === before);

// ---------- Plain messages, raw text kept for the admin report
const say = m => friendly(new Error(m));
const m1 = say('Could not open the page: page.goto: net::ERR_NAME_NOT_RESOLVED at http://x.invalid/');
check('a missing address is said plainly, raw kept', m1.message === "We couldn't find this address. Check the link." && /ERR_NAME_NOT_RESOLVED/.test(m1.raw));
check('a refused connection', say('page.goto: net::ERR_CONNECTION_REFUSED at http://x/').message === "The site didn't answer. Try again in a minute.");
check('a timeout', say('Could not open the page: page.goto: Timeout 60000ms exceeded.').message === 'The site took too long to open. Try again.');
check('a page that kept moving', say('page.evaluate: Execution context was destroyed, most likely because of a navigation.').message.startsWith('The page kept reloading'));
check('our own messages pass through untouched', (() => { const e = new Error('This page needs a sign-in, so RECODE can\'t open it.'); return friendly(e) === e; })());

// ---------- Pages that load late, move on, or need a sign-in
const made = [], hang = new Set();
const html = (t, body = '') => `<!DOCTYPE html><html><head><title>${t}</title><style>h1{color:rgb(0,90,200)}</style></head><body><h1>${t}</h1><p>${'Plenty of text to read here. '.repeat(20)}</p>${body}</body></html>`;
const web = http.createServer((q, r) => {
  const ok = body => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(body); };
  if (q.url === '/hang') { hang.add(r); return; } // an image that never arrives, so the load event never comes
  if (q.url === '/never') return ok(html('Endless loader', '<img src="/hang" width="10" height="10" alt="">'));
  if (q.url === '/jump') return ok(html('First stop', '<script>setTimeout(() => location.replace("/landed"), 400)</script>'));
  if (q.url === '/landed') return ok(html('Landed here'));
  if (q.url === '/private') { r.writeHead(302, { location: '/login?next=%2Fprivate' }); return r.end(); }
  if (q.url.startsWith('/login')) return ok('<!DOCTYPE html><html><head><title>Sign in</title></head><body><form><input type="email"><input type="password"><button>Go</button></form></body></html>');
  if (q.url === '/forbidden') { r.writeHead(403, { 'content-type': 'text/html' }); return r.end('<html><head><title>Nope</title></head><body>no</body></html>'); }
  if (q.url === '/unauthorized') { r.writeHead(401, { 'content-type': 'text/html' }); return r.end('<html><body>no</body></html>'); }
  r.writeHead(404); r.end();
}).listen(0, '127.0.0.1');
await new Promise(r => web.once('listening', r));
const at = `http://127.0.0.1:${web.address().port}`;
try {
  const r1 = await convert(`${at}/never`).catch(e => e); made.push(r1.name);
  check('a page whose load event never comes is still built', !(r1 instanceof Error) && r1.title === 'Endless loader');
  const r2 = await convert(`${at}/jump`).catch(e => e); made.push(r2.name);
  check('a page that redirects after load is read where it ends', !(r2 instanceof Error) && r2.title === 'Landed here');
  const e3 = await convert(`${at}/private`).catch(e => e);
  check('a redirect to a sign-in page fails with the sign-in message', e3.message === "This page needs you to sign in, so RECODE can't open it.");
  const r3b = await convert(`${at}/login`).catch(e => e); made.push(r3b.name);
  check('a login page pasted on purpose is built as usual', !(r3b instanceof Error) && r3b.title === 'Sign in');
  const e403 = await convert(`${at}/forbidden`).catch(e => e); check('a plain 403 has no code in the text, the code is kept for the admin', e403.message === "This site doesn't let RECODE in. Try another site." && e403.raw === 'HTTP 403');
  check('a 401 gets the sign-in message', (await convert(`${at}/unauthorized`).catch(e => e)).message === "This page needs you to sign in, so RECODE can't open it.");
  check('a closed port is said plainly', (await convert(`http://127.0.0.1:${(await new Promise(r => { const t = http.createServer().listen(0, '127.0.0.1', () => { const n = t.address().port; t.close(() => r(n)); }); }))}/`).catch(e => e)).message === "The site didn't answer. Try again in a minute.");
} finally { for (const r of hang) r.destroy(); web.close(); for (const n of made) if (n) fs.rmSync(path.join(OUTPUT, n), { recursive: true, force: true }); }

// ---------- The place comes back when a build fails
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-blocked-')), out = path.join(dir, 'out');
const store = openStore(path.join(dir, 'recode.db'));
const ann = store.signIn({ google: 'g-ann', email: 'ann@example.com', name: 'Ann', image: '' }), who = { id: ann, user: {}, admin: false };
const left = () => store.allowance(who).left;
const start = left(), place = store.reserve(who); check('a place is held while building', left() === start - 1);
store.release(place); check('a failed build gives the place back', left() === start);

// ---------- One-time cleanup of designs saved from a block page
const make = (owner, title) => { const id = store.reserve({ id: owner, user: {}, admin: false }), name = `d-${Math.random().toString(36).slice(2, 8)}`; store.finish(id, name); fs.mkdirSync(path.join(out, name, 'report'), { recursive: true }); fs.writeFileSync(path.join(out, name, 'report', 'result.json'), JSON.stringify({ title })); return name; };
const bad = make(ann, 'Vercel Security Checkpoint'), good = make(ann, 'My Shop'), bad2 = make(ann, 'Just a moment...');
const used = store.allowance(who);
check('before the cleanup the designs count as used', used.used === 3 && used.bonus === 0);
const n = await cleanBlocked({ store, output: out, fs: fs.promises, path });
const a = store.allowance(who);
check('two block designs were found', n === 2);
check('they are in the trash and the good one is not', store.trashed().has(bad) && store.trashed().has(bad2) && !store.trashed().has(good) && store.names(ann).join() === good);
check('the owner got one bonus build back for each', a.bonus === 2);
const later = make(ann, 'Vercel Security Checkpoint');
check('a second start does not scan again', await cleanBlocked({ store, output: out, fs: fs.promises, path }) === 0 && !store.trashed().has(later) && store.allowance(who).bonus === 2);
check('one design is never refunded twice', store.refund(ann, bad) === false && store.allowance(who).bonus === 2);
store.close(); fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
