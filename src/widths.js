// Some sites do not only restyle on small screens, they swap elements and classes with JavaScript.
// This reads the page again at every width and stores the differences as media queries.
import { collectPage } from './collect.js';

// ---------- in the page ----------
// Remembers every element, so one that is rebuilt later with the same content can keep its id.
export const remember = page => page.evaluate(() => {
  window.__recodeEls = new Map([...document.querySelectorAll('[data-rc-id]')].map(e => [Number(e.getAttribute('data-rc-id')), e]));
});

export const relabel = page => page.evaluate(() => {
  const all = window.__recodeEls, sign = e => e.outerHTML.replace(/ (style|data-rc-id)="[^"]*"/g, '');
  const id = e => Number(e?.getAttribute('data-rc-id')) || 0;
  const gone = new Map(); // parent id -> removed elements
  for (const e of all.values()) {
    if (e.isConnected) continue;
    const parent = e.__rcParent; if (!parent) continue;
    if (!gone.has(parent)) gone.set(parent, []);
    gone.get(parent).push(e);
  }
  for (const e of document.querySelectorAll('body :not([data-rc-id])')) {
    if (e.hasAttribute('data-rc-id')) continue; // labelled a moment ago, together with its parent
    const list = gone.get(id(e.parentElement)); if (!list) continue;
    const mark = sign(e), i = list.findIndex(o => o.localName === e.localName && sign(o) === mark); if (i < 0) continue;
    const old = [list[i], ...list[i].querySelectorAll('*')], now = [e, ...e.querySelectorAll('*')];
    list.splice(i, 1);
    old.forEach((o, k) => { const v = id(o); if (v && now[k]) { now[k].setAttribute('data-rc-id', v); all.set(v, now[k]); } });
  }
  for (const e of all.values()) if (e.isConnected) e.__rcParent = id(e.parentElement);
});

// Elements that came and went at the same width (tickers, toasts). They say nothing about screen size.
export const volatile = page => page.evaluate(() => {
  const added = [];
  for (const e of document.querySelectorAll('body *:not([data-rc-id])')) { const v = window.__recodeNext++; e.setAttribute('data-rc-id', v); added.push(v); }
  return { added, here: [...document.querySelectorAll('[data-rc-id]')].map(e => Number(e.getAttribute('data-rc-id'))) };
});

const shape = page => page.evaluate(() => [...document.querySelectorAll('body *')].map(e => e.localName + '.' + (e.getAttribute('class') || '')).join(' '));

// ---------- which widths belong together ----------
const DEFAULT = [640, 1024, 1680];
// The site's own breakpoint between two measured widths: the highest one below which the page is still built like the small one.
async function breakpoint(page, nodes, low, high, fallback) {
  const count = new Map();
  for (const n of Object.values(nodes)) for (const props of Object.values(n.entries)) for (const l of Object.values(props)) for (const x of l)
    for (const m of x.cond.matchAll(/(min|max)-width:\s*([\d.]+)px/g)) {
      const v = m[1] === 'min' ? Math.round(+m[2]) : Math.ceil(+m[2] + 0.01);
      if (v > low && v <= high) count.set(v, (count.get(v) || 0) + 1);
    }
  const tries = [...count].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([v]) => v).sort((a, b) => a - b);
  if (!tries.length) return fallback;
  const small = await shape(page); let best = null;
  for (const v of tries) {
    await page.setViewportSize({ width: v - 1, height: 900 }); await page.waitForTimeout(350);
    if (await shape(page) !== small) break;
    best = v;
  }
  return best ?? tries[0];
}

export async function readWidth(page, data, w) {
  await relabel(page);
  const set = await page.evaluate(collectPage);
  await page.evaluate(() => { for (const e of document.querySelectorAll('[data-rc-id]')) { const v = Number(e.getAttribute('data-rc-id')); window.__recodeEls.set(v, e); e.__rcParent = Number(e.parentElement?.getAttribute('data-rc-id')) || 0; } });
  const conds = new Set();
  for (const s of [data.nodes, set.nodes]) for (const n of Object.values(s)) for (const props of Object.values(n.entries)) for (const l of Object.values(props)) for (const x of l) if (x.cond) conds.add(x.cond);
  const active = await page.evaluate(list => list.map(c => (c.includes('@container') ? null : c.split(' && ').every(m => matchMedia(m.replace(/^@media\s*/, '')).matches))), [...conds]);
  (data.widths ||= {})[w] = { nodes: set.nodes, on: new Map([...conds].map((c, i) => [c, active[i]])) };
  Object.assign(data.keyframes, { ...set.keyframes, ...data.keyframes });
}

