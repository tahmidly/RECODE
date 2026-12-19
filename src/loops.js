// Animations a script starts in the browser and repeats forever, such as a ticker of words or a pulsing ring.
// They have no CSS rule to read, but the browser knows their keyframes and timing, so they become plain CSS
// @keyframes and animation properties, the same as the ones read from the stylesheets.

const SKIP = new Set(['offset', 'computedOffset', 'easing', 'composite']);
const kebab = p => p.replace(/[A-Z]/g, c => '-' + c.toLowerCase());

export async function captureLoops(page, data) {
  const list = await page.evaluate(() => document.getAnimations()
    .filter(a => a.constructor.name === 'Animation' && a.playState === 'running' && !a.effect?.pseudoElement && a.effect?.target?.hasAttribute?.('data-rc-id') && a.effect.getTiming().iterations === Infinity)
    .map(a => {
      const t = a.effect.getTiming();
      return { id: Number(a.effect.target.dataset.rcId), duration: Number(t.duration) || 0, delay: t.delay || 0, easing: t.easing, direction: t.direction, fill: t.fill,
        frames: a.effect.getKeyframes().map(k => ({ at: k.computedOffset, easing: k.easing, values: Object.fromEntries(Object.entries(k).filter(([p, v]) => v != null && v !== '' && !p.startsWith('--')).map(([p, v]) => [p, String(v)])) })) };
    }));
  // An element can run several at once (a ring that grows while it fades), so they become comma lists.
  const byNode = new Map(), following = new Set((data.behaviours || []).filter(b => b.follow).map(b => b.id)); // main.js moves those
  for (const a of list) if (a.duration >= 50 && a.frames.length >= 2 && data.nodes[a.id] && !following.has(a.id)) { if (!byNode.has(a.id)) byNode.set(a.id, []); byNode.get(a.id).push(a); }
  let n = 0;
  for (const [id, anims] of byNode) {
    const e = data.nodes[id].entries[''] ||= {};
    // An animation from the stylesheet is already there.
    if ((e['animation-name'] || []).some(x => !x.cond && !x.state && x.value !== 'none')) continue;
    const names = anims.map(a => {
      const name = `loop-${++n}`;
      data.keyframes[name] = a.frames.map(f => ({
        key: `${Math.round(f.at * 10000) / 100}%`,
        decls: [...Object.entries(f.values).filter(([p]) => !SKIP.has(p)).map(([p, value]) => ({ prop: kebab(p), value, important: false })),
          ...(f.easing && f.easing !== 'linear' ? [{ prop: 'animation-timing-function', value: f.easing, important: false }] : [])],
      })).filter(f => f.decls.length);
      return name;
    });
    const set = (p, values) => { e[p] = [...(e[p] || []).filter(x => x.cond || x.state), { cond: '', state: '', anc: 0, value: values.join(', ') }]; };
    const each = fn => anims.map(fn);
    set('animation-name', names);
    set('animation-duration', each(a => `${Math.round(a.duration) / 1000}s`));
    set('animation-timing-function', each(a => a.easing || 'linear'));
    set('animation-delay', each(a => `${Math.round(a.delay) / 1000}s`));
    set('animation-iteration-count', each(() => 'infinite'));
    set('animation-direction', each(a => a.direction || 'normal'));
    set('animation-fill-mode', each(a => (a.fill && a.fill !== 'auto' ? a.fill : 'none')));
    set('animation-play-state', each(() => 'running'));
    // The rest of the set, so the stylesheet can say it in one animation line.
    set('animation-timeline', each(() => 'auto')); set('animation-range-start', each(() => 'normal')); set('animation-range-end', each(() => 'normal')); set('animation-composition', each(() => 'replace'));
  }
}

// Motion a script makes frame by frame with no animation the browser knows of, such as a card that keeps swinging.
// It is recorded for a few seconds and played back as a CSS animation. Grabbing and throwing it is not copied.
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const MOVING = ['transform', 'rotate', 'translate', 'scale', 'opacity'];

export async function captureMotion(page, data, wanted = () => true) {
  const taken = new Set(data.behaviours.flatMap(b => [b.id, b.pin, ...(b.items || []).map(i => i.id)]).filter(Boolean));
  // A part that already runs a known animation is left to it.
  for (const [id, n] of Object.entries(data.nodes)) if ((n.entries['']?.['animation-name'] || []).some(x => !x.cond && !x.state && x.value !== 'none')) taken.add(Number(id));
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const found = new Map();
  for (const y of [0, max * 0.25, max * 0.5, max * 0.75]) {
    if (!wanted() || found.size >= 4) break;
    await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await page.waitForTimeout(500);
    const ids = await page.evaluate(async MOVING => {
      const read = () => new Map([...document.querySelectorAll('[data-rc-id][style]')].map(e => [e.dataset.rcId, MOVING.map(p => e.style.getPropertyValue(p)).join('|')]));
      const a = read(); await new Promise(r => setTimeout(r, 400)); const b = read();
      return [...b].filter(([id, v]) => a.has(id) && a.get(id) !== v).map(([id]) => Number(id));
    }, MOVING);
    for (const id of ids) if (!taken.has(id) && !found.has(id) && data.nodes[id] && found.size < 4) found.set(id, y);
  }
  let n = 0;
  for (const [id, y] of found) {
    if (!wanted()) break;
    await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y);
    const samples = await page.evaluate(async ({ id, MOVING }) => {
      const e = document.querySelector(`[data-rc-id="${id}"]`), out = [], start = performance.now();
      while (performance.now() - start < 7000) {
        await new Promise(r => requestAnimationFrame(r));
        out.push({ t: performance.now() - start, v: MOVING.map(p => e.style.getPropertyValue(p)) });
      }
      return out;
    }, { id, MOVING });
    const frames = motionFrames(samples);
    if (!frames) continue;
    const name = `motion-${++n}`, e = data.nodes[id].entries[''] ||= {};
    data.keyframes[name] = frames.list.map(f => ({ key: `${f.at}%`, decls: f.decls }));
    const set = (p, value) => { e[p] = [...(e[p] || []).filter(x => x.cond || x.state), { cond: '', state: '', anc: 0, value }]; };
    set('animation-name', name); set('animation-duration', `${frames.seconds}s`); set('animation-timing-function', 'linear');
    set('animation-delay', '0s'); set('animation-iteration-count', 'infinite'); set('animation-direction', frames.direction);
    set('animation-fill-mode', 'none'); set('animation-play-state', 'running'); set('animation-timeline', 'auto');
    set('animation-range-start', 'normal'); set('animation-range-end', 'normal'); set('animation-composition', 'replace');
  }
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.waitForTimeout(300);
}

