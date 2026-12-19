// Hover effects that a site's script makes, not its CSS: an animation library that scales a button while the mouse is
// over it, or a handler that adds a class. The CSS :hover rules were already read with the stylesheets. These are found
// by moving the mouse over each link, button and clickable card, and are written back as ordinary :hover rules.
//
// A change only counts when it holds still without the mouse, settles while the mouse is on the element, and goes
// back when the mouse leaves. Tickers, swinging cards and reveal animations do not pass that test.

const MAX_GROUPS = 40, MAX_INSIDE = 60;
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const near = (a, b) => {
  if (a === b) return true;
  const x = a?.match(NUMBER), y = b?.match(NUMBER);
  return !!x && !!y && x.length === y.length && a.replace(NUMBER, '#') === b.replace(NUMBER, '#') && x.every((n, i) => Math.abs(n - y[i]) <= 0.02 * Math.max(1, Math.abs(n)));
};
const PROPS = ['transform', 'translate', 'scale', 'rotate', 'opacity', 'background-color', 'background-image', 'color', 'box-shadow', 'filter',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'text-decoration-color', 'fill', 'stroke'];
// What the script itself writes is kept as written (scale(1.07) rather than a matrix).
const OWN = new Set(['transform', 'translate', 'scale', 'rotate', 'opacity', 'filter']);

export async function captureHovers(page, data, log, wanted = () => true) {
  const found = await page.evaluate(({ MAX_INSIDE }) => {
    const out = [];
    const clickable = e => e.matches('a[href], button, [role="button"], [role="link"], summary, label[for]') || getComputedStyle(e).cursor === 'pointer';
    for (const e of document.querySelectorAll('body [data-rc-id]')) {
      if (e.closest('svg') && e.localName !== 'svg') continue;
      if (!clickable(e) || (e.parentElement && clickable(e.parentElement) && e.parentElement.hasAttribute('data-rc-id'))) continue;
      const r = e.getBoundingClientRect(), c = getComputedStyle(e);
      if (r.width < 8 || r.height < 8 || c.visibility === 'hidden' || c.display === 'none') continue;
      const inside = [...e.querySelectorAll('[data-rc-id]')].slice(0, MAX_INSIDE);
      // Elements that look the same are hovered once, and what changed is given to all of them. The same classes in
      // another part of the page (header and footer links) may look different there, so the look counts too.
      const look = [c.backgroundColor, c.backgroundImage.slice(0, 60), c.color, c.borderRadius, c.padding, c.transition].join(';');
      const shape = look + '|' + [e, ...inside].map(k => k.localName + '.' + (k.getAttribute('class') || '')).join(' ');
      out.push({ id: Number(e.dataset.rcId), inside: inside.map(k => Number(k.dataset.rcId)), shape });
    }
    return out;
  }, { MAX_INSIDE });
  const groups = new Map();
  for (const f of found) { if (!groups.has(f.shape)) groups.set(f.shape, []); groups.get(f.shape).push(f); }
  const list = [...groups.values()].slice(0, MAX_GROUPS);
  if (!list.length) return;
  log('Hovering links and buttons to find their effects');

  const read = ids => page.evaluate(({ ids, PROPS, OWN }) => ids.map(id => {
    const e = document.querySelector(`[data-rc-id="${id}"]`); if (!e) return null;
    const c = getComputedStyle(e), o = {};
    for (const p of PROPS) o[p] = (OWN.includes(p) && e.style.getPropertyValue(p)) || c.getPropertyValue(p);
    return o;
  }), { ids, PROPS, OWN: [...OWN] });
  const away = async () => { const v = page.viewportSize(); await page.mouse.move(v.width - 3, v.height - 3); };
  const wait = ms => page.waitForTimeout(ms);

  let groupsWithEffects = 0;
  const touched = new Map(); // node id -> properties that now change on hover
  for (const members of list) {
    if (!wanted()) return;
    const first = members[0], ids = [first.id, ...first.inside];
    const spot = await page.evaluate(id => {
      const e = document.querySelector(`[data-rc-id="${id}"]`); e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
      return hit && (hit === e || e.contains(hit)) ? { x, y } : null;
    }, first.id);
    if (!spot) continue;
    await away(); await wait(350);
    const a = await read(ids); await wait(120); const a2 = await read(ids);
    await page.mouse.move(spot.x, spot.y); await wait(700);
    const b = await read(ids); await wait(120); const b2 = await read(ids);
    await away(); await wait(380);
    const c = await read(ids);

    const changes = []; // [index inside the element (0 is the element), prop, value]
    ids.forEach((id, i) => {
      if (!a[i] || !a2[i] || !b[i] || !b2[i] || !c[i]) return;
      // A hover that eases with a spring can still move by a hair.
      for (const p of PROPS) if (a[i][p] === a2[i][p] && near(b[i][p], b2[i][p]) && b2[i][p] !== a[i][p] && near(c[i][p], a[i][p])) changes.push([i, p, b2[i][p]]);
    });
    if (!changes.length) continue;
    groupsWithEffects++;
    for (const m of members) {
      const mine = [m.id, ...m.inside];
      for (const [i, p, value] of changes) {
        const id = mine[i], n = data.nodes[id]; if (!n) continue;
        const own = ((n.entries[''] ||= {})[p] ||= []);
        // A :hover rule from the stylesheet already says what happens, and a value that reads the mouse position moves by itself.
        if (own.some(x => x.state === ':hover' || /var\(--/.test(x.value))) continue;
        own.push({ cond: '', state: ':hover', anc: i === 0 ? 0 : m.id, value });
        if (!touched.has(id)) touched.set(id, new Set()); touched.get(id).add(p);
      }
    }
  }
  for (const [id, props] of touched) smooth(data.nodes[id], props);
  await away();
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await wait(500);
  if (groupsWithEffects) log(`Kinds of links and buttons with hover effects: ${groupsWithEffects}`);
}

// Splits a list at its top-level commas: cubic-bezier(0.4, 0, 0.2, 1) stays whole.
function parts(text) {
  const out = []; let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++; else if (text[i] === ')') depth--;
    else if (text[i] === ',' && !depth) { out.push(text.slice(from, i).trim()); from = i + 1; }
  }
  out.push(text.slice(from).trim());
  return out.filter(Boolean);
}

