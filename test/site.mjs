// node test/site.mjs: finds and really builds a small website served from this computer, then checks the links in the ZIP files.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { findPages, siteFiles } from '../src/site.js';
import { convert, OUTPUT } from '../src/pipeline.js';

const nav = '<nav><a href="/">Home</a> <a href="/about/">About</a> <a href="/blog/first#top">Blog</a> <a href="/file.pdf">PDF</a> <a href="/about?sort=1">Sort</a> <a href="https://other.example/">Other</a></nav>';
const dot = c => `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${c}"/></svg>`;
const page = (t, dir) => `<!DOCTYPE html><html><head><title>${t}</title><style>h1{color:rgb(0,90,200)} nav a{padding:8px}</style></head><body>${nav}<h1>${t}</h1><img src="${dir}dot.svg" width="40" height="40" alt=""></body></html>`;
const SITE = { ...Object.fromEntries(['a', 'b', 'c', 'd'].map(x => [`/shop/${x}`, page(`Product ${x}`, '/a/')])), '/': page('Home', '/a/') + '<a href="/shop/a">A</a><a href="/shop/b">B</a><a href="/shop/c">C</a><a href="/shop/d">D</a>', '/about/': page('About', '/b/') + '<a href="/deep">Deep</a>', '/blog/first': page('First post', '/a/'), '/deep': page('Deep', '/a/'), '/hidden': page('Hidden', '/a/') };
const server = http.createServer((q, r) => {
  if (q.url === '/sitemap.xml') return r.end(`<urlset><url><loc>http://localhost:4677/hidden</loc></url></urlset>`);
  if (q.url.endsWith('dot.svg')) { r.setHeader('content-type', 'image/svg+xml'); return r.end(dot(q.url.startsWith('/a/') ? 'red' : 'blue')); }
  const body = SITE[q.url]; r.writeHead(body ? 200 : 404, { 'content-type': 'text/html' }); r.end(body || 'no');
}).listen(4677);
const made = [];
try {
  const found = await findPages('http://localhost:4677/');
  console.log(found);
  const shop = found.pages.find(p => p.similar.length); assert.equal(new URL(shop.url).pathname, '/shop/a'); assert.equal(shop.similar.length, 3); // four products, one design
  found.pages = found.pages.map(p => p.url);
  assert.deepEqual(found.pages.map(u => new URL(u).pathname).sort(), ['/', '/about/', '/blog/first', '/deep', '/hidden', '/shop/a']);
  assert.equal(new URL(found.pages[0]).pathname, '/');
  for (const url of found.pages.filter(u => /\/$|about|shop/.test(u))) { const r = await convert(url); made.push(r.name); console.log(r.name, r.match); }
  const urls = found.pages.filter(u => /\/$|about|shop/.test(u)), files = await siteFiles(urls.map((url, i) => ({ url, dir: path.join(OUTPUT, made[i]) })));
  console.log(Object.keys(files));
  const home = files['index.html'].toString(); console.log(home.match(/<a[^>]*href="[^"]*"/g));
  assert.match(home, /href="about\.html"/); assert.equal(home.split('href="shop-a.html"').length, 5); /* every product opens the one that was built */ assert.match(home, /href="http:\/\/localhost:4677\/file\.pdf"/); assert.match(home, /href="css\/index\.css"/); assert.match(home, /href="https:\/\/other\.example\/"/);
  for (const [n, b] of Object.entries(files)) if (/\.html$/.test(n)) for (const m of b.toString().matchAll(/(?:src|href)="((?:css|js|assets)\/[^"]+)"/g)) assert.ok(files[m[1]], `${n} needs ${m[1]}`);
  console.log('ALL PASSED');
} finally { server.close(); for (const n of made) await fs.rm(path.join(OUTPUT, n), { recursive: true, force: true }); }
