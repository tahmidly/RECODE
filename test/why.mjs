// node test/why.mjs <url> <css selector> <property-regex> [width]: shows author rules that match, with computed values
import { launch } from '../src/capture.js';
const [, , url, sel, props, w = 1440] = process.argv, b = await launch(), p = await b.newPage({ viewport: { width: +w, height: 900 }, bypassCSP: true });
await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(2500);
console.log(await p.evaluate(([sel, props]) => {
  const e = document.querySelector(sel), re = new RegExp(props), out = []; if (!e) return 'no match';
  const walk = (l, ctx) => { for (const r of l) { if (r.selectorText) { let m; try { m = e.matches(r.selectorText); } catch {} if (m && re.test(r.style.cssText)) out.push(ctx + r.selectorText.slice(0, 160) + ' { ' + r.style.cssText.split(';').filter(x => re.test(x)).join(';').slice(0, 300) + ' }'); } if (r.cssRules) walk(r.cssRules, ctx + (r.selectorText ? '[nested ' + r.selectorText + '] ' : (r.name || r.conditionText || '') + ' > ')); } };
  for (const s of document.styleSheets) try { walk(s.cssRules, ''); } catch (x) { out.push('blocked ' + s.href); }
  const cs = getComputedStyle(e); return e.outerHTML.slice(0, 300) + '\n' + out.join('\n') + '\n' + [...cs].filter(x => re.test(x)).map(x => x + ': ' + cs.getPropertyValue(x)).join('\n');
}, [sel, props])); await b.close();