// The script animated the change, so the rebuilt page eases into it too. A transition the element already has stays as it is.
function smooth(n, props) {
  const e = n.entries[''], base = p => e[p]?.find(x => !x.cond && !x.state)?.value;
  const names = base('transition-property'), times = base('transition-duration');
  const moving = names && names !== 'none' && times && !/^0s(, 0s)*$/.test(times);
  if (moving && parts(names).includes('all')) return;
  // A shorthand in the list covers its parts: border-color covers border-top-color.
  const covers = (name, p) => name === p || p.startsWith(name + '-') || (name === 'border-color' && /^border-\w+-color$/.test(p)) || (/^(translate|scale|rotate)$/.test(p) && name === 'transform');
  const old = moving ? parts(names) : [], add = [...props].filter(p => !old.some(name => covers(name, p)));
  if (!add.length) return;
  // New ones take the speed the element already uses.
  const first = p => parts(base(p) || '')[0];
  const list = (p, fill) => [...(moving ? parts(base(p) || fill) : []), ...add.map(() => (moving && first(p)) || fill)].join(', ');
  const set = (p, v) => { e[p] = [...(e[p] || []).filter(x => x.cond || x.state), { cond: '', state: '', anc: 0, value: v }]; };
  set('transition-duration', list('transition-duration', '0.25s'));
  set('transition-timing-function', list('transition-timing-function', 'ease'));
  set('transition-delay', list('transition-delay', '0s'));
  set('transition-property', [...old, ...add].join(', '));
}