export async function findRanges(page, data, setWidth, read = true) {
  if (!read) { data.cuts = DEFAULT; return; } // only the desktop was read
  const cuts = [];
  for (const [i, [low, high]] of [[390, 768], [768, 1440], [1440, 1920]].entries()) { await setWidth(page, low); cuts.push(await breakpoint(page, data.nodes, low, high, DEFAULT[i])); }
  data.cuts = cuts;
  data.ownCuts = {};
  for (const [i, [low, high]] of [[390, 768], [768, 1440], [1440, 1920]].entries()) await ownCuts(page, data, i, low, high);
}

// ---------- parts that a script moves at its own width ----------
// A "priority+" menu shows as many items as fit and puts the rest under "More". Its script decides by the room
// there is, not by a media query, so each item changes at a width of its own. Those widths are found here by
// trying the widths in between, and each such item then switches at its own width instead of the page's.
const MAX_PARTS = 120, STEPS = 12, CLOSE = 4, MAX_TRIES = 30;
const nodesAt = (data, w) => (w === 1440 ? data.nodes : data.widths?.[w]?.nodes);
const textOf = (nodes, id) => { const n = nodes[id]; return n ? n.children.map(c => (typeof c === 'string' ? c : textOf(nodes, c))).join('') : ''; };
const squeeze = t => t.replace(/\s+/g, '').slice(0, 300);

// What changed between two measured widths: an element that is only at one of them, or that moved to another parent.
// An element is known by its id, or else by its tag and text under the same parent, as a script may build it anew.
function movedParts(a, b) {
  const parts = [];
  const unique = (nodes, parent, n, text) => (nodes[parent]?.children || []).filter(c => typeof c === 'number' && nodes[c]?.tag === n.tag && squeeze(textOf(nodes, c)) === text).length === 1;
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)].map(Number))) {
    if (parts.length >= MAX_PARTS) break;
    const x = a[id], y = b[id], n = x || y; if (n.svg && n.tag !== 'svg') continue;
    if (x && y) { if (x.parent !== y.parent && a[y.parent] && b[x.parent]) parts.push({ id, tag: n.tag, from: x.parent, to: y.parent, text: '' }); continue; }
    const nodes = x ? a : b, other = x ? b : a, text = squeeze(textOf(nodes, id));
    if (!text || !other[n.parent] || !unique(nodes, n.parent, n, text)) continue;
    parts.push(x ? { id, tag: n.tag, from: n.parent, to: 0, text } : { id, tag: n.tag, from: 0, to: n.parent, text });
  }
  return parts;
}

// In the page: for every part, is it where the wider screen has it?
const wide = (page, parts) => page.evaluate(parts => {
  const text = e => { let s = ''; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (!w.currentNode.parentElement.closest('script,style,noscript,template')) s += w.currentNode.data; return s.replace(/\s+/g, '').slice(0, 300); };
  const under = (parent, p) => {
    const box = document.querySelector(`[data-rc-id="${parent}"]`); if (!box) return null;
    if (document.querySelector(`[data-rc-id="${p.id}"]`)?.parentElement === box) return true;
    return !!p.text && [...box.children].some(k => k.localName === p.tag && text(k) === p.text);
  };
  return parts.map(p => (p.to ? under(p.to, p) === true : under(p.from, p) === false));
}, parts);

async function ownCuts(page, data, i, low, high) {
  const a = nodesAt(data, low), b = nodesAt(data, high), cut = data.cuts[i]; if (!a || !b) return;
  const parts = movedParts(a, b); if (!parts.length) return;
  const seen = new Map(), at = async w => {
    if (!seen.has(w)) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(350); seen.set(w, await wide(page, parts)); }
    return seen.get(w);
  };
  // Most parts follow the page's own breakpoint. Then the two widths around it are enough.
  const start = await at(low), before = await at(cut - 1), after = await at(cut);
  if (parts.every((p, k) => !before[k] && after[k])) return;
  for (let s = 1; s <= STEPS; s++) await at(Math.round(low + (high - low) * s / STEPS));
  let tries = 0;
  for (const [k, p] of parts.entries()) {
    if (start[k]) continue; // the script does not put it back the same way, so its own width cannot be told
    const ws = [...seen.keys()].sort((x, y) => x - y), on = ws.map(w => seen.get(w)[k]);
    const s = on.findLastIndex(v => !v) + 1;
    if (s === 0 || s >= ws.length) continue; // never seen where the wide screen has it
    let lo = ws[s - 1], hi = ws[s];
    if (cut > lo && cut <= hi) continue;
    while (hi - lo > CLOSE && tries++ < MAX_TRIES) { const m = Math.round((lo + hi) / 2); if ((await at(m))[k]) hi = m; else lo = m; }
    (data.ownCuts[p.id] ||= [...data.cuts])[i] = hi;
  }
}

