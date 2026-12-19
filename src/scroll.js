// Watches what sticky and fixed elements do while the page scrolls (hide, shrink, fill up)
// and stores the result as two extra states: .is-scrolled and .is-hidden.
import { PNG } from 'pngjs';
import { collectPage } from './collect.js';

const look = page => page.evaluate(() => ({
  y: scrollY, max: document.documentElement.scrollHeight - innerHeight,
  // Sticky and fixed parts, and menu bars at the top that a script makes fixed only after some scrolling.
  // The bars are noted at the top and followed from then on, also while they stay in the page flow.
  roots: [...document.querySelectorAll('body *')].filter(e => {
    if (/sticky|fixed/.test(getComputedStyle(e).position) || e.hasAttribute('data-rc-bar')) return true;
    if (scrollY > 0) return false;
    const r = e.getBoundingClientRect();
    const bar = r.top < 150 && r.bottom > 0 && r.width >= innerWidth * 0.8 && e.offsetHeight < 200 && !!e.querySelector('a[href]');
    if (bar) e.setAttribute('data-rc-bar', '');
    return bar;
  }).map(e => {
    const c = getComputedStyle(e), r = e.getBoundingClientRect(), m = c.transform.match(/^matrix\(([-\d.e]+)/);
    return {
      id: Number(e.getAttribute('data-rc-id')) || 0, self: `${e.className}|${e.getAttribute('style') || ''}`,
      // Real size and colour, so classes that only pause animations do not count as a change.
      form: [e.offsetHeight, c.backgroundColor, c.boxShadow, c.borderBottomColor, ...[...e.querySelectorAll('*')].slice(0, 80).map(k => k.offsetHeight || 0)].join('|'),
      height: c.position === 'sticky' ? e.offsetHeight : 0,
      tree: [...e.querySelectorAll('*')].map(k => k.localName + '.' + (k.getAttribute('class') || '')).join(' '),
      gone: r.bottom <= 0 || r.top >= innerHeight || c.visibility === 'hidden' || c.opacity === '0' || c.display === 'none',
      scale: m ? Number(m[1]) : 1,
    };
  }),
}));

export async function captureScroll(page, data, log, wanted = () => true) {
  const wheel = async (dy, wait = 130) => { if (!wanted()) throw Object.assign(new Error(), { skipped: true }); await page.mouse.wheel(0, dy); await page.waitForTimeout(wait); };
  await page.mouse.move(3, 450);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(700);
  const start = await look(page);
  if (start.max < 1300) return;
  log('Recording what the header does while scrolling');

  // Small steps down, to find where each change begins.
  const first = { self: {}, form: {} }, at0 = new Map(start.roots.map(r => [r.id, r]));
  for (let i = 0; i < 26; i++) {
    await wheel(40);
    const s = await look(page);
    for (const r of s.roots) { const o = at0.get(r.id); if (o) for (const k of ['self', 'form']) if (o[k] !== r[k]) first[k][r.id] ??= Math.round(s.y); }
  }
  await wheel(500, 500); await wheel(-60, 1000);
  const up = await look(page), A = await page.evaluate(collectPage);
  const seen = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-rc-id]')].map(e => [e.getAttribute('data-rc-id'), getComputedStyle(e).display])));
  // Elements created by scrolling only have an id now, so read them again.
  const upNow = await look(page);
  await wheel(300, 1000);
  const down = await look(page), B = await page.evaluate(collectPage);
  const back = {}, compact = new Map(upNow.roots.map(r => [r.id, r.form]));
  for (let i = 0; i < 60; i++) {
    await wheel(-40);
    const s = await look(page);
    for (const r of s.roots) if (first.form[r.id] && compact.get(r.id) !== r.form) back[r.id] ??= Math.round(s.y);
    if (s.y <= 0) break;
  }
  void up;

  const { nodes } = data, isRoot = new Set([...start.roots, ...upNow.roots].map(r => r.id).filter(Boolean));
  const outer = id => { for (let p = A.nodes[id]?.parent ?? nodes[id]?.parent; p; p = (A.nodes[p] || nodes[p])?.parent) if (isRoot.has(p)) return false; return true; };
  const same = (a, b) => JSON.stringify((a || []).map(x => [x.cond, x.state, x.value])) === JSON.stringify((b || []).map(x => [x.cond, x.state, x.value]));
  const tree = (set, id, out = []) => { const n = set[id]; if (n) { out.push(id); for (const c of n.children) if (typeof c === 'number') tree(set, c, out); } return out; };

  function addState(from, to, root, state, skip) {
    let changes = 0;
    const push = (id, pe, p, list) => {
      const target = ((nodes[id].entries[pe] ||= {})[p] ||= []);
      for (const x of list) { target.push({ cond: x.cond, state, anc: id === root ? 0 : root, value: x.value }); changes++; }
    };
    const before = new Set(tree(from, root)), after = new Set(tree(to, root));
    for (const id of after) {
      if (!nodes[id]) {
        // Only exists after scrolling: keep it in the page, hidden until then.
        const n = to[id], parent = nodes[n.parent]; if (!parent) continue;
        nodes[id] = n; n.children = n.children.filter(c => typeof c === 'string' || after.has(c));
        const siblings = to[n.parent].children, i = siblings.indexOf(id);
        const prev = siblings.slice(0, i).reverse().find(c => typeof c === 'number' && parent.children.includes(c));
        if (!parent.children.includes(id)) parent.children.splice(prev ? parent.children.indexOf(prev) + 1 : 0, 0, id);
        if (before.has(n.parent) || id === root) {
          const own = n.entries['']?.display?.filter(x => !x.state) || [];
          const list = own.some(x => !x.cond) ? own : [{ cond: '', value: seen[id] && seen[id] !== 'none' ? seen[id] : 'block' }, ...own];
          (n.entries[''] ||= {}).display = [{ cond: '', state: '', anc: 0, value: 'none' }];
          push(id, '', 'display', list);
        }
        continue;
      }
      if (nodes[id].svg && nodes[id].tag !== 'svg' || !before.has(id)) continue;
      const a = from[id].entries, b = to[id].entries;
      for (const pe of new Set([...Object.keys(a), ...Object.keys(b)])) for (const p of new Set([...Object.keys(a[pe] || {}), ...Object.keys(b[pe] || {})])) {
        const x = a[pe]?.[p]?.filter(v => !v.state), y = b[pe]?.[p]?.filter(v => !v.state);
        if (same(x, y) || (skip.has(p) && id === root) || p === 'animation-play-state') continue;
        // Inline styles inside the element are running animations, not a scroll state.
        if (id !== root && [...(x || []), ...(y || [])].some(v => v.inline)) continue;
        push(id, pe, p, y?.length ? (y.some(v => !v.cond) ? y : [{ cond: '', value: 'unset' }, ...y]) : [{ cond: '', value: 'unset' }]);
      }
    }
    for (const id of before) if (!after.has(id) && after.has(from[id].parent) && nodes[id]) push(id, '', 'display', [{ cond: '', value: 'none' }]);
    return changes;
  }

  data.behaviours = [];
  const original = structuredClone(Object.fromEntries(Object.entries(nodes).map(([k, n]) => [k, { parent: n.parent, children: n.children, entries: n.entries }])));
  for (const id of isRoot) {
    if (!outer(id)) continue;
    const a = upNow.roots.find(r => r.id === id), b = down.roots.find(r => r.id === id), o = at0.get(id);
    if (!a || !b) continue;
    const near = (r, s) => Math.abs(r.scale - s.y / s.max) < 0.06;
    const progress = a.scale !== b.scale && near(a, upNow) && near(b, down);
    const skip = new Set(progress ? ['transform', 'scale', 'width'] : []);
    const hides = !a.gone && b.gone;
    const structural = !o || o.tree !== a.tree || o.self.split('|')[0] !== a.self.split('|')[0];
    // The switch can also sit on <html> or <body>, so a changed size or colour counts as well.
    const scrolled = structural || first.form[id] ? addState(original, A.nodes, id, '.is-scrolled', skip) : 0;
    const hidden = hides ? addState(A.nodes, B.nodes, id, '.is-hidden', skip) : 0;
    if (!scrolled && !hidden && !progress) continue;
    const on = first.form[id] ?? (o && !hidden ? first.self[id] : undefined) ?? 1;
    // A header that shrinks also shortens the page. Switch back lower than that, or the two states would flip forever.
    const shrink = o ? Math.max(0, o.height - a.height) : 0;
    data.behaviours.push({
      id, scrolled: scrolled > 0, on: o ? on : 1, off: Math.max(0, Math.min(back[id] ?? on, shrink ? on - shrink - 20 : on)),
      hidden: hidden > 0, hideAfter: first.self[id] ?? 80, progress,
    });
  }
}

