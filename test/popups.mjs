// node test/popups.mjs: popups that block the page are closed the gentle way or left out of the copy; everything else stays.
import http from 'node:http'; import assert from 'node:assert/strict';
import { launch, capture } from '../src/capture.js';

const page = (body, head = '') => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;font:16px sans-serif}.content{padding:40px;min-height:2200px}
.back{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:1000}
.modal{position:fixed;z-index:1001;left:50%;top:50%;transform:translate(-50%,-50%);width:520px;min-height:260px;background:#fff;padding:24px}
.x{position:absolute;right:8px;top:8px;border:0;background:none;font-size:22px}
header.top{position:fixed;top:0;left:0;right:0;height:64px;background:#123;color:#fff;z-index:2000;padding:20px}
.chat{position:fixed;right:20px;bottom:20px;width:60px;height:60px;border-radius:50%;background:#0a7;z-index:3000}
.cookie{position:fixed;left:0;right:0;bottom:0;padding:20px;background:#222;color:#fff;z-index:5000}</style>${head}</head><body>${body}
<div class="content"><h1>The shop</h1><p>Real page text that stays.</p></div></body></html>`;
const lock = 'document.body.style.overflow="hidden";document.body.style.paddingRight="15px";';
const FIX = {
  '/closable': page(`<div class="back" id="b"></div><div class="modal" role="dialog" id="m"><h2>Select Delivery Area</h2><input placeholder="Search area"><button class="x" aria-label="Close" onclick="b.remove();m.remove();document.body.style.overflow=''">&times;</button></div><script>${lock}</script>`),
  '/escape': page(`<div class="back" id="b"></div><div class="modal" role="dialog" id="m"><h2>Welcome back</h2><p>Pick a language</p></div><script>${lock}addEventListener('keydown',e=>{if(e.key==='Escape'){b.remove();m.remove();document.body.style.overflow='';document.body.style.paddingRight=''}})</script>`),
  '/stuck': page(`<div class="back"></div><div class="modal" role="dialog"><h2>Stuck offer</h2><p>You can only scroll the offer.</p></div><script>${lock}</script>`),
  '/late': page(`<script>setTimeout(()=>{document.body.insertAdjacentHTML('beforeend','<div class="back" id="b"></div><div class="modal" role="dialog" id="m"><h2>Late newsletter</h2><button class="x" aria-label="Close" onclick="b.remove();m.remove()">x</button></div>')},2000)</script>`),
  '/cookie': page(`<div class="cookie" id="ck">We use cookies to improve your visit. <button onclick="ck.remove()">Reject</button> <button onclick="ck.remove()">Accept all</button></div>`),
  '/fixed': page(`<header class="top"><a href="#">Home</a> <a href="#">Shop</a></header><div class="chat" id="chat" aria-label="Chat"></div>`),
  '/subscribe': page(`<div class="back"></div><div class="modal" role="dialog"><h2>Join our list</h2><input placeholder="Email"><button onclick="document.title='PRESSED'">Subscribe</button> <a href="/elsewhere" onclick="document.title='LINK'">No, take me to the offers</a></div><script>${lock}</script>`),
  '/promo': page(`<div class="modal-overlay back" id="o"><div class="container modal" style="padding:0"><button class="button x" onclick="o.remove()"><img alt="Close Icon" src="/assets/close-icon-1a2b.svg" width="24" height="24"></button><a target="_blank" href="/elsewhere" onclick="document.title='LINK'"><img alt="Popup Image" width="500" height="300" src="data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs="></a></div></div>`),
  '/hero': page(`<section class="hero-overlay" style="position:absolute;z-index:5;left:10%;top:60px;width:80%;height:700px;background:rgba(0,0,0,.4);color:#fff;text-align:center"><h2>Big summer sale</h2><p>Everything must go this week only.</p><a href="#shop">Shop now</a></section>`),
  '/flow': page(`<section class="newsletter-subscribe" style="padding:40px"><h2>Subscribe to our newsletter</h2><input placeholder="Email"><button>Join</button></section>`),
  '/sticky': page(`<div class="promo-banner" style="position:sticky;top:0;z-index:50;background:#fc0;padding:12px">Free delivery on orders over 50 <a href="#o">See offers</a></div>`),
  '/elsewhere': '<!DOCTYPE html><html><body>elsewhere</body></html>',
};
const s = http.createServer((q, r) => { const p = FIX[q.url.split('?')[0]]; r.statusCode = p ? 200 : 404; r.setHeader('content-type', 'text/html'); r.end(p || ''); }).listen(0, '127.0.0.1');
await new Promise(r => s.once('listening', r));
const base = `http://127.0.0.1:${s.address().port}`, browser = await launch();
const build = async path => { const d = await capture(browser, base + path, () => {}, () => {}, k => k === 'effects', 1); const dump = JSON.stringify(d.nodes); await d.close(); return { d, dump }; };
let failed = 0; const check = (name, ok, extra) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ' ' + JSON.stringify(extra)}`); if (!ok) failed++; };
try {
  let { d, dump } = await build('/closable');
  check('a closable modal is closed with its own control', d.popups.length === 1 && d.popups[0].action === 'closed' && d.popups[0].text === 'Select Delivery Area', d.popups);
  check('the closed modal is not in the copy', !dump.includes('Select Delivery Area') && dump.includes('Real page text'));
  ({ d, dump } = await build('/escape'));
  check('Escape closes a modal first', d.popups[0]?.action === 'closed' && d.popups[0].text === 'Welcome back', d.popups);
  ({ d, dump } = await build('/stuck'));
  check('a modal that cannot be closed is hidden', d.popups.length === 1 && d.popups[0].action === 'hidden' && !dump.includes('Stuck offer'), d.popups);
  const body = Object.values(d.nodes).find(n => n.tag === 'body');
  const style = JSON.stringify(d.computed[1440]?.[body?.id] || {});
  check('the scroll lock the popup left is undone', body && !/"overflow(-y)?":"hidden"/.test(style) && !/"padding-right":"15px"/.test(style), style.slice(0, 300));
  ({ d, dump } = await build('/late'));
  check('a modal that opens after 2 s is found', d.popups.length === 1 && d.popups[0].text === 'Late newsletter' && !dump.includes('Late newsletter'), d.popups);
  ({ d, dump } = await build('/cookie'));
  check('a cookie banner is left to captureDismiss', !d.popups.length && d.behaviours.some(b => b.dismiss), { popups: d.popups, behaviours: d.behaviours.map(b => Object.keys(b)[0]) });
  ({ d, dump } = await build('/fixed'));
  check('a fixed header and a chat bubble are untouched', !d.popups.length && dump.includes('Shop') && dump.includes('aria-label') && dump.includes('chat'), d.popups);
  ({ d, dump } = await build('/subscribe'));
  const title = await (async () => { const p = await browser.newPage(); await p.goto(base + '/subscribe'); const t = await p.title(); await p.close(); return t; })();
  check('Subscribe and the link are not pressed; the modal is hidden', d.popups.length === 1 && d.popups[0].action === 'hidden' && !dump.includes('Join our list') && !dump.includes('PRESSED') && !dump.includes('LINK') && d.url.endsWith('/subscribe'), { popups: d.popups, url: d.url, title });
  ({ d, dump } = await build('/promo'));
  check('an image-only close button (alt "Close Icon") is pressed, the image link is not', d.popups.length === 1 && d.popups[0].action === 'closed' && !dump.includes('Popup Image') && d.url.endsWith('/promo'), { popups: d.popups, url: d.url });
  for (const [path, word] of [['/hero', 'Big summer sale'], ['/flow', 'Subscribe to our newsletter'], ['/sticky', 'Free delivery']]) {
    ({ d, dump } = await build(path));
    check(`${path.slice(1)}: a normal part of the page is untouched and stays in the copy`, !d.popups.length && dump.includes(word), { popups: d.popups });
  }
} finally { await browser.close(); s.close(); }
console.log(failed ? `${failed} failed` : 'All checks passed'); process.exit(failed ? 1 : 0);
