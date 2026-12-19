// node test/feedback.mjs: feedback (ratings, ideas, problems, praise) and the Speed claims that wait for the owner.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { openStore } from '../src/store.js';
import { createApp } from '../src/app.js';

let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
let clock = Date.now(); const DAY = 864e5;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-feedback-')), output = path.join(dir, 'output');
const store = openStore(path.join(dir, 'recode.db'), () => clock);
const people = {}, join = (key, name, extra = {}) => { const id = store.signIn({ google: `g-${key}`, email: `${key}@example.com`, name, image: '', ref: null }); people[key] = { id, name, email: `${key}@example.com`, image: '', ...extra }; return id; };
const ann = join('ann', 'Ann Lee'), bob = join('bob', 'Bob Roy'); join('boss', 'The Boss', { admin: true, panel: true }); join('dee', 'Dee Roy');
const design = (owner, name) => { store.finish(store.reserve({ id: owner, user: {} }), name); };
design(ann, 'ann-one'); design(ann, 'ann-two'); design(bob, 'bob-one');

const PORT = 4797, HOME = `http://localhost:${PORT}`, sent = [], mail = { on: true, send: async m => { sent.push(m); } };
const make = (port, extra = {}) => createApp({ port, appUrl: `http://localhost:${port}`, output, store, secret: 't', number: '01700000000', rates: { feedback: [1e6, 1e6] }, auth: { on: false, user: async req => people[/test_user=(\w+)/.exec(req.headers.cookie || '')?.[1]] || null }, convert: async () => ({}), mail, adminEmail: 'owner@example.com', ...extra });
const app = make(PORT); await new Promise(r => app.listen(PORT, '127.0.0.1', r));
const call = (as, method, url, body) => fetch(HOME + url, { method, headers: { origin: HOME, ...(as ? { cookie: `test_user=${as}` } : {}) }, body: body && JSON.stringify(body) });
const json = async res => res.json();
const me = async as => json(await call(as, 'GET', '/api/me'));

// ---------- Feedback
check('a guest is refused with the sign-in reason', await (async () => { const r = await call(null, 'POST', '/api/feedback', { kind: 'idea', text: 'hi' }); return r.status === 401 && (await r.json()).reason === 'signin'; })());
check('a guest cannot read feedback', (await call(null, 'GET', '/api/feedback')).status === 401);
check('a person who rated nothing is asked', (await me('ann')).rateDue === true);
let r = await call('ann', 'POST', '/api/feedback', { kind: 'rating', rating: 3, design: 'ann-one' });
check('a rating is saved at the tap, with no text', r.status === 200 && store.feedback.mine(ann).length === 1 && store.feedback.mine(ann)[0].rating === 3);
r = await call('ann', 'POST', '/api/feedback', { kind: 'rating', rating: 2, design: 'ann-one', text: 'The footer is off' });
check('rating the same design again updates it, not a second row', r.status === 200 && store.feedback.mine(ann).length === 1 && store.feedback.mine(ann)[0].rating === 2 && store.feedback.mine(ann)[0].text === 'The footer is off');
r = await call('ann', 'POST', '/api/feedback', { kind: 'rating', rating: 3, design: 'ann-one' });
check('changing the rating keeps the words', store.feedback.mine(ann)[0].rating === 3 && store.feedback.mine(ann)[0].text === 'The footer is off');
check('a rating is asked at most once a day', (await me('ann')).rateDue === false && (await me('bob')).rateDue === true);
clock += DAY + 1000; check('and again after a day', (await me('ann')).rateDue === true);
check('rating needs 1 to 3 and a design', (await call('ann', 'POST', '/api/feedback', { kind: 'rating', rating: 4, design: 'ann-one' })).status === 400 && (await call('ann', 'POST', '/api/feedback', { kind: 'rating', rating: 0, design: 'ann-one' })).status === 400 && (await call('ann', 'POST', '/api/feedback', { kind: 'rating', rating: 3 })).status === 400);
check('an unknown kind is refused', (await call('ann', 'POST', '/api/feedback', { kind: 'shout', text: 'x' })).status === 400);
check('a design of someone else is refused', (await call('ann', 'POST', '/api/feedback', { kind: 'rating', rating: 3, design: 'bob-one' })).status === 404 && (await call('ann', 'POST', '/api/feedback', { kind: 'problem', text: 'x', design: 'bob-one' })).status === 404);
check('a message without words is refused', (await call('bob', 'POST', '/api/feedback', { kind: 'idea', text: '   ' })).status === 400);
check('2001 characters are refused, 2000 are kept', (await call('bob', 'POST', '/api/feedback', { kind: 'idea', text: 'x'.repeat(2001) })).status === 400 && (await call('bob', 'POST', '/api/feedback', { kind: 'idea', text: ` ${'y'.repeat(2000)} ` })).status === 200 && store.feedback.mine(bob)[0].text.length === 2000);
await call('bob', 'POST', '/api/feedback', { kind: 'problem', text: '', url: 'https://example.com/x', detail: 'The site took too long to open.' });
check('a failed build can be reported with no words, with its address and message', store.feedback.mine(bob)[0].kind === 'problem' && store.feedback.list().some(f => f.owner === bob && f.url === 'https://example.com/x' && f.detail.startsWith('The site took')));
r = await call('bob', 'POST', '/api/feedback', { kind: 'praise', text: 'Lovely' });
check('a normal message goes through', r.status === 200);
{ const slow = make(PORT + 2, { rates: { feedback: [3, 1e-6] } }); await new Promise(r => slow.listen(PORT + 2, '127.0.0.1', r));
  const go = () => fetch(`http://localhost:${PORT + 2}/api/feedback`, { method: 'POST', headers: { origin: `http://localhost:${PORT + 2}`, cookie: 'test_user=dee' }, body: JSON.stringify({ kind: 'praise', text: 'x' }) }).then(r => r.status);
  check('the rate limit stops the fourth message in a row (3 allowed)', [await go(), await go(), await go(), await go()].join() === '200,200,200,429'); slow.close(); }
