// node test/failfast.mjs: a site that blocked RECODE is turned down at once for 24 hours, without using a build or a place in the line.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { openStore } from '../src/store.js';
import { createApp } from '../src/app.js';
let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-ff-')), output = path.join(dir, 'output'); fs.mkdirSync(output);
let clock = Date.now(); const DAY = 864e5, PORT = 4796, HOME = `http://localhost:${PORT}`;
const store = openStore(path.join(dir, 'recode.db'), () => clock);
const people = { ann: { id: 'user_ann', name: 'Ann', email: 'ann@example.com', image: '', admin: false }, boss: { id: 'user_boss', name: 'Boss', email: 'boss@example.com', image: '', admin: true } };
for (const p of Object.values(people)) store.signIn({ google: p.id, email: p.email, name: p.name, image: '', ref: null }), p.id = store.admin.users().find(u => u.email === p.email).id;
const REASON = "This site doesn't let RECODE in. Try another site. (Vercel)";
let mode = 'blocked', calls = 0;
const convert = async url => {
  calls++;
  if (mode === 'blocked') throw Object.assign(new Error(REASON), { blocked: true });
  if (mode === 'forbidden') throw Object.assign(new Error("This site doesn't let RECODE in. Try another site."), { raw: 'HTTP 403', blocked: true });
  if (mode === 'timeout') throw new Error('The site took too long to open. Try again.');
  const name = `d${calls}`; fs.mkdirSync(path.join(output, name, 'report'), { recursive: true }); fs.writeFileSync(path.join(output, name, 'report/result.json'), JSON.stringify({ name, url, title: 'x', checked: new Date(clock).toISOString(), match: {} }));
  return { name, url, title: 'x', checked: new Date(clock).toISOString(), match: {} };
};
const app = createApp({ port: PORT, appUrl: HOME, output, store, secret: 't', rates: { build: [1e6, 1e6], scan: [1e6, 1e6] }, auth: { on: false, user: async req => people[/test_user=(\w+)/.exec(req.headers.cookie || '')?.[1]] || null }, convert, findPages: async url => ({ url, title: 'x', limit: 50, pages: [url] }) });
await new Promise(r => app.listen(PORT, '127.0.0.1', r));
const post = (as, url, body) => fetch(HOME + url, { method: 'POST', headers: { origin: HOME, cookie: `test_user=${as}` }, body: JSON.stringify(body) });
const end = async res => { const d = await res.json(); const t = (await (await fetch(`${HOME}/api/jobs/${d.job}`, { headers: { cookie: res.cookie } })).text()); return t; };
const build = async (as, url) => { const res = await post(as, '/api/convert', { url }); if (!res.ok) return { status: res.status, ...(await res.json()) }; const { job } = await res.json(); const t = await (await fetch(`${HOME}/api/jobs/${job}`, { headers: { cookie: `test_user=${as}` } })).text(); const last = JSON.parse(t.trim().split('\n\n').at(-1).split('\n').find(l => l.startsWith('data: ')).slice(6)); return { status: 202, last }; };
const left = () => store.allowance({ id: people.ann.id, user: {} }).left;

const first = await build('ann', 'https://www.example.com/shop');
check('the first build fails with the plain sentence', first.last.type === 'error' && first.last.text === REASON);
check('the host is remembered without www', store.blockedHosts().length === 1 && store.blockedHosts()[0].host === 'example.com');
const used = left(), before = calls;
const again = await build('ann', 'https://example.com/other');
check('a second try is refused at once with 422 and the same sentence', again.status === 422 && again.error === REASON);
check('nothing was built, no build used, no place taken', calls === before && left() === used && !store.busy(people.ann.id));
store.admin.give(people.ann.id, (await import('../src/plans.js')).PAID.pro, 30, 'test');
check('a whole-website start is refused too', (await post('ann', '/api/site/scan', { url: 'https://example.com/' })).status === 422);
check('the owner is not blocked', (await build('boss', 'https://example.com/')).status === 202);
clock += DAY - 1000; check('still refused just before 24 hours', (await build('ann', 'https://example.com/')).status === 422);
clock += 2000; mode = 'ok';
const later = await build('ann', 'https://example.com/');
check('allowed after 24 hours, and a good build clears the entry', later.last.type === 'done' && store.blockedHosts().length === 0);

mode = 'timeout'; const slow = await build('ann', 'https://example.org/'); if (!slow.last) console.log(slow);
check('a timeout is not remembered', slow.last.type === 'error' && store.blockedHosts().length === 0);
mode = 'forbidden'; await build('ann', 'https://www.iana.org/');
check('a plain refusal (403) is remembered with the same sentence, and the admin keeps the code', store.blockedReason('https://www.iana.org/x') === "This site doesn't let RECODE in. Try another site." && store.admin.report(0).failures.some(f => /HTTP 403/.test(f.detail)));
store.unblock('https://www.iana.org/'); check('unblock forgets a host', store.blockedReason('https://www.iana.org/') === null);
app.close(); process.exit(failed ? 1 : 0);
