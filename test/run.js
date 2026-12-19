// Offline test: converts a small page with machine-made class names and checks look and code quality.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
import { convert, OUTPUT } from '../src/pipeline.js';
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(fs.readFileSync(new URL('./fixture/index.html', import.meta.url))); }).listen(0, '127.0.0.1');
await new Promise(r => s.once('listening', r));
let dir;
try {
  const result = await convert(`http://127.0.0.1:${s.address().port}/fixture`);
  dir = path.join(OUTPUT, result.name);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), css = fs.readFileSync(path.join(dir, 'css/style.css'), 'utf8');
  if (process.argv.includes('--show')) console.log(html + '\n' + css);
  assert.deepEqual(result.match, { 390: 100, 768: 100, 1440: 100, 1920: 100 });
  assert.doesNotMatch(html, /<script|style=|css-x81|sc-9fj|bt-77|tracking junk/);
  assert.match(html, /<header class="header"/); assert.match(html, /class="hero-title|<h1>/);
  assert.doesNotMatch(html, /<span><\/span>/);
  assert.match(css, /:hover/); assert.match(css, /repeat\(3, 1fr\)/); assert.match(css, /max-width: 500px/); assert.match(css, /--brand: #0b5fff/);
  assert.match(css, /:hover \.[\w-]+/, 'card hover changes its title');
  // The cover for the lists is made by the build itself, so the web server never has to decode the big picture.
  const cover = fs.readFileSync(path.join(dir, 'report/cover.png'));
  assert.deepEqual([cover.readUInt32BE(16), cover[1]], [480, 0x50], 'the build made a 480 wide cover');
  console.log('All checks passed', result.match);
} finally { s.close(); if (dir) fs.rmSync(dir, { recursive: true }); }
