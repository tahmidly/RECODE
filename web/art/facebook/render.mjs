// Renders art.html into the Facebook profile picture and cover: node web/art/facebook/render.mjs
import { chromium } from 'playwright-core';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 2100, height: 2800 } });
await p.goto(pathToFileURL(here + 'art.html').href); await p.evaluate(() => document.fonts.ready);
await p.locator('#profile').screenshot({ path: here + 'recode-profile.png' });
await p.locator('#cover').screenshot({ path: here + 'recode-cover.png' });
await p.locator('#post').screenshot({ path: here + 'recode-post.png' });
await p.locator('#square').screenshot({ path: here + 'recode-square.png' });
await p.locator('#ad').screenshot({ path: here + 'recode-ad.png' });
await p.locator('#sq').screenshot({ path: here + 'recode-ad-square.png' });
await b.close(); console.log('done');
