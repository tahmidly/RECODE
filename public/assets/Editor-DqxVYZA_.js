import{n as e}from"./rolldown-runtime-Dl_DZoUm.js";import{at as t,ct as n,it as r,lt as i,nt as a,ot as o,rt as s,st as c,tt as l,ut as u}from"./index-CJ5CtSRu.js";var d={name:`italic`,size:24,node:[[`line`,{x1:`19`,x2:`10`,y1:`4`,y2:`4`,key:`15jd3p`}],[`line`,{x1:`14`,x2:`5`,y1:`20`,y2:`20`,key:`bu0au3`}],[`line`,{x1:`15`,x2:`9`,y1:`4`,y2:`20`,key:`uljnxc`}]]};d.node;var f=i(d),p={name:`letter-b`,size:24,node:[[`path`,{d:`M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8`,key:`mg9rjx`}]],aliases:[`bold`]};p.node;var m=i(p),h={name:`link-broken`,size:24,node:[[`path`,{d:`m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13`,key:`ql50fw`}],[`path`,{d:`m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11`,key:`sxqmtf`}],[`path`,{d:`M17 20v2`,key:`1rnc9c`}],[`path`,{d:`M2 7h2`,key:`asdhe0`}],[`path`,{d:`M20 17h2`,key:`1fpfkl`}],[`path`,{d:`M7 2v2`,key:`1i4yhu`}]],aliases:[`unlink`]};h.node;var g=i(h),_={name:`redo-2`,size:24,node:[[`path`,{d:`m15 14 5-5-5-5`,key:`12vg1m`}],[`path`,{d:`M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13`,key:`130331`}]]};_.node;var v=i(_),y={name:`rotate-ccw-clock`,size:24,node:[[`path`,{d:`M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8`,key:`1357e3`}],[`path`,{d:`M3 3v5h5`,key:`1xhq8a`}],[`path`,{d:`M12 7v5l4 2`,key:`1fdv2h`}]],aliases:[`history`]};y.node;var b=i(y),x=e(u(),1);new Set(`b strong i em u br a span sup sub small mark`.split(` `)),new Set(`script style template noscript iframe object embed title head svg math textarea select option audio video canvas`.split(` `)),new Set(`div p li ul ol dl dt dd h1 h2 h3 h4 h5 h6 blockquote pre section article aside header footer main nav tr table figure address form`.split(` `));var S=new Set([`http:`,`https:`,`mailto:`,`tel:`]),C=e=>e.replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`);function w(e){if(typeof e!=`string`||e.length>2e3)return null;let t=e.replace(/[\u0000-\u001f\u007f]/g,``).trim(),n=e.replace(/[\u0000-\u0020\u007f-\u00a0\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u3000\ufeff]/g,``),r=/^([a-z][a-z0-9+.-]*:)/i.exec(n);if(r&&!S.has(r[1].toLowerCase())||!t)return null;try{new URL(t,`http://example.invalid/`)}catch{return null}return t}var T=`// The one sanitiser for text that the editor puts into a page. The server decides what is kept (src/edit/ops.js),
// the browser runs the same code so what a person sees is what is saved. No imports: the preview frame gets this file as plain text.
// A tree is read through an adapter { text(n), tag(n), attr(n, name), attrs(n), kids(n) }, so it works on parse5 nodes and on browser nodes.
export const MAX_HTML = 20000;
export const TAGS = new Set('b strong i em u br a span sup sub small mark'.split(' '));
const GONE = new Set('script style template noscript iframe object embed title head svg math textarea select option audio video canvas'.split(' '));
const BLOCKS = new Set('div p li ul ol dl dt dd h1 h2 h3 h4 h5 h6 blockquote pre section article aside header footer main nav tr table figure address form'.split(' '));
const CLASS = /^[\\w -]{1,80}$/, SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:']);
export const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = t => esc(t).replace(/"/g, '&quot;');
const noControl = t => t.replace(/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]/g, '');

// An address that is safe to put in a link: http, https, mailto, tel, #fragment, or a relative one. Null for anything else.
export function safeHref(value) {
  if (typeof value !== 'string' || value.length > 2000) return null;
  const href = value.replace(/[\\u0000-\\u001f\\u007f]/g, '').trim();
  // Browsers ignore tabs, new lines and blanks of any kind inside a scheme, so the check looks at the text without them.
  const probe = value.replace(/[\\u0000-\\u0020\\u007f-\\u00a0\\u1680\\u180e\\u2000-\\u200f\\u2028-\\u202f\\u205f-\\u2064\\u3000\\ufeff]/g, '');
  const scheme = /^([a-z][a-z0-9+.-]*:)/i.exec(probe);
  if (scheme && !SCHEMES.has(scheme[1].toLowerCase())) return null;
  if (!href) return null;
  try { new URL(href, 'http://example.invalid/'); } catch { return null; }
  return href;
}
// A link address the page may keep, as the cleaned html would write it: only what a person can read in a link
const linkOf = (a, n) => { const href = safeHref(a.attr(n, 'href') ?? ''); return href && { href, blank: a.attr(n, 'target') === '_blank' }; };

