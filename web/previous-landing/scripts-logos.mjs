// Picks the brand logos the landing page uses out of the icon set: node scripts-logos.mjs
import fs from 'node:fs'; import { createRequire } from 'node:module';
const set = createRequire(import.meta.url)('@iconify-json/logos/icons.json');
const want = { html: 'html-5', css: 'css-3', js: 'javascript', react: 'react', vue: 'vue', tailwind: 'tailwindcss-icon', bootstrap: 'bootstrap', wordpress: 'wordpress-icon', shopify: 'shopify', next: 'nextjs-icon', svelte: 'svelte-icon', angular: 'angular-icon', chrome: 'chrome', sass: 'sass', webflow: 'webflow', astro: 'astro-icon', vite: 'vitejs', laravel: 'laravel', figma: 'figma', vscode: 'visual-studio-code' };
const out = {};
for (const [k, n] of Object.entries(want)) { const i = set.icons[n]; if (!i) { console.log('missing', n, Object.keys(set.icons).filter(x => x.includes(n.split('-')[0])).join()); continue; } out[k] = { w: i.width || set.width, h: i.height || set.height, body: i.body }; }
fs.writeFileSync('src/lib/logos.json', JSON.stringify(out)); console.log(Object.keys(out).join(), fs.statSync('src/lib/logos.json').size);
