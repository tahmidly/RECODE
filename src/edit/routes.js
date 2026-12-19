// /api/edit/<design>: the visual editor's side of the server. app.js hands over every request after it knows who is asking.
// The files of a design stay what they always were (index.html and css/style.css). The edits live in the database as a log, the original is kept
// in <design>/edit/, and index.html is written from the two whenever the log changes. Everything about one design happens in turn (exclusive).
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { editJob } from './worker.js';
import { sha } from './index.js';
import { LIMITS } from './ops.js';

const gone = e => e?.code === 'ENOENT';
const stale = row => Object.assign(new Error('This design was changed somewhere else.'), { status: 409, reason: 'stale', extra: { rev: row.rev, epoch: row.epoch, ops: JSON.parse(row.ops) } });
const refuse = (status, message, reason) => Object.assign(new Error(message), { status, reason });
const sum = (html, css) => sha(`${html}\0${css}`);
// A file appears whole or not at all
async function put(file, data) {
  const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  try { await fs.writeFile(tmp, data); await fs.rename(tmp, file); } catch (e) { await fs.rm(tmp, { force: true }); throw e; }
}

export function createEditing({ store, folder }) {
  const locks = new Map();
  const exclusive = (name, work) => {
    const run = (locks.get(name) || Promise.resolve()).then(work), tail = run.catch(() => {});
    locks.set(name, tail); tail.then(() => { if (locks.get(name) === tail) locks.delete(name); });
    return run;
  };
  // EDITOR=off|admin|on, read every time, so it can be turned off without a new build. EDITOR_STEPS=1,2 says which kinds of edits work.
  const mode = () => ({ off: 'off', on: 'on' })[process.env.EDITOR] || 'admin';
  const steps = () => { const s = (process.env.EDITOR_STEPS || '1').split(',').map(Number).filter(n => n >= 1 && n <= 5); return s.length ? s : [1]; };
  const allowed = who => !!who.user && (mode() === 'on' || (mode() === 'admin' && !!(who.admin || who.panel)));
  const flag = who => (allowed(who) ? { steps: steps() } : false);

  const files = name => { const dir = folder(name); return { dir, html: path.join(dir, 'index.html'), css: path.join(dir, 'css', 'style.css'), edit: path.join(dir, 'edit'), baseHtml: path.join(dir, 'edit', 'base.html'), baseCss: path.join(dir, 'edit', 'base.css') }; };
  const read = f => fs.readFile(f, 'utf8');
  const readBase = async f => ({ html: await read(f.baseHtml), css: await read(f.baseCss) });
  const apply = (row, base, ops, annotate = false) => editJob('apply', { key: row.base_sha, base: base.html, ops, annotate, steps: steps() });

  // Writes the files from the log. A crash in the middle is repaired by the check in open().
  async function write(name, row, html, css, sameCss) {
    const f = files(name);
    await put(f.html, html);
    if (!sameCss) await put(f.css, css);
    store.edits.matted(name, row.rev, sum(html, css));
  }
  async function snapshot(name, html, css) {
    const f = files(name);
    await fs.mkdir(f.edit, { recursive: true });
    await put(f.baseHtml, html); await put(f.baseCss, css);
  }
  // The row of a design, made on the first visit. If the files are not what the log makes (a crash, or a file changed by hand), they are written again from the log.
  async function open(name, owner) {
    const f = files(name);
    let row = store.edits.get(name);
    const [html, css] = await Promise.all([read(f.html), read(f.css)]);
    if (!row) {
      await snapshot(name, html, css);
      return store.edits.open(name, owner, sum(html, css), sum(html, css));
    }
    let base;
    try { base = await readBase(f); } catch (e) { if (!gone(e)) throw e; }
    if (!base || sum(base.html, base.css) !== row.base_sha) {
      // The original is missing or is not the one of the log (a crash while the code was saved): what is on disk now becomes the original.
      await snapshot(name, html, css); store.event('edit-repair', owner, name);
      row = store.edits.rebase(name, sum(html, css)); await write(name, row, html, css, true); return store.edits.get(name);
    }
    if (row.mat_sha !== sum(html, css)) {
      const done = await apply(row, base, JSON.parse(row.ops));
      await write(name, row, done.html, base.css, css === base.css);
    }
    return store.edits.get(name);
  }
  // done: the checked ops and the page they make. The log is stored first, then the files are written from it.
  const commit = async (name, row, done, base, keep) => {
    const text = JSON.stringify(done.ops);
    if (text === row.ops) return row.rev;
    const next = store.edits.save(name, row.rev, row.epoch, text, keep);
    if (next === null) throw stale(store.edits.get(name));
    await write(name, { ...row, rev: next }, done.html, base.css, (await read(files(name).css).catch(() => null)) === base.css);
    return next;
  };

  // The cache of previews: one for each design, for its newest save
  const pages = new Map();
  async function page(name, who, req, res) {
    const row = await exclusive(name, () => open(name, who.id)), key = `${name}|${row.epoch}|${row.rev}`, tag = `"${row.epoch}-${row.rev}"`;
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, { etag: tag }); return res.end(); }
    let html = pages.get(key);
    if (!html) {
      const base = await readBase(files(name)), done = await apply(row, base, JSON.parse(row.ops), true);
      // The style sheet goes inside the page, as in the studio's preview
      const css = base.css.replace(/\.\.\/assets\//g, 'assets/').replace(/<\/style/gi, '<\\/style');
      html = done.html.replace(/<link[^>]+href="css\/style\.css"[^>]*>/i, () => `<style>${css}</style>`);
      for (const k of pages.keys()) if (k.startsWith(`${name}|`)) pages.delete(k);
      pages.set(key, html); if (pages.size > 12) pages.delete(pages.keys().next().value);
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'private, no-cache', etag: tag, 'content-security-policy': 'sandbox', 'x-content-type-options': 'nosniff' });
    res.end(html);
  }

  async function readJson(req, readBody) {
    const body = await readBody(req, LIMITS.opsBytes + 4096);
    try { return JSON.parse(body) || {}; } catch { throw refuse(400, 'Your edits could not be read.'); }
  }

  // A design's files changed by hand: the code becomes the new original. Called with the files in place.
  async function rebase(name, html, css) {
    await snapshot(name, html, css);
    const next = store.edits.rebase(name, sum(html, css));
    store.edits.matted(name, next.rev, sum(html, css));
    return next;
  }

  // PUT /api/files for a design, as one step: both text files or only one are written whole. While edits exist the code can only be saved as a bake.
  async function saveFile(name, which, body, { bake = false, rev = null } = {}) {
    return exclusive(name, async () => {
      const f = files(name), file = which === 'html' ? f.html : f.css, row = store.edits.get(name);
      await fs.access(file);
      if (!row) { await put(file, body); return {}; }
      if (row.ops !== '[]' && !(bake && Number(rev) === row.rev)) throw Object.assign(refuse(409, 'Saving the code makes your visual edits permanent.', 'edits'), { extra: { rev: row.rev } });
      await put(file, body);
      const [html, css] = await Promise.all([read(f.html), read(f.css)]);
      return { rev: (await rebase(name, html, css)).rev };
    });
  }

  async function api(req, res, who, [name, part], { readBody, json, slowDown }) {
    const method = req.method;
    if (!allowed(who)) throw refuse(503, mode() === 'off' ? 'The editor is turned off for now.' : 'The editor is not open to everyone yet.');
    if (!who.all) slowDown('edit', who.id);
    if (!part && method === 'GET') {
      const row = await exclusive(name, () => open(name, who.id));
      store.event('edit-open', who.id, name);
      return json(res, 200, { rev: row.rev, epoch: row.epoch, ops: JSON.parse(row.ops), steps: steps(), limits: { html: LIMITS.html, ops: LIMITS.ops } });
    }
    if (part === 'page' && method === 'GET') return await page(name, who, req, res);
    if (part === 'history' && method === 'GET') {
      const row = await exclusive(name, () => open(name, who.id));
      return json(res, 200, { rev: row.rev, list: store.edits.snaps(name, row.epoch).map(s => ({ rev: s.rev, created: s.created, edits: JSON.parse(s.ops).length })) });
    }
    if (method === 'PUT' && !part) {
      const body = await readJson(req, readBody);
      if (!Number.isInteger(body.baseRev)) throw refuse(400, 'Your edits could not be read.');
      try {
        const rev = await exclusive(name, async () => {
          const row = await open(name, who.id);
          if (body.baseRev !== row.rev || (body.epoch != null && body.epoch !== row.epoch)) throw stale(row);
          const base = await readBase(files(name)), done = await apply(row, base, body.ops);
          return commit(name, row, done, base);
        });
        return json(res, 200, { rev });
      } catch (e) {
        if (e.reason === 'stale') store.event('edit-conflict', who.id, name);
        else if (!e.status || e.status >= 500 || e.status === 422) store.event('edit-save-error', who.id, name, String(e.message).slice(0, 200));
        throw e;
      }
    }
    if (method === 'POST' && part === 'restore') {
      const body = await readJson(req, readBody), want = Number(body.rev);
      const rev = await exclusive(name, async () => {
        const row = await open(name, who.id);
        if (body.baseRev !== row.rev) throw stale(row);
        const ops = want === -1 ? [] : (() => { const s = store.edits.snap(name, row.epoch, want); if (!s) throw refuse(404, 'That version is not there any more.'); return JSON.parse(s.ops); })();
        const base = await readBase(files(name)), done = await apply(row, base, ops);
        store.edits.keep(name);
        return commit(name, row, done, base, true);
      });
      return json(res, 200, { rev, ops: JSON.parse(store.edits.get(name).ops) });
    }
    // The code of the Code tab, saved whole. It becomes the original, and the edits so far become part of it.
    if (method === 'POST' && part === 'code') {
      const body = await readJson(req, readBody);
      const out = await exclusive(name, async () => {
        const row = store.edits.get(name), f = files(name);
        if (row && row.ops !== '[]' && Number(body.rev) !== row.rev) throw stale(row);
        for (const [key, file] of [['html', f.html], ['css', f.css]]) if (typeof body[key] === 'string') await put(file, body[key]);
        if (!row) return {};
        const [html, css] = await Promise.all([read(f.html), read(f.css)]);
        return { rev: (await rebase(name, html, css)).rev };
      });
      return json(res, 200, { saved: true, ...out });
    }
    throw refuse(404, 'Not found');
  }
  return { api, saveFile, flag, allowed, gate: allowed };
}