// Glows and spotlights that follow the mouse: the site's script writes where the mouse is into CSS variables on a
// box (such as --mx and --my), and a gradient reads them. These variables are found before the page is read, so the
// rebuilt CSS keeps var(--mx) instead of the one value it had at that moment. main.js then sets them as the mouse moves.
export async function findMouseVars(page, probed = {}) {
  const candidates = await page.evaluate(() => {
    const declared = new Set(), used = new Map();
    const walk = rules => { for (const r of rules) {
      if (r.cssRules && !(r instanceof CSSStyleRule)) { try { walk(r.cssRules); } catch {} continue; }
      if (r instanceof CSSPropertyRule) declared.add(r.name);
      if (!(r instanceof CSSStyleRule)) continue;
      for (const p of r.style) if (p.startsWith('--')) declared.add(p);
      for (const m of r.style.cssText.matchAll(/var\(\s*(--[\w-]+)/g)) { if (!used.has(m[1])) used.set(m[1], []); used.get(m[1]).push(r.selectorText); }
      if (r.cssRules?.length) walk(r.cssRules);
    } };
    for (const s of document.styleSheets) { try { walk(s.cssRules); } catch {} }
    // The variable can also be read in a style attribute.
    const inline = new Map();
    for (const e of document.querySelectorAll('body [style*="var(--"]')) for (const m of e.getAttribute('style').matchAll(/var\(\s*(--[\w-]+)/g)) {
      if (e.style.getPropertyValue(m[1])) continue;
      if (!inline.has(m[1])) inline.set(m[1], []); inline.get(m[1]).push(e);
    }
    const boxes = [];
    for (const name of new Set([...used.keys(), ...inline.keys()])) {
      if (declared.has(name)) continue;
      const lists = (used.get(name) || []).map(sel => { try { return [...document.querySelectorAll(sel.replace(/::?(before|after|placeholder|marker|selection)\b/g, '').replace(/:(hover|focus|focus-within|focus-visible|active)\b/g, '') || '*')]; } catch { return []; } });
      if (inline.has(name)) lists.push(inline.get(name));
      for (const els of lists) {
        for (const e of els.slice(0, 80)) {
          // The box the mouse moves over is the user of the variable, or the closest one around it with a size.
          let box = e; while (box && box.getBoundingClientRect().width < 40) box = box.parentElement;
          if (!box || box === document.body || box === document.documentElement) continue;
          if (!boxes.some(b => b.el === box)) boxes.push({ el: box, names: new Set() });
          boxes.find(b => b.el === box).names.add(name);
        }
      }
    }
    return boxes.slice(0, 80).map((b, k) => { b.el.dataset.rcProbe = k; return { k, names: [...b.names] }; });
  });
  if (!candidates.length) return [];
  probed.moved = true;
  const found = [];
  const away = async () => { const v = page.viewportSize(); await page.mouse.move(v.width - 3, v.height - 3); };
  for (const c of candidates) {
    const r = await page.evaluate(k => { const e = document.querySelector(`[data-rc-probe="${k}"]`); e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }, c.k);
    if (r.w < 40 || r.h < 20) continue;
    const at = [[0.25, 0.3], [0.7, 0.75]].map(([fx, fy]) => ({ x: r.x + r.w * fx, y: r.y + r.h * fy }));
    const reads = [];
    for (const p of at) {
      await page.mouse.move(p.x, p.y, { steps: 3 }); await page.waitForTimeout(250);
      reads.push(await page.evaluate(({ k, names }) => {
        const out = []; let e = document.querySelector(`[data-rc-probe="${k}"]`);
        for (let up = 0; e && up < 8; e = e.parentElement, up++) {
          const box = e.getBoundingClientRect();
          for (const n of names) { const v = e.style.getPropertyValue(n).trim(); if (v) out.push({ up, n, v, box: { x: box.left, y: box.top, w: box.width, h: box.height } }); }
        }
        return out;
      }, { k: c.k, names: c.names }));
    }
    for (const a of reads[0]) {
      const b = reads[1].find(x => x.up === a.up && x.n === a.n); if (!b || a.v === b.v) continue;
      const ma = a.v.match(/^(-?[\d.]+)(px|%)?$/), mb = b.v.match(/^(-?[\d.]+)(px|%)?$/); if (!ma || !mb || ma[2] !== mb[2]) continue;
      const unit = ma[2] || '', guess = (p, box, axis) => {
        const pos = axis === 'x' ? p.x - box.x : p.y - box.y, size = axis === 'x' ? box.w : box.h;
        return unit === '%' ? pos / size * 100 : unit === 'px' ? pos : pos / size;
      };
      for (const axis of ['x', 'y']) {
        const ok = [[at[0], +ma[1], a.box], [at[1], +mb[1], b.box]].every(([p, v, box]) => Math.abs(guess(p, box, axis) - v) <= (unit === '' ? 0.03 : unit === '%' ? 3 : 4));
        if (ok) { found.push({ k: c.k, up: a.up, name: a.n, axis, unit }); break; }
      }
    }
  }
  await away();
  // Mark the boxes that hold the variables, so their ids can be read once the page has been read.
  return page.evaluate(found => {
    const live = new Set(), owners = new Map();
    for (const f of found) {
      let e = document.querySelector(`[data-rc-probe="${f.k}"]`); for (let i = 0; i < f.up; i++) e = e.parentElement;
      if (!owners.has(e)) owners.set(e, []);
      if (!owners.get(e).some(x => x.name === f.name)) owners.get(e).push({ name: f.name, axis: f.axis, unit: f.unit });
      live.add(f.name);
    }
    for (const e of document.querySelectorAll('[data-rc-probe]')) e.removeAttribute('data-rc-probe');
    window.__recodeLive = live;
    const list = [...owners]; list.forEach(([e], i) => { e.dataset.rcMouse = i; });
    return list.map(([, vars]) => vars);
  }, found);
}

// A video whose frame follows the mouse: the site plays a short clip of a turning figure and picks the frame from
// where the mouse is, so it seems to turn and look along. The frame is read at several mouse spots across the window.
export async function captureScrub(page, data) {
  const videos = Object.values(data.nodes).filter(n => n.tag === 'video' && n.media?.src).map(n => n.id).slice(0, 4);
  for (const id of videos) {
    const spot = await page.evaluate(id => {
      const v = document.querySelector(`[data-rc-id="${id}"]`); if (!v || !(v.duration > 0)) return null;
      const r = v.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) v.scrollIntoView({ block: 'center', behavior: 'instant' });
      const b = v.getBoundingClientRect();
      return { y: Math.min(innerHeight - 5, Math.max(5, b.top + b.height / 2)), w: innerWidth };
    }, id);
    if (!spot) continue;
    const steps = [];
    for (const share of [0.02, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 0.98]) {
      await page.mouse.move(share * spot.w, spot.y, { steps: 4 }); await page.waitForTimeout(900);
      steps.push([share, Math.round(await page.evaluate(id => document.querySelector(`[data-rc-id="${id}"]`).currentTime, id) * 1000) / 1000]);
    }
    const times = steps.map(s => s[1]), up = times.every((t, i) => !i || t >= times[i - 1] - 0.02), down = times.every((t, i) => !i || t <= times[i - 1] + 0.02);
    if (Math.max(...times) - Math.min(...times) > 0.2 && (up || down)) data.behaviours.push({ scrub: true, id, steps });
  }
  const v = page.viewportSize(); await page.mouse.move(v.width - 3, v.height - 3);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.waitForTimeout(300);
}

// Parts that follow the mouse over their box, such as a glass pill that slides after the mouse along a footer and
// tilts while it moves. The site's script writes where the part is into its transform every frame. Where it goes is
// read at a few mouse spots and fitted to a straight line on each axis. With no mouse over the box it can drift by itself.
export async function captureFollowers(page, data, log = () => {}) {
  const found = await page.evaluate(() => [...document.querySelectorAll('body [data-rc-id][style*="translate"]')].flatMap(e => {
    const c = getComputedStyle(e), r = e.getBoundingClientRect();
    if (!/translate/.test(e.style.transform) || !/^(absolute|fixed)$/.test(c.position)) return [];
    if (r.width < 2 || r.height < 2 || r.width > innerWidth * 0.8 || c.visibility === 'hidden' || c.display === 'none') return [];
    // A fixed part follows the mouse over the whole window. Any other one follows it over the box it sits in.
    const box = c.position === 'fixed' ? null : e.parentElement?.closest('[data-rc-id]');
    if (c.position !== 'fixed' && (!box || box === document.body)) return [];
    return [{ id: Number(e.dataset.rcId), area: box ? Number(box.dataset.rcId) : null, transform: e.style.transform }];
  }));
  const list = found.filter(f => data.nodes[f.id] && (f.area === null || data.nodes[f.area]) && placeOf(f.transform)).slice(0, 6);
  if (!list.length) return;
  const wait = ms => page.waitForTimeout(ms);
  const read = id => page.evaluate(id => document.querySelector(`[data-rc-id="${id}"]`)?.style.transform || '', id).then(placeOf);
  // Where the box is on screen, and the part of it that can be seen.
  const boxOf = f => page.evaluate(({ id, area }) => {
    const e = document.querySelector(`[data-rc-id="${id}"]`); if (area !== null) e.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = area === null ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : document.querySelector(`[data-rc-id="${area}"]`).getBoundingClientRect();
    const l = Math.max(r.left, 2), t = Math.max(r.top, 2), w = Math.min(r.right, innerWidth - 2) - l, h = Math.min(r.bottom, innerHeight - 2) - t;
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, l, t, w, h, vw: innerWidth, vh: innerHeight };
  }, f);
  let count = 0;
  for (const f of list) {
    const box = await boxOf(f);
    if (box.w < 40 || box.h < 10) continue;
    const start = await read(f.id); if (!start) continue;
    // A quick look first: a part that does not move with the mouse is not looked at longer.
    await page.mouse.move(box.l + box.w * 0.25, box.t + box.h * 0.25, { steps: 6 }); await wait(400);
    const a = await read(f.id);
    await page.mouse.move(box.l + box.w * 0.75, box.t + box.h * 0.75, { steps: 6 }); await wait(400);
    const b = await read(f.id);
    if (!a || !b || (Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 3)) continue;
    // Every frame is recorded while the mouse moves, to see how much it tilts at speed.
    await page.evaluate(id => {
      const e = document.querySelector(`[data-rc-id="${id}"]`), out = window.__rcFollow = [], since = performance.now();
      window.__rcFollowOn = true;
      const tick = () => { if (!window.__rcFollowOn) return; out.push([performance.now() - since, e.style.transform]); requestAnimationFrame(tick); };
      tick();
    }, f.id);
    const reads = { x: [], y: [] }, at = [0.15, 0.5, 0.85];
    for (const share of at) {
      const mx = box.l + box.w * share;
      await page.mouse.move(mx, box.t + box.h / 2, { steps: 12 }); await wait(900);
      reads.x.push([mx - box.left, await read(f.id)]);
    }
    for (const share of at) {
      const my = box.t + box.h * share;
      await page.mouse.move(box.l + box.w / 2, my, { steps: 12 }); await wait(900);
      reads.y.push([my - box.top, await read(f.id)]);
    }
    const frames = (await page.evaluate(() => { window.__rcFollowOn = false; const out = window.__rcFollow; delete window.__rcFollow; return out; }))
      .map(([t, text]) => ({ t, ...placeOf(text) })).filter(s => Number.isFinite(s.x));
    if ([...reads.x, ...reads.y].some(([, p]) => !p)) continue;
    const x = straight(reads.x.map(([m, p]) => [m, p.x])), y = straight(reads.y.map(([m, p]) => [m, p.y]));
    if (!x && !y) continue;
    const turns = [...reads.x, ...reads.y].map(([, p]) => p.r).sort((p, q) => p - q), rest = turns[Math.floor(turns.length / 2)];
    // With the mouse away from the box, it may drift by itself.
    const axis = x ? 'x' : 'y', outside = [[3, 3], [box.vw - 3, 3], [3, box.vh - 3], [box.vw - 3, box.vh - 3]]
      .find(([px, py]) => px < box.left || px > box.right || py < box.top || py > box.bottom);
    let idle = null;
    if (outside) {
      await page.mouse.move(outside[0], outside[1], { steps: 6 }); await wait(600);
      // Some wait a moment before they start, and ease into the drift for about a second. Those parts are left out.
      const samples = [], since = Date.now(); let first = null, moving = null;
      while (moving === null ? Date.now() - since < 3000 : Date.now() - moving < 7000) {
        const p = await read(f.id);
        if (p) {
          if (first === null) first = p[axis];
          if (moving === null && Math.abs(p[axis] - first) > 1) moving = Date.now();
          if (moving !== null && Date.now() - moving >= 1000) samples.push([(Date.now() - since) / 1000, p[axis]]);
        }
        await wait(250);
      }
      idle = drift(samples);
      if (idle) idle.axis = axis;
    }
    const tilt = tiltOf(frames, rest, axis);
    data.behaviours.push({ follow: true, id: f.id, area: f.area, x, y, tx: round(start.x, 2), ty: round(start.y, 2), rest: round(rest, 2), ...tilt, idle });
    count++;
  }
  const v = page.viewportSize(); await page.mouse.move(v.width - 3, v.height - 3);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await wait(300);
  if (count) log(`Parts that follow the mouse: ${count}`);
}

