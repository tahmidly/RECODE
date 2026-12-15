// The web server: pages, conversions, accounts and payments.
// server.js starts it with the real services, test/accounts.mjs with stand-ins.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { BlockList, isIPv6 } from 'node:net';
import { zipSync } from 'fflate';
import { mime } from './pipeline.js';
import { PAID, FREE } from './plans.js';

const PUBLIC = path.resolve(import.meta.dirname, '..', 'public');
const EDITABLE = { html: 'index.html', css: 'css/style.css' };
const APP_PAGES = ['studio', 'account', 'sign-in', 'sso-callback'];
const inside = (base, rel) => { const p = path.resolve(base, '.' + path.sep + rel); return p.startsWith(base + path.sep) ? p : null; };
const finite = n => (Number.isFinite(n) ? n : null); // JSON has no Infinity: null means no limit
const refuse = (code, error, reason) => Object.assign(new Error(error), { status: code, reason });
const json = (res, code, data) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };

const closed = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) closed.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) closed.addSubnet(net, bits, 'ipv6');
// Visitors may only convert public websites, never machines on the server's own network.
async function checkPublic(url) {
  const found = await lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true }).catch(() => []);
  if (!found.length) throw refuse(400, 'That website could not be found.');
  if (found.some(a => closed.check(a.address, isIPv6(a.address) ? 'ipv6' : 'ipv4'))) throw refuse(400, 'Only public websites can be converted.');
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
async function sendFile(res, file, headers = {}) {
  try {
    const body = await fs.readFile(file), full = file.endsWith('.js') ? 'text/javascript' : mime(file);
    res.writeHead(200, { 'content-type': /text/.test(full) ? `${full}; charset=utf-8` : full, 'cache-control': 'no-store', ...headers });
    res.end(body);
  } catch { json(res, 404, { error: 'Not found' }); }
}
async function zipProject(dir) {
  const files = {};
  for (const f of await fs.readdir(dir, { recursive: true, withFileTypes: true })) {
    const full = path.join(f.parentPath, f.name), rel = path.relative(dir, full).replaceAll('\\', '/');
    if (f.isFile() && /^(index\.html$|css\/|js\/|assets\/)/.test(rel)) files[rel] = new Uint8Array(await fs.readFile(full));
  }
  return Buffer.from(zipSync(files));
}

