// The web server: pages, conversions, accounts and payments.
// server.js starts it with the real services, test/accounts.mjs with stand-ins.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createQueue } from './queue.js';
import { createLimit } from './limit.js';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { zip } from 'fflate';
import { mime } from './pipeline.js';
import { PAID, FREE, SITE_PAGES, REFER } from './plans.js';
import { pageKey, zipSite } from './site.js';
import { readOptions, STEPS } from './options.js';
import { cover } from './cover.js';
import { fillPage, shareImages, shareSize } from './share.js';
import { createStatic } from './static.js';
import { cleanBlocked } from './blocked.js';
import { reach } from './netguard.js';
import { cleanSnapshot, MAX_SNAPSHOT } from './browsercopy.js';
import { createEditing } from './edit/routes.js';

const PUBLIC = path.resolve(import.meta.dirname, '..', 'public');
const sendPublic = createStatic(PUBLIC);
const EDITABLE = { html: 'index.html', css: 'css/style.css' };
const INVITE_TEXT = 'Paste any website link, get clean HTML and CSS or Next.js + Tailwind. Sign in with Google to claim them.';
const TRASH_DAYS = 30; // how long a deleted design can be restored
const APP_PAGES = ['studio', 'account', 'sign-in', 'admin', 'capture'];
const inside = (base, rel) => { const p = path.resolve(base, '.' + path.sep + rel); return p.startsWith(base + path.sep) ? p : null; };
const finite = n => (Number.isFinite(n) ? n : null); // JSON has no Infinity: null means no limit
const refuse = (code, error, reason) => Object.assign(new Error(error), { status: code, reason });
const json = (res, code, data, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }); res.end(JSON.stringify(data)); };

// Who is asking, for the limits. Only nginx on this machine may say who the visitor is, so nobody can pretend to be another address.
const LOOPBACK = /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/;
function clientIp(req) {
  const from = req.socket.remoteAddress || '';
  if (!LOOPBACK.test(from)) return from;
  const h = req.headers;
  return String(h['cf-connecting-ip'] || h['x-real-ip'] || (h['x-forwarded-for'] || '').split(',')[0] || from).trim();
}
// Generous: a real person never meets these. Each is { burst, perMinute }, kept per signed-in person or per address.
// ref and auth are kept per address, and in Bangladesh thousands of mobile users share one (carrier NAT), so those two are high.
const LIMITS = { build: [10, 10], scan: [6, 6], share: [20, 20], feedback: [10, 10], capture: [4, 4], edit: [60, 60], ref: [300, 300], auth: [120, 120] };
const TOO_MANY = 'Too many tries. Wait a moment and try again.';

// Visitors may only convert public websites, never machines on the server's own network.
async function checkPublic(url) {
  const found = await reach(url.hostname);
  if (found === 'none') throw refuse(400, 'That website could not be found.');
  if (found === 'closed') throw refuse(400, 'Only public websites can be converted.');
}

async function readBody(req, limit = 20e6) {
  const parts = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw refuse(413, 'Request is too large'); parts.push(c); }
  return Buffer.concat(parts).toString('utf8');
}
async function readJson(req) {
  const text = await readBody(req, 1e5);
  try { return JSON.parse(text) || {}; } catch { throw refuse(400, 'Request could not be read'); }
}
const leftOut = options => STEPS.filter(s => options?.[s] === false);
// Without a list: everything that can be skipped
function readSteps({ steps = STEPS }) {
  if (!Array.isArray(steps) || !steps.length || steps.some(s => !STEPS.includes(s))) throw refuse(400, 'That step cannot be skipped.');
  return steps;
}
function readTitle({ title }) {
  const text = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!text) throw refuse(400, 'Enter a name.');
  return text;
}
function readUrl(value) {
  const raw = String(value || '').trim(); let url;
  try { url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw refuse(400, 'That is not a valid URL.'); }
  if (!/^https?:$/.test(url.protocol)) throw refuse(400, 'Enter an http or https address.');
  return url;
}
async function sendFile(res, file, headers = {}, range = '') {
  try {
    const body = await fs.readFile(file), full = file.endsWith('.js') ? 'text/javascript' : mime(file);
    const head = { 'content-type': /text/.test(full) ? `${full}; charset=utf-8` : full, 'cache-control': 'no-store', 'accept-ranges': 'bytes', ...headers };
    // A video jumps to a moment by asking for part of the file.
    const part = range.match(/^bytes=(\d*)-(\d*)$/);
    if (part && (part[1] || part[2])) {
      const start = part[1] ? +part[1] : Math.max(0, body.length - +part[2]), end = part[1] && part[2] ? Math.min(+part[2], body.length - 1) : body.length - 1;
      if (start > end || start >= body.length) { res.writeHead(416, { 'content-range': `bytes */${body.length}` }); return res.end(); }
      res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-length': end - start + 1 });
      return res.end(body.subarray(start, end + 1));
    }
    res.writeHead(200, head);
    res.end(body);
  } catch { json(res, 404, { error: 'Not found' }); }
}
// fflate's zip() packs in its own worker threads, so a big download never freezes the website.
const zipFiles = files => new Promise((ok, no) => zip(files, (e, d) => (e ? no(e) : ok(Buffer.from(d)))));
async function zipProject(dir) {
  const files = {};
  for (const f of await fs.readdir(dir, { recursive: true, withFileTypes: true })) {
    const full = path.join(f.parentPath, f.name), rel = path.relative(dir, full).replaceAll('\\', '/');
    if (f.isFile() && /^(index\.html$|css\/|js\/|assets\/)/.test(rel)) files[rel] = new Uint8Array(await fs.readFile(full));
  }
  return zipFiles(files);
}
// What one design can be downloaded as. nextjs.js is loaded only when it is asked for.
const ZIP_FORMATS = {
  html: { suffix: '', make: dir => zipProject(dir) },
  next: { suffix: '-nextjs', make: async (dir, name) => { const { nextProject } = await import('./nextjs.js'); return zipFiles(await nextProject(dir, { name })); } },
};

