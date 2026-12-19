// Offline test: a pinned scene whose layers a script slides and fades while it is scrolled through.
// The rebuilt page must show the same layer at the same place, and leave alone what moves by time.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
import { convert, OUTPUT } from '../src/pipeline.js';
import { launch } from '../src/capture.js';

const PAGE = `<!DOCTYPE html><html><head><title>Scene</title><style>
body { margin: 0; font: 18px/1.5 sans-serif; }
.intro, .outro { height: 900px; display: grid; place-items: center; background: #eef; }
.track { position: relative; height: 3600px; }
.pin { position: sticky; top: 0; height: 100vh; overflow: hidden; }
.layer { position: absolute; inset: 0; display: grid; place-items: center; font-size: 48px; color: #fff; }
.one { background: #234; } .two { background: #452; } .three { background: #524; }
.menu-on { color: rgb(255, 0, 0); }
.ticker { position: absolute; left: 20px; bottom: 20px; color: #fff; }
.card { position: relative; cursor: pointer; width: 600px; height: 200px; margin: 40px; border: 1px solid #ccc; }
.glow { position: absolute; inset: 0; }
.pond { position: relative; width: 1000px; height: 200px; margin: 40px; background: #dde; }
.fish { position: absolute; left: 0; top: 40px; width: 120px; height: 60px; background: rgb(200, 90, 40); }
</style></head><body>
<div class="intro"><h1 class="hero" style="opacity: 1">Intro</h1><a href="/scene#outro" class="to-end">To the end</a><a href="/scene">Home</a><button class="cta" style="padding: 12px 24px">Go</button></div>
<section class="track"><div class="pin">
  <div class="layer one" style="transform: translateY(0%)">First</div>
  <div class="layer two" style="transform: translateY(100%)">Second</div>
  <div class="layer three" style="transform: translateY(100%); opacity: 0">Third</div>
  <div class="ticker" style="transform: translateX(0px)">News</div>
</div></section>
<div class="ring" style="width: 40px; height: 40px; margin: 20px; border-radius: 50%; background: rgb(91, 63, 209)"></div>
<p class="role">I build <span class="word" style="color: rgb(91, 63, 209)">Alpha</span></p>
<div class="card"><div class="glow" style="background: radial-gradient(200px circle at var(--mx, 50%) var(--my, -40%), rgb(120, 80, 220), transparent)"></div></div>
<div class="badge" style="width: 120px; height: 160px; margin: 40px; background: rgb(40, 40, 40)">Badge</div>
<div class="late" style="height: 120px; margin: 40px; background: rgb(30, 120, 90); opacity: 0; transform: translateY(30px)">Comes in</div>
<div class="pond"><div class="fish" style="transform: translate3d(300px, -20px, 0) rotate(8deg)"></div></div>
<div class="outro" id="outro"><div class="belt" style="white-space: nowrap">News of the day</div></div>
<script>
const track = document.querySelector('.track'), pin = document.querySelector('.pin');
const [, two, three] = document.querySelectorAll('.layer'), ticker = document.querySelector('.ticker');
const clamp = v => Math.min(1, Math.max(0, v)), hero = document.querySelector('.hero');
addEventListener('scroll', () => {
  hero.style.opacity = clamp(1 - scrollY / 600);
  const at = -track.getBoundingClientRect().top / (track.offsetHeight - pin.offsetHeight);
  two.style.transform = 'translateY(' + (1 - clamp(at * 3 - 0.5)) * 100 + '%)';
  three.style.transform = 'translateY(' + (1 - clamp(at * 3 - 1.5)) * 100 + '%)';
  three.style.opacity = clamp(at * 3 - 1.5);
});
// A ticker that a script animates forever.
document.querySelector('.belt').animate([{ transform: 'translateX(0%)' }, { transform: 'translateX(-50%)' }], { duration: 4000, iterations: Infinity });
// A menu link marked while its part of the page is on screen.
const toEnd = document.querySelector('.to-end'), outro = document.getElementById('outro');
addEventListener('scroll', () => { const box = outro.getBoundingClientRect(); toEnd.classList.toggle('menu-on', box.top <= innerHeight * 0.4 && box.bottom > innerHeight * 0.4); });
// A ring that grows and fades at the same time: two script animations on one element.
const ring = document.querySelector('.ring');
ring.animate([{ opacity: 0.45 }, { opacity: 0 }], { duration: 1800, iterations: Infinity, easing: 'ease-out' });
ring.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.6)' }], { duration: 1800, iterations: Infinity });
// Comes in once, the first time it is seen.
const late = document.querySelector('.late');
new IntersectionObserver(([e], o) => { if (!e.isIntersecting) return; o.disconnect(); late.style.transition = 'opacity 0.5s, transform 0.5s'; late.style.opacity = '1'; late.style.transform = 'none'; }).observe(late);
// Words that take turns.
const word = document.querySelector('.word'), words = ['Alpha', 'Beta', 'Gamma']; let w = 0;
setInterval(() => { word.textContent = words[++w % 3]; }, 700);
// A hover made by script, not by CSS.
// A glow that follows the mouse.
const card = document.querySelector('.card');
card.addEventListener('mousemove', e => { const r = card.getBoundingClientRect(); card.style.setProperty('--mx', (e.clientX - r.left) + 'px'); card.style.setProperty('--my', (e.clientY - r.top) + 'px'); });
const cta = document.querySelector('.cta');
cta.addEventListener('mouseenter', () => { cta.style.transform = 'scale(1.1)'; });
cta.addEventListener('mouseleave', () => { cta.style.transform = ''; });
// Swings by itself, moved every frame by script.
const badge = document.querySelector('.badge');
(function swing(t) { badge.style.transform = 'rotate(' + (6 * Math.sin(t / 1000 * Math.PI)).toFixed(3) + 'deg)'; requestAnimationFrame(swing); })(0);
// Follows the mouse over its box, eases after it and tilts while it moves. With the mouse away it drifts by itself.
const pond = document.querySelector('.pond'), fish = document.querySelector('.fish'); let fishX = 300, fishTurn = 8, fishMouse = null, fishLast = performance.now();
pond.addEventListener('pointermove', e => { fishMouse = e.clientX - pond.getBoundingClientRect().left; });
pond.addEventListener('pointerleave', () => { fishMouse = null; });
(function swim(now) {
  const dt = Math.min(0.1, Math.max(0.001, (now - fishLast) / 1000)), was = fishX; fishLast = now;
  const to = fishMouse === null ? 440 + 300 * Math.sin(now / 1000 / 5 * 2 * Math.PI) : fishMouse - 60;
  fishX += (to - fishX) * (1 - 0.88 ** (dt * 60));
  fishTurn += (8 + Math.max(-12, Math.min(12, (fishX - was) / dt * 0.01)) - fishTurn) * 0.06;
  fish.style.transform = 'translate3d(' + fishX.toFixed(2) + 'px, -20px, 0) rotate(' + fishTurn.toFixed(2) + 'deg)';
  requestAnimationFrame(swim);
})(performance.now());
// Moves by time, not by scrolling: must not be recorded.
let n = 0; setInterval(() => { ticker.style.transform = 'translateX(' + (++n % 40) + 'px)'; }, 30);
</script></body></html>`;