const round = (v, places) => Math.round(v * 10 ** places) / 10 ** places;

// Where a transform puts a part: translate(x, y) in px, and its rotate() in degrees. Null when it is not in px.
function placeOf(text) {
  const m = (text || '').match(/translate(3d|X|Y)?\(([^)]*)\)/); if (!m) return null;
  const parts = m[2].split(',').map(s => s.trim()), px = s => (s === undefined ? 0 : /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?(px)?$/.test(s) ? parseFloat(s) : NaN);
  const x = m[1] === 'Y' ? 0 : px(parts[0]), y = m[1] === 'Y' ? px(parts[0]) : m[1] === 'X' ? 0 : px(parts[1]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const r = text.match(/rotate(?:Z)?\(\s*(-?[\d.]+(?:e-?\d+)?)deg\s*\)/);
  return { x, y, r: r ? parseFloat(r[1]) : 0 };
}

// The straight line place = a * mouse + b through the points, when it goes through all of them within 4px.
function straight(points) {
  const n = points.length, mm = points.reduce((s, [m]) => s + m, 0) / n, mt = points.reduce((s, [, t]) => s + t, 0) / n;
  const sxx = points.reduce((s, [m]) => s + (m - mm) ** 2, 0); if (!sxx) return null;
  const a = points.reduce((s, [m, t]) => s + (m - mm) * (t - mt), 0) / sxx, b = mt - a * mm;
  const off = Math.max(...points.map(([m, t]) => Math.abs(t - (a * m + b))));
  return off < 4 && Math.abs(a) > 0.3 ? { a: round(a, 4), b: round(b, 2) } : null;
}

