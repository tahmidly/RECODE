// node test/notify.mjs: the automatic emails go to the right people, once each, and never about things from before they started.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { openStore } from '../src/store.js';
import { createMail } from '../src/mail.js';
import { createNotify } from '../src/notify.js';

let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-notify-')); let clock = Date.now();
const store = openStore(path.join(dir, 'recode.db'), () => clock);
let n = 0;
const join = (name, ref) => store.signIn({ google: `g-${++n}`, email: `p${n}@example.com`, name, image: '', ref });
const user = id => ({ id, user: {}, admin: false });
const build = (id, name = `site-${++n}-com`) => { store.finish(store.reserve(user(id)), name); return name; };
const mail = createMail({ local: true, print: () => {} }), notify = createNotify({ store, mail, output: dir, bkash: '01300886298', now: () => clock, print: () => {} });

// Old people: joined and built before automatic emails began
const old = join('Old Timer'); build(old);
clock += 1000;
await notify.tick(); // the first run marks the start
check('nobody from before the start gets anything', mail.outbox.length === 0);

clock += 1000;
const ann = join('Ann Lee');
await notify.tick();
check('a new account gets the welcome email', mail.outbox.length === 1 && mail.outbox[0].subject === 'Welcome to RECODE');
await notify.tick();
check('the welcome goes once', mail.outbox.length === 1);

const site = build(ann, 'utshobi-com');
fs.mkdirSync(path.join(dir, site, 'report'), { recursive: true });
fs.writeFileSync(path.join(dir, site, 'report', 'result.json'), JSON.stringify({ url: 'https://www.utshobi.com/' }));
await notify.tick();
const first = mail.outbox.at(-1);
check('the first design email follows', first.subject === 'Your first design is ready');
check('it names the site and links to the studio and the preview', first.html.includes('utshobi.com') && first.html.includes('/studio?open=utshobi-com') && first.html.includes('/preview/utshobi-com'));
check('it carries the Speed with the bKash number', first.html.includes('01300886298'));
build(ann); await notify.tick();
check('a second design sends nothing', mail.outbox.length === 2);

build(old); await notify.tick();
check('an old account building again gets nothing', mail.outbox.length === 2);

clock += 23 * 3600e3; await notify.tick();
check('no invite email before a day has passed', mail.outbox.length === 2);
clock += 2 * 3600e3; await notify.tick();
const inv = mail.outbox.at(-1);
check('a day after the first design, the invite email with their own link', inv.subject.startsWith('Give 3') && inv.html.includes(`/r/${store.codeOf(ann)}`));

const bob = join('Bob Roy', store.codeOf(ann));
await notify.tick();
const before = mail.outbox.length;
build(bob); await notify.tick();
const done = mail.outbox.slice(before).find(m => m.subject.startsWith('Mission complete'));
check('when an invited friend builds, the inviter gets mission complete', !!done && done.html.includes('1 of 5 friends'));
await notify.tick();
check('mission complete goes once per friend', mail.outbox.filter(m => m.subject.startsWith('Mission complete')).length === 1);

// A failed send is tried again on the next run
const broken = createMail({ key: 'x', fetch: async () => ({ ok: false, status: 500, json: async () => ({}) }), print: () => {} });
const retry = createNotify({ store, mail: broken, output: dir, now: () => clock, print: () => {} });
join('Cid Moe');
await retry.tick();
await notify.tick();
check('an email that failed is sent on the next run', mail.outbox.some(m => m.subject === 'Welcome to RECODE' && m.to.startsWith('p')) && mail.outbox.filter(m => m.subject === 'Welcome to RECODE').length === 3);

store.close(); fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