// Read at every width: a slider and a covering picture that a script sizes in px for the current screen.
const SLIDER = `<!DOCTYPE html><html><head><title>Slider</title><style>
body { margin: 0; font: 18px/1.5 sans-serif; }
.slick-list { overflow: hidden; } .slick-track { height: 200px; } .slide { float: left; height: 200px; background: rgb(60, 110, 200); }
.cover { width: 100%; height: 300px; object-fit: cover; background: rgb(90, 90, 90); }
</style></head><body>
<div class="slider"><div class="slick-list"><div class="slick-track"><div class="slide">Slide one</div><div class="slide">Slide two</div><div class="slide">Slide three</div></div></div></div>
<div class="cover"></div>
<script>
// A slider that sizes its slides and track in px for the current screen, like Slick.
const list = document.querySelector('.slick-list'), strip = document.querySelector('.slick-track'), cover = document.querySelector('.cover');
const fit = () => {
  const w = list.clientWidth; document.querySelectorAll('.slide').forEach(s => { s.style.width = w + 'px'; });
  strip.style.width = w * 3 + 'px'; strip.style.transform = 'translate3d(' + -w + 'px, 0px, 0px)';
  // A 16:9 picture covering its box, placed in px: the same as 100% 25%.
  const W = cover.clientWidth, H = cover.clientHeight, k = Math.max(W / 1600, H / 900);
  cover.style.objectPosition = (W - 1600 * k) + 'px ' + (H - 900 * k) * 0.25 + 'px'; cover.style.transformOrigin = W / 2 + 'px ' + H / 2 + 'px';
};
fit(); addEventListener('resize', fit);
</script></body></html>`;

