#!/usr/bin/env node
// Checks the Next.js + Tailwind export of a build against the build itself, picture by picture.
//
//   node tools/check-next.mjs <outputDir> [--keep] [--project <folder>]
//
// <outputDir>   a build folder, e.g. output/example-com (a bare name is looked up in output/)
// --project     use a ready-made Next.js project folder instead of calling nextProject()
// --keep        leave both servers running after the check, until Ctrl+C
//
// Work folder: NEXT_CHECK_DIR, or the default below. base/node_modules there must hold next, react,
// react-dom, tailwindcss, @tailwindcss/postcss and postcss. Each run goes to runs/<name>/, its pictures
// to runs/<name>/shots/. The Next.js app is served on 4711, the original build on 4712.
// Exit code: 0 all widths within 0.5 %, 1 a width differs more, 2 the check itself failed.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), PROJECT = path.resolve(HERE, '..');
const WORK = path.resolve(process.env.NEXT_CHECK_DIR || 'C:/Users/meer/AppData/Local/Temp/claude/s/709256586727/scratchpad/next-check');
const BASE = path.join(WORK, 'base', 'node_modules'), NEXT_BIN = path.join(BASE, 'next', 'dist', 'bin', 'next');
const NEXT_PORT = 4711, STATIC_PORT = 4712, WIDTHS = [1440, 768, 390], HEIGHTS = { 1440: 900, 768: 1024, 390: 844 };
const LIMIT = 0.5, MAX_HEIGHT = 15000, BUILD_TIMEOUT = 300000;

const args = process.argv.slice(2), keep = args.includes('--keep');
const projectAt = args.includes('--project') ? args[args.indexOf('--project') + 1] : null;
const positional = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--project');
if (!positional[0]) fail('Usage: node tools/check-next.mjs <outputDir> [--keep] [--project <folder>]');
let outputDir = path.resolve(positional[0]);
if (!fs.existsSync(outputDir) && fs.existsSync(path.join(PROJECT, 'output', positional[0]))) outputDir = path.join(PROJECT, 'output', positional[0]);
if (!fs.existsSync(path.join(outputDir, 'index.html'))) fail(`No index.html in ${outputDir}`);
if (!fs.existsSync(NEXT_BIN)) fail(`Next.js is not installed in ${BASE}. Run there: npm init -y && npm i next react react-dom tailwindcss @tailwindcss/postcss postcss`);
const name = path.basename(outputDir), run = path.join(WORK, 'runs', name), shots = path.join(run, 'shots');

const started = []; let staticServer, browser;
function fail(message, code = 2) { console.error(`check-next: ${message}`); cleanup(); process.exit(code); }
function cleanup() {
  for (const child of started.splice(0)) {
    if (child.exitCode !== null) continue;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
  }
  staticServer?.close(); staticServer = null;
}
process.on('SIGINT', () => { cleanup(); process.exit(130); });

// ---------- The Next.js project ----------

function wipe(dir) {
  const link = path.join(dir, 'node_modules');
  try { if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link); } catch { /* not there */ }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}

async function writeProject() {
  wipe(run); fs.mkdirSync(run, { recursive: true });
  if (projectAt) {
    const from = path.resolve(projectAt);
    if (!fs.existsSync(path.join(from, 'package.json'))) fail(`No package.json in ${from}`);
    fs.cpSync(from, run, { recursive: true, filter: f => !/[\\/](node_modules|\.next|shots)$/.test(f) });
    return `copied from ${from}`;
  }
  const { nextProject } = await import(pathToFileURL(path.join(PROJECT, 'src', 'nextjs.js')).href);
  const files = await nextProject(outputDir, { name });
  for (const [rel, bytes] of Object.entries(files)) {
    const file = path.resolve(run, rel);
    if (!file.startsWith(run + path.sep)) fail(`nextProject gave a path outside the project: ${rel}`);
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes);
  }
  return `${Object.keys(files).length} files from nextProject`;
}

