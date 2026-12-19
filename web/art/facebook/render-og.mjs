// Renders og.html into the link previews: node web/art/facebook/render-og.mjs
import { chromium } from 'playwright-core';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), out = fileURLToPath(new URL('../../public/brand/', import.meta.url));
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1200, height: 1400 } });
await p.goto(pathToFileURL(here + 'og.html').href); await p.evaluate(() => document.fonts.ready);
await p.locator('#og').screenshot({ path: out + 'og.png' });
await p.locator('#invite').screenshot({ path: out + 'og-invite.png' });
await b.close(); console.log('done');
