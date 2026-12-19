// Two checks made on the rebuilt page in a real browser:
//  tidyStyles  removes declarations that have no effect
//  repair      finds elements that differ from the original and corrects their CSS
import { WIDTHS } from './capture.js';
import { rangeOf } from './widths.js';
import { collectComputed } from './collect.js';

const INHERITED = /^(color|font|line-height|letter-spacing|text-align|text-transform|white-space|visibility|list-style|cursor|word|text-indent|-webkit-font)/;

function testNoops({ only, locked }) {
  const off = document.createElement('style');
  off.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}';
  document.head.append(off);
  const SIZE = /^(width|height|min-|max-|margin|inset|top$|left$|right$|bottom$|flex|grid|gap|row-gap|column|aspect|transform|translate|scale|rotate|background|line-height|order|float)/;
  const NEUTRAL = /^(auto|initial|none|normal|0px|0|0%|static|visible|row|nowrap)$/;
  const skip = new Set(locked), allowed = only && new Set(only), tests = [];
  const list = document.querySelector('link[rel=stylesheet]').sheet.cssRules;
  for (const r of list) {
    const m = r.selectorText?.match(/^\.([\w-]+)(::before|::after)?$/); if (!m) continue;
    const els = [...document.getElementsByClassName(m[1])].slice(0, 60); if (!els.length) continue;
    const styles = els.map(e => getComputedStyle(e, m[2] || null));
    for (const p of [...r.style]) {
      const id = `${m[1]}|${m[2] || ''}|${p}`, v = r.style.getPropertyValue(p);
      if (skip.has(id) || (allowed && !allowed.has(id)) || /^(transition|animation|content|will-change|-webkit|container|appearance)/.test(p)) continue;
      // margin: auto shows no effect while the box fills the screen, but it centres the box on wider ones
      if (!v || (SIZE.test(p) && !NEUTRAL.test(v)) || (/^margin/.test(p) && v === 'auto')) continue;
      tests.push({ r, p, v, id, styles, pr: r.style.getPropertyPriority(p) });
    }
  }
  // Take everything out at once, then put back what is missed, until the page computes exactly as before.
  // That needs a few style passes for the whole page instead of one for every declaration.
  const read = t => t.styles.map(s => s.getPropertyValue(t.p)).join('|');
  for (const t of tests) t.before = read(t);
  for (const t of tests) t.r.style.removeProperty(t.p);
  let out = tests;
  for (let round = 0; round < 25; round++) {
    const missed = new Set(out.filter(t => read(t) !== t.before)); if (!missed.size) break;
    for (const t of missed) t.r.style.setProperty(t.p, t.v, t.pr);
    out = out.filter(t => !missed.has(t));
  }
  off.remove();
  return out.map(t => t.id);
}

export async function tidyStyles(site, model) {
  const { nodes } = model, byName = new Map(model.classes.map(c => [c.name, c.ids]));
  const parse = id => { const [name, pe, prop] = id.split('|'); return { ids: byName.get(name) || [], pe, prop }; };
  // Never drop a value that has its own media query or hover version, or whose inherited value can change.
  const locked = [];
  const varies = l => l?.some(x => x.cond || x.state);
  for (const [name, ids] of byName) for (const pe of ['', '::before', '::after']) {
    const props = new Set(ids.flatMap(i => Object.keys(nodes[i].entries[pe] || {})));
    for (const p of props) if (ids.some(i => {
      if (varies(nodes[i].entries[pe]?.[p])) return true;
      if (INHERITED.test(p)) for (let e = nodes[nodes[i].parent]; e; e = nodes[e.parent]) { const l = e.entries['']?.[p]; if (varies(l)) return true; if (l?.length) break; }
      return false;
    })) locked.push(`${name}|${pe}|${p}`);
  }
  const lists = [];
  for (const w of WIDTHS) { await site.load(w); lists.push(new Set(await site.page.evaluate(testNoops, { only: null, locked }))); }
  const found = [...lists[0]].filter(id => lists.every(l => l.has(id)));
  for (const { ids, pe, prop } of found.map(parse)) for (const i of ids) {
    const props = nodes[i].entries[pe];
    if (props?.[prop]?.length === 1) { delete props[prop]; if (!Object.keys(props).length) delete nodes[i].entries[pe]; }
  }
  return found.length;
}