// A drift back and forth, as a sine: its lowest and highest place and how many seconds one round takes.
function drift(samples) {
  const values = samples.map(([, v]) => v), low = Math.min(...values), high = Math.max(...values);
  if (samples.length < 8 || high - low < 8) return null;
  let best = null;
  for (let period = 1; period <= 20; period += 0.05) {
    const w = 2 * Math.PI / period, rows = samples.map(([t]) => [1, Math.sin(w * t), Math.cos(w * t)]);
    const [c, s, k] = solve3(rows, values); if (c === undefined) continue;
    const err = Math.sqrt(samples.reduce((sum, [, v], i) => sum + (v - (c + s * rows[i][1] + k * rows[i][2])) ** 2, 0) / samples.length);
    if (!best || err < best.err) best = { err, c, amp: Math.hypot(s, k), period };
  }
  if (!best || best.err > 0.12 * (high - low)) return null;
  return { lo: round(best.c - best.amp, 1), hi: round(best.c + best.amp, 1), period: round(best.period, 2) };
}

// Least squares for three unknowns.
function solve3(rows, values) {
  const m = [0, 1, 2].map(i => [...[0, 1, 2].map(j => rows.reduce((s, r) => s + r[i] * r[j], 0)), rows.reduce((s, r, n) => s + r[i] * values[n], 0)]);
  for (let i = 0; i < 3; i++) {
    const p = [i, i + 1, i + 2].filter(r => r < 3).reduce((q, r) => (Math.abs(m[r][i]) > Math.abs(m[q][i]) ? r : q), i);
    [m[i], m[p]] = [m[p], m[i]];
    if (Math.abs(m[i][i]) < 1e-9) return [];
    for (let r = 0; r < 3; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c]; }
  }
  return m.map((row, i) => row[3] / row[i]);
}