check('people see only their own messages', (await json(await call('ann', 'GET', '/api/feedback'))).every(f => !('owner' in f)) && (await json(await call('ann', 'GET', '/api/feedback'))).length === 1 && (await json(await call('bob', 'GET', '/api/feedback'))).length === 3 && (await json(await call('dee', 'GET', '/api/feedback'))).length === 3);
check('the person list never carries another person text', !JSON.stringify(await json(await call('ann', 'GET', '/api/feedback'))).includes('Lovely'));

// ---------- Admin
check('the admin list is closed to everyone else', (await call('ann', 'GET', '/api/admin/feedback')).status === 404 && (await call(null, 'GET', '/api/admin/feedback')).status === 404);
const list = await json(await call('boss', 'GET', '/api/admin/feedback'));
check('the admin sees everyone, newest first, with name, email and plan', list.length === 7 && list[0].created >= list[3].created && list.some(f => f.name === 'Ann Lee' && f.email === 'ann@example.com' && f.plan === 'free'));
const mineId = store.feedback.mine(ann)[0].id;
check('a reply needs words', (await call('boss', 'POST', `/api/admin/feedback/${mineId}/reply`, { text: ' ' })).status === 400);
check('the admin replies', (await call('boss', 'POST', `/api/admin/feedback/${mineId}/reply`, { text: 'Thanks, we fixed the footer.' })).status === 200);
check('the person sees the reply', (await json(await call('ann', 'GET', '/api/feedback')))[0].reply === 'Thanks, we fixed the footer.');
check('another person does not', !JSON.stringify(await json(await call('bob', 'GET', '/api/feedback'))).includes('fixed the footer'));
check('a person cannot reply or close', (await call('ann', 'POST', `/api/admin/feedback/${mineId}/reply`, { text: 'me' })).status === 404 && (await call('ann', 'POST', `/api/admin/feedback/${mineId}/done`)).status === 404);
await call('boss', 'POST', `/api/admin/feedback/${mineId}/done`);
check('done is kept, and can be opened again', (await json(await call('boss', 'GET', '/api/admin/feedback'))).find(f => f.id === mineId).done > 0 && (await call('boss', 'POST', `/api/admin/feedback/${mineId}/open`)).status === 200 && (await json(await call('boss', 'GET', '/api/admin/feedback'))).find(f => f.id === mineId).done === null);
const o = await json(await call('boss', 'GET', '/api/admin/overview'));
check('the overview counts this week and the share of Great', o.feedbackWeek === 7 && o.ratingsWeek === 1 && o.greatWeek === 1);