// Returns the number of corrections written into the model.
export async function repair(site, model, only = WIDTHS) {
  const read = WIDTHS.filter(w => model.computed[w]); // a build can leave out the other screen sizes
  const RANGE = Object.fromEntries([390, 768, 1440, 1920].map((w, i) => [w, rangeOf(model.cuts, i)]));
  const { nodes } = model, wrong = new Map();
  const norm = v => v.replace(/["']/g, '').replace(/(rgba\([^)]*, )([\d.]+)\)/g, (m, a, b) => `${a}${(+b).toFixed(2).replace(/[1-9]$/, d => (d > 5 ? 5 : 0))})`).replace(/\s+/g, ' ');
  const states = [], { page, load } = site;
  for (const w of read) {
    await load(w);
    await page.evaluate(() => [...document.querySelectorAll('[data-rc]')].forEach(e => e.setAttribute('data-rc-id', e.getAttribute('data-rc'))));
    states.push(await page.evaluate(collectComputed));
  }
  const names = (model.behaviours || []).filter(b => b.mouse).flatMap(b => b.vars.map(v => v.name.replace(/[^\w-]/g, '')));
  const mouseVar = names.length ? new RegExp(`var\\((${names.join('|')})\\b`) : null;
  for (const [i, w] of read.entries()) {
    const now = states[i];
    for (const [id, got] of Object.entries(now)) {
      const want = model.computed[w][id], n = nodes[id];
      if (!want || !n || (n.svg && n.tag !== 'svg') || want.s.display === 'none' && got.s.display === 'none') continue;
      const note = (p, v) => { if (process.env.RECODE_DEBUG && w === 1440) console.log('   diff', n.outTag + '.' + (n.cls || []).join('.'), p, 'want', String(v).slice(0, 90), 'got', String(got.s[p]).slice(0, 90)); const k = id + '|' + p; if (!wrong.has(k)) wrong.set(k, {}); wrong.get(k)[w] = v; };
      for (const p in want.s) {
        if (/^overflow/.test(p) && /^(img|svg)$/.test(n.outTag)) continue;
        if (norm(want.s[p]) === norm(got.s[p]) || /url\(/.test(want.s[p])) continue;
        // A value that reads a variable the mouse moves (a glow) was only caught at one moment.
        if (mouseVar && (n.entries['']?.[p] || []).some(x => mouseVar.test(x.value))) continue;
        if (/^(border-.*-color)$/.test(p) && want.s[p.replace('color', 'width')] === '0px') continue;
        if (!only.includes(w)) continue;
        if (Math.abs(parseFloat(want.s[p]) - parseFloat(got.s[p])) < 0.1) continue;
        const up = nodes[n.parent];
        if (INHERITED.test(p) && up && model.computed[w][up.id] && now[up.id] && norm(model.computed[w][up.id].s[p]) !== norm(now[up.id].s[p])) continue;
        note(p, want.s[p]);
      }
      if (only.includes(w) && /^(img|svg|input|select|textarea|button)$/.test(n.outTag)) [['width', 2], ['height', 3]].forEach(([p, i]) => { if (Math.abs(want.b[i] - got.b[i]) > 0.6) note(p, want.b[i] + 'px'); });
    }
  }
  if (process.env.RECODE_DEBUG) for (const w of read) {
    await load(w);
    await page.evaluate(() => [...document.querySelectorAll('[data-rc]')].forEach(e => e.setAttribute('data-rc-id', e.getAttribute('data-rc'))));
    const now = await page.evaluate(collectComputed);
    const off = Object.keys(now).filter(i => model.computed[w][i] && [2, 3].some(j => Math.abs(model.computed[w][i].b[j] - now[i].b[j]) > 0.3));
    const inner = off.filter(i => !off.some(j => nodes[j]?.parent === +i)).sort((a, b) => now[a].b[1] - now[b].b[1]).slice(0, 12);
    for (const i of inner) console.log('   box', w, nodes[i].outTag + '.' + (nodes[i].cls || []).join('.'), 'in', nodes[nodes[i].parent]?.cls?.join('.'), model.computed[w][i].b.join(), '->', now[i].b.join());
  }
  for (const [k, vals] of wrong) {
    const [id, p] = k.split('|'), props = nodes[id].entries[''] ||= {}, list = props[p] ||= [];
    const all = WIDTHS.every(w => vals[w] !== undefined && vals[w] === vals[WIDTHS[0]]);
    if (all) props[p] = [{ cond: '', state: '', anc: 0, value: vals[WIDTHS[0]] }, ...list.filter(x => x.state)];
    else for (const w of WIDTHS) if (vals[w] !== undefined) {
      const i = list.findIndex(x => x.cond === RANGE[w]); if (i >= 0) list.splice(i, 1);
      list.push({ cond: RANGE[w], state: '', anc: 0, value: vals[w] });
    }
  }
  if (process.env.RECODE_DEBUG) for (const [k, v] of [...wrong].slice(0, 60)) { const [id, p] = k.split('|'); console.log('   ', nodes[id].outTag + '.' + (nodes[id].cls || []).join('.'), p, JSON.stringify(v)); }
  return wrong.size;
}