export function createApp({ port, appUrl, output, store, auth, pay, number = null, secret, convert, recheck, findPages, local = false, rates = {}, mail = null, adminEmail = '' }) {
  const limits = Object.fromEntries(Object.entries({ ...LIMITS, ...rates }).map(([k, [burst, perMinute]]) => [k, createLimit({ burst, perMinute })]));
  function slowDown(kind, key) {
    const wait = limits[kind].take(key);
    if (wait) throw Object.assign(refuse(429, TOO_MANY), { retry: wait });
  }
  const home = new URL(appUrl), origins = [...new Set([home.origin, `http://localhost:${port}`, `http://127.0.0.1:${port}`])], hosts = origins.map(o => new URL(o).host);
  const folder = name => (/^[a-z0-9-]+$/.test(name || '') ? path.join(output, name) : null);
  const jobs = new Map();
  const editing = createEditing({ store, folder });
  const eraseFiles = name => { const dir = folder(name); return dir ? fs.rm(dir, { recursive: true, force: true }) : null; };
  // Deleted designs can be restored for 30 days.
  async function emptyTrash() {
    const old = store.oldTrash(TRASH_DAYS);
    for (const { owner, name } of old.designs) { await eraseFiles(name); store.forget(owner, name); }
    for (const id of old.sites) store.forgetSite(id);
  }
  const clean = () => emptyTrash().catch(e => console.error('Trash:', e.message)); clean(); setInterval(clean, 6 * 36e5).unref();
  // One conversion at a time keeps Chrome fast and results stable. Looking for pages has its own line, so it never waits for a conversion.
  const lines = { convert: createQueue(), look: createQueue() }, MOST_WAITING = 40;
  // Paid plans and the owner go ahead of free builds in the line.
  const skipsLine = who => !!store.allowance(who).plan.priority;
  const MOST_SCANS = 8; // Chrome opens for each one
  // A site that blocked RECODE in the last 24 hours is turned down at once, before a build or a place in the line is used. The owner can still try.
  function notBlocked(who, url) {
    const why = !who.admin && store.blockedReason(url.href || url);
    if (why) throw refuse(422, why, 'blocked'); // 'blocked': the dashboard offers the copy from the person's own browser
  }
  function mayBuild(who) {
    if (!who.all) slowDown('build', who.id);
    if (!who.all && (store.busy(who.id) || store.building(who.id))) throw refuse(409, 'You already have a build running. Wait until it is done, or cancel it.');
    if (lines.convert.waiting() >= MOST_WAITING) throw refuse(503, 'Too many people are waiting right now. Try again in a few minutes.');
  }

  // The newest picture of a page that is being built
  let pictures = 0;
  const keep = (box, src) => (body, label, width) => { box.body = body; return (box.picture = { src: `${src}?${++pictures}`, label, width }); };
  function sendPicture(res, body) {
    if (!body) throw refuse(404, 'Not found');
    res.writeHead(200, { 'content-type': body[0] === 0xff ? 'image/jpeg' : 'image/png', 'cache-control': 'no-store' }); res.end(body);
  }

  // With an owner and an address the job is that person's running build: every tab can show it, and they can cancel it.
  // browser: the page was copied in the person's own browser. It says nothing about what the server would meet, so the site is not marked blocked or open.
  function startJob(work, line = 'convert', { owner, url, onCancel, options, priority, browser } = {}) {
    const id = randomUUID(), job = { id, log: [], done: null, clients: new Set(), owner, url, since: null, stop: new AbortController(), off: options && leftOut(options), skipper: new EventTarget() }, save = keep(job, `/api/jobs/${id}/picture`);
    jobs.set(id, job);
    job.skip = steps => { job.off = [...new Set([...job.off, ...steps])]; job.skipper.dispatchEvent(new CustomEvent('skip', { detail: steps })); emit({ type: 'off', off: job.off }); };
    const emit = e => { job.log.push(e); for (const c of job.clients) c.write(`id: ${job.log.length}\ndata: ${JSON.stringify(e)}\n\n`); };
    const finish = e => { if (job.done) return; if (e.blocked) e.help = 'browser'; if (line === 'convert' && url && !browser && e.blocked) store.block(url, e.text); if (line === 'convert' && url && e.type === 'error') store.event(e.cancelled ? 'cancelled' : 'failed', owner, url, e.cancelled ? null : e.raw ? `${e.text} (${e.raw})` : e.text); delete e.raw; delete e.blocked; emit(e); job.done = true; job.body = null; job.failed = e.type === 'error'; for (const c of job.clients) c.end(); job.clients.clear(); setTimeout(() => jobs.delete(id), 600000).unref(); };
    if (job.off) emit({ type: 'off', off: job.off });
    let started = false; const { signal } = job.stop, cancelled = { type: 'error', text: 'Cancelled', cancelled: true };
    signal.addEventListener('abort', () => { if (!started) { onCancel?.(); finish(cancelled); lines[line].leave(turn); } });
    const turn = lines[line].add(() => { if (job.done) return; started = true; job.since = Date.now(); return work(text => emit({ type: 'log', text }), (...p) => emit({ type: 'picture', ...save(...p) }), signal, job.skipper); }, queue => { job.queue = queue; for (const c of job.clients) c.write(`data: ${JSON.stringify({ type: 'queue', queue })}\n\n`); }, { priority });
    turn.result.then(result => (line === 'convert' && url && !browser && store.unblock(url), finish({ type: 'done', result })), e => finish(signal.aborted ? cancelled : { type: 'error', text: e.message.split('\n')[0], raw: e.raw, blocked: e.blocked }));
    return id;
  }
  const running = who => [...jobs.values()].findLast(j => j.url && !j.done && j.owner === who.id);

  // ---------- Who is asking ----------
  async function identify(req, res) {
    if (local) return { id: 'local', user: { name: 'You', email: '', image: '' }, admin: true, panel: true, all: true };
    const guest = /(?:^|;\s*)recode_guest=([0-9a-f-]{36})/.exec(req.headers.cookie || '')?.[1], user = await auth.user(req);
    if (user) {
      const who = { id: user.id, user, admin: user.admin, panel: user.panel };
      if (guest) { store.adopt(`guest:${guest}`, who); store.noteBrowser(user.id, store.browserHash(guest)); }
      return who;
    }
    const id = guest || randomUUID();
    if (!guest) res.setHeader('set-cookie', `recode_guest=${id}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${home.protocol === 'https:' ? '; Secure' : ''}`);
    return { id: `guest:${id}`, user: null, admin: false };
  }
  // Folders without an owner (made with cli.js or in local mode) are only visible in local mode.
  const owns = (who, name) => who.all || store.owner(name) === who.id;

  // ---------- Design files ----------
  // Previews run in an isolated frame that sends no cookies, so its address carries a signed pass instead.
  const sign = text => createHmac('sha256', secret).update(text).digest('base64url').slice(0, 32);
  function pass(name, full) {
    const head = `${full ? 'f' : 'p'}${(Math.floor(Date.now() / 1000) + 43200).toString(36)}`;
    return `/view/${head}.${sign(`${name}|${head}`)}/${name}/`;
  }
  function checkPass(token, name) {
    const [head, sig = ''] = (token || '').split('.'), good = Buffer.from(sign(`${name}|${head}`)), got = Buffer.from(sig);
    return good.length === got.length && timingSafeEqual(good, got) && parseInt(head.slice(1), 36) > Date.now() / 1000 ? head[0] : null;
  }
  const describe = (who, result) => ({ ...result, base: pass(result.name, !!who.user), locked: !who.user });

  // What the dashboard needs to show a design's public link. Null when it is not shared.
  const shareOf = r => (r ? { slug: r.slug, link: `${home.origin}/d/${r.slug}`, views: r.views } : null);
  async function listProjects(who) {
    const inSite = new Set(store.sites(who.id).flatMap(s => s.pages.map(p => p.name)));
    const shares = who.all ? new Map() : store.sharing(who.id), gone = who.all && store.trashed(), names = who.all ? (await fs.readdir(output).catch(() => [])).filter(n => !gone.has(n)) : store.names(who.id), list = [];
    for (const n of names) {
      try { list.push({ ...describe(who, JSON.parse(await fs.readFile(path.join(output, n, 'report', 'result.json'), 'utf8'))), inSite: inSite.has(n), share: shareOf(shares.get(n)) }); } catch { /* unfinished folder */ }
    }
    return list.sort((a, b) => b.checked.localeCompare(a.checked));
  }

  // ---------- Whole websites ----------
  // Every page joins the line again after the one before it, so other people's pages get their turn in between.
  const active = new Set(), turns = new Map(), live = new Map(); // turns: website -> its place in the line. live: website -> what is happening to its current page
  async function buildSite(id, who) {
    if (active.has(id)) return; active.add(id);
    const options = store.sites(who.id).find(s => s.id === id)?.options;
    try {
      for (let p; (p = store.nextPage(id));) {
        const turn = lines.convert.add(async () => {
          turns.delete(id);
          if (!store.beginPage(id, p.place)) return; // stopped while it was waiting
          const now = { url: p.url, since: Date.now(), log: [], stop: new AbortController(), off: leftOut(options), skipper: new EventTarget() }; live.set(id, now);
          try { if (!local) await checkPublic(new URL(p.url)); store.pageDone(id, p.place, who.id, (await convert(p.url, text => now.log.push(text), keep(now, `/api/site/${id}/picture`), now.stop.signal, options, now.skipper)).name); store.unblock(p.url); }
          catch (e) { if (now.stop.signal.aborted) store.pageStopped(id, p.place); else { if (e.blocked) store.block(p.url, e.message.split('\n')[0]); store.pageFailed(id, p.place, e.message.split('\n')[0].slice(0, 200), e.raw); } }
          finally { live.delete(id); }
        }, undefined, { priority: skipsLine(who) });
        turns.set(id, turn); await turn.result;
      }
    } catch (e) { console.error(e); } finally { active.delete(id); turns.delete(id); }
  }
  const looking = new Map(); // person: their last search for pages
  async function siteApi(req, res, who, [id, action]) {
    const site = store.sites(who.id).find(s => s.id === id);
    if (site && action === 'zip' && req.method === 'GET') {
      const ready = site.pages.filter(p => p.name), a = store.allowance(who);
      if (!ready.length) throw refuse(409, 'No page of this website is ready yet.');
      if (a.downloadsLeft !== Infinity && ready.some(p => !a.downloaded.includes(p.name))) throw refuse(402, 'Downloading a whole website is part of Premium.', 'upgrade');
      const body = await zipSite(ready.map(p => ({ url: p.url, dir: folder(p.name) })));
      for (const p of ready) store.download(who, p.name);
      res.writeHead(200, { 'content-type': 'application/zip', 'cache-control': 'no-store', 'content-disposition': `attachment; filename="${new URL(site.url).hostname.replace(/[^a-z0-9.-]/gi, '')}.zip"` });
      return res.end(body);
    }
    if (site && action === 'picture' && req.method === 'GET') return sendPicture(res, live.get(id)?.body);
    if (req.method !== 'POST' || (id && id !== 'scan' && !site)) throw refuse(404, 'Not found');
    if (site && action === 'stop') { store.stopSite(id); live.get(id)?.stop.abort(); if (turns.has(id)) lines.convert.leave(turns.get(id)); return json(res, 200, { stopped: true }); }
    if (site && action === 'skip') {
      const now = live.get(id), steps = readSteps(await readJson(req)); if (!now) throw refuse(409, 'This page is not being built right now.');
      now.off = [...new Set([...now.off, ...steps])]; now.skipper.dispatchEvent(new CustomEvent('skip', { detail: steps })); return json(res, 200, { off: now.off });
    }
    if (site && action === 'rename') { store.renameSite(id, readTitle(await readJson(req))); return json(res, 200, { renamed: true }); }
    if (site && action === 'delete') {
      if (active.has(id)) throw refuse(409, 'This website is being built. Cancel the build first.');
      store.trashSite(who.id, id); return json(res, 200, { deleted: true });
    }
    if (!who.user) throw refuse(401, 'Sign in with Google to build a whole website.', 'signin');
    if (!store.allowance(who).plan.sites) throw refuse(402, 'Building every page of a website is part of Premium.', 'upgrade');
    if (site && action === 'continue') { mayBuild(who); store.resumeSite(id); buildSite(id, who); return json(res, 202, { id }); }
    if (id === 'scan') {
      if (!who.all) slowDown('scan', who.id);
      if (lines.look.waiting() >= MOST_SCANS) throw refuse(503, 'Too many websites are being searched right now. Try again in a minute.');
      const target = readUrl((await readJson(req)).url); if (!local) await checkPublic(target); notBlocked(who, target);
      // Asking again for the same website joins the search that is running. Another website replaces it.
      const last = looking.get(who.id), old = last && jobs.get(last.job);
      if (old && !old.failed && last.url === target.href) return json(res, 202, { job: last.job });
      last?.stop.abort();
      const stop = new AbortController();
      const job = startJob(log => findPages(target.href, { limit: SITE_PAGES, log, signal: stop.signal, allow: local ? undefined : checkPublic }), 'look');
      looking.set(who.id, { url: target.href, job, stop });
      return json(res, 202, { job });
    }
    if (id) throw refuse(404, 'Not found');
    const body = await readJson(req), start = readUrl(body.url), host = u => u.host.replace(/^www\./, '');
    const pages = [...new Map((Array.isArray(body.pages) ? body.pages : []).map(p => readUrl(p)).map(u => [pageKey(u.href), u])).values()];
    if (!pages.length) throw refuse(400, 'Choose at least one page.');
    if (pages.length > SITE_PAGES) throw refuse(400, `One website can have up to ${SITE_PAGES} pages.`);
    if (pages.some(u => host(u) !== host(start))) throw refuse(400, 'All pages must be on the same website.');
    if (!local) await checkPublic(start);
    notBlocked(who, start);
    mayBuild(who);
    const made = store.newSite(who.id, { url: start.href, title: String(body.title || start.hostname).slice(0, 200), pages: pages.map(u => u.href), options: readOptions(body.options) });
    buildSite(made, who); return json(res, 202, { id: made });
  }

  // ---------- Payments ----------
  // Only called when bKash says the money moved. A different amount or order number never turns a plan on.
  function settle(p, answer) {
    const same = answer.amount === p.amount && (!answer.currency || answer.currency === 'BDT') && (!answer.invoice || answer.invoice === p.id);
    if (same) { store.paid(p.id, answer.trxId || ''); return 'paid'; }
    console.error(`bKash payment ${p.id} does not match what was ordered`);
    return 'checking';
  }
  async function finishPayment(p, status) {
    if (p.status !== 'sent') return p.status;
    if (status !== 'success') { const end = status === 'cancel' ? 'cancelled' : 'failed'; store.mark(p.id, end); return end; }
    store.mark(p.id, 'checking'); // from here money may have moved, so only a clear answer changes it
    for (const ask of [pay.execute, pay.query]) {
      try { const r = await ask(p.bkash_id); if (r.done) return settle(p, r); } catch (e) { console.error('bKash:', e.message); }
    }
    return 'checking';
  }
  async function retryUnclear(who) {
    if (!who.user || !pay) return;
    for (const p of store.unclear(who.id)) {
      try { const r = await pay.query(p.bkash_id); if (r.done) settle(p, r); else if (Date.now() - p.created > 864e5) store.mark(p.id, 'failed'); } catch { /* asked again at the next visit */ }
    }
  }

  const sitesOf = who => store.sites(who.id).map(s => { const n = live.get(s.id); if (!n && turns.has(s.id)) return { ...s, queue: lines.convert.place(turns.get(s.id)) }; return n ? { ...s, live: { url: n.url, off: n.off, log: n.log, picture: n.picture, seconds: Math.round((Date.now() - n.since) / 1000) } } : s; });
  // editor: false, or what the editor can do for this person (see src/edit/routes.js for EDITOR and EDITOR_STEPS)
  const config = who => ({ google: !!auth.google, passwords: !!auth.passwords, payments: !!(pay || number), tipTo: number, local, editor: editing.flag(who || {}) });
  // Null for people without a stored account. The link is /r/<code>.
  const inviteOf = who => { const i = store.invite(who.id); return i && { ...i, link: `${home.origin}/r/${i.code}`, gift: REFER.gift, reward: REFER.reward }; };
  async function meOf(who, full) {
    if (full) await retryUnclear(who);
    const a = store.allowance(who), job = running(who);
    return {
      job: job && { id: job.id, url: job.url, seconds: job.since ? Math.round((Date.now() - job.since) / 1000) : 0, log: job.log.filter(e => e.type === 'log').map(e => e.text), off: job.off, queue: job.queue, picture: job.picture },
      user: who.user && { name: who.user.name, email: who.user.email, image: who.user.image, password: !!who.user.hasPassword, google: !!who.user.verified },
      tip: !!(number && who.user && (!who.admin || local) && store.tipDue(who.id)),
      plan: a.plan.id, planName: a.plan.name, designs: finite(a.plan.designs), used: a.used, left: finite(a.left + a.bonus),
      downloads: finite(a.plan.downloads), downloadsLeft: finite(a.downloadsLeft), downloaded: a.downloaded, ends: a.ends, renews: a.renews, sites: !!a.plan.sites,
      bonus: a.bonus,
      // Feedback: whether the "How did it turn out?" row may show (once a day), how many designs there are (the 2nd brings the Speed popup), and the person's own Speed claim
      ...(who.user ? { rateDue: store.feedback.rateDue(who.id), made: store.madeCount(who.id), speed: store.speedOf(who.id) } : {}),
      ...(full && who.user && !local ? { invite: inviteOf(who) } : {}),
      ...(full && who.user ? { payments: store.payments(who.id), payTo: pay ? null : number } : {}),
      ...(who.admin ? { toCheck: store.toCheck() } : {}),
      ...(who.panel ? { panel: true } : {}),
    };
  }

  // The dashboard and the studio get their first data inside the page, so they show at once.
  async function appPage(req, res, url, page) {
    const who = await identify(req, res), next = url.searchParams.get('next'), open = page === 'studio' && url.searchParams.get('open');
    // A link to an account's design (from an email) asks for sign-in first, so the studio opens it.
    const theirs = open && !who.user && store.owner(open);
    const to = !who.user && !local && (page === 'account' || theirs) ? `/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`
      : who.user && page === 'sign-in' ? (/^\/(?![/\\])/.test(next || '') ? next : '/account') : null;
    if (to) { res.writeHead(302, { location: to, 'cache-control': 'no-store' }); return res.end(); }
    const boot = { config: config(who), me: await meOf(who, page === 'account') };
    if (page !== 'sign-in' && page !== 'admin') boot.projects = await listProjects(who);
    if (page === 'account') boot.sites = sitesOf(who);
    await sendPublic(req, res, path.join(PUBLIC, 'index.html'), { boot });
  }

  // ---------- The landing page and the invite links ----------
  // The preview tags need the real address, so the page carries __APP_URL__ and gets it here.
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const landing = html => html.replaceAll('__APP_URL__', home.origin);
  const setTag = (html, key, value) => html.replace(new RegExp(`(<meta (?:property|name)="${key}" content=")[^"]*(")`), (_, a, b) => a + esc(value) + b);
  // /r/<code>: the landing page with a preview that names the friend, and the friend's first name for the banner. An unknown code gives the normal page.
  async function invitePage(req, res, code) {
    const from = store.inviterOf(code), link = `${home.origin}/r/${code.toLowerCase()}`;
    if (!from) return void await sendPublic(req, res, path.join(PUBLIC, 'landing/index.html'), { rewrite: landing, landing: true, memo: 'landing' });
    // No cookie here, so nginx and Cloudflare may keep this page for a minute. The page asks POST /api/ref for the cookie.
    const title = `${from.name} gave you ${REFER.gift} free builds on RECODE`, boot = `<script>window.__BOOT__=${JSON.stringify({ invite: { name: from.name, gift: REFER.gift } }).replace(/</g, '\\u003c')}</script>`;
    const rewrite = html => {
      let h = landing(html).replaceAll('/brand/og.png', '/brand/og-invite.png');
      for (const [key, value] of [['og:title', title], ['twitter:title', title], ['og:description', INVITE_TEXT], ['twitter:description', INVITE_TEXT], ['og:url', link]]) h = setTag(h, key, value);
      return h.replace('</head>', () => `${boot}</head>`);
    };
    await sendPublic(req, res, path.join(PUBLIC, 'landing/index.html'), { rewrite, landing: true, memo: `invite|${code.toLowerCase()}`, maxEntries: 500 });
  }
  // POST /api/ref {code}: remembers who invited this visitor, for the sign-in later. The first link wins, an unknown code does nothing.
  async function refCookie(req, res) {
    const code = String((await readJson(req)).code || '').toLowerCase().slice(0, 20), had = /(?:^|;\s*)recode_ref=[^;]/.test(req.headers.cookie || '');
    const ok = !had && !!store.inviterOf(code);
    if (ok) res.setHeader('set-cookie', `recode_ref=${code}; Path=/; Max-Age=${30 * 86400}; HttpOnly; SameSite=Lax${home.protocol === 'https:' ? '; Secure' : ''}`);
    json(res, 200, { ok });
  }

  // ---------- Public share pages: /d/<slug> shows the before and after of a design, and its pictures ----------
  // Only screenshots go out, never code, files or an email address. Every visit also carries the owner's invite code, so a new account becomes their friend.
  let fontFile; // Geist, named by Vite after its content
  const geist = async () => (fontFile ??= '/assets/' + ((await fs.readdir(path.join(PUBLIC, 'assets')).catch(() => [])).find(f => /^geist-latin-wght-normal-.+\.woff2$/.test(f)) || ''));
  const PICTURES = { 'before.png': 'before', 'after.png': 'after', 'og.png': 'og' };
  const refSet = code => `recode_ref=${code}; Path=/; Max-Age=${30 * 86400}; HttpOnly; SameSite=Lax${home.protocol === 'https:' ? '; Secure' : ''}`;
  async function sharePage(req, res, slug, file) {
    const s = store.shared(slug);
    if (!s) throw refuse(404, 'Not found');
    if (file && !Object.hasOwn(PICTURES, file)) throw refuse(404, 'Not found');
    if (s.state !== 'live') {
      if (file) throw refuse(410, 'This design is no longer shared.');
      const values = { title: 'This design is no longer shared', description: INVITE_TEXT, robots: 'noindex', image: `${home.origin}/brand/og.png`, url: `${home.origin}/d/${slug}`, font: await geist() };
      return void await sendPublic(req, res, path.join(PUBLIC, 'share/index.html'), { rewrite: html => fillPage(landing(html), false, values), status: 410 });
    }
    const dir = folder(s.name);
    if (file) {
      const pictures = dir && await shareImages(dir).catch(e => { console.error('Share:', e.message); return null; });
      if (!pictures) throw refuse(404, 'Not found');
      return await sendFile(res, pictures[PICTURES[file]], { 'cache-control': 'public, max-age=3600', 'x-robots-tag': 'noindex' });
    }
    const [info, size] = await Promise.all([dir && fs.readFile(path.join(dir, 'report', 'result.json'), 'utf8').then(JSON.parse, () => null), dir && shareSize(dir).catch(() => null)]);
    if (!info || !size) throw refuse(404, 'Not found');
    shareImages(dir).catch(() => {}); // the pictures are made while the page travels, and a Facebook visit finds them ready
    const agent = req.headers['user-agent'] || '';
    if (agent && !BOT.test(agent)) try { store.seen(slug); } catch (e) { console.error('Share:', e.message); }
    // The first link a visitor follows wins.
    if (!/(?:^|;\s*)recode_ref=[^;]/.test(req.headers.cookie || '')) res.setHeader('set-cookie', refSet(s.code));
    const domain = new URL(info.url).hostname.replace(/^www\./, ''), match = info.match?.[1440] ?? info.match?.[1920] ?? Object.values(info.match || {})[0] ?? null;
    const link = `${home.origin}/d/${slug}`, title = `${s.first} turned ${domain} into clean code`, base = `${link}/`;
    const values = {
      title, description: 'See the before and after. Made with RECODE: paste any website link, get clean HTML and CSS or Next.js + Tailwind.', robots: 'noindex', image: `${base}og.png`, url: link, font: await geist(),
      face: [...s.first][0]?.toUpperCase() || '', first: s.first, domain, match: match == null ? null : Math.round(match * 10) / 10,
      date: new Date(info.checked).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('Sept', 'Sep'),
      before: `${base}before.png`, after: `${base}after.png`, width: size.width, height: size.height,
    };
    await sendPublic(req, res, path.join(PUBLIC, 'share/index.html'), { rewrite: html => fillPage(landing(html), true, values) });
  }

  // ---------- The admin panel. Only owners (ADMIN_EMAIL) get past the first line. ----------
  const SHOWN_DAYS = 30;
  async function designFacts(d) {
    const r = await fs.readFile(path.join(output, d.name, 'report', 'result.json'), 'utf8').then(JSON.parse, () => null);
    return { ...d, title: r?.title || '', url: r?.url || '', match: r?.match ?? null, checked: r?.checked || '', base: r && !d.deleted ? pass(d.name, true) : null };
  }
  const withOwner = u => ({ ...u, owner: !!auth.owner?.(u) });
  // A visit counts once per visitor per day. The visitor is a keyed hash of the day, the address and the browser,
  // so nobody can be followed from one day to the next and no address is kept. Bots and scripts are left out.
  const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|curl|wget|python|node|go-http|headless|lighthouse|monitor/i;
  function countVisit(req) {
    const agent = req.headers['user-agent'] || ''; if (!agent || BOT.test(agent)) return;
    const day = new Date().toLocaleDateString('sv'), address = req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '';
    try { store.visit(day, sign(`visit|${day}|${address}|${agent}`).slice(0, 16)); } catch (e) { console.error('Visit:', e.message); }
  }
  // The bKash number a Speed was sent from: 11 digits, with or without +880 or 880. Null when it is not one.
  const readSender = v => { const n = String(v || '').replace(/[\s-]/g, '').replace(/^(\+?88)(?=01)/, ''); return /^01[3-9]\d{8}$/.test(n) ? n : null; };
  // An email to the owner at once, so the money can be checked. Quietly nothing when email or ADMIN_EMAIL is not set up.
  async function tellOwner(user, claim) {
    const to = adminEmail.split(',').map(e => e.trim()).filter(Boolean);
    if (!mail?.on || !to.length) return;
    const at = new Date(claim.created).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }), link = `${home.origin}/admin/speed`;
    const lines = [`${user.name} (${user.email}) says they sent ৳30 for a Speed.`, '', `From bKash number: ${claim.sender}`, `Time (Dhaka): ${at}`, '', `Check it and approve or reject it here: ${link}`, ''];
    const page = `<p><b>${esc(user.name)}</b> (${esc(user.email)}) says they sent ৳30 for a Speed.</p><p>From bKash number: <b>${esc(claim.sender)}</b><br>Time (Dhaka): ${esc(at)}</p><p><a href="${esc(link)}">Check it and approve or reject it</a></p>`;
    await mail.send({ to, subject: `Speed ৳30 to check: ${claim.sender}`, text: lines.join('\n'), html: page });
  }
  async function adminApi(req, res, who, [part, id, action]) {
    if (!who.panel) throw refuse(404, 'Not found');
    // A build that failed on our side, started again for its owner. It goes in the normal line and counts like their own build.
    if (req.method === 'POST' && part === 'retry') {
      const body = await readJson(req), user = store.admin.user(String(body.owner || '')), target = readUrl(body.url);
      if (!user) throw refuse(404, 'That person was not found.');
      if (!local) await checkPublic(target);
      const owner = { id: user.id, user, admin: false };
      const place = store.reserve(owner);
      if (!place) throw refuse(402, 'They have no designs left this month.');
      store.event('retry', owner.id, target.href);
      const job = startJob(async (log, show, signal, skipper) => {
        try { const r = await convert(target.href, log, show, signal, {}, skipper); store.finish(place, r.name); return describe(owner, r); } catch (e) { store.release(place); throw e; }
      }, 'convert', { owner: owner.id, url: target.href, options: {}, priority: true, onCancel: () => store.release(place) });
      return json(res, 202, { job });
    }
    if (req.method === 'GET' && part === 'overview') {
      const users = store.admin.users();
      const building = [...jobs.values()].filter(j => j.url && !j.done).map(j => ({ url: j.url, seconds: j.since ? Math.round((Date.now() - j.since) / 1000) : null, queue: j.since ? null : j.queue ?? null, log: j.since ? j.log.filter(e => e.type === 'log').map(e => e.text).slice(-120) : [], off: j.off || [], owner: store.admin.user(j.owner || '')?.name || 'Guest' }));
      return json(res, 200, { ...store.admin.overview(Date.now() - SHOWN_DAYS * 864e5), days: SHOWN_DAYS, building, newest: users.slice(0, 5).map(withOwner), latest: await Promise.all(store.admin.designs(40).filter(d => !d.deleted).slice(0, 6).map(designFacts)) });
    }
    if (req.method === 'GET' && part === 'report') {
      const days = new URL(req.url, 'http://x').searchParams.get('days') || '30', today = new Date(); today.setHours(0, 0, 0, 0);
      const since = days === 'all' ? 0 : days === 'today' ? today.getTime() : Date.now() - Math.min(Math.max(Number(days) || 30, 1), 3650) * 864e5;
      return json(res, 200, store.admin.report(since));
    }
    if (req.method === 'GET' && part === 'users' && id) {
      const u = store.admin.user(id);
      if (!u) return json(res, 404, { error: 'That person was not found.' });
      const a = store.admin.activity(id);
      return json(res, 200, { user: withOwner(u), ...a, designs: await Promise.all(a.designs.map(d => designFacts({ ...d, owner: id }))) });
    }
    if (req.method === 'GET' && part === 'users') return json(res, 200, store.admin.users().map(withOwner));
    if (req.method === 'GET' && part === 'designs') return json(res, 200, await Promise.all(store.admin.designs().map(designFacts)));
    if (req.method === 'GET' && part === 'subscriptions') return json(res, 200, store.admin.subscriptions());
    if (req.method === 'GET' && part === 'speed') return json(res, 200, store.admin.speeds());
    if (req.method === 'POST' && part === 'speed') {
      if (action === 'approve') { const gift = store.speedApprove(id || ''); if (gift === null) throw refuse(409, 'This one was already checked.'); return json(res, 200, { gift }); }
      if (action === 'reject') { if (!store.speedReject(id || '')) throw refuse(409, 'This one was already checked.'); return json(res, 200, { done: true }); }
    }
    if (req.method === 'GET' && part === 'feedback') return json(res, 200, await Promise.all(store.feedback.list().map(async f => ({ ...f, base: f.design ? (await designFacts({ name: f.design })).base : null }))));
    if (req.method === 'POST' && part === 'feedback') {
      if (action === 'reply') {
        const text = String((await readJson(req)).text ?? '').trim().slice(0, 1000);
        if (!text) throw refuse(400, 'Write a reply first.');
        if (!store.feedback.reply(id || '', text)) throw refuse(404, 'Not found');
        return json(res, 200, { done: true });
      }
      if (action === 'done' || action === 'open') { if (!store.feedback.done(id || '', action === 'done')) throw refuse(404, 'Not found'); return json(res, 200, { done: true }); }
    }
    if (req.method === 'POST' && part === 'users') {
      const person = store.admin.user(id || '');
      if (!person) throw refuse(404, 'That person was not found.');
      if (action === 'give') {
        const body = await readJson(req), plan = Object.hasOwn(PAID, body.plan || '') ? PAID[body.plan] : null, days = Number(body.days);
        if (!plan) throw refuse(400, 'Choose Starter, Plus or Premium.');
        if (!Number.isInteger(days) || days < 1 || days > 3650) throw refuse(400, 'Days must be a whole number from 1 to 3650.');
        return json(res, 200, store.admin.give(person.id, plan, days, who.user?.email || 'local'));
      }
      if (action === 'end') return json(res, 200, { ended: store.admin.end(person.id) });
    }
    throw refuse(404, 'Not found');
  }

  async function api(req, res, url, [what, name, which, extra]) {
    if (what === 'config') { const user = local ? { admin: true } : await auth.user(req); return json(res, 200, config(user && { user, admin: user.admin, panel: user.panel })); }
    if (what === 'jobs' && which !== 'cancel' && which !== 'skip') {
      const job = jobs.get(name);
      if (!job) throw refuse(404, 'Job not found');
      if (which === 'picture') return sendPicture(res, job.body);
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      // After a dropped connection the browser reconnects by itself and says what it saw last: send only the rest.
      const seen = Math.min(Math.max(+req.headers['last-event-id'] || 0, 0), job.log.length);
      job.log.slice(seen).forEach((e, i) => res.write(`id: ${seen + i + 1}\ndata: ${JSON.stringify(e)}\n\n`));
      if (job.done) return res.end();
      if (job.queue) res.write(`data: ${JSON.stringify({ type: 'queue', queue: job.queue })}\n\n`);
      // Cloudflare closes a connection that stays quiet for about 100 seconds, and one step can take longer.
      const beat = setInterval(() => res.write(': still working\n\n'), 20000);
      job.clients.add(res); req.on('close', () => { clearInterval(beat); job.clients.delete(res); }); return;
    }
    if (what === 'pay' && name === 'callback') {
      const p = pay && store.payment(url.searchParams.get('paymentID') || '');
      const result = p ? await finishPayment(p, url.searchParams.get('status')) : 'failed';
      res.writeHead(303, { location: `/account?payment=${result}` }); return res.end();
    }

    if (what === 'ref' && req.method === 'POST') { slowDown('ref', clientIp(req)); return await refCookie(req, res); }
    const who = await identify(req, res);
    if (what === 'invite') { const i = who.user && !local && inviteOf(who); if (!i) throw refuse(401, 'Sign in with Google to invite friends.', 'signin'); return json(res, 200, i); }
    if (what === 'me') return json(res, 200, await meOf(who, url.searchParams.has('full')));
    // What someone chose in the Speed popup, for the admin report. "paid" is a claim from a bKash number: it brings nothing until the owner approves it.
    if (what === 'tip' && req.method === 'POST') {
      const body = await readJson(req), choice = String(body.choice || ''), design = String(body.design || '').slice(0, 120) || null;
      if (choice === 'paid') {
        if (!who.user) throw refuse(401, 'Sign in first.');
        slowDown('feedback', who.id);
        const sender = readSender(body.sender);
        if (!sender) throw refuse(400, 'Enter the 11-digit bKash number you sent from.');
        const claim = store.speedClaim(who.id, design, sender);
        if (!claim) return json(res, 200, { saved: true, pending: true, already: true });
        tellOwner(who.user, claim).catch(e => console.error('Speed mail:', e.message));
        return json(res, 200, { saved: true, pending: true });
      }
      if (!['shown', 'later', 'send', 'copy', 'close'].includes(choice)) throw refuse(400, 'Unknown choice');
      if (who.user) store.tipped(who.id, design, choice);
      return json(res, 200, { saved: !!who.user });
    }
    // Feedback: ratings, ideas, problems and praise. Only the person's own messages ever come back.
    if (what === 'feedback') {
      if (!who.user) throw refuse(401, 'Sign in with Google to send feedback.', 'signin');
      if (req.method === 'GET') return json(res, 200, store.feedback.mine(who.id));
      if (req.method !== 'POST') throw refuse(405, 'Not allowed');
      slowDown('feedback', who.id);
      const body = await readJson(req), kind = String(body.kind || ''), text = String(body.text ?? '').trim();
      if (!['rating', 'idea', 'problem', 'praise'].includes(kind)) throw refuse(400, 'Choose what you want to tell us.');
      if (text.length > 2000) throw refuse(400, 'Please keep it under 2000 characters.');
      const design = body.design ? String(body.design).slice(0, 120) : null;
      if (design && !owns(who, design)) throw refuse(404, 'Design not found');
      if (kind === 'rating') {
        const rating = Number(body.rating);
        if (![1, 2, 3].includes(rating)) throw refuse(400, 'Choose Great, Okay or Not good.');
        if (!design) throw refuse(400, 'Rate a design.');
        return json(res, 200, { saved: true, id: store.feedback.rate({ owner: who.id, rating, design, text }) });
      }
      const url = body.url ? String(body.url).trim().slice(0, 500) : null, detail = body.detail ? String(body.detail).trim().slice(0, 500) : null;
      if (!text && !detail) throw refuse(400, 'Write a few words first.');
      return json(res, 200, { saved: true, id: store.feedback.add({ owner: who.id, kind, text, design, url, detail }) });
    }
    if (what === 'jobs' && req.method === 'POST') {
      const job = jobs.get(name);
      if (!job?.url || job.owner !== who.id) throw refuse(404, 'Job not found');
      if (which === 'skip') { job.skip(readSteps(await readJson(req))); return json(res, 200, { off: job.off }); }
      job.stop.abort(); return json(res, 200, { cancelled: true });
    }
    if (what === 'sites') return json(res, 200, sitesOf(who));
    if (what === 'site') return await siteApi(req, res, who, [name, which]);
    if (what === 'projects') return json(res, 200, await listProjects(who));
    if (what === 'admin') return await adminApi(req, res, who, [name, which, extra]);
    // A page copied in the person's own browser (the RECODE Copy bookmark). It counts as one design, like any build.
    if (what === 'capture' && req.method === 'POST') {
      if (!who.user) throw refuse(401, 'Sign in with Google to build a page.', 'signin');
      slowDown('capture', who.id);
      mayBuild(who);
      if (Number(req.headers['content-length']) > MAX_SNAPSHOT) throw refuse(413, 'This page is too big to copy this way.');
      const snap = cleanSnapshot(await readBody(req, MAX_SNAPSHOT));
      const place = store.reserve(who);
      if (!place) throw refuse(402, store.allowance(who).plan === FREE ? 'You have used your free designs for this month.' : 'You have used all the designs in your plan for this month.', 'upgrade');
      let tmp;
      try { tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'recode-copy-')); await fs.writeFile(path.join(tmp, 'page.html'), snap.html); } catch (e) { store.release(place); if (tmp) fs.rm(tmp, { recursive: true, force: true }).catch(() => {}); throw e; }
      const file = path.join(tmp, 'page.html'), erase = () => fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
      store.event('browser-copy', who.id, snap.url);
      return json(res, 202, { job: startJob(async (log, show, signal, skipper) => {
        try { const r = await convert(snap.url, log, show, signal, {}, skipper, { file, allowPrivate: local }); store.finish(place, r.name); return describe(who, r); } catch (e) { store.release(place); throw e; } finally { await erase(); }
      }, 'convert', { owner: who.id, url: snap.url, options: {}, priority: skipsLine(who), browser: true, onCancel: () => { store.release(place); erase(); } }) });
    }
    if (what === 'convert' && req.method === 'POST') {
      if (!who.user) throw refuse(401, 'Sign in with Google to build a page.', 'signin');
      const body = await readJson(req), target = readUrl(body.url), options = readOptions(body.options);
      if (!local) await checkPublic(target);
      notBlocked(who, target);
      mayBuild(who);
      const place = store.reserve(who);
      if (!place) throw refuse(402, store.allowance(who).plan === FREE ? 'You have used your free designs for this month.' : 'You have used all the designs in your plan for this month.', 'upgrade');
      return json(res, 202, { job: startJob(async (log, show, signal, skipper) => {
        try { const r = await convert(target.href, log, show, signal, options, skipper); store.finish(place, r.name); return describe(who, r); } catch (e) { store.release(place); throw e; }
      }, 'convert', { owner: who.id, url: target.href, options, priority: skipsLine(who), onCancel: () => store.release(place) }) });
    }
    // The owner's list of reported payments
    if (what === 'sales' && who.admin) {
      if (req.method === 'GET') return json(res, 200, store.claims());
      const p = store.claimed(name || '');
      if (!p) throw refuse(404, 'Payment not found');
      if (which === 'approve' && store.usedElsewhere(p)) throw refuse(409, 'This transaction was already used for another payment.');
      if (which === 'approve') store.paid(p.id, p.trx_id); else if (which === 'reject') store.reject(p.id); else throw refuse(404, 'Not found');
      return json(res, 200, { done: true });
    }
    if (what === 'pay' && req.method === 'POST') {
      if (!who.user) throw refuse(401, 'Sign in with Google to choose a plan.', 'signin');
      const plan = Object.hasOwn(PAID, name || '') ? PAID[name] : null;
      if (!plan) throw refuse(404, 'That plan does not exist.');
      if (!pay && number) {
        const body = await readJson(req), sender = String(body.sender || '').replace(/[\s-]/g, '').replace(/^(\+?88)(?=01)/, ''), trx = String(body.trx || '').trim().toUpperCase();
        if (!/^01[3-9]\d{8}$/.test(sender)) throw refuse(400, 'Enter the 11-digit bKash number you paid from.');
        if (!/^[A-Z0-9]{8,12}$/.test(trx)) throw refuse(400, 'Enter the transaction ID from the bKash message, for example 9C71A2B3DE.');
        const r = store.claim(who.id, plan, { trx, sender, buyer: `${who.user.name} (${who.user.email})` });
        if (r === 'waiting') throw refuse(409, 'Your last payment is still being checked.');
        if (r === 'used') throw refuse(409, 'This transaction ID was already used.');
        return json(res, 201, { sent: true });
      }
      if (!pay) throw refuse(503, 'bKash payment is not connected yet.');
      const id = store.newPayment(who.id, plan);
      try {
        const p = await pay.create({ amount: plan.price, invoice: id, payer: who.id.slice(0, 50), callbackURL: `${home.origin}/api/pay/callback` });
        store.sent(id, p.id); return json(res, 200, { url: p.url });
      } catch (e) { store.mark(id, 'failed'); console.error('bKash:', e.message); throw refuse(502, 'bKash could not start the payment. Try again in a minute.'); }
    }

    // Deleted designs: the list, putting one back, and removing one for good
    if (what === 'trash') {
      if (!who.user) throw refuse(401, 'Sign in with Google to manage your designs.', 'signin');
      const bin = store.inTrash(who.id);
      if (req.method === 'GET') {
        const read = async n => { try { return describe(who, JSON.parse(await fs.readFile(path.join(output, n, 'report', 'result.json'), 'utf8'))); } catch { return null; } };
        const pages = await Promise.all(bin.designs.map(async d => { const r = await read(d.name); return { key: d.name, title: r?.title || d.name, url: r?.url || '', deleted: d.deleted, picture: r && { base: r.base, checked: r.checked } }; }));
        const sites = await Promise.all(bin.sites.map(async s => { const r = s.names[0] && await read(s.names[0]); return { key: s.id, site: true, title: s.title, url: s.url, deleted: s.deleted, picture: r && { base: r.base, checked: r.checked } }; }));
        return json(res, 200, { days: TRASH_DAYS, list: [...pages, ...sites].sort((a, b) => b.deleted - a.deleted) });
      }
      const design = bin.designs.find(d => d.name === name), site = bin.sites.find(s => s.id === name);
      if (!design && !site) throw refuse(404, 'Not found');
      if (which === 'restore') { if (site) store.restoreSite(who.id, name); else store.restore(who.id, name); return json(res, 200, { restored: true }); }
      if (which !== 'erase') throw refuse(404, 'Not found');
      for (const n of site ? site.names : [name]) { await eraseFiles(n); store.forget(who.id, n); }
      if (site) store.forgetSite(name);
      return json(res, 200, { erased: true });
    }

    // Everything below is about one design, and only its owner gets an answer.
    const dir = folder(name);
    if (what === 'edit') {
      if (!who.user) throw refuse(401, 'Sign in with Google to edit a design.', 'signin');
      if (!dir || !owns(who, name)) throw refuse(404, 'Not found');
      return await editing.api(req, res, who, [name, which], { readBody, json, slowDown });
    }
    if (!dir || !owns(who, name)) throw refuse(404, 'Not found');
    // The public link of a design: turned on (the same address every time) and off again
    if (what === 'designs' && which === 'share' && (req.method === 'POST' || req.method === 'DELETE')) {
      if (!who.user || local) throw refuse(401, 'Sign in with Google to share a design.', 'signin');
      if (req.method === 'DELETE') { store.unshare(who.id, name); return json(res, 200, { stopped: true }); }
      // A page copied from the person's own browser may hold what only they can see: it is never made public.
      if (JSON.parse(await fs.readFile(path.join(dir, 'report', 'result.json'), 'utf8').catch(() => '{}')).source === 'browser') throw refuse(403, 'A page copied from your browser cannot be shared. It may show things only you can see.');
      slowDown('share', who.id);
      if (!await shareSize(dir).catch(() => null)) throw refuse(409, 'This design has no pictures to share yet.');
      const r = store.share(who.id, name);
      if (!r) throw refuse(404, 'Not found');
      shareImages(dir).catch(() => {});
      return json(res, 200, shareOf(r));
    }
    if (what === 'designs' && req.method === 'POST') {
      if (!who.user) throw refuse(401, 'Sign in with Google to manage your designs.', 'signin');
      if (which === 'rename') {
        const file = path.join(dir, 'report', 'result.json'), title = readTitle(await readJson(req));
        await fs.writeFile(file, JSON.stringify({ ...JSON.parse(await fs.readFile(file, 'utf8')), title }, null, 2)); return json(res, 200, { renamed: true });
      }
      if (which === 'delete') {
        if (store.siteOf(name)) throw refuse(409, 'This page is part of a website. Delete the website instead.');
        if (local) store.take(who.id, name); // a folder made with cli.js has no owner yet
        if (!store.trash(who.id, name)) throw refuse(409, 'This design belongs to another account.');
        return json(res, 200, { deleted: true });
      }
      throw refuse(404, 'Not found');
    }
    if (what === 'recheck' && req.method === 'POST') {
      if (!who.user) throw refuse(401, 'Sign in with Google to measure your version.', 'signin');
      return json(res, 202, { job: startJob(async log => { log('Comparing your version with the original'); return describe(who, await recheck(name)); }) });
    }
    if (what === 'files' && Object.hasOwn(EDITABLE, which || '')) {
      if (!who.user && which !== 'html') throw refuse(401, 'Sign in with Google to open the CSS.', 'signin');
      if (!who.user && req.method !== 'GET') throw refuse(401, 'Sign in with Google to save changes.', 'signin');
      const file = path.join(dir, EDITABLE[which]);
      if (req.method === 'PUT') { const body = await readBody(req); return json(res, 200, { saved: true, ...await editing.saveFile(name, which, body, { bake: url.searchParams.get('bake') === '1', rev: url.searchParams.get('rev') }) }); }
      return sendFile(res, file, { 'content-type': 'text/plain; charset=utf-8' });
    }
    if (what === 'zip') {
      if (!who.user) throw refuse(401, 'Sign in with Google to download.', 'signin');
      const format = url.searchParams.get('format') || 'html';
      if (!Object.hasOwn(ZIP_FORMATS, format)) throw refuse(400, 'That download format is not available.');
      const body = await ZIP_FORMATS[format].make(dir, name);
      if (!store.download(who, name)) throw refuse(402, 'You have used your free download. Pick a plan to download every design.', 'upgrade');
      res.writeHead(200, { 'content-type': 'application/zip', 'cache-control': 'no-store', 'content-disposition': `attachment; filename="${name}${ZIP_FORMATS[format].suffix}.zip"` });
      return res.end(body);
    }
    throw refuse(404, 'Not found');
  }

  // Designs saved from a block page before it was recognised: trashed and refunded once (see cleanBlocked).
  if (!local) cleanBlocked({ store, output, fs, path }).then(n => n && console.log(`Gave back ${n} build(s) for designs made from block pages`), e => console.error('Block-page cleanup:', e.message));

  return http.createServer(async (req, res) => {
    try {
      if (!hosts.includes(req.headers.host)) return json(res, 403, { error: 'Forbidden' });
      if (req.method !== 'GET' && !origins.includes(req.headers.origin)) return json(res, 403, { error: 'Forbidden' });
      const url = new URL(req.url, 'http://localhost'), parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (req.method === 'GET' && (!parts.length || (parts.length === 1 && ['privacy', 'terms'].includes(parts[0])) || APP_PAGES.includes(parts[0]))) countVisit(req);
      if (req.method === 'GET' && parts[0] === 'd' && (parts.length === 2 || parts.length === 3)) return await sharePage(req, res, parts[1], parts[2]);
      if (req.method === 'GET' && parts[0] === 'r' && parts.length === 2) { countVisit(req); return await invitePage(req, res, parts[1]); }
      // /preview/<name>: only the copied site, full screen, for its owner. Emails link here; a signed-out visitor signs in first.
      if (req.method === 'GET' && parts[0] === 'preview' && parts.length === 2) {
        const who = await identify(req, res), name = parts[1];
        const to = !who.user && !local ? `/sign-in?next=${encodeURIComponent(url.pathname)}` : owns(who, name) && folder(name) && await fs.stat(folder(name)).then(() => true, () => false) ? pass(name, true) : null;
        if (!to) return json(res, 404, { error: 'Not found' });
        res.writeHead(302, { location: to, 'cache-control': 'no-store' }); return res.end();
      }
      if (parts[0] === 'api') return await api(req, res, url, parts.slice(1));
      if (parts[0] === 'auth') { slowDown('auth', clientIp(req)); if (!await auth.handle?.(req, res, url)) json(res, 404, { error: 'Not found' }); return; }
      if (APP_PAGES.includes(parts[0])) return await appPage(req, res, url, parts[0]);
      if (parts[0] === 'view' || (local && parts[0] === 'output')) {
        const view = parts[0] === 'view', name = parts[view ? 2 : 1], rel = parts.slice(view ? 3 : 2).join('/') || 'index.html';
        const level = view ? checkPass(parts[1], name) : 'f', dir = level && folder(name);
        const allowed = level === 'f' || /^(report\.html|report\/[\w-]+\.png)$/.test(rel), file = dir && allowed && inside(dir, rel);
        // Lists show a small cover, made from the full picture the first time it is asked for. Its address carries the build time, so it can be kept.
        if (file && /^edit([\\/]|$)/i.test(path.relative(dir, file))) return json(res, 404, { error: 'Not found' }); // the editor's own files are never served
        if (file && rel === 'report/cover.png') { try { return await sendFile(res, await cover(path.join(dir, 'report', 'rebuilt-1440.png'), file), { 'cache-control': 'private, max-age=604800' }); } catch { return json(res, 404, { error: 'Not found' }); } }
        // Rebuilt pages run in their own origin, so their script cannot reach this app.
        return file ? await sendFile(res, file, { 'content-security-policy': 'sandbox allow-scripts', 'access-control-allow-origin': 'null', 'referrer-policy': 'no-referrer' }, req.headers.range || '') : json(res, 404, { error: 'Not found' });
      }
      // Built by web/: the landing page is plain HTML, the other pages are the app.
      const LEGAL = { privacy: 'legal/privacy.html', terms: 'legal/terms.html' };
      const file = inside(PUBLIC, !parts.length ? 'landing/index.html' : parts.length === 1 && LEGAL[parts[0]] ? LEGAL[parts[0]] : APP_PAGES.includes(parts[0]) ? 'index.html' : parts.join('/'));
      if (!file || !await sendPublic(req, res, file, { version: url.searchParams.get('v'), landing: !parts.length, rewrite: !parts.length ? landing : undefined, memo: !parts.length ? 'landing' : undefined })) json(res, 404, { error: 'Not found' });
      return;
    } catch (e) {
      if (res.headersSent) return res.end();
      if (e.status) return json(res, e.status, { error: e.message, reason: e.reason, ...e.extra }, e.retry ? { 'retry-after': String(e.retry) } : {});
      if (e.code === 'ENOENT' || e instanceof URIError) return json(res, 404, { error: 'Not found' });
      console.error(e); json(res, 500, { error: 'Something went wrong. Try again.' });
    }
  });
}
