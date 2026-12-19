// What an edit is, and what is allowed. Every op that comes from a browser goes through normalise() before it is stored or used.
//   { t: 'text', id: 'e17', html: 'Hello <b>there</b>' }   the text of a block (a button takes plain text)
//   { t: 'attr', id: 'e9', name: 'alt', value: 'A red car' }  alt, href, placeholder or title
// The newest op for the same place wins, and an op that gives back what the page already had is dropped, so the log only holds real changes.
import { safeHref, MAX_HTML } from './clean.js';
import { ATTRS, EditError, cleanHtml, cleanPlain, idOf, innerOf } from './index.js';

export const LIMITS = { opsBytes: 512 * 1024, html: MAX_HTML, value: 2000, ops: 3000, grow: 300 * 1024, size: 5 * 1024 * 1024 };
export const STEP_OF = { text: 1, attr: 1 };
const NOTHING = 'That part of the page is not there any more. Reload the editor.';

const text = v => (typeof v === 'string' ? v : null);
// One op, checked and cleaned. Null when it changes nothing.
function one(op, base, els) {
  if (!op || typeof op !== 'object' || !Object.hasOwn(STEP_OF, op.t)) throw new EditError('That kind of edit is not supported.');
  const e = idOf(text(op.id) || '', els);
  if (!e?.live) throw new EditError(NOTHING);
  if (op.t === 'text') {
    const html = text(op.html);
    if (html === null || !/[tp]/.test(e.k)) throw new EditError('This part of the page cannot be edited as text.');
    if (html.length > LIMITS.html) throw new EditError('That text is too long.', 413);
    const plain = !e.k.includes('t'), now = plain ? cleanPlain(html) : cleanHtml(html), was = plain ? cleanPlain(innerOf(base, e)) : cleanHtml(innerOf(base, e));
    return now === was ? null : { t: 'text', id: op.id, html: now };
  }
  const name = text(op.name), raw = text(op.value);
  if (!name || !Object.hasOwn(ATTRS, name) || raw === null) throw new EditError('That setting cannot be changed.');
  if (ATTRS[name] && !e.k.includes(ATTRS[name])) throw new EditError('That setting cannot be changed here.');
  if (raw.length > LIMITS.value) throw new EditError('That is too long.', 413);
  let value = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (name === 'href') { value = safeHref(raw); if (!value) throw new EditError('That link address cannot be used. Use a web address, an email or a phone number.'); }
  const had = e.attrs[name];
  if (had ? had[2] === value : !value && name !== 'alt') return null;
  return { t: 'attr', id: op.id, name, value };
}

// The checked list: newest op wins for each place, in the order the places were last changed.
export function normalise(list, base, els, { steps = [1] } = {}) {
  if (!Array.isArray(list)) throw new EditError('Your edits could not be read.');
  const kept = new Map();
  for (const op of list) {
    const key = op?.t === 'attr' ? `a|${op.id}|${op.name}` : `t|${op?.id}`;
    if (op && Object.hasOwn(STEP_OF, op.t) && !steps.includes(STEP_OF[op.t])) throw new EditError('That kind of edit is not turned on yet.', 403);
    const next = one(op, base, els);
    kept.delete(key);
    if (next) kept.set(key, next); else kept.set(key, null);
  }
  const ops = [...kept.values()].filter(Boolean);
  if (ops.length > LIMITS.ops) throw new EditError('There are too many edits in one design. Save and start from the result.', 413);
  return ops;
}

// A page may not gain scripts, event handlers or javascript: addresses through an edit.
const risk = html => [(html.match(/<script\b/gi) || []).length, (html.match(/\son[a-z]+\s*=/gi) || []).length, (html.match(/javascript:/gi) || []).length];
export function noMoreRisk(before, after) { const a = risk(before), b = risk(after); return b.every((n, i) => n <= a[i]); }