const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(q.url.startsWith('/slider') ? SLIDER : PAGE); }).listen(0, '127.0.0.1');
await new Promise(r => s.once('listening', r));
let dir, dir2, browser;
try {
  const result = await convert(`http://127.0.0.1:${s.address().port}/scene`, () => {}, () => {}, null, { sizes: false, check: false });
  dir = path.join(OUTPUT, result.name);
  const js = fs.readFileSync(path.join(dir, 'js/main.js'), 'utf8'), html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.match(html, /href="#outro"/, 'a link to a part of the same page stays in the page');
  assert.match(html, /id="outro"/, 'and the part it jumps to keeps its id');
  assert.match(html, /href="#">Home/, 'a link to the page itself goes to its top');
  if (process.argv.includes('--show')) console.log(js);
  assert.match(js, /playScene\(/, 'the scene is played');
  assert.match(js, /playPage\(/, 'the hero fade is played');
  assert.doesNotMatch(js, /translateX/, 'what moves by time is left alone');

  browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const site = http.createServer((q, r) => {
    const file = path.join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/$/, '/index.html'));
    if (!file.startsWith(dir) || !fs.existsSync(file)) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html'); r.end(fs.readFileSync(file));
  }).listen(0, '127.0.0.1');
  await new Promise(r => site.once('listening', r));
  const layers = () => page.evaluate(() => [...document.querySelectorAll('section *')].filter(e => /First|Second|Third/.test(e.textContent) && !e.children.length)
    .map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(Number(getComputedStyle(e).opacity) * 100)]; }));
  const at = async (url, y) => { await page.goto(url); await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(250); return layers(); };
  const original = `http://127.0.0.1:${s.address().port}/scene`, rebuilt = `http://127.0.0.1:${site.address().port}/`;
  const grown = async url => { await page.goto(url); await page.hover('button'); await page.waitForTimeout(400); return page.evaluate(() => getComputedStyle(document.querySelector('button')).transform); };
  assert.equal(await grown(rebuilt), await grown(original), 'the button grows on hover like the original');
  const sheet = fs.readFileSync(path.join(dir, 'css/style.css'), 'utf8');
  if (process.argv.includes('--show')) console.log(sheet.match(/^.*(loop-1|animation).*$/gm));
  assert.match(sheet, /@keyframes motion-\d \{[\s\S]*?rotate\(/, 'the swing is recorded as CSS keyframes');
  const swings = await (async () => { await page.goto(rebuilt); const seen = new Set(); for (let i = 0; i < 6; i++) { seen.add(await page.evaluate(() => getComputedStyle([...document.querySelectorAll('div')].find(d => d.textContent === 'Badge')).transform)); await page.waitForTimeout(150); } return seen.size; })();
  assert.ok(swings >= 4, 'and the copy keeps swinging');
  assert.match(sheet, /animation[^;]*loop-\d[^;]*,[^;]*loop-\d/, 'both ring animations are kept');
  assert.match(sheet, /:hover \{[^}]*scale\(1\.1\)/, 'as a plain CSS :hover rule');
  assert.match(sheet, /@keyframes loop-1 \{[\s\S]*translateX\(-50%\)/, 'the script ticker becomes CSS keyframes');
  assert.match(sheet, /animation[^;]*\b4s\b[^;]*infinite[^;]*loop-1|animation[^;]*loop-1[^;]*\b4s\b[^;]*infinite/, 'that run forever');
  const mark = async (url, y) => { await page.goto(url); await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(250); return page.evaluate(() => getComputedStyle([...document.querySelectorAll('a')].find(a => a.textContent === 'To the end')).color); };
  for (const y of [0, 4200]) assert.equal(await mark(rebuilt, y), await mark(original, y), `the menu link is marked the same at ${y}px`);
  const glowAt = async (url, x, y) => { await page.goto(url); const box = await page.evaluate(() => { const c = [...document.querySelectorAll('div')].find(d => d.getBoundingClientRect().width === 600 && d.getBoundingClientRect().height === 200); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top }; }); await page.mouse.move(box.x + x, box.y + y); await page.waitForTimeout(200); return page.evaluate(() => getComputedStyle([...document.querySelectorAll('div')].find(d => d.getBoundingClientRect().width === 600 && d.getBoundingClientRect().height === 200)).backgroundImage); };
  for (const [x, y] of [[100, 50], [450, 150]]) assert.equal(await glowAt(rebuilt, x, y), await glowAt(original, x, y), `the glow follows the mouse to ${x}, ${y}`);
  const fishAt = async (url, share) => {
    await page.goto(url); await page.waitForTimeout(300);
    const box = await page.evaluate(() => { const p = [...document.querySelectorAll('div')].find(d => d.offsetWidth === 120 && d.offsetHeight === 60).parentElement; p.scrollIntoView({ block: 'center' }); const r = p.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
    await page.mouse.move(box.x + box.w * share, box.y + 100, { steps: 8 }); await page.waitForTimeout(900);
    const x = await page.evaluate(() => new DOMMatrix(getComputedStyle([...document.querySelectorAll('div')].find(d => d.offsetWidth === 120 && d.offsetHeight === 60)).transform).m41);
    await page.mouse.move(3, 3); return x;
  };
  assert.match(js, /const followers = \[/, 'the part that follows the mouse is played');
  assert.doesNotMatch(sheet, /@keyframes motion-\d \{[^@]*translate3d/, 'and not recorded as a motion of its own');
  const fishes = [];
  for (const share of [0.2, 0.8]) { const [a, b] = [await fishAt(original, share), await fishAt(rebuilt, share)]; fishes.push(b); assert.ok(Math.abs(a - b) <= 8, `the part follows the mouse to ${share}: original ${a}, rebuilt ${b}`); }
  assert.ok(fishes[1] - fishes[0] > 400, `and moves with it: ${fishes}`);
  const lateAt = async url => {
    await page.goto(url); await page.waitForTimeout(300);
    const card = page.locator('div', { hasText: /^Comes in$/ }).first();
    const before = await card.evaluate(e => getComputedStyle(e).opacity);
    await card.evaluate(e => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(900);
    return before + ' -> ' + await card.evaluate(e => getComputedStyle(e).opacity + ' ' + getComputedStyle(e).transform);
  };
  assert.equal(await lateAt(rebuilt), await lateAt(original), 'the card waits hidden and comes in when seen');
  const words = await (async () => { await page.goto(rebuilt); const seen = new Set(); for (let i = 0; i < 12; i++) { seen.add(await page.evaluate(() => [...document.querySelectorAll('p')].find(p => p.textContent.startsWith('I build')).textContent)); await page.waitForTimeout(200); } return [...seen].sort().join(', '); })();
  assert.equal(words, 'I build Alpha, I build Beta, I build Gamma', 'the words take turns like the original');
  const fade = async url => { await page.goto(url); await page.evaluate(() => scrollTo(0, 300)); await page.waitForTimeout(250); return page.evaluate(() => Number(getComputedStyle(document.querySelector('h1')).opacity)); };
  const [f1, f2] = [await fade(original), await fade(rebuilt)];
  assert.ok(Math.abs(f1 - f2) < 0.05, `the hero is half faded: original ${f1}, rebuilt ${f2}`);
  for (const y of [0, 900, 1500, 1900, 2400, 3000, 3700]) {
    const a = await at(original, y), b = await at(rebuilt, y);
    assert.equal(a.length, 3); assert.equal(b.length, 3, `three layers at ${y}`);
    a.forEach(([top, op], i) => { assert.ok(Math.abs(top - b[i][0]) <= 12, `layer ${i + 1} at ${y}px: original ${top}, rebuilt ${b[i][0]}`); assert.ok(Math.abs(op - b[i][1]) <= 3, `layer ${i + 1} opacity at ${y}px: ${op} and ${b[i][1]}`); });
  }
  site.close();

  const sliderBuild = await convert(`http://127.0.0.1:${s.address().port}/slider`, () => {}, () => {}, null, { check: false, effects: false, motion: false });
  dir2 = path.join(OUTPUT, sliderBuild.name);
  const sheet2 = fs.readFileSync(path.join(dir2, 'css/style.css'), 'utf8');
  if (process.argv.includes('--show')) console.log(sheet2);
  assert.match(sheet2, /object-position: 100% 25%/, 'a covering picture placed in px keeps its place at every width');
  assert.match(sheet2, /transform-origin: 50% 50%/, 'and so does a transform-origin set in px');
  const site2 = http.createServer((q, r) => {
    const file = path.join(dir2, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/$/, '/index.html'));
    if (!file.startsWith(dir2) || !fs.existsSync(file)) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html'); r.end(fs.readFileSync(file));
  }).listen(0, '127.0.0.1');
  await new Promise(r => site2.once('listening', r));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`http://127.0.0.1:${site2.address().port}/`); await page.waitForTimeout(200);
  const [sw, lw, shift] = await page.evaluate(() => {
    const one = [...document.querySelectorAll('div')].find(d => d.textContent === 'Slide one'), two = [...document.querySelectorAll('div')].find(d => d.textContent === 'Slide two');
    const box = one.parentElement.parentElement.getBoundingClientRect();
    return [one.getBoundingClientRect().width, box.width, two.getBoundingClientRect().left - box.left].map(Math.round);
  });
  site2.close();
  assert.equal(sw, lw, `between the measured widths a slide is as wide as its slider: ${sw} and ${lw}`);
  assert.equal(shift, 0, 'and the second slide is the one in view');
  console.log('All scene checks passed');
} finally { s.close(); await browser?.close(); if (dir) fs.rmSync(dir, { recursive: true }); if (dir2) fs.rmSync(dir2, { recursive: true }); }