// Fixed background canvases often fade or change colour along the page. Their brightness is
// measured at a few places and written back as opacity.
export async function captureFade(page, data, pictureOf) {
  const list = await page.evaluate(() => [...document.querySelectorAll('canvas[data-rc-id]')].filter(e => getComputedStyle(e).position === 'fixed' && e.offsetWidth >= innerWidth * 0.8).map(e => Number(e.getAttribute('data-rc-id'))));
  for (const id of list.slice(0, 2)) {
    const points = [];
    for (const part of [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5, 0.75, 1]) {
      await page.evaluate(p => scrollTo({ top: p * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' }), part);
      await page.waitForTimeout(650);
      const shot = await pictureOf(page, id); if (!shot) break;
      const { data: px } = PNG.sync.read(shot); let sum = 0;
      for (let i = 0; i < px.length; i += 16) sum += (px[i] + px[i + 1] + px[i + 2]) * px[i + 3] / 255;
      points.push([part, sum]);
    }
    const top = points[0]?.[1];
    if (!top || points.length < 9 || Math.min(...points.map(p => p[1])) > top * 0.7) continue;
    data.behaviours.push({ id, fade: points.map(([p, s]) => [p, Math.round(Math.min(1, s / top) * 100) / 100]) });
  }
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(700);
}

// Elements the site removes for visitors who turned animations off.
export async function captureReducedMotion(page, data) {
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(400);
  const ids = () => page.evaluate(() => [...document.querySelectorAll('body [data-rc-id]')].map(e => Number(e.getAttribute('data-rc-id'))));
  const before = await ids();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(900);
  const after = new Set(await ids());
  // A parent with fresh children was rebuilt, not emptied. Its old children are still needed.
  const rebuilt = new Set(await page.evaluate(() => [...document.querySelectorAll('body *:not([data-rc-id])')].map(e => Number(e.parentElement?.getAttribute('data-rc-id'))).filter(Boolean)));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const id of before) {
    const n = data.nodes[id];
    if (!n || n.svg || after.has(id) || !after.has(n.parent) || rebuilt.has(n.parent)) continue;
    ((n.entries[''] ||= {}).display ||= []).push({ cond: '@media (prefers-reduced-motion: reduce)', state: '', anc: 0, value: 'none' });
  }
}