// How much it tilts with speed: the rotation away from rest per px/s, how fast the tilt follows, and whether it
// tilts the same way both ways (by speed) or turns with the direction it moves. It is the rule main.js plays, fitted.
function tiltOf(frames, rest, axis) {
  const none = { tilt: 0, tiltEase: 0.06, tiltBySpeed: false };
  if (frames.length < 30) return none;
  const off = frames.map(s => s.r - rest), base = off.reduce((s, o) => s + o * o, 0);
  if (Math.max(...off.map(Math.abs)) < 1) return none;
  const play = (gain, ease, bySpeed) => {
    let turn = 0; return frames.map((s, i) => {
      if (!i) return 0;
      const p = frames[i - 1], dt = (s.t - p.t) / 1000; if (dt <= 0) return turn;
      const speed = (bySpeed ? Math.hypot(s.x - p.x, s.y - p.y) : s[axis] - p[axis]) / dt;
      turn += (Math.max(-12, Math.min(12, speed * gain)) - turn) * (1 - (1 - ease) ** (dt * 60));
      return turn;
    });
  };
  let best = { ...none, err: base };
  for (const bySpeed of [false, true]) for (const ease of [0.03, 0.05, 0.08, 0.12, 0.2, 0.35, 1]) {
    // The tilt grows with the gain until it reaches 12deg, so the gain is fitted on one with no limit first.
    const unit = play(1e-6, ease, bySpeed).map(t => t * 1e6);
    const fu = unit.reduce((s, u) => s + u * u, 0); if (!fu) continue;
    const gain = unit.reduce((s, u, i) => s + u * off[i], 0) / fu;
    const err = play(gain, ease, bySpeed).reduce((s, t, i) => s + (off[i] - t) ** 2, 0);
    if (err < best.err) best = { tilt: round(gain, 6), tiltEase: ease, tiltBySpeed: bySpeed, err };
  }
  if (best.err > 0.7 * base) return none;
  delete best.err; return best;
}

