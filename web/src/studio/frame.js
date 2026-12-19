// Runs inside the isolated preview of the editor, after src/edit/clean.js (the studio puts the two together). It trusts nothing and the studio trusts nothing it says:
// the server checks every edit again. The studio sends one MessagePort with an init message, and everything else goes through that port.
let port, cur = null, kind = '', last = '', timer = 0, composing = false, hov = null, frames = 0;
const ui = document.createElement('div');
ui.setAttribute('data-rc-ui', ''); ui.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
const mark = color => { const d = document.createElement('div'); d.style.cssText = `position:fixed;display:none;box-sizing:border-box;border:2px solid ${color};border-radius:3px`; ui.append(d); return d; };
const hoverBox = mark('rgba(46,245,142,.5)'), selBox = mark('#2ef58e');
document.documentElement.append(ui);
const send = m => port && port.postMessage(m);
const put = (box, el) => { if (!el) { box.style.display = 'none'; return; } const r = el.getBoundingClientRect(); Object.assign(box.style, { display: 'block', left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` }); };
const spot = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const place = () => { put(selBox, cur); put(hoverBox, hov !== cur ? hov : null); if (cur) send({ t: 'rect', rect: spot(cur) }); };
const later = () => { if (!frames) frames = requestAnimationFrame(() => { frames = 0; place(); }); };
const find = id => document.querySelector(`[data-e="${id}"]`);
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
  const text = (e.clipboardData?.getData('text/plain') || '').replace(/\s*[\r\n]+\s*/g, ' ');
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
