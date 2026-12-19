// Parts of a page that a site's script changes while it is scrolled: layers of a pinned scene that slide and fade,
// a hero that fades out, a background that zooms. The script writes the changes into the style attribute. A rebuilt
// page has no such script and would stay on its first picture, so the changes are recorded here against the scroll.
//
// Two kinds of result:
//   { scene: true, id: the tall section, pin: the sticky part inside it, items }
//       "part" is how far the scene has been scrolled: 0 when the sticky part starts to stay, 1 when it leaves.
//   { page: true, items }
//       "part" is how many screens the page has been scrolled.
//   { spy: true, items: [{ id, target }] }
//       menu links that are marked while their part of the page is on screen. Their look then is an .is-active state.
// items: [{ id, prop, value: 'translateY(#%) translateZ(#px)', steps: [[part, n, n], ...] }  numbers fill the # marks
//         { id, prop, steps: [[part, 'text'], ...] }                                          values that cannot be blended

const MAX_SCENES = 4, MAX_STOPS = 320;
// Digits inside a name, like translate3d, are not numbers.
const NUMBER = /(?<![a-z])-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
// Two readings of an eased value can differ by a hair.
const near = (a, b) => {
  if (a === b) return true;
  const x = a.match(NUMBER), y = b.match(NUMBER);
  return !!x && !!y && x.length === y.length && a.replace(NUMBER, '#') === b.replace(NUMBER, '#') && x.every((n, i) => Math.abs(n - y[i]) <= 0.01 * Math.max(1, Math.abs(n)));
};
// A value that also bobs or springs by itself a little (a floating badge) is compared more loosely: a few pixels or
// degrees, a little of a share.
const UNIT = /(?<![a-z])(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)([a-z%]*)/gi;
const SLACK = { px: 4, deg: 2, '%': 1 };
const roughly = (a, b) => {
  if (a === b) return true;
  const x = [...a.matchAll(UNIT)], y = [...b.matchAll(UNIT)];
  return x.length > 0 && x.length === y.length && a.replace(NUMBER, '#') === b.replace(NUMBER, '#')
    && x.every(([, n, unit], i) => Math.abs(n - y[i][1]) <= Math.max(SLACK[unit.toLowerCase()] ?? 0.02, 0.03 * Math.abs(n)));
};