// Small fixed buttons that take the page back to the top when clicked. The site's script did the scrolling, so the
// copy is told which ones they are. Links to other pages are never clicked.
export async function captureToTop(page, data) {
  const ids = await page.evaluate(async () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    if (max < innerHeight) return [];
    scrollTo({ top: Math.round(max / 2), behavior: 'instant' });
    await new Promise(r => setTimeout(r, 900));
    const found = [];
    for (const e of document.querySelectorAll('body [data-rc-id]')) {
      const c = getComputedStyle(e), r = e.getBoundingClientRect();
      if (c.position !== 'fixed' || r.width < 16 || r.width > 120 || r.height > 120 || r.top < innerHeight / 2 || c.visibility === 'hidden' || c.display === 'none' || +c.opacity < 0.1) continue;
      const link = e.closest('a[href]'), href = link?.getAttribute('href') || '';
      if (link && !/^(#|javascript:)/i.test(href)) continue;
      if (link && /^#./.test(href) && href !== '#top' && document.getElementById(href.slice(1))) continue; // a plain link to a part of the page works by itself
      found.push(e);
    }
    const out = [];
    for (const e of found.slice(0, 3)) {
      scrollTo({ top: Math.round(max / 2), behavior: 'instant' });
      await new Promise(r => setTimeout(r, 300));
      const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(e.contains(hit) || hit.contains(e))) continue;
      hit.click();
      await new Promise(r => setTimeout(r, 1800));
      if (scrollY < 40) out.push(Number(e.dataset.rcId));
    }
    scrollTo({ top: 0, behavior: 'instant' });
    return out;
  }).catch(() => []);
  await page.waitForTimeout(400);
  const known = new Set(ids.filter(id => data.nodes[id]));
  // The outermost of nested hits is enough.
  const top = [...known].filter(id => { for (let p = data.nodes[id].parent; p; p = data.nodes[p]?.parent) if (known.has(p)) return false; return true; });
  if (top.length) data.behaviours.push({ toTop: true, items: top.map(id => ({ id })) });
}

// Notices fixed to the screen (a cookie or consent banner, a message bar) that close when one of their buttons is pressed.
// The site's script hid them. The copy has no such script, so they would stay for good. One button of each is pressed on
// the original, and a notice that goes away is noted with its buttons. The gentlest choice is pressed (reject, close).
// Buttons that open more settings and links to other pages are never pressed. This runs last: the press changes the page.
export async function captureDismiss(page, data) {
  const found = await page.evaluate(async () => {
    scrollTo({ top: 0, behavior: 'instant' });
    await new Promise(r => setTimeout(r, 400));
    const shown = e => {
      if (!e.isConnected) return false;
      const c = getComputedStyle(e), r = e.getBoundingClientRect();
      return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity > 0.05 && r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    };
    const words = b => `${b.textContent} ${b.getAttribute('aria-label') || ''} ${b.value || ''}`;
    const MORE = /setting|preference|customi[sz]e|manage|option|detail|learn more|more info/i;
    const buttonsOf = box => [...box.querySelectorAll('button, [role="button"], input[type="button"], a[href]')].filter(b => {
      if (!b.hasAttribute('data-rc-id') || !shown(b) || MORE.test(words(b))) return false;
      if (b.matches('a[href]') && !/^(#|javascript:)/i.test(b.getAttribute('href'))) return false;
      return !(b.matches('[type="submit"]') && b.form);
    });
    const boxes = [];
    for (const e of document.querySelectorAll('body [data-rc-id]')) {
      if (boxes.some(b => b.contains(e)) || getComputedStyle(e).position !== 'fixed' || !shown(e) || e.closest('header, nav') || e.querySelector('nav')) continue;
      const r = e.getBoundingClientRect(), n = buttonsOf(e).length;
      if (r.width < 200 || r.height < 40 || (e.innerText || '').trim().length < 20 || !n || n > 4 || e.querySelectorAll('a[href]').length > 6) continue;
      boxes.push(e);
    }
    const out = [];
    for (const box of boxes.slice(0, 3)) {
      const buttons = buttonsOf(box);
      const pick = buttons.find(b => /reject|decline|deny|refuse|necessary|essential|close|dismiss|no,? thanks|^\s*[×✕x]\s*$/i.test(words(b))) || buttons[0];
      const r = pick.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(pick.contains(hit) || hit.contains(pick))) continue;
      const where = location.href;
      hit.click();
      await new Promise(r => setTimeout(r, 1500));
      if (location.href !== where) break;
      if (!shown(box)) out.push({ id: Number(box.dataset.rcId), buttons: buttons.map(b => Number(b.dataset.rcId)) });
    }
    return out;
  }).catch(() => []); // a press that reloads the page leaves nothing to note
  const items = found.filter(f => data.nodes[f.id]).map(f => ({ id: f.id, buttons: f.buttons.filter(b => data.nodes[b]) })).filter(f => f.buttons.length);
  if (items.length) (data.behaviours ||= []).push({ dismiss: true, items });
}
