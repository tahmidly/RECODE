// Automatic emails: once a minute it looks for who is due which email and sends it.
// welcome: a new account. first: a person's first finished design. invite: a day after that. reward: a friend they invited built their first design.
// Every email is written down before it goes and forgotten again if it fails, so it is sent once and tried again next minute.
import fs from 'node:fs/promises';
import path from 'node:path';
import { welcome, firstDesign, invite, inviteDone } from './emails.js';
import { FREE, PAID, REFER } from './plans.js';

const DAY = 864e5, SITE = 'https://recode.meer.men';

export function createNotify({ store, mail, output, bkash = null, now = Date.now, print = console.log }) {
  const siteOf = async design => {
    try { return new URL(JSON.parse(await fs.readFile(path.join(output, design, 'report', 'result.json'), 'utf8')).url).hostname.replace(/^www\./, ''); }
    catch { return design.replace(/-/g, '.'); }
  };
  const nextStep = friends => { const m = REFER.milestones.find(([at]) => at > friends); return m ? { at: m[0], plan: PAID[m[1]].name } : null; };

  async function one(who, kind, make) {
    if (!who.email || !store.mail.mark(who.id, kind)) return false;
    try { await mail.send({ to: who.email, ...await make() }); return true; }
    catch (e) { store.mail.unmark(who.id, kind); print(`[mail] ${kind} to ${who.id} not sent: ${e.message}`); return false; }
  }

  let running = false;
  async function tick() {
    if (running || !mail.on) return 0;
    running = true;
    try {
      const due = store.mail.due(store.mail.start(), now() - DAY);
      let sent = 0;
      for (const u of due.welcome) sent += await one(u, 'welcome', () => welcome({ designs: FREE.designs }));
      for (const u of due.first) sent += await one(u, 'first', async () => firstDesign({ name: u.design, site: await siteOf(u.design), bkash }));
      for (const u of due.invite) sent += await one(u, 'invite', () => invite({ link: `${SITE}/r/${store.codeOf(u.id)}`, gift: REFER.gift, reward: REFER.reward }));
      for (const u of due.rewards) sent += await one(u, `reward:${u.ref}`, () => inviteDone({ reward: u.amount, friends: u.friends, next: nextStep(u.friends) }));
      return sent;
    } finally { running = false; }
  }

  return { tick, start: (every = 60e3) => { const t = setInterval(() => tick().catch(e => print(`[mail] ${e.message}`)), every); t.unref(); return t; } };
}