export async function captureScenes(page, data, log, wanted = () => true) {
  data.behaviours ||= [];
  // Headers already have their own scroll states.
  const taken = data.behaviours.filter(b => !b.scene && !b.page).map(b => b.id);
  const found = await page.evaluate(({ MAX_SCENES, taken }) => {
    const scenes = [];
    for (const pin of document.querySelectorAll('[data-rc-id]')) {
      const c = getComputedStyle(pin), track = pin.parentElement;
      if (c.position !== 'sticky' || !track?.hasAttribute('data-rc-id')) continue;
      const h = pin.offsetHeight, H = track.offsetHeight;
      // A header is short, and a sticky part without room to stay does nothing while scrolled.
      if (h < innerHeight * 0.5 || H - h < innerHeight * 0.5) continue;
      scenes.push({ track: Number(track.dataset.rcId), pin: Number(pin.dataset.rcId), top: track.getBoundingClientRect().top + scrollY, H, h, stick: parseFloat(c.top) || 0 });
      if (scenes.length >= MAX_SCENES) break;
    }
    const left = taken.map(id => document.querySelector(`[data-rc-id="${id}"]`)).filter(Boolean);
    const skip = [...document.querySelectorAll('[data-rc-id]')].filter(e => left.some(t => t.contains(e))).map(e => Number(e.dataset.rcId));
    // Links to parts of this page, which a menu may mark while that part is on screen.
    const here = u => u.origin + u.pathname.replace(/\/+$/, '') + u.search;
    const spy = [...document.querySelectorAll('a[href*="#"][data-rc-id]')].map(a => {
      try { const u = new URL(a.href); return here(u) === here(location) && u.hash.length > 1 ? { id: Number(a.dataset.rcId), target: decodeURIComponent(u.hash.slice(1)) } : null; } catch { return null; }
    }).filter(l => l && document.getElementById(l.target)).slice(0, 40);
    return { scenes, skip, spy, max: document.documentElement.scrollHeight - innerHeight, vh: innerHeight };
  }, { MAX_SCENES, taken });
  if (found.max < found.vh * 0.5) return;

  // Waits until the values stop moving (some sites ease them towards the scroll position), then reads them.
  // Values that keep moving while the page stands still are moved by time ("id|prop"). They are kept only when
  // they come back to about the same value at the same scroll position, so a small bob does not lose the rest.
  const owned = new Set(found.skip.map(String)), restless = new Set();
  const LOOK = ['color', 'background-color', 'border-top-color', 'border-bottom-color', 'box-shadow', 'font-weight', 'text-decoration-line', 'opacity'];
  const read = (y, edge = false) => page.evaluate(async ({ y, owned, restless, spy, LOOK, edge }) => {
    if (y !== null) scrollTo({ top: y, behavior: 'instant' });
    const frame = () => new Promise(r => requestAnimationFrame(() => r()));
    const look = () => {
      const o = {};
      for (const e of document.querySelectorAll('[data-rc-id][style]')) {
        const id = e.dataset.rcId; if (owned.includes(id)) continue;
        const st = e.style, own = {};
        for (let i = 0; i < st.length; i++) own[st[i]] = st.getPropertyValue(st[i]);
        o[id] = own;
      }
      return o;
    };
    await frame(); await frame();
    // Values that ease after the scroll (a spring) can take two seconds to come to rest. What still moves after
    // that is moved by time. What moved and then came to rest eases, and the copy eases it too.
    let last = look(), moving = [], quiet = 0;
    const eased = new Set(), t0 = performance.now();
    while (performance.now() - t0 < 2500) {
      await new Promise(r => setTimeout(r, 40)); await frame();
      const now = look();
      moving = [];
      // A value that eases towards its place in ever smaller steps is there once the steps are tiny.
      const tiny = (a = '', b = '') => {
        const N = /(?<![a-z])-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi, x = a.match(N), y = b.match(N);
        return !!x && !!y && x.length === y.length && a.replace(N, '#') === b.replace(N, '#') && x.every((n, i) => Math.abs(n - y[i]) <= 0.002 * Math.max(1, Math.abs(n)));
      };
      for (const id of new Set([...Object.keys(now), ...Object.keys(last)])) {
        for (const p of new Set([...Object.keys(now[id] || {}), ...Object.keys(last[id] || {})])) {
          if (now[id]?.[p] !== last[id]?.[p] && !tiny(now[id]?.[p], last[id]?.[p]) && !restless.includes(id + '|' + p)) moving.push(id + '|' + p);
        }
      }
      for (const key of moving) eased.add(key.split('|')[0]);
      last = now;
      if (moving.length) quiet = 0; else if (++quiet >= 2) break;
    }
    const marks = {};
    for (const id of spy) { const e = document.querySelector(`[data-rc-id="${id}"]`); if (e) { const c = getComputedStyle(e); marks[id] = LOOK.map(p => c.getPropertyValue(p)); } }
    const still = new Set(moving.map(key => key.split('|')[0]));
    // Classes the script switched since the last reading (all of them the first time).
    const known = window.__rcClasses ||= new WeakMap(), classes = {};
    for (const e of document.querySelectorAll('body [data-rc-id]')) {
      const c = e.getAttribute('class') || '';
      if (known.get(e) !== c) { known.set(e, c); classes[e.dataset.rcId] = c; }
    }
    // Parts out of the screen, which a script may leave as they were when they last showed (a line that fills while seen).
    const off = edge ? [...document.querySelectorAll('[data-rc-id][style]')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth; }).map(e => e.dataset.rcId) : [];
    return { y: scrollY, values: last, moving, marks, classes, off, eased: [...eased].filter(id => !still.has(id)) };
  }, { y, owned: [...owned], restless: [...restless], spy: found.spy.map(l => l.id), LOOK, edge });

  // First stand still at the top for a moment, to find what moves by itself.
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  const a = await read(null); await page.waitForTimeout(600); const b = await read(null);
  for (const id of new Set([...Object.keys(a.values), ...Object.keys(b.values)])) {
    for (const p of new Set([...Object.keys(a.values[id] || {}), ...Object.keys(b.values[id] || {})])) if (a.values[id]?.[p] !== b.values[id]?.[p]) restless.add(id + '|' + p);
  }
  for (const key of [...a.moving, ...b.moving]) restless.add(key);

  log(found.scenes.length ? 'Recording what changes while the page is scrolled, with its pinned scenes' : 'Recording what changes while the page is scrolled');
  const step = Math.max(30, found.max / MAX_STOPS), ys = [];
  for (let y = 0; y < found.max; y += step) ys.push(Math.round(y));
  ys.push(found.max);
  const stops = [];
  for (const y of ys) {
    if (!wanted()) return;
    const s = await read(y); stops.push(s);
    for (const key of s.moving) restless.add(key);
  }
  // Read a few places again. A value that is different now was moved by time, not by scrolling.
  const again = new Map();
  for (const i of [0.2, 0.4, 0.6, 0.8].map(k => Math.floor(ys.length * k))) if (stops[i]) again.set(i, await read(ys[i], true));
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(700);

  // Which scene each element is in, if any.
  const inScene = await page.evaluate(pins => {
    const o = {};
    pins.forEach((pin, k) => { const p = document.querySelector(`[data-rc-id="${pin}"]`); for (const e of p?.querySelectorAll('[data-rc-id]') || []) o[e.dataset.rcId] = k; });
    return o;
  }, found.scenes.map(s => s.pin));

  const lists = found.scenes.map(() => []), pageItems = [];
  for (const id of new Set(stops.flatMap(x => Object.keys(x.values)))) {
    if (!data.nodes[id] || owned.has(id)) continue;
    const k = inScene[id], s = found.scenes[k];
    const part = s ? y => (y + s.stick - s.top) / (s.H - s.h) : y => y / found.vh;
    // Stops where the script pins the part or lets it go (a pinned section: position fixed, then back with a jump of its
    // transform). Its numbers jump there too. Blended across the gap they would move it while it is still fixed.
    const lets = stops.map((x, i) => i > 0 && ['position', 'display'].some(p => (x.values[id]?.[p] ?? '') !== (stops[i - 1].values[id]?.[p] ?? '')));
    for (const prop of new Set(stops.flatMap(x => Object.keys(x.values[id] || {})))) {
      const seen = stops.map(x => x.values[id]?.[prop] ?? '');
      if (seen.every(v => v === seen[0])) continue;
      const same = restless.has(id + '|' + prop) ? roughly : near;
      // Not where the part is out of the screen: nobody sees it there, and its script may not have moved it back yet.
      if ([...again].some(([i, x]) => !x.off.includes(id) && !same(x.values[id]?.[prop] ?? '', seen[i]))) continue;
      // What only bobs by itself, and does not change with the scroll beyond that, is left to the time recorders.
      if (same === roughly && seen.every(v => roughly(v, seen[0]))) continue;
      const item = track(seen, prop);
      const steps = shorten(stops.flatMap((x, i) => {
        const at = Math.round(part(x.y) * 10000) / 10000, row = [at, ...item.steps[i]];
        return item.value && lets[i] ? [[Math.round((at - 0.001) * 10000) / 10000, ...item.steps[i - 1]], row] : [row];
      }), !!item.value);
      const smooth = stops.filter(x => x.eased?.includes(id)).length >= 2;
      (s ? lists[k] : pageItems).push({ id: Number(id), prop, ...item, steps, ...(smooth && { smooth: true }) });
    }
  }
  // Parts the script gives a class along a stretch of the page (steps that light up as a line fills, and go dark again
  // above it). The look each class gives the part and what is inside it is read, and kept as steps like the rest.
  const ticking = new Set(Object.keys(b.classes)), changes = new Map();
  stops.forEach((x, i) => { for (const [id, c] of Object.entries(x.classes)) if (!owned.has(id) && !ticking.has(id) && data.nodes[id]) (changes.get(id) || changes.set(id, []).get(id)).push([i, c]); });
  const spyIds = new Set(found.spy.map(l => String(l.id)));
  const switched = [...changes].filter(([id, list]) => list.length <= 6 && !spyIds.has(id) && list.some(([i]) => i > 0)).slice(0, 80);
  const LOOKS = ['opacity', 'transform', 'color', 'background-color', 'border-top-color', 'box-shadow', 'filter', 'visibility'];
  const done = new Set([...lists.flat(), ...pageItems].map(i => i.id + '|' + i.prop));
  // Each part needs its look under every class it gets. Parts read at the same place are read in one visit.
  const plans = [], visits = new Map();
  for (const [id, list] of switched) {
    const first = { ...a.classes, ...b.classes }[id] ?? '';
    const at = stops.map((_, i) => { let c = first; for (const [j, v] of list) if (j <= i) c = v; return c; });
    const kinds = [...new Set(at)];
    if (kinds.length < 2 || kinds.length > 4) continue;
    plans.push({ id, at, kinds });
    for (const kind of kinds) { const y = ys[at.indexOf(kind)]; (visits.get(y) || visits.set(y, new Map()).get(y)).set(id, kind); }
  }
  const seenAt = new Map();
  for (const [y, ids] of visits) seenAt.set(y, await page.evaluate(async ({ ids, y, LOOKS }) => {
    scrollTo({ top: y, behavior: 'instant' });
    await new Promise(r => setTimeout(r, 1200));
    const all = {};
    // The part is given the class itself, without easing, and read at once. A script that only updates the part while it
    // is on screen may have left another class on it here, or still be easing towards it.
    for (const [id, kind] of ids) {
      const e = document.querySelector(`[data-rc-id="${id}"]`), o = all[id] = {};
      const parts = [e, ...(e?.querySelectorAll('[data-rc-id]') || [])].slice(0, 30).filter(Boolean);
      const was = e?.getAttribute('class'), styles = parts.map(d => d.getAttribute('style'));
      if (e) e.setAttribute('class', kind);
      for (const d of parts) d.style.setProperty('transition', 'none', 'important');
      for (const d of parts) { const c = getComputedStyle(d); o[d.dataset.rcId] = LOOKS.map(p => c.getPropertyValue(p)); }
      // Back as it was, still without easing, so nothing eases back afterwards.
      if (e) { if (was === null) e.removeAttribute('class'); else e.setAttribute('class', was); }
      for (const d of parts) void d.offsetWidth; // takes the restored look now
      parts.forEach((d, k) => (styles[k] === null ? d.removeAttribute('style') : d.setAttribute('style', styles[k])));
    }
    return all;
  }, { ids: [...ids], y, LOOKS }));
  for (const { id, at, kinds } of plans) {
    const looks = Object.fromEntries(kinds.map(kind => [kind, seenAt.get(ys[at.indexOf(kind)])[id]]));
    for (const d of Object.keys(looks[kinds[0]])) LOOKS.forEach((prop, p) => {
      if (done.has(d + '|' + prop) || !data.nodes[d] || owned.has(d)) return;
      if (kinds.every(k => looks[k][d]?.[p] === looks[kinds[0]][d][p])) return;
      const seen = at.map(k => looks[k][d]?.[p] ?? '');
      const k = inScene[d], s = found.scenes[k];
      const part = s ? y => (y + s.stick - s.top) / (s.H - s.h) : y => y / found.vh;
      // The class switches at a point; the part's own transition eases the change, as on the original.
      const steps = shorten(stops.map((x, i) => [Math.round(part(x.y) * 10000) / 10000, seen[i]]), false);
      (s ? lists[k] : pageItems).push({ id: Number(d), prop, steps });
      done.add(d + '|' + prop);
    });
  }
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));

  // A menu link that looks one way most of the time and another way along one stretch of the page is marked by the page.
  const marked = [];
  for (const l of found.spy) {
    const seen = stops.map(s => s.marks[l.id]?.join('|')).filter(Boolean);
    const count = new Map(); for (const v of seen) count.set(v, (count.get(v) || 0) + 1);
    // A menu that fades between its looks can be caught halfway; those in-between looks are seen once each.
    const looks = [...count].sort((a, b) => b[1] - a[1]);
    if (looks.length < 2 || looks[1][1] < 2 || looks.slice(2).some(([, c]) => c >= looks[1][1])) continue;
    const [rest, on] = looks.map(([v]) => v.split('|'));
    const n = data.nodes[l.id]; if (!n) continue;
    // The header recording may have seen this link marked and called it a look of the scrolled header.
    for (const p of LOOK) { const list = n.entries['']?.[p]; if (list) n.entries[''][p] = list.filter(x => x.state !== '.is-scrolled' && x.state !== '.is-hidden'); }
    let changed = 0;
    LOOK.forEach((p, i) => { if (rest[i] === on[i]) return; (((n.entries[''] ||= {})[p]) ||= []).push({ cond: '', state: '.is-active', anc: 0, value: on[i] }); changed++; });
    // Where on the page the original marked it. The first stop is skipped: the page had just come back from the end.
    const onAt = stops.map(x => (x.marks[l.id] || []).join('|') === on.join('|')), ranges = [];
    for (let i = 1; i < stops.length; i++) {
      if (!onAt[i]) continue;
      const from = i === 1 ? 0 : Math.round((stops[i - 1].y + stops[i].y) / 2), to = i === stops.length - 1 ? 1e7 : Math.round((stops[i].y + stops[i + 1].y) / 2);
      if (ranges.length && ranges.at(-1)[1] === from) ranges.at(-1)[1] = to; else ranges.push([from, to]);
    }
    if (changed) marked.push({ id: l.id, target: l.target, ranges, rest: Object.fromEntries(LOOK.map((p, i) => [p, rest[i]]).filter((_, i) => rest[i] !== on[i])), on: Object.fromEntries(LOOK.map((p, i) => [p, on[i]]).filter((_, i) => rest[i] !== on[i])) });
  }
  if (marked.length) data.behaviours.push({ spy: true, items: marked });
  found.scenes.forEach((s, k) => { if (lists[k].length) data.behaviours.push({ scene: true, id: s.track, pin: s.pin, items: lists[k] }); });
  if (pageItems.length) data.behaviours.push({ page: true, items: pageItems });
}