// node_modules is a junction to base/node_modules, outside the project. Turbopack only compiles files inside its
// root, so the root goes up to the work folder. The project's own next.config, if any, is kept and wrapped.
function linkAndConfigure() {
  fs.symlinkSync(BASE, path.join(run, 'node_modules'), 'junction');
  const own = fs.readdirSync(run).find(f => /^next\.config\.(js|mjs|cjs|ts|mts)$/.test(f));
  let load = 'const user = {};';
  if (own) {
    const kept = own.replace('next.config', 'next.config.user');
    fs.renameSync(path.join(run, own), path.join(run, kept));
    load = `import user from './${kept}';`;
  }
  const root = JSON.stringify(WORK.replace(/\\/g, '/'));
  fs.writeFileSync(path.join(run, 'next.config.mjs'), `${load}
// Written by tools/check-next.mjs: node_modules is a junction that points outside this folder.
const root = ${root};
export default async (phase, ctx) => {
  const c = (typeof user === 'function' ? await user(phase, ctx) : user) || {};
  return { ...c, outputFileTracingRoot: root, turbopack: { ...c.turbopack, root } };
};
`);
  return own;
}

function nextCommand(cmd, extra = []) {
  return spawn(process.execPath, [NEXT_BIN, cmd, ...extra], {
    cwd: run, env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', windowsHide: true,
  });
}

function build() {
  return new Promise(resolve => {
    const child = nextCommand('build'); started.push(child);
    let out = '';
    child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
    const timer = setTimeout(() => { out += `\n(build stopped after ${BUILD_TIMEOUT / 1000} s)`; cleanup(); }, BUILD_TIMEOUT);
    child.on('close', code => { clearTimeout(timer); started.splice(started.indexOf(child), 1); resolve({ ok: code === 0, out }); });
  });
}

const free = port => new Promise(resolve => {
  const s = net.connect(port, '127.0.0.1');
  s.once('connect', () => { s.destroy(); resolve(false); }).once('error', () => resolve(true));
});

async function startNext() {
  const child = nextCommand('start', ['-p', String(NEXT_PORT), '-H', '127.0.0.1']); started.push(child);
  let out = ''; child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
  for (let t = Date.now(); Date.now() - t < 60000;) {
    if (child.exitCode !== null) fail(`next start ended:\n${out}`);
    const status = await new Promise(r => http.get(`http://127.0.0.1:${NEXT_PORT}/`, res => { res.resume(); r(res.statusCode); }).on('error', () => r(0)));
    if (status) { if (status >= 400) fail(`next start answers / with ${status}:\n${out}`); return; }
    await new Promise(r => setTimeout(r, 300));
  }
  fail(`next start did not answer within 60 s:\n${out}`);
}

// ---------- The original build ----------

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', txt: 'text/plain; charset=utf-8' };

function serveStatic(root) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let file;
      try { file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)); } catch { res.writeHead(400).end(); return; }
      if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      fs.readFile(file, (err, body) => {
        if (err) { res.writeHead(404).end(); return; }
        res.writeHead(200, { 'content-type': TYPES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(body);
      });
    });
    server.once('error', reject).listen(STATIC_PORT, '127.0.0.1', () => resolve(server));
  });
}

// ---------- Pictures ----------

const QUIET = '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;caret-color:transparent!important;scroll-behavior:auto!important}html{scroll-behavior:auto!important}';

async function shoot(url, width) {
  const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width] }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    await page.addStyleTag({ content: QUIET });
    await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const step = innerHeight * 0.7;
      for (let y = 0, i = 0; y < document.documentElement.scrollHeight && i < 80; y += step, i++) { scrollTo({ top: y, behavior: 'instant' }); await wait(100); }
      scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); await wait(200);
      scrollTo({ top: 0, behavior: 'instant' });
      await Promise.race([
        Promise.all([document.fonts.ready, ...[...document.images].map(i => i.complete || new Promise(r => { i.onload = i.onerror = r; }))]),
        wait(6000),
      ]);
    });
    await page.waitForTimeout(500);
    const measure = () => page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0));
    let height = await measure();
    for (let i = 0, still = 0; i < 20 && still < 3; i++) { await page.waitForTimeout(150); const now = await measure(); still = now === height ? still + 1 : 0; height = now; }
    const png = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide', timeout: 60000, clip: { x: 0, y: 0, width, height: Math.min(height, MAX_HEIGHT) } });
    return { png, height };
  } finally { await context.close(); }
}