// The cleaned html of the children of a node. Allowed tags stay, unknown tags turn into their text, scripts and the like vanish.
export function cleanKids(root, a) {
  let out = '', gap = false;
  const walk = n => {
    for (const c of a.kids(n)) {
      const tag = a.tag(c);
      if (tag === null) { const t = a.text(c); if (t != null) { if (gap && t) { out += '<br>'; gap = false; } out += esc(noControl(t)); } continue; }
      if (tag === '') continue; // a comment
      if (GONE.has(tag)) continue;
      if (!TAGS.has(tag)) {
        const block = BLOCKS.has(tag);
        if (block && out) gap = true;
        walk(c);
        if (block && out) gap = true;
        continue;
      }
      if (gap) { out += '<br>'; gap = false; }
      if (tag === 'br') { out += '<br>'; continue; }
      let open = \`<\${tag}\`;
      if (tag === 'a') {
        const link = linkOf(a, c);
        if (!link) { walk(c); continue; } // a link without a safe address is only text
        open += \` href="\${escAttr(link.href)}"\${link.blank ? ' target="_blank"' : ''} rel="noopener noreferrer"\`;
      }
      const cls = a.attr(c, 'class'); if (cls != null && CLASS.test(cls.trim())) open += \` class="\${escAttr(cls.trim())}"\`;
      out += \`\${open}>\`; walk(c); out += \`</\${tag}>\`;
    }
  };
  walk(root);
  return out;
}
// True when cleaning the children would not lose anything: only text and the allowed tags with the allowed attributes.
// A block like this can be edited in place. One with a picture, a styled box or a comment inside cannot.
export function isPlain(root, a) {
  for (const c of a.kids(root)) {
    const tag = a.tag(c);
    if (tag === null) continue;
    if (!TAGS.has(tag)) return false;
    for (const [name, value] of a.attrs(c)) {
      if (name === 'class' && CLASS.test(value.trim())) continue;
      if (tag === 'a' && (name === 'rel' || (name === 'href' && safeHref(value)) || (name === 'target' && value === '_blank'))) continue;
      return false;
    }
    if (!isPlain(c, a)) return false;
  }
  return true;
}
// Text only, for a button: no tags at all
export function plainText(root, a) {
  let out = '';
  const walk = n => { for (const c of a.kids(n)) { const tag = a.tag(c); if (tag === null) out += a.text(c) ?? ''; else if (tag !== '' && !GONE.has(tag)) { if (tag === 'br') out += ' '; walk(c); } } };
  walk(root);
  return esc(noControl(out));
}
// What a browser calls a node. Used by the frame and the page.
export const domAdapter = {
  tag: n => (n.nodeType === 3 ? null : n.nodeType === 1 ? n.localName : ''),
  text: n => n.nodeValue, kids: n => n.childNodes,
  attr: (n, k) => n.getAttribute(k),
  attrs: n => Array.from(n.attributes, x => [x.name, x.value]),
};
`,E=`// Runs inside the isolated preview of the editor, after src/edit/clean.js (the studio puts the two together). It trusts nothing and the studio trusts nothing it says:
// the server checks every edit again. The studio sends one MessagePort with an init message, and everything else goes through that port.
let port, cur = null, kind = '', last = '', timer = 0, composing = false, hov = null, frames = 0;
const ui = document.createElement('div');
ui.setAttribute('data-rc-ui', ''); ui.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
const mark = color => { const d = document.createElement('div'); d.style.cssText = \`position:fixed;display:none;box-sizing:border-box;border:2px solid \${color};border-radius:3px\`; ui.append(d); return d; };
const hoverBox = mark('rgba(46,245,142,.5)'), selBox = mark('#2ef58e');
document.documentElement.append(ui);
const send = m => port && port.postMessage(m);
const put = (box, el) => { if (!el) { box.style.display = 'none'; return; } const r = el.getBoundingClientRect(); Object.assign(box.style, { display: 'block', left: \`\${r.left - 2}px\`, top: \`\${r.top - 2}px\`, width: \`\${r.width + 4}px\`, height: \`\${r.height + 4}px\` }); };
const spot = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const place = () => { put(selBox, cur); put(hoverBox, hov !== cur ? hov : null); if (cur) send({ t: 'rect', rect: spot(cur) }); };
const later = () => { if (!frames) frames = requestAnimationFrame(() => { frames = 0; place(); }); };
const find = id => document.querySelector(\`[data-e="\${id}"]\`);
const serialize = el => cleanKids(el, domAdapter);
// Html from the studio or the server, cleaned once more here, never inserted as it is
const safe = (html, plain) => { const t = document.createElement('template'); t.innerHTML = html; return plain ? plainText(t.content, domAdapter) : cleanKids(t.content, domAdapter); };
const NOBR = 'h1,h2,h3,h4,h5,h6,a,li';

function commit() {
  clearTimeout(timer);
  if (!cur || composing || !kind.includes('t')) return;
  const html = serialize(cur);
  if (html === last) return;
  send({ t: 'op', op: { t: 'text', id: cur.dataset.e, html }, prev: last }); last = html; later();
}
const idle = () => { clearTimeout(timer); if (!composing) timer = setTimeout(commit, 600); };
function values(el) { return { alt: el.getAttribute('alt') ?? '', href: el.getAttribute('href') ?? '', placeholder: el.getAttribute('placeholder') ?? '', title: el.getAttribute('title') ?? '' }; }
function deselect(report = true) {
  commit();
  if (cur) { if (kind.includes('t') && cur.innerHTML !== last) cur.innerHTML = last; cur.removeAttribute('contenteditable'); cur.removeAttribute('spellcheck'); }
  cur = null; kind = ''; later();
  if (report) send({ t: 'sel', id: null });
}
function select(el) {
  if (el === cur) return;
  deselect(false);
  cur = el; kind = el.dataset.k;
  if (kind.includes('t')) { el.contentEditable = 'true'; el.spellcheck = false; last = serialize(el); }
  place();
  send({ t: 'sel', id: el.dataset.e, k: kind, rect: spot(el), values: values(el), text: kind.includes('p') ? el.textContent : '' });
}
function format() {
  if (!cur) return;
  const s = getSelection(), inside = !!s.rangeCount && cur.contains(s.anchorNode);
  const link = inside && s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest('a');
  send({ t: 'fmt', b: inside && document.queryCommandState('bold'), i: inside && document.queryCommandState('italic'), link: link && cur.contains(link) ? link.getAttribute('href') : null, range: inside && !s.isCollapsed });
}
function apply(op) {
  const el = find(op.id); if (!el) return;
  if (op.t === 'attr') { if (op.name === 'href' && !safeHref(op.value)) return; el.setAttribute(op.name, op.value); }
  else { el.innerHTML = safe(op.html, !/t/.test(el.dataset.k)); if (el === cur) last = serialize(el); }
  later();
}
function command(m) {
  if (!cur || !kind.includes('t')) return;
  if (document.activeElement !== cur) cur.focus({ preventScroll: true });
  if (m.c === 'bold' || m.c === 'italic' || m.c === 'unlink') document.execCommand(m.c);
  else if (m.c === 'link') {
    const href = safeHref(m.href); if (!href) return;
    document.execCommand('createLink', false, href);
    for (const a of cur.querySelectorAll('a')) a.setAttribute('rel', 'noopener noreferrer');
  }
  commit(); format();
}

const hit = e => (e.target.closest ? e.target.closest('[data-e]') : null);
addEventListener('pointerdown', e => {
  if (e.button || ui.contains(e.target)) return;
  const el = hit(e);
  if (!el) { deselect(); return; }
  if (el !== cur) { select(el); if (!kind.includes('t')) e.preventDefault(); }
}, true);
addEventListener('pointermove', e => { const el = hit(e); if (el !== hov) { hov = el; later(); } }, { passive: true });
document.documentElement.addEventListener('mouseleave', () => { hov = null; later(); });
// The page cannot go anywhere or run its own click handlers while it is edited
for (const type of ['click', 'auxclick', 'dblclick', 'submit']) addEventListener(type, e => { e.preventDefault(); e.stopImmediatePropagation(); }, true);
addEventListener('dragstart', e => e.preventDefault(), true);
addEventListener('drop', e => e.preventDefault(), true);
addEventListener('dragover', e => e.preventDefault(), true);
addEventListener('scroll', later, { passive: true }); addEventListener('resize', later);
addEventListener('beforeinput', e => {
  if (!cur || e.target !== cur) return;
  const type = e.inputType;
  if (type === 'insertParagraph' || type === 'insertLineBreak') {
    if (cur.matches(NOBR)) return e.preventDefault();
    if (type === 'insertParagraph') { e.preventDefault(); document.execCommand('insertLineBreak'); }
  } else if (type === 'insertFromDrop' || type === 'insertFromYank') e.preventDefault();
  else if (type === 'historyUndo' || type === 'historyRedo') { e.preventDefault(); commit(); send({ t: type === 'historyUndo' ? 'undo' : 'redo' }); }
}, true);
addEventListener('paste', e => {
  if (!cur || !kind.includes('t')) return;
  e.preventDefault();
  const text = (e.clipboardData?.getData('text/plain') || '').replace(/\\s*[\\r\\n]+\\s*/g, ' ');
  if (text) document.execCommand('insertText', false, text);
}, true);
addEventListener('input', e => { if (e.target === cur) { idle(); later(); } }, true);
addEventListener('compositionstart', e => { if (e.target === cur) { composing = true; clearTimeout(timer); } }, true);
addEventListener('compositionend', e => { if (e.target === cur) { composing = false; idle(); } }, true);
addEventListener('focusout', e => { if (e.target === cur) commit(); }, true);
addEventListener('keydown', e => {
  if (e.key === 'Escape' && cur) { deselect(); return; }
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing || !cur) return;
  const k = e.key.toLowerCase();
  if (k === 'z' || k === 'y') { e.preventDefault(); commit(); send({ t: k === 'y' || e.shiftKey ? 'redo' : 'undo' }); }
}, true);
document.addEventListener('selectionchange', () => { if (cur) { clearTimeout(format.t); format.t = setTimeout(format, 60); } });

addEventListener('message', e => {
  if (port || e.source !== parent || e.data?.recodeEdit !== 'init' || !e.ports[0]) return;
  port = e.ports[0];
  port.onmessage = ({ data: m }) => {
    if (m.t === 'apply') apply(m.op);
    else if (m.t === 'cmd') command(m);
    else if (m.t === 'select') { const el = find(m.id); if (el) select(el); }
    else if (m.t === 'deselect') deselect();
  };
  document.execCommand('styleWithCSS', false, false);
  if (e.data.y) scrollTo({ top: e.data.y, behavior: 'instant' });
  addEventListener('scroll', () => send({ t: 'scroll', y: scrollY }), { passive: true });
  send({ t: 'ready', count: document.querySelectorAll('[data-e]').length });
});
{ const hello = () => parent.postMessage({ recodeEdit: 'hello' }, '*'); if (document.readyState === 'loading') addEventListener('DOMContentLoaded', hello); else hello(); }
`,D=s(),O=e=>e.preventDefault(),k=e=>r(`grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-white/10 hover:text-ink disabled:opacity-40 [&_svg]:size-4`,e&&`bg-green/15 text-green hover:bg-green/20 hover:text-green`);function ee({at:e,fmt:t,send:i}){let[a,o]=(0,x.useState)(!1),[s,c]=(0,x.useState)(``),[l,u]=(0,x.useState)(!1),d=(0,x.useRef)(null);(0,x.useEffect)(()=>{a&&d.current?.focus()},[a]),(0,x.useEffect)(()=>{!t.range&&!t.link&&o(!1)},[t.range,t.link]);let p=()=>{let e=w(s.trim());if(!e)return u(!0);i({t:`cmd`,c:`link`,href:e}),o(!1),u(!1)};return(0,D.jsxs)(`div`,{role:`toolbar`,"aria-label":`Format the text`,style:{left:e.left,top:e.top},onPointerDown:e=>{e.target.tagName!==`INPUT`&&O(e)},className:`absolute z-10 flex items-center gap-0.5 rounded-xl border border-line bg-panel p-1 shadow-[0_12px_32px_-12px_#000]`,children:[(0,D.jsx)(`button`,{className:k(t.b),"aria-label":`Bold`,"aria-pressed":!!t.b,title:`Bold`,onClick:()=>i({t:`cmd`,c:`bold`}),children:(0,D.jsx)(m,{"aria-hidden":`true`})}),(0,D.jsx)(`button`,{className:k(t.i),"aria-label":`Italic`,"aria-pressed":!!t.i,title:`Italic`,onClick:()=>i({t:`cmd`,c:`italic`}),children:(0,D.jsx)(f,{"aria-hidden":`true`})}),t.link==null?(0,D.jsx)(`button`,{className:k(a),"aria-label":`Link`,title:`Link`,disabled:!t.range,onClick:()=>{c(`https://`),u(!1),o(e=>!e)},children:(0,D.jsx)(n,{"aria-hidden":`true`})}):(0,D.jsx)(`button`,{className:k(!0),"aria-label":`Remove link`,title:`Remove link`,onClick:()=>i({t:`cmd`,c:`unlink`}),children:(0,D.jsx)(g,{"aria-hidden":`true`})}),a&&(0,D.jsxs)(`form`,{className:`flex items-center gap-1 pl-1`,onSubmit:e=>{e.preventDefault(),p()},children:[(0,D.jsx)(`input`,{ref:d,value:s,onChange:e=>{c(e.target.value),u(!1)},"aria-label":`Link address`,"aria-invalid":l,placeholder:`https://`,autoComplete:`off`,spellCheck:`false`,className:r(`h-9 w-48 rounded-lg border bg-white/5 px-3 text-sm outline-none placeholder:text-white/35 focus:border-green`,l?`border-destructive`:`border-line`)}),(0,D.jsx)(`button`,{type:`submit`,className:`btn-green h-9 rounded-lg px-3 text-sm font-medium`,children:`Apply`})]})]})}var A=3e3,te=100,j=6e4,M=e=>e.t===`attr`?`a|${e.id}|${e.name}`:`t|${e.id}`,N=e=>`recode-edit:${e}`,P=e=>{try{return JSON.parse(localStorage.getItem(N(e)))}catch{return null}};function ne(e){let n=(0,x.useRef)(new Map),r=(0,x.useRef)({rev:0,epoch:0}),i=(0,x.useRef)([]),a=(0,x.useRef)([]),o=(0,x.useRef)(null),s=(0,x.useRef)(0),c=(0,x.useRef)(!1),l=(0,x.useRef)(!1),u=(0,x.useRef)(null),d=(0,x.useRef)(0),f=(0,x.useRef)(0),p=(0,x.useRef)(!0),m=(0,x.useRef)(null),[h,g]=(0,x.useState)({ready:!1,status:`loading`,error:``,conflict:null,canUndo:!1,canRedo:!1,tab:!1,pending:[],edits:0}),_=e=>p.current&&g(t=>({...t,...e})),v=()=>JSON.stringify({baseRev:r.current.rev,epoch:r.current.epoch,ops:[...n.current.values()]}),y=(0,x.useCallback)(()=>{try{l.current?localStorage.setItem(N(e),JSON.stringify({...r.current,ops:[...n.current.values()]})):localStorage.removeItem(N(e))}catch{}},[e]),b=()=>_({canUndo:i.current.length>0,canRedo:a.current.length>0}),S=(0,x.useCallback)(async()=>{if(clearTimeout(d.current),u.current)return u.current;if(!l.current)return;let t=v();return u.current=(async()=>{_({status:`saving`});try{let n=await fetch(`/api/edit/${e}`,{method:`PUT`,body:t}),i=await n.json().catch(()=>({}));if(n.ok)r.current={...r.current,rev:i.rev},f.current=0,v()===JSON.stringify({...JSON.parse(t),baseRev:i.rev})?(l.current=!1,y(),_({status:`saved`,error:``}),m.current?.postMessage({t:`saved`})):(y(),d.current=setTimeout(()=>o.current(),300));else if(n.status===409&&i.reason===`stale`)y(),c.current=!0,_({status:`conflict`,conflict:{rev:i.rev,epoch:i.epoch,ops:i.ops}});else if(n.status===429||n.status===503||n.status>=500)throw Error(String(n.status));else y(),_({status:`error`,error:i.error||`Could not save`})}catch{y(),f.current++,_({status:`offline`}),d.current=setTimeout(()=>o.current(),Math.min(3e4,2e3*2**Math.min(f.current,4)))}finally{u.current=null}})()},[e,y]);(0,x.useEffect)(()=>{o.current=S});let C=(0,x.useCallback)(()=>{s.current++,_({edits:s.current}),l.current=!0,y(),clearTimeout(d.current),d.current=setTimeout(()=>o.current(),A),c.current||_({status:`saving`,error:``})},[y]),w=(0,x.useCallback)(async()=>{c.current=!1,_({ready:!1,status:`loading`,conflict:null});let u=await(await t(`/api/edit/${e}`)).json();r.current={rev:u.rev,epoch:u.epoch},n.current=new Map(u.ops.map(e=>[M(e),e])),i.current=[],a.current=[],l.current=!1;let f=P(e),p=[];if(f&&f.rev===u.rev&&f.epoch===u.epoch&&f.ops?.length){for(let e of f.ops)n.current.has(M(e))&&JSON.stringify(n.current.get(M(e)))===JSON.stringify(e)||(n.current.set(M(e),e),p.push(e));p.length&&(l.current=!0,d.current=setTimeout(()=>o.current(),800))}else f&&localStorage.removeItem(N(e));return p.length&&s.current++,_({ready:!0,status:l.current?`saving`:`saved`,pending:p,edits:s.current,canUndo:!1,canRedo:!1}),u},[e]),T=(0,x.useCallback)((e,t)=>{n.current.delete(M(e)),n.current.set(M(e),e),i.current.push({op:e,inverse:t}),i.current.length>te&&i.current.shift(),a.current=[],C(),b()},[C]),E=(0,x.useCallback)((e,t,r)=>{let i=e.current.pop();if(!i)return null;let a=r===`undo`?i.inverse:i.op;return n.current.delete(M(a)),n.current.set(M(a),a),t.current.push(i),C(),b(),a},[C]),D=(0,x.useCallback)(()=>E(i,a,`undo`),[E]),O=(0,x.useCallback)(()=>E(a,i,`redo`),[E]),k=(0,x.useCallback)(async()=>{for(let e=0;e<4&&l.current&&!c.current&&(await S(),!f.current);e++);},[S]),ee=(0,x.useCallback)(async()=>(l.current=!1,y(),await w(),!0),[w,y]),ne=(0,x.useCallback)(()=>{let e=h.conflict;return c.current=!1,r.current={rev:e.rev,epoch:e.epoch},_({conflict:null,status:`saving`}),l.current=!0,S()},[h.conflict,S]),re=(0,x.useCallback)((e,t)=>{r.current={...r.current,rev:e},n.current=new Map(t.map(e=>[M(e),e])),i.current=[],a.current=[],l.current=!1,c.current=!1,y(),b(),_({status:`saved`,conflict:null})},[]);return(0,x.useEffect)(()=>{p.current=!0;let t=()=>{if(!l.current||u.current||c.current)return;let t=v();t.length<j?fetch(`/api/edit/${e}`,{method:`PUT`,body:t,keepalive:!0}).catch(()=>{}):S()},n=()=>{document.visibilityState===`hidden`&&t()};document.addEventListener(`visibilitychange`,n),addEventListener(`pagehide`,t);let r=()=>{l.current&&S()};if(addEventListener(`online`,r),`BroadcastChannel`in window){let t=new BroadcastChannel(N(e));m.current=t,t.onmessage=e=>{e.data.t===`open`?(t.postMessage({t:`here`}),_({tab:!0})):e.data.t===`here`&&_({tab:!0})},t.postMessage({t:`open`})}return()=>{p.current=!1,document.removeEventListener(`visibilitychange`,n),removeEventListener(`pagehide`,t),removeEventListener(`online`,r),m.current?.close(),clearTimeout(d.current)}},[e]),{...h,load:w,record:T,undo:D,redo:O,save:S,flush:k,takeLatest:ee,overwrite:ne,replace:re,rev:()=>r.current.rev,dirty:()=>l.current}}var re=`(()=>{${T.replace(/^export /gm,``)}\n${E}})()`.replace(/<\/script/gi,`<\\/script`),F=`block h-11 w-full rounded-xl border border-line bg-white/5 px-3.5 text-sm outline-none placeholder:text-white/35 focus:border-green`,I={saved:[`Saved`,`bg-green`],saving:[`Saving…`,`bg-white/50 animate-pulse`],offline:[`Offline, will save`,`bg-destructive`],error:[`Not saved`,`bg-destructive`],conflict:[`Not saved`,`bg-destructive`],loading:[`Opening`,`bg-white/50`]},ie=e=>new Date(e).toLocaleTimeString([],{hour:`numeric`,minute:`2-digit`});function L({label:e,note:t,value:n,onChange:i,onDone:a,placeholder:o}){return(0,D.jsxs)(`label`,{className:`block text-sm`,children:[(0,D.jsx)(`span`,{className:`font-medium`,children:e}),t&&(0,D.jsx)(`span`,{className:`mt-0.5 block text-xs text-muted`,children:t}),(0,D.jsx)(`input`,{value:n,onChange:e=>i(e.target.value),onBlur:a,onKeyDown:e=>{e.key===`Enter`&&a()},placeholder:o,autoComplete:`off`,spellCheck:`false`,className:r(F,`mt-2`)})]})}function ae({project:e,header:n,width:i,onEdited:s,register:u}){let d=ne(e.name),{record:f,load:p,replace:m,takeLatest:h,overwrite:g}=d,_=(0,x.useRef)(null),y=(0,x.useRef)(null),S=(0,x.useRef)(null),w=(0,x.useRef)(0),T=(0,x.useRef)([]),[E,O]=(0,x.useState)([0,0]),[k,A]=(0,x.useState)(null),[te,j]=(0,x.useState)(!1),[M,N]=(0,x.useState)(``),[P,F]=(0,x.useState)(null),[ae,oe]=(0,x.useState)({}),[R,se]=(0,x.useState)({}),[z,B]=(0,x.useState)(null),[V,H]=(0,x.useState)(!1),U=(0,x.useRef)(null),W=(0,x.useCallback)(e=>S.current?.postMessage(e),[]),{name:G,base:K}=e,q=(0,x.useCallback)(async()=>{let e=await(await t(`/api/edit/${G}/page`)).text();j(!1),S.current=null,A(e.replace(/<head>/i,()=>`<head><base href="${K}"><script>${re}<\/script>`))},[G,K]),ce=(0,x.useCallback)(async()=>{N(``);try{await p(),await q()}catch(e){N(e.message)}},[p,q]);(0,x.useEffect)(()=>{ce()},[ce]),(0,x.useEffect)(()=>(u?.(()=>d.flush()),()=>u?.(null))),(0,x.useEffect)(()=>{k!==null&&y.current&&(y.current.srcdoc=k)},[k]),(0,x.useEffect)(()=>{T.current=d.pending},[d.pending]),(0,x.useEffect)(()=>{let e=new ResizeObserver(([e])=>O([e.contentRect.width,e.contentRect.height]));return e.observe(_.current),()=>e.disconnect()},[]),(0,x.useEffect)(()=>{d.edits&&s?.()},[d.edits,s]),(0,x.useEffect)(()=>{let e=e=>{if(e.source!==y.current?.contentWindow||e.data?.recodeEdit!==`hello`||S.current)return;let t=new MessageChannel;S.current=t.port1,t.port1.onmessage=({data:e})=>{if(e.t===`ready`){j(!0);for(let e of T.current)t.port1.postMessage({t:`apply`,op:e});T.current=[]}else if(e.t===`sel`)F(e.id?e:null),oe({}),se(e.id?{...e.values,text:e.text}:{});else if(e.t===`rect`)F(t=>t&&{...t,rect:e.rect});else if(e.t===`fmt`)oe(e);else if(e.t===`scroll`)w.current=e.y;else if(e.t===`op`)f(e.op,{t:`text`,id:e.op.id,html:e.prev});else if(e.t===`undo`){let e=d.undo();e&&t.port1.postMessage({t:`apply`,op:e})}else if(e.t===`redo`){let e=d.redo();e&&t.port1.postMessage({t:`apply`,op:e})}},e.source.postMessage({recodeEdit:`init`,y:w.current},`*`,[t.port2])};return addEventListener(`message`,e),()=>removeEventListener(`message`,e)},[f,d.undo,d.redo]);let le=()=>{let e=d.undo();e&&W({t:`apply`,op:e})},ue=()=>{let e=d.redo();e&&W({t:`apply`,op:e})};function J(e){if(!P)return;let t=e===`text`?P.text??``:P.values[e],n=R[e]??``;if(n===t)return;let r=e===`text`?{t:`text`,id:P.id,html:C(n)}:{t:`attr`,id:P.id,name:e,value:n},i=e===`text`?{t:`text`,id:P.id,html:C(t)}:{t:`attr`,id:P.id,name:e,value:t};f(r,i),W({t:`apply`,op:r}),F(t=>e===`text`?{...t,text:n}:{...t,values:{...t.values,[e]:n}})}let de=(0,x.useRef)(null);(0,x.useEffect)(()=>{de.current=J});let Y=e=>t=>{se(n=>({...n,[e]:t})),clearTimeout(U.current),U.current=setTimeout(()=>de.current(e),900)};(0,x.useEffect)(()=>()=>clearTimeout(U.current),[]);async function fe(){if(z)return B(null);await d.save();try{B((await(await t(`/api/edit/${G}/history`)).json()).list)}catch(e){N(e.message)}}async function X(e){H(!0);try{await d.save();let n=await(await t(`/api/edit/${G}/restore`,{method:`POST`,body:JSON.stringify({rev:e,baseRev:d.rev()})})).json();m(n.rev,n.ops),s?.(),B(null),F(null),await q()}catch(e){N(e.message)}H(!1)}let pe=async()=>{await h(),s?.(),F(null),await q()},Z=Math.min(1,E[0]/i||1),me=Math.max(0,(E[0]-i*Z)/2),Q=P?.rect,he=P&&/t/.test(P.k)&&Q&&Q.y+Q.h>0&&Q.y<(E[1]/Z||0)?{left:Math.max(6,Math.min(me+Q.x*Z,E[0]-280)),top:Q.y*Z>56?Q.y*Z-50:(Q.y+Q.h)*Z+8}:null,[ge,_e]=I[d.status]||I.saved,$=P?.k||``;return(0,D.jsxs)(D.Fragment,{children:[(0,D.jsxs)(`section`,{"aria-label":`Editor`,className:`flex min-h-0 min-w-0 flex-col`,children:[(0,D.jsxs)(`div`,{className:`flex h-12 items-center border-b border-line`,children:[n,(0,D.jsxs)(`span`,{role:`status`,className:`ml-auto flex items-center gap-2 px-4 text-xs text-muted`,children:[(0,D.jsx)(`span`,{className:r(`size-1.5 rounded-full`,_e)}),ge]}),(0,D.jsxs)(`div`,{className:`flex pr-2`,children:[(0,D.jsx)(`button`,{"aria-label":`Undo`,title:`Undo`,disabled:!d.canUndo,onClick:le,className:`grid size-9 place-items-center rounded-lg text-muted hover:bg-white/10 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent`,children:(0,D.jsx)(o,{className:`size-4`,"aria-hidden":`true`})}),(0,D.jsx)(`button`,{"aria-label":`Redo`,title:`Redo`,disabled:!d.canRedo,onClick:ue,className:`grid size-9 place-items-center rounded-lg text-muted hover:bg-white/10 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent`,children:(0,D.jsx)(v,{className:`size-4`,"aria-hidden":`true`})})]})]}),(0,D.jsxs)(`div`,{ref:_,className:`relative min-h-0 flex-1 overflow-hidden bg-ground`,children:[(0,D.jsx)(`iframe`,{ref:y,title:`Page to edit`,sandbox:`allow-scripts`,className:`absolute top-0 border-0 bg-white`,style:{width:i,height:E[1]/Z||0,left:me,transform:`scale(${Z})`,transformOrigin:`0 0`}}),he&&(0,D.jsx)(ee,{at:he,fmt:ae,send:W}),(!te||!d.ready)&&!M&&(0,D.jsx)(`div`,{className:`absolute inset-0 grid place-items-center bg-ground/80`,children:(0,D.jsx)(l,{text:`Opening the editor`})}),M&&(0,D.jsx)(`div`,{role:`alert`,className:`absolute inset-0 grid place-items-center bg-ground p-6 text-center text-sm text-destructive`,children:M})]}),(0,D.jsx)(`div`,{className:`flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-line px-4 py-2.5 text-sm text-muted`,children:`Click any text to change it. Your changes save by themselves.`})]}),(0,D.jsxs)(`section`,{"aria-label":`Edit panel`,className:`flex min-h-0 min-w-0 flex-col border-line max-lg:border-t lg:border-l`,children:[(0,D.jsx)(`div`,{className:`flex h-12 items-center gap-2 border-b border-line px-4 text-sm font-medium`,children:`Edit`}),(0,D.jsxs)(`div`,{className:`min-h-0 flex-1 space-y-5 overflow-y-auto p-4`,children:[d.conflict&&(0,D.jsxs)(`div`,{role:`alert`,className:`rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm`,children:[(0,D.jsxs)(`p`,{className:`flex items-center gap-2 font-medium text-destructive`,children:[(0,D.jsx)(c,{className:`size-4`,"aria-hidden":`true`}),`This design was changed somewhere else.`]}),(0,D.jsx)(`p`,{className:`mt-1 text-muted`,children:`Another tab or device saved newer edits. Choose which ones to keep.`}),(0,D.jsxs)(`div`,{className:`mt-3 flex gap-2`,children:[(0,D.jsx)(`button`,{className:`btn-line inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white/5 px-3.5 text-sm font-medium hover:border-white/30 disabled:opacity-45 disabled:hover:border-line [&_svg]:size-4`,onClick:pe,children:`Load latest`}),(0,D.jsx)(`button`,{className:`btn-line inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white/5 px-3.5 text-sm font-medium hover:border-white/30 disabled:opacity-45 disabled:hover:border-line [&_svg]:size-4`,onClick:g,children:`Keep mine`})]})]}),d.status===`error`&&(0,D.jsx)(`p`,{role:`alert`,className:`rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive`,children:d.error}),d.tab&&(0,D.jsx)(`p`,{className:`rounded-2xl border border-line bg-white/5 p-4 text-sm text-muted`,children:`This design is also open in another tab. Edits made there can replace yours.`}),!P&&(0,D.jsxs)(`div`,{className:`rounded-2xl border border-line bg-panel p-4 text-sm text-muted`,children:[(0,D.jsx)(`p`,{className:`font-medium text-ink`,children:`Nothing selected`}),(0,D.jsx)(`p`,{className:`mt-1`,children:`Click any text on the page and type to change it. Pictures, links, buttons and form fields show their settings here.`})]}),P&&(0,D.jsxs)(`div`,{className:`space-y-4`,children:[$.includes(`t`)&&(0,D.jsx)(`p`,{className:`text-sm text-muted`,children:`Type to change the text. Select words to make them bold, italic or a link.`}),$.includes(`p`)&&(0,D.jsx)(L,{label:`Button text`,value:R.text??``,onChange:Y(`text`),onDone:()=>J(`text`)}),$.includes(`a`)&&(0,D.jsx)(L,{label:`Picture description`,note:`Read aloud to people who cannot see the picture.`,value:R.alt??``,onChange:Y(`alt`),onDone:()=>J(`alt`)}),$.includes(`h`)&&(0,D.jsx)(L,{label:`Link address`,note:`Where this link goes.`,value:R.href??``,onChange:Y(`href`),onDone:()=>J(`href`),placeholder:`https://`}),$.includes(`l`)&&(0,D.jsx)(L,{label:`Placeholder text`,note:`The grey words inside the empty field.`,value:R.placeholder??``,onChange:Y(`placeholder`),onDone:()=>J(`placeholder`)})]}),(0,D.jsxs)(`div`,{children:[(0,D.jsxs)(`button`,{className:a,onClick:fe,"aria-expanded":!!z,children:[(0,D.jsx)(b,{"aria-hidden":`true`}),`Earlier versions`]}),z&&(0,D.jsxs)(`ul`,{className:`mt-3 divide-y divide-line rounded-2xl border border-line bg-panel text-sm`,children:[z.map(e=>(0,D.jsxs)(`li`,{className:`flex items-center gap-3 px-4 py-3`,children:[(0,D.jsx)(`span`,{className:`tabular-nums`,children:ie(e.created)}),(0,D.jsxs)(`span`,{className:`text-muted`,children:[e.edits,` `,e.edits===1?`change`:`changes`]}),(0,D.jsx)(`button`,{disabled:V,onClick:()=>X(e.rev),className:`ml-auto text-green underline underline-offset-4 disabled:opacity-50`,children:`Restore`})]},e.rev)),(0,D.jsxs)(`li`,{className:`flex items-center gap-3 px-4 py-3`,children:[(0,D.jsx)(`span`,{children:`As it was built`}),(0,D.jsx)(`button`,{disabled:V,onClick:()=>X(-1),className:`ml-auto text-green underline underline-offset-4 disabled:opacity-50`,children:`Restore`})]})]})]})]})]})]})}export{ae as default};