// node test/app.mjs <out folder> <project>: full app check, needs `npm run start:local` running (PORT to use another port)
import { launch } from '../src/capture.js'; import fs from 'fs';
const HOME = `http://localhost:${process.env.PORT || 4600}`;
const [, , out, name] = process.argv, b = await launch(), errs = [];
const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } }), p = await ctx.newPage(); await ctx.addInitScript(() => localStorage.setItem('recode-lang', 'en')); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
await p.goto(`${HOME}/`); await p.click('.stack-3 a:has-text("Get started")'); await p.waitForURL('**/account'); await p.click('label:has-text("Only this link")'); await p.fill('#site-url', 'not a url'); await p.click('button:has-text("Build page")'); console.log('bad input:', await p.textContent('#site-url-error'));
await p.fill('#site-url', 'example.com'); await p.click('button:has-text("Build page")'); await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/progress.png` });
await p.click('text=Open in studio', { timeout: 120000 }); await p.waitForSelector('text=Full report'); const made = new URL(p.url()).hash.slice(1); console.log('made', made, '| match', (await p.textContent('section[aria-label=Preview] > div:last-child')));
await p.click('text=style.css'); await p.evaluate(() => { const c = document.querySelector('.CodeMirror').CodeMirror; c.setValue(c.getValue() + '\nbody { background: rgb(255, 0, 0); }'); }); await p.waitForTimeout(1200);
console.log('live edit', await p.frames()[1].evaluate(() => getComputedStyle(document.body).backgroundColor));
await p.click('text=Save'); await p.waitForSelector('text=Saved'); console.log('on disk', fs.readFileSync(`output/${made}/css/style.css`, 'utf8').includes('255, 0, 0'));
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=ZIP')]); console.log('zip', dl.suggestedFilename());
console.log('other origin', (await fetch(`${HOME}/api/convert`, { method: 'POST', headers: { origin: 'http://evil.test' }, body: '{}' })).status); fs.rmSync(`output/${made}`, { recursive: true });
const calm = await b.newContext({ viewport: { width: 1920, height: 950 }, reducedMotion: 'reduce' }), q = await calm.newPage(); await q.goto(`${HOME}/output/${name}/index.html`); await q.waitForTimeout(1500); await q.screenshot({ path: `${out}/calm-top.png` });
await q.mouse.move(900, 500); for (let i = 0; i < 9; i++) { await q.mouse.wheel(0, 100); await q.waitForTimeout(60); } await q.waitForTimeout(800); await q.screenshot({ path: `${out}/calm-scrolled.png` });
console.log('errors', errs); await b.close();
