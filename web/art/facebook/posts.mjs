// Renders posts.html into one PNG per post, into "RECODE posters" on the Desktop: node web/art/facebook/posts.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), out = `${os.homedir()}/Desktop/RECODE posters`;
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1200, height: 1200 } });
await p.goto(pathToFileURL(here + 'posts.html').href); await p.evaluate(() => document.fonts.ready);
const names = { prices: '1-prices', free: '2-first-design-free', how: '3-how-it-works', website: '4-whole-website', readable: '5-code-you-can-read',
  'prices-bn': 'bn-1-prices', 'free-bn': 'bn-2-first-design-free', 'how-bn': 'bn-3-how-it-works', 'website-bn': 'bn-4-whole-website', 'readable-bn': 'bn-5-code-you-can-read' };
for (const [id, name] of Object.entries(names)) await p.locator('#' + id).screenshot({ path: `${out}/recode-${name}.png` });
await b.close(); console.log('saved in', out);
