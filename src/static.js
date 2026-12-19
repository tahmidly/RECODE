// The website's own files: pages, styles, scripts, pictures and fonts, the same for every visitor.
// Cloudflare and browsers may keep them. Designs and account data never go through here.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { mime } from './pipeline.js';

const YEAR = 'public, max-age=31536000, immutable', HOUR = 'public, max-age=3600', ASK = 'no-cache';
// Needs a Cloudflare cache rule for "/". Without one Cloudflare ignores it, because it never keeps HTML by itself.
const LANDING = 'public, max-age=0, s-maxage=60, must-revalidate';
const HASHED = /[\\/]assets[\\/][^\\/]+-[\w-]{8}\.\w+$/; // Vite puts a hash of the content in these names
const LINK = /((?:src|href)=")(\/(?:brand|landing|assets)\/[^"?#]+\.\w+)(")/g;

export function createStatic(root) {
  const memos = new Map(); // key -> { body, tag, until, stamp }: a rewritten page kept for a minute, so a spike does not rewrite it every time
  const marks = new Map(); // file -> a short mark that changes with its content
  async function markOf(file) {
    const { mtimeMs, size } = await fs.stat(file), old = marks.get(file);
    if (old?.mtimeMs === mtimeMs && old.size === size) return old.mark;
    const mark = createHash('sha1').update(await fs.readFile(file)).digest('hex').slice(0, 10);
    marks.set(file, { mtimeMs, size, mark }); return mark;
  }
  // Links in a page get the mark of their file. A changed file has a new address, so nobody sees an old copy.
  async function page(file) {
    const html = await fs.readFile(file, 'utf8'), found = new Map();
    for (const [, , url] of html.matchAll(LINK)) if (!found.has(url)) found.set(url, HASHED.test(url) ? null : await markOf(path.join(root, url)).catch(() => null));
    return html.replace(LINK, (all, a, url, b) => (found.get(url) ? `${a}${url}?v=${found.get(url)}${b}` : all));
  }
  // file is already known to be inside root. Answers false when it does not exist.
  // rewrite: changes the page's text before it is sent, for the invite page's preview tags.
  // status: for a page that answers with something else than 200, like 410 for a design that is no longer shared.
  // boot: what the app needs first, put into the page so it can show at once without asking the server again.
  return async function send(req, res, file, { version, landing, boot, rewrite, status = 200, memo, maxEntries = 100 } = {}) {
    let body, tag, keep;
    try {
      if (file.endsWith('.html')) {
        const stamp = memo && (({ mtimeMs, size }) => `${mtimeMs}|${size}`)(await fs.stat(file)), hit = memo && memos.get(memo);
        if (hit && hit.stamp === stamp && hit.until > Date.now()) ({ body, tag } = hit);
        else {
          body = await page(file); if (rewrite) body = rewrite(body); tag = createHash('sha1').update(body).digest('hex').slice(0, 16);
          if (memo) { if (memos.size >= maxEntries) memos.delete(memos.keys().next().value); memos.set(memo, { body, tag, stamp, until: Date.now() + 60e3 }); }
        }
        keep = landing ? LANDING : ASK;
      }
      // An address with the mark of an older file must not keep the new content for a year.
      else { tag = await markOf(file); keep = HASHED.test(file) || version === tag ? YEAR : HOUR; }
      if (boot) { body = body.replace('</head>', () => `<script>window.__BOOT__=${JSON.stringify(boot).replace(/</g, '\\u003c')}</script></head>`); tag = null; keep = 'no-store'; }
      const headers = { 'cache-control': keep, ...(tag ? { etag: `W/"${tag}"` } : {}) };
      if (status === 200 && tag && req.headers['if-none-match']?.includes(`"${tag}"`)) { res.writeHead(304, headers); res.end(); return true; }
      body ??= await fs.readFile(file);
      const type = file.endsWith('.js') ? 'text/javascript' : mime(file);
      res.writeHead(status, { ...headers, 'content-type': /text/.test(type) ? `${type}; charset=utf-8` : type, 'content-length': Buffer.byteLength(body), 'x-content-type-options': 'nosniff' });
      res.end(body); return true;
    } catch (e) { if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(e.code)) return false; throw e; }
  };
}
