// The editor's model of a page. The shipped html has no ids, so the first time a design is edited its html is parsed once into a table of
// elements: id "e17" is the 17th element in document order. An edit is never made by writing the page again: the new text goes into the
// original string at the exact place of the old one, so every byte that was not edited is the same byte as before.
import { createHash } from 'node:crypto';
import { parse, parseFragment } from 'parse5';
import { cleanKids, isPlain, plainText } from './clean.js';

export const sha = text => createHash('sha256').update(text).digest('hex');
export class EditError extends Error { constructor(message, status = 400, reason) { super(message); this.status = status; this.reason = reason; } }

// parse5 nodes seen through the adapter of clean.js
export const p5 = {
  tag: n => (n.nodeName === '#text' ? null : n.nodeName[0] === '#' ? '' : n.tagName),
  text: n => n.value,
  kids: n => (n.tagName === 'template' ? [] : n.childNodes || []),
  attr: (n, k) => n.attrs.find(x => x.name === k)?.value ?? null,
  attrs: n => n.attrs.map(x => [x.name, x.value]),
};
const context = parseFragment('<div></div>').childNodes[0];
export const fragment = html => parseFragment(context, html);
export const cleanHtml = html => cleanKids(fragment(html), p5);
export const cleanPlain = html => plainText(fragment(html), p5);

// Inside these nothing can be edited
const DEAD = new Set('head title script style svg math template noscript select iframe object'.split(' '));
// These never hold text that is edited in place
const NOT_TEXT = new Set('html head body title script style svg math template noscript select option textarea pre iframe object table thead tbody tfoot tr colgroup button'.split(' '));
const FIELDS = new Set(['text', 'search', 'email', 'tel', 'url', 'password', 'number']);
const WORD = /[^ \t\r\n\f]/;
export const ATTRS = { alt: 'a', href: 'h', placeholder: 'l', title: '' }; // name -> the ability that allows it ('' = any element)
const WATCHED = Object.keys(ATTRS);

// One entry for each element, in document order. st: the start tag [from, to), et: the end tag, attrs: the attributes that can be edited [from, to, value].
// k: what a person can do with it. t: change its text, p: change its text as plain text (a button), a: the picture description, h: the link address, l: the placeholder.
// live: its start tag is in the source and nothing around it is out of reach. in: the text block this element is inside, or -1.
export function buildTable(html) {
  const doc = parse(html, { sourceCodeLocationInfo: true }), els = [], starts = new Set();
  const walk = (n, parent, dead, inside) => {
    const id = els.length, loc = n.sourceCodeLocation, tag = n.tagName;
    const st = loc?.startTag && html[loc.startTag.startOffset] === '<' && html.substr(loc.startTag.startOffset + 1, tag.length).toLowerCase() === tag && html[loc.startTag.endOffset - 1] === '>' && !starts.has(loc.startTag.startOffset) ? [loc.startTag.startOffset, loc.startTag.endOffset] : null;
    if (st) starts.add(st[0]);
    const et = st && loc.endTag && html.startsWith('</', loc.endTag.startOffset) ? [loc.endTag.startOffset, loc.endTag.endOffset] : null;
    const e = { tag, parent, st, et, k: '', live: !!st && !dead && inside < 0, in: inside, attrs: {} };
    els.push(e);
    if (st) for (const name of WATCHED) { const at = loc.attrs?.[name]; if (at) e.attrs[name] = [at.startOffset, at.endOffset, n.attrs.find(x => x.name === name)?.value ?? '']; }
    const kids = n.tagName === 'template' ? [] : n.childNodes || [];
    if (e.live) {
      const text = kids.some(c => c.nodeName === '#text' && WORD.test(c.value));
      if (!NOT_TEXT.has(tag) && et && text && isPlain(n, p5)) e.k += 't';
      else if (tag === 'button' && et && text && kids.every(c => c.nodeName === '#text')) e.k += 'p';
      if (tag === 'img') e.k += 'a';
      if (tag === 'a') e.k += 'h';
      if (tag === 'textarea' || (tag === 'input' && FIELDS.has((p5.attr(n, 'type') || 'text').toLowerCase()))) e.k += 'l';
    }
    const nowDead = dead || DEAD.has(tag), nowInside = e.k.includes('t') ? id : inside;
    for (const c of kids) if (c.tagName) walk(c, id, nowDead, nowInside);
  };
  for (const c of doc.childNodes) if (c.tagName) walk(c, -1, false, -1);
  return els;
}
export const idOf = (id, els) => { const m = /^e(\d{1,7})$/.exec(id); return m ? els[+m[1]] : undefined; };
// The cleaned text a block has in the original page, for telling an edit from no edit
export const innerOf = (html, e) => html.slice(e.st[1], e.et[0]);

const escAttr = t => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Writes the ops into the original text. ops are already checked and cleaned (ops.js). With annotate, each editable element also gets data-e and data-k, for the preview only.
// Returns { html, same }: same is false if a byte outside a patch changed, which can only be a bug, so the caller refuses to save it.
export function materialize(base, els, ops, { annotate = false } = {}) {
  const patches = []; let seq = 0;
  if (annotate) els.forEach((e, i) => { if (e.k) patches.push({ a: e.st[0] + 1 + e.tag.length, b: e.st[0] + 1 + e.tag.length, s: ` data-e="e${i}" data-k="${e.k}"`, ann: true, seq: seq++ }); });
  for (const op of ops) {
    const e = els[+op.id.slice(1)];
    if (op.t === 'text') patches.push({ a: e.st[1], b: e.et[0], s: op.html, seq: seq++ });
    else {
      const at = e.attrs[op.name], text = `${op.name}="${escAttr(op.value)}"`;
      if (at) patches.push({ a: at[0], b: at[1], s: text, seq: seq++ });
      else {
        // Before the > of the start tag, and before the / of <br/>
        const last = Object.values(e.attrs).reduce((m, x) => Math.max(m, x[1]), 0), end = e.st[1] - 1, slash = base[end - 1] === '/' && last <= end - 1;
        const at2 = slash ? end - 1 : end;
        patches.push({ a: at2, b: at2, s: ` ${text}`, seq: seq++ });
      }
    }
  }
  patches.sort((x, y) => x.a - y.a || x.seq - y.seq);
  const out = [], gaps = [], kept = []; let pos = 0, at = 0;
  for (const p of patches) {
    if (p.a < pos) { if (p.ann) continue; throw new EditError('Two edits are in the same place.', 409); }
    if (p.a > pos) { out.push(base.slice(pos, p.a)); gaps.push([at, at + p.a - pos]); kept.push(base.slice(pos, p.a)); at += p.a - pos; }
    out.push(p.s); at += p.s.length; pos = p.b;
  }
  out.push(base.slice(pos)); gaps.push([at, at + base.length - pos]); kept.push(base.slice(pos));
  const html = out.join(''), untouched = sha(kept.join(''));
  return { html, untouched, same: untouched === sha(gaps.map(([a, b]) => html.slice(a, b)).join('')) };
}
