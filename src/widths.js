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
}

// '@media' text that covers the measured widths number a to b (0 = 390 ... 3 = 1920)
export function rangeOf(cuts, a, b = a) {
  const parts = [a > 0 && `(min-width: ${cuts[a - 1]}px)`, b < 3 && `(max-width: ${+(cuts[b] - 0.02).toFixed(2)}px)`].filter(Boolean);
  return parts.length ? '@media ' + parts.join(' and ') : '';
}

// ---------- merge ----------
const INHERITS = /^(color|font|line-height|letter-spacing|word-|text-(align|transform|indent|shadow|wrap)|white-space|visibility|list-style|cursor|fill|stroke)/;
export function mergeWidths(data, ignore) {
  const { nodes, cuts } = data, ORDER = [390, 768, 1440, 1920], first = new Set(data.baseIds);
  const winner = (l, on) => { let hit; for (const x of l || []) { if (x.state) continue; if (x.cond && on.get(x.cond) == null) return null; if (!x.cond || on.get(x.cond)) hit = x.value; } return hit; };
  let restyled = 0;

  for (const w of ORDER) {
    const set = data.widths?.[w]; if (!set) continue;
    const range = rangeOf(cuts, ORDER.indexOf(w));
    for (const n of Object.values(set.nodes)) {
      const mine = nodes[n.id];
      if (mine) {
        if (n.svg && n.tag !== 'svg' || !first.has(n.id)) continue;
        for (const pe of new Set([...Object.keys(mine.entries), ...Object.keys(n.entries)])) {
          const a = mine.entries[pe] || {}, b = n.entries[pe] || {};
          for (const p of new Set([...Object.keys(a), ...Object.keys(b)])) {
            const x = winner(a[p], set.on), y = winner(b[p], set.on);
            if (x === null || y === null || x === y) continue;
            ((mine.entries[pe] ||= {})[p] ||= []).push({ cond: range, state: '', anc: 0, value: y ?? (INHERITS.test(p) ? 'inherit' : 'initial') });
            restyled++;
          }
        }
        continue;
      }
      if (ignore.has(n.id) || !nodes[n.parent]) continue;
      // New at this width. Parents come first in the list, so the whole branch follows.
      const parent = nodes[n.parent], siblings = set.nodes[n.parent]?.children || [];
      nodes[n.id] = { ...n, children: n.children.filter(c => typeof c === 'string'), onlyAt: true };
      const before = siblings.slice(0, siblings.indexOf(n.id)).reverse().find(c => typeof c === 'number' && parent.children.includes(c));
      if (parent.onlyAt) parent.children = siblings.filter(c => typeof c === 'string' || parent.children.includes(c) || c === n.id);
      else parent.children.splice(before ? parent.children.indexOf(before) + 1 : 0, 0, n.id);
    }
  }

  // Show every element only on the screens where the site has it.
  const has = {}; for (const w of ORDER) has[w] = data.widths?.[w] ? new Set(Object.keys(data.widths[w].nodes).map(Number)) : first;
  let swapped = 0;
  for (const n of Object.values(nodes)) {
    if (!n.parent || n.svg && n.tag !== 'svg' || ignore.has(n.id) || (!first.has(n.id) && !n.onlyAt)) continue;
    const away = ORDER.map(w => has[w].has(n.parent) && !has[w].has(n.id));
    if (!away.includes(true)) continue;
    swapped++;
    for (let i = 0; i < 4; i++) if (away[i]) {
      let j = i; while (j < 3 && (away[j + 1] || !has[ORDER[j + 1]].has(n.parent))) j++;
      ((n.entries[''] ||= {}).display ||= []).push({ cond: rangeOf(cuts, i, j), state: '', anc: 0, value: 'none !important' });
      i = j;
    }
  }
  delete data.widths;
  return { swapped, restyled };
}