// Turns the recorded values into keyframes. It loops from the point where the motion comes back to how it started;
// with no such point it plays forward and back, so there is no jump.
function motionFrames(samples) {
  if (samples.length < 20) return null;
  const props = MOVING.map((p, i) => i).filter(i => samples.some(s => s.v[i] !== samples[0].v[i]));
  if (!props.length) return null;
  const nums = s => props.flatMap(i => (s.v[i].match(NUMBER) || []).map(Number));
  const shape = s => props.map(i => s.v[i].replace(NUMBER, '#')).join('|');
  const usable = samples.filter(s => props.every(i => s.v[i]) && shape(s) === shape(samples[0]));
  if (usable.length < samples.length * 0.9) return null;
  const all = usable.map(nums), last = all.slice(-Math.floor(all.length / 3));
  // An entrance that has already come to rest is not a motion that repeats.
  if (last.every(v => v.every((x, k) => Math.abs(x - last[0][k]) < 1e-3))) return null;
  const range = all[0].map((x, k) => Math.max(...all.map(v => v[k])) - Math.min(...all.map(v => v[k])) || 1);
  const gap = (a, b) => Math.max(...a.map((x, k) => Math.abs(x - b[k]) / range[k]));
  const rising = (i, k) => Math.sign(all[Math.min(i + 1, all.length - 1)][k] - all[i][k]);
  let end = -1;
  for (let i = Math.floor(all.length / 4); i < all.length; i++) if (gap(all[i], all[0]) < 0.05 && all[0].every((x, k) => rising(i, k) === rising(0, k) || range[k] === 1)) { end = i; break; }
  const span = end > 0 ? usable.slice(0, end + 1) : usable, total = span.at(-1).t - span[0].t;
  if (total < 300) return null;
  const step = Math.max(1, Math.floor(span.length / 60)), picked = span.filter((s, i) => i % step === 0 || i === span.length - 1);
  return {
    seconds: Math.round(total) / 1000, direction: end > 0 ? 'normal' : 'alternate',
    list: picked.map(s => ({ at: Math.round((s.t - span[0].t) / total * 10000) / 100, decls: props.map(i => ({ prop: MOVING[i], value: s.v[i], important: false })) })),
  };
}

// Text that changes by itself, such as a line that cycles through words or types itself out. It runs on timers,
// which are stopped before the page is read, so it is watched first. The changing elements are marked, and the words
// and how long each one stays are recorded. main.js shows them in turn.
export async function watchText(page) {
  return page.evaluate(async () => {
    const all = () => [...document.querySelectorAll('body *')].filter(e => !e.closest('svg, script, style') && e.textContent.length < 120);
    const a = new Map(all().map(e => [e, e.textContent])); await new Promise(r => setTimeout(r, 1600));
    const changed = all().filter(e => a.has(e) && a.get(e) !== e.textContent);
    const inner = changed.filter(e => !changed.some(o => o !== e && e.contains(o))).slice(0, 6);
    if (!inner.length) return [];
    const logs = inner.map(() => []), last = inner.map(() => null), since = inner.map(() => performance.now()), start = performance.now();
    while (performance.now() - start < 12000) {
      inner.forEach((e, k) => {
        const t = e.textContent.replace(/\s+/g, ' ').trim(), now = performance.now();
        if (t !== last[k]) { if (last[k] !== null) logs[k].push([last[k], Math.round(now - since[k])]); last[k] = t; since[k] = now; }
      });
      await new Promise(r => setTimeout(r, 50));
    }
    return inner.flatMap((e, k) => {
      // The first one was caught part way through. Keep one round, up to where it starts again.
      const steps = logs[k].slice(1), again = steps.findIndex(([t], i) => i > 0 && t === steps[0][0]);
      const round = (again > 0 ? steps.slice(0, again) : steps).slice(0, 300);
      if (round.length < 2 || new Set(round.map(([t]) => t)).size < 2 || !e.isConnected) return [];
      e.setAttribute('data-rc-text', k);
      return [{ k, steps: round }];
    });
  }).catch(() => []);
}