// '@media' text that covers the measured widths number a to b (0 = 390 ... 3 = 1920)
export function rangeOf(cuts, a, b = a) {
  const parts = [a > 0 && `(min-width: ${cuts[a - 1]}px)`, b < 3 && `(max-width: ${+(cuts[b] - 0.02).toFixed(2)}px)`].filter(Boolean);
  return parts.length ? '@media ' + parts.join(' and ') : '';
}

// ---------- merge ----------
const INHERITS = /^(color|font|line-height|letter-spacing|word-|text-(align|transform|indent|shadow|wrap)|white-space|visibility|list-style|cursor|fill|stroke)/;
const MAX_COPY = 200, MAX_COPIES = 1500; // elements in one moved part, and in all of them
export function mergeWidths(data, ignore) {
  const { nodes, cuts } = data, ORDER = [390, 768, 1440, 1920], first = new Set(data.baseIds);
  const cutsOf = id => data.ownCuts?.[id] || cuts;
  const winner = (l, on) => { let hit; for (const x of l || []) { if (x.state) continue; if (x.cond && on.get(x.cond) == null) return null; if (!x.cond || on.get(x.cond)) hit = x.value; } return hit; };
  let restyled = 0;
  // Gives an element the look the site gives it at one width, where that differs from the look it has now.
  const restyle = (mine, n, on, range) => {
    for (const pe of new Set([...Object.keys(mine.entries), ...Object.keys(n.entries)])) {
      const a = mine.entries[pe] || {}, b = n.entries[pe] || {};
      for (const p of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const x = winner(a[p], on), y = winner(b[p], on);
        if (x === null || y === null || x === y) continue;
        ((mine.entries[pe] ||= {})[p] ||= []).push({ cond: range, state: '', anc: 0, value: y ?? (INHERITS.test(p) ? 'inherit' : 'initial') });
        restyled++;
      }
    }
  };
  // Puts an element into its parent after the sibling it follows at this width.
  const place = (parent, id, siblings, same = c => c) => {
    const before = siblings.slice(0, siblings.indexOf(id)).reverse().map(same).find(c => typeof c === 'number' && parent.children.includes(c));
    parent.children.splice(before ? parent.children.indexOf(before) + 1 : 0, 0, same(id));
  };

  // Elements a script moved to another parent at this width (a menu item that goes under "More"), with all they hold.
  const baseParent = new Map(Object.values(nodes).map(n => [n.id, n.parent])), moved = {}, inMoved = {};
  let copied = 0;
  for (const w of ORDER) {
    const set = data.widths?.[w]; moved[w] = new Map(); inMoved[w] = new Set(); if (!set) continue;
    for (const n of Object.values(set.nodes)) {
      if (!first.has(n.id) || ignore.has(n.id) || n.svg && n.tag !== 'svg' || !n.parent || n.parent === baseParent.get(n.id) || inMoved[w].has(n.id)) continue;
      const held = [];
      (function hold(id) { held.push(id); for (const c of set.nodes[id]?.children || []) if (typeof c === 'number') hold(c); })(n.id);
      if (held.length > MAX_COPY || (copied += held.length) > MAX_COPIES) continue; // a large part moved is left where it was
      moved[w].set(n.id, n.parent);
      for (const id of held) inMoved[w].add(id);
    }
  }

  for (const w of ORDER) {
    const set = data.widths?.[w]; if (!set) continue;
    const range = rangeOf(cuts, ORDER.indexOf(w));
    for (const n of Object.values(set.nodes)) {
      const mine = nodes[n.id];
      if (mine) {
        // A part that is new at a smaller screen and stays at a larger one takes the look it has there too.
        if (n.svg && n.tag !== 'svg' || !first.has(n.id) && !mine.onlyAt || inMoved[w].has(n.id)) continue;
        restyle(mine, n, set.on, range);
        continue;
      }
      if (ignore.has(n.id) || !nodes[n.parent]) continue;
      // New at this width. Parents come first in the list, so the whole branch follows.
      const parent = nodes[n.parent], siblings = set.nodes[n.parent]?.children || [];
      nodes[n.id] = { ...n, children: n.children.filter(c => typeof c === 'string'), onlyAt: true };
      if (parent.onlyAt) parent.children = siblings.filter(c => typeof c === 'string' || parent.children.includes(c) || c === n.id);
      else place(parent, n.id, siblings);
    }
  }

  // A moved element is kept in both places: a copy goes where the site puts it at those widths, and each one is
  // shown only on its own screens.
  let next = 1;
  for (const s of [nodes, ...Object.values(data.widths || {}).map(x => x.nodes)]) for (const k in s) next = Math.max(next, Number(k) + 1);
  const copies = new Map(), shownAt = new Map(); // `${id}@${parent}` -> id of the copy; copy -> widths it is shown at
  for (const w of ORDER) for (const [id, to] of moved[w]) {
    const key = `${id}@${to}`;
    if (copies.has(key)) { shownAt.get(copies.get(key)).push(w); continue; }
    const set = data.widths[w], parent = nodes[to]; if (!parent) continue;
    const ids = new Map(), copy = (k, up) => {
      const n = set.nodes[k], c = { ...n, id: next++, parent: up, attrs: { ...n.attrs }, entries: structuredClone(n.entries), copyOf: k, children: [] };
      if (!n.svg) { delete c.attrs.id; c.idUsed = false; }
      ids.set(k, c.id); nodes[c.id] = c;
      c.children = n.children.flatMap(x => (typeof x === 'string' ? [x] : set.nodes[x] && !ignore.has(x) ? [copy(x, c.id)] : []));
      return c.id;
    };
    copy(id, to);
    copies.set(key, ids.get(id)); shownAt.set(ids.get(id), [w]);
    place(parent, id, set.nodes[to]?.children || [], c => copies.get(`${c}@${to}`) ?? c);
    // The copy stands for the moved element at these widths: the pictures of the original say so too.
    const at = data.computed?.[w];
    if (at) for (const [k, c] of ids) if (at[k]) { at[c] = at[k]; delete at[k]; }
    nodes[ids.get(id)].ids = ids;
  }
  // The same move at more widths: the copy takes the look of each.
  for (const [c, widths] of shownAt) {
    const copy = nodes[c], ids = copy.ids; delete copy.ids;
    for (const w of widths.slice(1)) {
      const set = data.widths[w], at = data.computed?.[w];
      for (const [k, v] of ids) {
        if (set.nodes[k]) restyle(nodes[v], set.nodes[k], set.on, rangeOf(cutsOf(copy.copyOf), ORDER.indexOf(w)));
        if (at?.[k]) { at[v] = at[k]; delete at[k]; }
      }
    }
  }

  // Show every element only on the screens where the site has it.
  const has = {}; for (const w of ORDER) has[w] = data.widths?.[w] ? new Set(Object.keys(data.widths[w].nodes).map(Number)) : first;
  let swapped = 0;
  const hide = (n, away, own) => {
    swapped++;
    for (let i = 0; i < 4; i++) if (away[i]) {
      let j = i; while (j < 3 && (away[j + 1] || !has[ORDER[j + 1]].has(n.parent))) j++;
      ((n.entries[''] ||= {}).display ||= []).push({ cond: rangeOf(own, i, j), state: '', anc: 0, value: 'none !important' });
      i = j;
    }
  };
  for (const n of Object.values(nodes)) {
    if (n.copyOf) { if (shownAt.has(n.id)) hide(n, ORDER.map(w => !shownAt.get(n.id).includes(w)), cutsOf(n.copyOf)); continue; }
    // A part a script swapped away at the desktop too (a carousel's text) is still hidden where a new part of its kind
    // takes its place under the same parent, so the two do not show one under the other.
    const swappedOut = w => first.has(n.id) && (data.widths?.[w]?.nodes[n.parent]?.children || []).some(c => nodes[c]?.onlyAt && nodes[c].tag === n.tag);
    if (!n.parent || n.svg && n.tag !== 'svg' || (ignore.has(n.id) && !ORDER.some(swappedOut)) || (!first.has(n.id) && !n.onlyAt)) continue;
    const away = ORDER.map(w => has[w].has(n.parent) && (!has[w].has(n.id) || copies.has(`${n.id}@${moved[w].get(n.id)}`)) && (!ignore.has(n.id) || swappedOut(w)));
    if (away.includes(true)) hide(n, away, cutsOf(n.id));
  }
  delete data.widths;
  return { swapped, restyled, moved: copies.size };
}
