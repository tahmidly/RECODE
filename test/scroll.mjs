// node test/scroll.mjs <url> [width]: prints what sticky and fixed elements do while scrolling
import { launch } from '../src/capture.js';
const [, , url, w = 1920] = process.argv, b = await launch(), p = await b.newPage({ viewport: { width: +w, height: 950 } });
await p.goto(url); await p.waitForTimeout(3000);
const look = label => p.evaluate(label => label + ' y=' + Math.round(scrollY) + '\n' + [...document.querySelectorAll('body *')].filter(e => /sticky|fixed/.test(getComputedStyle(e).position) && e.getBoundingClientRect().width > 0).map(e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return `  ${e.tagName}.${String(e.className).slice(0, 90)} | ${c.position} top:${c.top} | box ${[r.x, r.y, r.width, r.height].map(Math.round)} | tf ${c.transform} op ${c.opacity} vis ${c.visibility} | style="${(e.getAttribute('style') || '').slice(0, 90)}" trans ${c.transitionProperty.slice(0, 40)} ${c.transitionDuration.slice(0, 12)}`; }).slice(0, 14).join('\n'), label);
console.log(await look('top'));
for (const [dy, l] of [[60, 'down'], [150, 'down'], [500, 'down'], [800, 'down'], [-60, 'up'], [-300, 'up'], [300, 'down'], [-3000, 'back to top']]) { await p.mouse.move(900, 500); await p.mouse.wheel(0, dy); await p.waitForTimeout(900); console.log(await look(l)); }
await b.close();
