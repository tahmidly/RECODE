// Whole websites: finds the pages of a site, and packs the finished pages into one ZIP with working links.
import fs from 'node:fs/promises';
import path from 'node:path';
import { zip } from 'fflate';
import { launch } from './capture.js';

const bare = host => host.replace(/^www\./, '');
const SKIP = /\/(wp-admin|wp-login|wp-json|cdn-cgi|logout|signout|sign-out|feed)(\/|\.|$)/i;
const FILE = /\.(?!html?$|php$|aspx?$|jsp$)[a-z0-9]{2,5}$/i; // a picture, PDF or other file instead of a page

// The same page can be linked as /about, /about/ or http://www.site.com/about#team
export const pageKey = value => { const u = new URL(value); return bare(u.host) + (u.pathname.replace(/\/(index\.html?)?$/, '') || '/') + u.search; };

// Pages such as /product/rice and /product/honey are one design with other words in it. Pages at the top, such as /about, stand alone.
const groupOf = url => { const parts = new URL(url).pathname.split('/').filter(Boolean); return parts.length < 2 ? null : `${parts[0]}/${parts.length}`; };
const SIMILAR = 3; // from this many on, pages are shown as one

// Reads a text file from the site itself. Redirects are only followed to addresses that are allowed.
async function readText(url, allow, hops = 3) {
  try {
    await allow(new URL(url));
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
    if (res.status >= 300 && res.status < 400 && hops) return await readText(new URL(res.headers.get('location'), url).href, allow, hops - 1);
    if (!res.ok || +res.headers.get('content-length') > 5e6) return '';
    return (await res.text()).slice(0, 5e6);
  } catch { return ''; }
}

async function readSitemaps(origin, allow, until) {
  const robots = await readText(`${origin}/robots.txt`, allow), queue = [...robots.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map(m => m[1]), urls = [];
  if (!queue.length) queue.push(`${origin}/sitemap.xml`);
  for (let i = 0; i < queue.length && i < 8 && Date.now() < until; i++) {
    const text = await readText(queue[i], allow), found = [...text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map(m => m[1].replaceAll('&amp;', '&'));
    (/<sitemapindex/i.test(text) ? queue : urls).push(...found);
  }
  return urls;
}

// Uses the sitemap and the links on the pages themselves. Pages close to the start page come first.
export async function findPages(start, { limit = 50, log = () => {}, allow = async () => {}, visits = 15, time = 60000, signal } = {}) {
  const stopped = () => { if (signal?.aborted) throw new Error('This search was replaced by a newer one.'); };
  stopped();
  const browser = await launch(), until = Date.now() + time, close = () => browser.close().catch(() => {});
  signal?.addEventListener('abort', close);
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.route('**/*', r => (/^(image|media|font)$/.test(r.request().resourceType()) ? r.abort() : r.continue()));
    const read = async url => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: Math.max(5000, Math.min(30000, until - Date.now())) });
      await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
      return page.evaluate(() => ({ url: location.href, title: document.title, links: [...document.querySelectorAll('a[href]')].map(a => a.href) }));
    };
    log('Opening the first page');
    const first = await read(start), home = new URL(first.url); await allow(home);
    const pages = new Map();
    const add = (value, isStart) => {
      let u; try { u = new URL(value, home); } catch { return; }
      if (!/^https?:$/.test(u.protocol) || bare(u.host) !== bare(home.host)) return;
      u.hash = ''; u.protocol = home.protocol; u.host = home.host;
      if (!isStart && (u.search || SKIP.test(u.pathname) || FILE.test(u.pathname))) return; // addresses with ? are mostly filters and sorting
      const key = pageKey(u.href); if (!pages.has(key)) pages.set(key, u.href);
    };
    add(first.url, true); first.links.forEach(l => add(l));
    log('Reading the sitemap');
    (await readSitemaps(home.origin, allow, until)).forEach(l => add(l));
    const seen = new Set([pageKey(first.url)]), kinds = new Set();
    for (const [key, url] of pages) { // the list grows while it is read
      stopped();
      if (pages.size >= 1000 || seen.size >= visits || Date.now() > until) break;
      const kind = groupOf(url); if (seen.has(key) || kinds.has(kind)) continue; // one page of each kind is enough to find the rest
      seen.add(key); if (kind) kinds.add(kind);
      log(`Looking for more pages, ${pages.size} found`);
      try { (await read(url)).links.forEach(l => add(l)); } catch { /* it still can be chosen */ }
    }
    const depth = u => new URL(u).pathname.split('/').filter(Boolean).length, [startUrl, ...rest] = pages.values();
    const list = [startUrl, ...rest.map((u, i) => [u, i]).sort((a, b) => depth(a[0]) - depth(b[0]) || a[1] - b[1]).map(x => x[0])];
    const groups = Map.groupBy(list, (u, i) => (i && groupOf(u)) || u), shown = [];
    for (const g of groups.values()) if (g.length >= SIMILAR) shown.push({ url: g[0], similar: g.slice(1, 200) }); else g.forEach(url => shown.push({ url, similar: [] }));
    return { url: startUrl, title: first.title || home.host, limit, pages: shown };
  } catch (e) { stopped(); throw e; } finally { signal?.removeEventListener('abort', close); await close(); }
}

