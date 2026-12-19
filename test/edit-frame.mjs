// node test/edit-frame.mjs [picture folder]: the Edit tab in a real browser (Chrome through playwright-core, like the build).
// Select and type, bold, italic and a link, rich paste becomes plain text, Bangla composition, undo and redo, the live page equals what the server writes,
// and not one pixel outside the edited box changes. Skipped with a message when Chrome is not there.
import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../src/capture.js';
import { compare } from '../src/compare.js';
import { kit } from './edit-kit.mjs';

let browser, real = () => null;
try { browser = await launch(); } catch (e) { console.log(`SKIPPED: Chrome could not be started (${e.message.split('\n')[0]}). Install Chrome, or set CHROME=light after "npx playwright-core install chromium".`); process.exit(0); }
let failed = 0; const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  ${detail}`}`); if (!ok) failed++; };
const shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
process.env.EDITOR = 'on';
const PORT = 4785, k = await kit({ port: PORT, rates: { edit: [1e6, 1e6] } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (test, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await test()) return true; await sleep(100); } return false; };
const END = sel => real().evaluate(q => { const e = document.querySelector(q), r = document.createRange(); r.selectNodeContents(e); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, sel);
const NORM = () => { const c = document.body.cloneNode(true); c.querySelectorAll('[data-rc-ui]').forEach(e => e.remove()); c.querySelectorAll('[data-e]').forEach(e => { for (const a of ['data-e', 'data-k', 'contenteditable', 'spellcheck']) e.removeAttribute(a); }); return c.innerHTML; };

async function open(ctx, name, width = 1440) {
  const page = await ctx.newPage(); await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  globalThis.lastPage = page; const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${k.home}/studio#${name}`);
  await page.getByRole('group', { name: 'What to show' }).getByRole('button', { name: 'Edit' }).click();
  // At 768 px (or 390 px) wide the page is shown at its real size (at 1440 px it is shrunk to fit), so a click lands where the mouse is
  await page.getByRole('button', { name: width > 600 ? /^Tablet/ : /^Phone/ }).click();
  await page.waitForSelector('iframe[title="Page to edit"]');
  await page.waitForSelector('text=Opening the editor', { state: 'detached' });
  const frame = page.frameLocator('iframe[title="Page to edit"]');
  await frame.locator('[data-e]').first().waitFor();
  real = () => page.frames().find(f => f !== page.mainFrame());
  return { page, frame, errors, real };
}
try {
  const name = k.design(k.ids.ana), ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addCookies([{ name: 'test_user', value: 'ana', url: k.home }]);
  const original = k.read(name);

  // ----- Pictures of what is not changed: the same page rendered before the edits (for the pixel check below, on its own design)
  const pixels = k.design(k.ids.ana), pass = (await (await k.ask('GET', '/api/projects', { as: 'ana' })).json()).find(p => p.name === pixels).base;
  const shoot = async () => { const p = await ctx.newPage(); await p.setViewportSize({ width: 1440, height: 900 }); await p.goto(`${k.home}${pass}index.html`); await p.addStyleTag({ content: '.fixed-title { visibility: hidden !important; }' }); await p.waitForLoadState('load'); const png = await p.screenshot({ fullPage: true }); await p.close(); return png; };
  const before = await shoot();

  const { page, frame, errors } = await open(ctx, name);
  check('the Edit tab opens the page, marked for editing, and the code section is kept', await frame.locator('h1[data-e]').count() === 1 && await page.getByRole('region', { name: 'Edit panel' }).count() === 1);

  // ----- Select and type
  await frame.locator('h1.hero').click();
  check('a click selects the block: it is outlined and the panel knows it', await frame.locator('h1.hero').getAttribute('contenteditable') === 'true' && await page.getByText('Type to change the text').count() === 1);
  await END('h1.hero'); await page.keyboard.type(' today');
  check('typing is native: the text is there at once', (await frame.locator('h1.hero').innerText()).includes('love today'));
  check('the toolbar floats over the block', await page.getByRole('toolbar', { name: 'Format the text' }).isVisible());
  await sleep(900);
  check('the change is kept in the browser before it is saved', (await page.evaluate(n => localStorage.getItem(`recode-edit:${n}`), name) || '').includes('love today'));
  check('it saves by itself after about 3 seconds', await until(() => k.read(name).includes('love today</h1>'), 7000));
  check('the status says Saved', await until(async () => (await page.getByRole('status').filter({ hasText: /Saved|Saving/ }).first().innerText()).trim() === 'Saved', 4000));

  // ----- Bold, italic, link
  const lead = frame.locator('p.lead'); await lead.click();
  const select = word => real().evaluate(w => { const p = document.querySelector('p.lead'); const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let n; while ((n = walker.nextNode())) { const i = n.nodeValue.indexOf(w); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; } } return false; }, word);
  await select('simple'); await sleep(200);
  await page.getByRole('button', { name: 'Bold', exact: true }).click();
  await select('start'); await sleep(200);
  await page.getByRole('button', { name: 'Italic', exact: true }).click();
  await select('Fast'); await sleep(200);
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await page.getByLabel('Link address').fill('javascript:alert(1)'); await page.getByRole('button', { name: 'Apply' }).click();
  check('a link address that runs code is not accepted', await page.getByLabel('Link address').getAttribute('aria-invalid') === 'true' && !(await lead.innerHTML()).includes('javascript'));
  await page.getByLabel('Link address').fill('https://example.com/x?a=1&b=2'); await page.getByRole('button', { name: 'Apply' }).click();
  await sleep(300);
  const html = await lead.innerHTML();
  check('bold, italic and a link are made with allowed tags', html.includes('<b>simple</b>') && html.includes('<i>start</i>') && /<a href="https:\/\/example\.com\/x\?a=1&amp;b=2"[^>]*>Fast<\/a>/.test(html), html);
  await frame.locator('h1.hero').click(); // leaves the paragraph: its change is committed
  check('they are saved into the page', await until(() => /<a href="https:\/\/example\.com\/x\?a=1&amp;b=2" rel="noopener noreferrer">Fast<\/a>/.test(k.read(name)) && k.read(name).includes('<b>simple</b>') && k.read(name).includes('<i>start</i>'), 7000));

  // ----- Paste is plain text
  await lead.click(); await END('p.lead');
  await real().evaluate(() => { const el = document.querySelector('p.lead'); const dt = new DataTransfer(); dt.setData('text/html', '<b onclick="alert(1)" style="color:red">RICH</b><script>alert(2)</script>'); dt.setData('text/plain', ' pasted\nplain'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  const pasted = await lead.innerHTML();
  check('rich paste becomes plain text on one line', pasted.includes(' pasted plain') && !/RICH|<script|onclick|style=/.test(pasted), pasted);

  // ----- Bangla composition: nothing is committed in the middle of it
  const cdp = await ctx.newCDPSession(page);
  await real().evaluate(() => { window.__c = []; for (const t of ['compositionstart', 'compositionend']) addEventListener(t, () => window.__c.push(t), true); });
  const mirror = () => page.evaluate(n => localStorage.getItem(`recode-edit:${n}`) || '', name);
  await END('p.lead');
  await cdp.send('Input.imeSetComposition', { text: 'আ', selectionStart: 1, selectionEnd: 1 });
  await cdp.send('Input.imeSetComposition', { text: 'আম', selectionStart: 2, selectionEnd: 2 });
  await sleep(1000);
  check('while the word is being composed nothing is committed', !(await mirror()).includes('আম') && (await real().evaluate(() => window.__c)).includes('compositionstart'), await mirror());
  await cdp.send('Input.insertText', { text: 'আমি' });
  await sleep(1000);
  const composed = await real().evaluate(() => ({ events: window.__c, text: document.querySelector('p.lead').textContent }));
  check('when it ends the whole word is committed once', composed.events.includes('compositionend') && composed.text.includes('আমি') && (await mirror()).includes('আমি') && !(await mirror()).includes('"আম"'), JSON.stringify(composed));

  // ----- Undo and redo
  await page.keyboard.press('Control+z'); await sleep(300);
  check('undo takes the last change back', !(await lead.innerText()).includes('আমি'));
  await page.keyboard.press('Control+Shift+z'); await sleep(300);
  check('redo brings it back', (await lead.innerText()).includes('আমি'));
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); await sleep(300);
  check('the Undo button does the same', !(await lead.innerText()).includes('আমি') && await page.getByRole('button', { name: 'Redo', exact: true }).isEnabled());
  await page.getByRole('button', { name: 'Redo', exact: true }).click(); await sleep(300);

  // ----- Side panel: a picture description, a placeholder, a link address
  await frame.locator('img.chart').click();
  await page.getByLabel('Picture description').fill('A chart of sales'); await page.keyboard.press('Enter');
  await frame.locator('input[type=email]').click();
  await page.getByLabel('Placeholder text').fill('name@company.test'); await page.keyboard.press('Enter');
  await frame.locator('a.brand').click();
  check('a link takes both text and an address', await page.getByLabel('Link address').count() === 1 && await frame.locator('a.brand').getAttribute('contenteditable') === 'true');
  await page.getByLabel('Link address').fill('/home'); await page.keyboard.press('Enter');
  await frame.locator('button.cta').click();
  await page.getByLabel('Button text').fill('Start <free> now'); await page.keyboard.press('Enter');
  check('the page shows the panel changes at once', await frame.locator('img.chart').getAttribute('alt') === 'A chart of sales' && await frame.locator('input[type=email]').getAttribute('placeholder') === 'name@company.test' && await frame.locator('button.cta').innerText() === 'Start <free> now');

  // ----- The live page equals the page the server writes
  await page.keyboard.press('Escape'); await frame.locator('h1.hero').click(); await page.keyboard.press('Escape');
  check('everything is saved', await until(async () => (await page.getByRole('status').filter({ hasText: /Saved|Saving|Offline/ }).first().innerText()).trim() === 'Saved', 6000));
  const live = await real().evaluate(NORM);
  const check2 = await ctx.newPage(); await check2.setContent(k.read(name)); const disk = await check2.evaluate(NORM); await check2.close();
  check('the page in the browser and the page the server wrote are the same', live === disk, live === disk ? '' : `\nlive: ${live.slice(0, 600)}\ndisk: ${disk.slice(0, 600)}`);
  check('the server wrote only what was edited', k.read(name, 'edit/base.html') === original && k.read(name).includes('Start &lt;free&gt; now') && k.read(name).includes('alt="A chart of sales"') && k.read(name).includes('href="/home"') && k.read(name).includes('placeholder="name@company.test"'));
  check('the browser had no script errors', errors.length === 0, errors.join('; '));

  // ----- Leaving the tab sends what is waiting, and the code tab shows the edited code
  await frame.locator('h2.fixed-title').click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('Sent when leaving');
  await sleep(800);
  await page.getByRole('group', { name: 'What to show' }).getByRole('button', { name: 'Rebuilt' }).click();
  check('switching tab saves first, then the code shows the edited page', await until(() => k.read(name).includes('Sent when leaving'), 4000) && await until(async () => (await page.locator('.CodeMirror').first().evaluate(e => e.CodeMirror.getValue())).includes('Sent when leaving'), 4000));
  check('and the rebuilt preview shows it too', await until(async () => (await page.frames().find(f => f !== page.mainFrame()).evaluate(() => document.body.innerText)).includes('Sent when leaving'), 4000));
  // Saving code over visual edits asks first
  let asked = ''; page.once('dialog', d => { asked = d.message(); d.accept(); });
  await page.locator('.CodeMirror').first().evaluate(e => e.CodeMirror.setValue(e.CodeMirror.getValue() + '<!-- by hand -->'));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  check('saving code over visual edits asks, then keeps the code', await until(() => k.read(name).includes('<!-- by hand -->'), 4000) && /permanent/.test(asked) && k.store.edits.get(name).ops === '[]');

  // ----- Not one pixel outside the box
  {
    const p = await open(ctx, pixels);
    await p.frame.locator('h2.fixed-title').click(); await p.page.keyboard.press('ControlOrMeta+a'); await p.page.keyboard.type('A much longer title for the fixed box that wraps over several lines and is clipped by the box around it');
    await sleep(900); await p.page.keyboard.press('Escape');
    check('the edit of the fixed box is saved', await until(() => k.read(pixels).includes('clipped by the box'), 7000));
    const after = await shoot(), diff = await compare(before, after);
    check('0 pixels differ outside the edited element\'s box (the box itself is left out)', diff.badPixels === 0 && diff.heights[0] === diff.heights[1], `${diff.badPixels} pixels, heights ${diff.heights}`);
    await p.page.close();
  }
  // ----- Phone
  {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true });
    await phone.addCookies([{ name: 'test_user', value: 'ana', url: k.home }]);
    const p = await open(phone, name, 390);
    check('the phone layout shows the editor and the panel under it, without sideways scrolling', await p.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && await p.page.getByRole('region', { name: 'Edit panel' }).count() === 1);
    if (shots) { await p.frame.locator('h1.hero').click(); await sleep(400); await p.page.screenshot({ path: path.join(shots, 'edit-phone.png') }); }
    await phone.close();
  }
} catch (e) { if (shots && globalThis.lastPage) await globalThis.lastPage.screenshot({ path: path.join(shots, 'edit-failed.png') }).catch(() => {}); throw e; } finally { await browser.close(); k.close(); }
console.log(failed ? `\n${failed} FAILED` : '\nAll edit-frame checks passed');
process.exit(failed ? 1 : 0);