// The values as numbers in one shared form, so they can be blended. Falls back to plain steps.
function track(seen, prop) {
  const form = v => v.replace(NUMBER, '#');
  const real = seen.filter(v => v && v !== 'none');
  const forms = new Set(real.map(form));
  if (forms.size === 1 && !seen.includes('')) {
    const value = [...forms][0];
    if (value.includes('#') && (real.length === seen.length || /transform|translate|scale|rotate/.test(prop))) {
      const rest = resting(value);
      return { value, steps: seen.map(v => v === 'none' ? rest : v.match(NUMBER).map(Number)) };
    }
  }
  return { steps: seen.map(v => [v]) };
}

// The numbers that leave an element where it is: scale and matrix diagonals are 1, everything else 0.
function resting(value) {
  const out = [];
  value.replace(/([a-z0-9]+)\(([^()]*)\)/gi, (_, fn, args) => {
    args.split(',').forEach((a, k) => { for (let n = (a.match(/#/g) || []).length; n > 0; n--) out.push(/^scale/i.test(fn) ? 1 : fn === 'matrix' ? [1, 0, 0, 1, 0, 0][k] : fn === 'matrix3d' ? (k % 5 === 0 ? 1 : 0) : 0); });
  });
  return out;
}

// Keeps only the stops needed to draw the same lines, and rounds the numbers.
function shorten(steps, blend) {
  if (!blend) return steps.filter((s, i) => i === 0 || s[1] !== steps[i - 1][1]).map(s => [s[0], s[1]]);
  const round = v => Math.round(v * 1000) / 1000;
  const slots = steps[0].length - 1, span = Array.from({ length: slots }, (_, j) => Math.max(...steps.map(s => s[j + 1])) - Math.min(...steps.map(s => s[j + 1])));
  const kept = [steps[0]];
  for (let i = 1; i < steps.length - 1; i++) {
    const a = kept.at(-1), b = steps[i + 1], k = (steps[i][0] - a[0]) / ((b[0] - a[0]) || 1);
    const straight = steps[i].slice(1).every((v, j) => Math.abs(a[j + 1] + (b[j + 1] - a[j + 1]) * k - v) <= span[j] * 0.004 + 1e-6);
    if (!straight) kept.push(steps[i]);
  }
  kept.push(steps.at(-1));
  // Flat stretches at the two ends say nothing the first and last stop do not say.
  while (kept.length > 2 && kept[1].slice(1).every((v, j) => v === kept[0][j + 1])) kept.shift();
  while (kept.length > 2 && kept.at(-2).slice(1).every((v, j) => v === kept.at(-1)[j + 1])) kept.pop();
  return kept.map(s => s.map(round));
}