// pages: [{ url, dir }], the start page first. Returns { file name: content }.
export async function siteFiles(pages) {
  const files = {}, names = new Map(), taken = new Set();
  for (const [i, p] of pages.entries()) {
    const stem = i === 0 ? 'index' : new URL(p.url).pathname.replace(/\.(html?|php|aspx?|jsp)$/i, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'page';
    let name = stem; for (let n = 2; taken.has(name); n++) name = `${stem}-${n}`;
    taken.add(name); names.set(pageKey(p.url), name);
  }
  // A link to a product that was not built opens the built one, when there is just one of that kind.
  const kinds = Map.groupBy(pages, p => groupOf(p.url)), stand = u => { const k = groupOf(u), same = k && kinds.get(k); return same?.length === 1 ? names.get(pageKey(same[0].url)) : null; }, host = bare(new URL(pages[0].url).host);
  for (const p of pages) {
    const name = names.get(pageKey(p.url)), text = f => fs.readFile(path.join(p.dir, f), 'utf8').catch(() => null);
    let html = await text('index.html'), css = await text('css/style.css'), js = await text('js/main.js');
    const moved = [];
    for (const f of await fs.readdir(path.join(p.dir, 'assets'), { recursive: true, withFileTypes: true }).catch(() => [])) {
      if (!f.isFile()) continue;
      const full = path.join(f.parentPath, f.name), rel = path.relative(p.dir, full).replaceAll('\\', '/'), body = await fs.readFile(full);
      // Pages share their pictures and fonts. Two different files with one name are kept apart.
      let to = rel; if (files[to] && !body.equals(files[to])) { to = rel.replace('assets/', `assets/${name}/`); moved.push([rel, to]); }
      files[to] = body;
    }
    moved.sort((a, b) => b[0].length - a[0].length);
    const move = s => moved.reduce((t, [a, b]) => t.replaceAll(a, b), s);
    html = move(html).replaceAll('href="css/style.css"', `href="css/${name}.css"`).replaceAll('src="js/main.js"', `src="js/${name}.js"`)
      .replace(/(<a\b[^>]*?\shref=")([^"]*)(")/gi, (all, before, href, after) => {
        if (!href || href[0] === '#') return all;
        try { const u = new URL(href.replaceAll('&amp;', '&'), p.url), hash = u.hash; u.hash = ''; const to = /^https?:$/.test(u.protocol) && (names.get(pageKey(u.href)) || (bare(u.host) === host && !FILE.test(u.pathname) && stand(u.href))); return to ? `${before}${to}.html${hash}${after}` : all; } catch { return all; }
      });
    files[`${name}.html`] = Buffer.from(html);
    if (css !== null) files[`css/${name}.css`] = Buffer.from(move(css));
    if (js !== null) files[`js/${name}.js`] = Buffer.from(js);
  }
  return files;
}
export async function zipSite(pages) {
  const files = Object.fromEntries(Object.entries(await siteFiles(pages)).map(([n, b]) => [n, [new Uint8Array(b), { level: /\.(html|css|js|svg)$/.test(n) ? 6 : 0 }]]));
  return Buffer.from(await new Promise((ok, no) => zip(files, (e, d) => (e ? no(e) : ok(d)))));
}