function padTo(img, width, height) {
  if (img.width === width && img.height === height) return img.data;
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < out.length; i += 4) { out[i] = 255; out[i + 1] = 0; out[i + 2] = 255; out[i + 3] = 255; } // magenta: always counts as different
  for (let y = 0; y < img.height; y++) img.data.copy(out, y * width * 4, y * img.width * 4, (y + 1) * img.width * 4);
  return out;
}

function compare(aPng, bPng) {
  const a = PNG.sync.read(aPng), b = PNG.sync.read(bPng), width = Math.max(a.width, b.width), height = Math.max(a.height, b.height);
  const diff = new PNG({ width, height });
  const bad = pixelmatch(padTo(a, width, height), padTo(b, width, height), diff.data, width, height, { threshold: 0.1 });
  return { percent: Math.round((bad / (width * height)) * 10000) / 100, bad, diff: PNG.sync.write(diff), sizes: [[a.width, a.height], [b.width, b.height]] };
}

// ---------- Run ----------

const t0 = Date.now();
for (const port of [NEXT_PORT, STATIC_PORT]) if (!(await free(port))) fail(`port ${port} is already in use`);
console.log(`check-next: ${name}: ${await writeProject().catch(e => fail(`nextProject failed: ${e.stack || e}`))}`);
const wrapped = linkAndConfigure();
if (wrapped) console.log(`check-next: kept the project's ${wrapped} and added turbopack.root / outputFileTracingRoot around it`);

const tb = Date.now(), built = await build();
if (!built.ok) fail(`next build failed:\n${built.out}`);
const warnings = built.out.split('\n').filter(l => /warn|⚠/i.test(l)).map(l => l.trim());
console.log(`check-next: next build ok in ${((Date.now() - tb) / 1000).toFixed(1)} s${warnings.length ? `, warnings:\n  ${warnings.join('\n  ')}` : ''}`);

await startNext();
staticServer = await serveStatic(outputDir).catch(e => fail(`static server: ${e.message}`));
browser = await chromium.launch({ channel: 'chrome', headless: true });
fs.mkdirSync(shots, { recursive: true });

const results = [];
try {
  for (const width of WIDTHS) {
    const original = await shoot(`http://127.0.0.1:${STATIC_PORT}/`, width), next = await shoot(`http://127.0.0.1:${NEXT_PORT}/`, width);
    const c = compare(original.png, next.png);
    fs.writeFileSync(path.join(shots, `original-${width}.png`), original.png);
    fs.writeFileSync(path.join(shots, `next-${width}.png`), next.png);
    fs.writeFileSync(path.join(shots, `diff-${width}.png`), c.diff);
    const r = { width, original: c.sizes[0], next: c.sizes[1], pageHeights: [original.height, next.height], heightDiff: next.height - original.height, differentPercent: c.percent, differentPixels: c.bad, pass: c.percent <= LIMIT };
    results.push(r);
    console.log(`${r.pass ? 'ok  ' : 'FAIL'} ${String(width).padStart(4)}: original ${c.sizes[0].join('x')}, next ${c.sizes[1].join('x')}, height diff ${r.heightDiff >= 0 ? '+' : ''}${r.heightDiff}px, ${c.percent.toFixed(2)}% different`);
  }
} catch (e) { await browser.close().catch(() => {}); fail(`screenshot failed: ${e.stack || e}`); }
await browser.close();

const pass = results.every(r => r.pass);
console.log(`check-next: pictures in ${shots}`);
console.log(JSON.stringify({ name, pass, limit: LIMIT, seconds: Math.round((Date.now() - t0) / 1000), run, shots, widths: results }));

if (keep) {
  console.log(`check-next: --keep: Next.js on http://127.0.0.1:${NEXT_PORT}/, original on http://127.0.0.1:${STATIC_PORT}/. Ctrl+C stops both.`);
} else {
  cleanup();
  process.exit(pass ? 0 : 1);
}