export function createApp({ port, appUrl, output, store, auth, pay, secret, convert, recheck, local = false }) {
  const home = new URL(appUrl), origins = [...new Set([home.origin, `http://localhost:${port}`, `http://127.0.0.1:${port}`])], hosts = origins.map(o => new URL(o).host);
  const folder = name => (/^[a-z0-9-]+$/.test(name || '') ? path.join(output, name) : null);
  const jobs = new Map();
  let queue = Promise.resolve(); // one conversion at a time keeps Chrome fast and results stable

  function startJob(work) {
    const id = randomUUID(), job = { log: [], done: null, clients: new Set() };
    jobs.set(id, job);
    const emit = e => { job.log.push(e); for (const c of job.clients) c.write(`data: ${JSON.stringify(e)}\n\n`); };
    const finish = e => { emit(e); job.done = true; for (const c of job.clients) c.end(); job.clients.clear(); setTimeout(() => jobs.delete(id), 600000).unref(); };
    queue = queue.then(() => work(text => emit({ type: 'log', text })))
      .then(result => finish({ type: 'done', result }), e => finish({ type: 'error', text: e.message.split('\n')[0] }));
    return id;
  }

  // ---------- Who is asking ----------
  async function identify(req, res) {
    if (local) return { id: 'local', user: { name: 'You', email: '', image: '' }, admin: true, all: true };
    const guest = /(?:^|;\s*)recode_guest=([0-9a-f-]{36})/.exec(req.headers.cookie || '')?.[1], user = await auth.user(req);
    if (user) {
      const who = { id: user.id, user, admin: user.admin };
      if (guest) store.adopt(`guest:${guest}`, who);
      return who;
    }
    const id = guest || randomUUID();
    if (!guest) res.setHeader('set-cookie', `recode_guest=${id}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${home.protocol === 'https:' ? '; Secure' : ''}`);
    return { id: `guest:${id}`, user: null, admin: false };
  }
  // Designs made before accounts existed have no owner. They belong to the site owner.
  const owns = (who, name) => { const o = store.owner(name); return who.all || o === who.id || (who.admin && o === null); };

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

  async function listProjects(who) {
    const names = who.admin ? (await fs.readdir(output).catch(() => [])).filter(n => owns(who, n)) : store.names(who.id), list = [];
    for (const n of names) {
      try { list.push(describe(who, JSON.parse(await fs.readFile(path.join(output, n, 'report', 'result.json'), 'utf8')))); } catch { /* unfinished folder */ }
    }
    return list.sort((a, b) => b.checked.localeCompare(a.checked));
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

  async function api(req, res, url, [what, name, which]) {
    if (what === 'config') return json(res, 200, { clerkKey: auth.key, payments: !!pay, local });
    if (what === 'jobs') {
      const job = jobs.get(name);
      if (!job) throw refuse(404, 'Job not found');
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      for (const e of job.log) res.write(`data: ${JSON.stringify(e)}\n\n`);
      if (job.done) return res.end();
      job.clients.add(res); req.on('close', () => job.clients.delete(res)); return;
    }
    if (what === 'pay' && name === 'callback') {
      const p = pay && store.payment(url.searchParams.get('paymentID') || '');
      const result = p ? await finishPayment(p, url.searchParams.get('status')) : 'failed';
      res.writeHead(303, { location: `/account?payment=${result}` }); return res.end();
    }

    const who = await identify(req, res);
    if (what === 'me') {
      const full = url.searchParams.has('full');
      if (full) await retryUnclear(who);
      const a = store.allowance(who);
      return json(res, 200, {
        user: who.user && { name: who.user.name, email: who.user.email, image: who.user.image },
        plan: a.plan.id, planName: a.plan.name, designs: finite(a.plan.designs), used: a.used, left: finite(a.left),
        downloads: finite(a.plan.downloads), downloadsLeft: finite(a.downloadsLeft), downloaded: a.downloaded, ends: a.ends,
        ...(full && who.user ? { payments: store.payments(who.id) } : {}),
      });
    }
    if (what === 'projects') return json(res, 200, await listProjects(who));
    if (what === 'convert' && req.method === 'POST') {
      const raw = String((await readJson(req)).url || '').trim();
      let target; try { target = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw refuse(400, 'That is not a valid URL.'); }
      if (!/^https?:$/.test(target.protocol) || !raw) throw refuse(400, 'Enter an http or https address.');
      if (!local) await checkPublic(target);
      if (!who.admin && store.busy(who.id)) throw refuse(409, 'Your last page is still being converted. Wait until it is done.');
      const place = store.reserve(who);
      if (!place && !who.user) throw refuse(401, 'You have used your free design. Sign in with Google to make more.', 'signin');
      if (!place) throw refuse(402, store.allowance(who).plan === FREE ? `You have used your ${FREE.designs} free designs.` : 'You have used all the designs in your plan for this month.', 'upgrade');
      return json(res, 202, { job: startJob(async log => {
        try { const r = await convert(target.href, log); store.finish(place, r.name); return describe(who, r); } catch (e) { store.release(place); throw e; }
      }) });
    }
    if (what === 'pay' && req.method === 'POST') {
      if (!who.user) throw refuse(401, 'Sign in with Google to choose a plan.', 'signin');
      const plan = Object.hasOwn(PAID, name || '') ? PAID[name] : null;
      if (!plan) throw refuse(404, 'That plan does not exist.');
      if (!pay) throw refuse(503, 'bKash payment is not connected yet.');
      const id = store.newPayment(who.id, plan);
      try {
        const p = await pay.create({ amount: plan.price, invoice: id, payer: who.id.slice(0, 50), callbackURL: `${home.origin}/api/pay/callback` });
        store.sent(id, p.id); return json(res, 200, { url: p.url });
      } catch (e) { store.mark(id, 'failed'); console.error('bKash:', e.message); throw refuse(502, 'bKash could not start the payment. Try again in a minute.'); }
    }

    // Everything below is about one design, and only its owner gets an answer.
    const dir = folder(name);
    if (!dir || !owns(who, name)) throw refuse(404, 'Not found');
    if (what === 'recheck' && req.method === 'POST') {
      if (!who.user) throw refuse(401, 'Sign in with Google to measure your version.', 'signin');
      return json(res, 202, { job: startJob(async log => { log('Comparing your version with the original'); return describe(who, await recheck(name)); }) });
    }
    if (what === 'files' && Object.hasOwn(EDITABLE, which || '')) {
      if (!who.user && which !== 'html') throw refuse(401, 'Sign in with Google to open the CSS.', 'signin');
      if (!who.user && req.method !== 'GET') throw refuse(401, 'Sign in with Google to save changes.', 'signin');
      const file = path.join(dir, EDITABLE[which]);
      if (req.method === 'PUT') { const body = await readBody(req); await fs.access(file); await fs.writeFile(file, body); return json(res, 200, { saved: true }); }
      return sendFile(res, file, { 'content-type': 'text/plain; charset=utf-8' });
    }
    if (what === 'zip') {
      if (!who.user) throw refuse(401, 'Sign in with Google to download.', 'signin');
      const body = await zipProject(dir);
      if (!store.download(who, name)) throw refuse(402, 'You have used your free download. Pick a plan to download every design.', 'upgrade');
      res.writeHead(200, { 'content-type': 'application/zip', 'cache-control': 'no-store', 'content-disposition': `attachment; filename="${name}.zip"` });
      return res.end(body);
    }
    throw refuse(404, 'Not found');
  }

  return http.createServer(async (req, res) => {
    try {
      if (!hosts.includes(req.headers.host)) return json(res, 403, { error: 'Forbidden' });
      if (req.method !== 'GET' && !origins.includes(req.headers.origin)) return json(res, 403, { error: 'Forbidden' });
      const url = new URL(req.url, 'http://localhost'), parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (parts[0] === 'api') return await api(req, res, url, parts.slice(1));
      if (parts[0] === 'view' || (local && parts[0] === 'output')) {
        const view = parts[0] === 'view', name = parts[view ? 2 : 1], rel = parts.slice(view ? 3 : 2).join('/') || 'index.html';
        const level = view ? checkPass(parts[1], name) : 'f', dir = level && folder(name);
        const allowed = level === 'f' || /^(report\.html|report\/[\w-]+\.png)$/.test(rel), file = dir && allowed && inside(dir, rel);
        // Rebuilt pages run in their own origin, so their script cannot reach this app.
        return file ? await sendFile(res, file, { 'content-security-policy': 'sandbox allow-scripts', 'access-control-allow-origin': 'null', 'referrer-policy': 'no-referrer' }) : json(res, 404, { error: 'Not found' });
      }
      // Built by web/: the landing page is plain HTML, the other pages are the app.
      const file = inside(PUBLIC, !parts.length ? 'landing/index.html' : APP_PAGES.includes(parts[0]) ? 'index.html' : parts.join('/'));
      return file ? await sendFile(res, file) : json(res, 404, { error: 'Not found' });
    } catch (e) {
      if (res.headersSent) return res.end();
      if (e.status) return json(res, e.status, { error: e.message, reason: e.reason });
      if (e.code === 'ENOENT' || e instanceof URIError) return json(res, 404, { error: 'Not found' });
      console.error(e); json(res, 500, { error: 'Something went wrong. Try again.' });
    }
  });
}