// ---------- Speed: a claim waits, brings nothing, and the owner is emailed
const bonus = async as => (await me(as)).bonus;
check('the popup is due for someone with a design', (await me('ann')).tip === true);
check('a wrong number is refused', (await call('ann', 'POST', '/api/tip', { choice: 'paid', design: 'ann-one', sender: '12345' })).status === 400 && (await call('ann', 'POST', '/api/tip', { choice: 'paid', design: 'ann-one' })).status === 400);
check('a guest cannot claim', (await call(null, 'POST', '/api/tip', { choice: 'paid', sender: '01712345678' })).status === 401);
r = await call('ann', 'POST', '/api/tip', { choice: 'paid', design: 'ann-one', sender: '+880 1712-345678' });
const claim = store.admin.speeds().claims[0];
check('the number is cleaned (+880, spaces, dashes) and the claim is pending', r.status === 200 && (await r.json()).pending === true && claim.sender === '01712345678' && claim.status === 'review');
check('it brings no builds', await bonus('ann') === 0);
await new Promise(r => setTimeout(r, 50));
check('the owner got an email with the number, name, email, time and link', sent.length === 1 && sent[0].subject === 'Speed ৳30 to check: 01712345678' && sent[0].to[0] === 'owner@example.com' && sent[0].text.includes('Ann Lee') && sent[0].text.includes('ann@example.com') && sent[0].text.includes('Dhaka') && sent[0].text.includes('/admin/speed'));
const again = await call('ann', 'POST', '/api/tip', { choice: 'paid', design: 'ann-one', sender: '01812345678' });
check('only one open claim per person', (await again.json()).already === true && store.admin.speeds().claims.length === 1 && sent.length === 1);
check('the person sees the open claim', (await me('ann')).speed.open.sender === '01712345678');
check('a person cannot approve', (await call('ann', 'POST', `/api/admin/speed/${claim.id}/approve`)).status === 404);
r = await call('boss', 'POST', `/api/admin/speed/${claim.id}/approve`);
check('approving adds 3 builds', (await r.json()).gift === 3 && await bonus('ann') === 3);
check('approving twice adds nothing more', (await call('boss', 'POST', `/api/admin/speed/${claim.id}/approve`)).status === 409 && await bonus('ann') === 3);
check('the person sees the good news', (await me('ann')).speed.last.status === 'approved' && (await me('ann')).speed.last.gift === 3);
await call('ann', 'POST', '/api/tip', { choice: 'paid', design: 'ann-two', sender: '01712345678' });
const second = store.admin.speeds().claims.find(c => c.status === 'review');
check('a second claim in the same month is flagged', second.gotThisMonth === true);
r = await call('boss', 'POST', `/api/admin/speed/${second.id}/approve`);
check('its approval brings 0 builds', (await r.json()).gift === 0 && await bonus('ann') === 3);
clock += 40 * DAY;
await call('ann', 'POST', '/api/tip', { choice: 'paid', design: 'ann-two', sender: '01712345678' });
const third = store.admin.speeds().claims.find(c => c.status === 'review');
check('a month later it brings 3 again', (await (await call('boss', 'POST', `/api/admin/speed/${third.id}/approve`)).json()).gift === 3 && await bonus('ann') === 6);
await call('bob', 'POST', '/api/tip', { choice: 'paid', design: 'bob-one', sender: '01912345678' });
const bobs = store.admin.speeds().claims.find(c => c.status === 'review');
check('rejecting brings nothing and says so', (await call('boss', 'POST', `/api/admin/speed/${bobs.id}/reject`)).status === 200 && await bonus('bob') === 0 && (await me('bob')).speed.last.status === 'rejected' && (await me('bob')).speed.last.sender === '01912345678');
check('a rejected claim cannot be approved afterwards', (await call('boss', 'POST', `/api/admin/speed/${bobs.id}/approve`)).status === 409 && await bonus('bob') === 0);
check('after a rejection a new claim is possible', (await (await call('bob', 'POST', '/api/tip', { choice: 'paid', design: 'bob-one', sender: '01912345678' })).json()).already === undefined);
check('the admin Speed list has the claims, waiting ones first', store.admin.speeds().claims[0].status === 'review');

// ---------- Speed popup rules on the server: once per person ever, and no mail when it is not set up
check('the popup is due until it has been shown', (await me('bob')).tip === true);
await call('bob', 'POST', '/api/tip', { choice: 'shown', design: 'bob-one' });
check('after it was shown it never comes again', (await me('bob')).tip === false);
{ const quiet = make(PORT + 1, { mail: null }); await new Promise(r => quiet.listen(PORT + 1, '127.0.0.1', r));
  const before = sent.length; const res = await fetch(`http://localhost:${PORT + 1}/api/tip`, { method: 'POST', headers: { origin: `http://localhost:${PORT + 1}`, cookie: 'test_user=ann' }, body: JSON.stringify({ choice: 'paid', design: 'ann-one', sender: '01612345678' }) });
  check('without mail set up the claim still works, quietly', res.status === 200 && sent.length === before); quiet.close(); }
app.close(); process.exit(failed ? 1 : 0);
