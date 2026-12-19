// Writes the clean tree as readable HTML and CSS.
import { assignNames } from './names.js';

const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
const KEEP = new Set(`title lang dir role alt href src srcset media type name value placeholder for width height colspan rowspan target rel action method checked
  selected disabled required readonly min max step rows cols maxlength open hidden start datetime controls multiple label align valign bgcolor border cellpadding
  cellspacing color face size background nowrap span tabindex poster text link vlink muted playsinline autoplay loop preload allow allowfullscreen loading referrerpolicy frameborder`.split(/\s+/));
const ORDER = ['content', 'position', 'inset', 'top', 'right', 'bottom', 'left', 'z-index', 'display', 'flex', 'grid', 'place', 'align', 'justify', 'order', 'gap',
  'row-gap', 'column-gap', 'float', 'clear', 'box-sizing', 'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height', 'aspect-ratio', 'margin', 'padding',
  'overflow', 'object', 'font', 'line-height', 'letter-spacing', 'text', 'white-space', 'color', 'background', 'border', 'outline', 'box-shadow', 'opacity',
  'transform', 'filter', 'transition', 'animation'];
const NOISE = /^(border-image|mask|-webkit-mask|transition|animation)/; // 'initial' here is only a leftover of a shorthand
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');
const escAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function hex(value) {
  return value
    .replace(/rgb\((\d+), (\d+), (\d+)\)/g, (m, r, g, b) => {
      const h = [r, g, b].map(x => (+x).toString(16).padStart(2, '0')).join('');
      return '#' + (h[0] === h[1] && h[2] === h[3] && h[4] === h[5] ? h[0] + h[2] + h[4] : h);
    })
    .replace(/rgba\(0, 0, 0, 0\)/g, 'transparent');
}
const tidy = v => { v = hex(v); return /\(/.test(v) ? v : v.replace(/(^|\s)0px(?=\s|$|,)/g, '$10'); };
const rank = p => { let best = 99, len = 0; ORDER.forEach((o, i) => { if ((p === o || p.startsWith(o + '-')) && o.length > len) { best = i; len = o.length; } }); return best; };

// Chrome merges single properties back into the shortest correct shorthands.
const combineInPage = jobs => {
  const d = document.createElement('div');
  return jobs.map(decls => {
    d.style.cssText = '';
    const left = [];
    for (const [p, v] of decls) { d.style.setProperty(p, v); if (!d.style.getPropertyValue(p)) left.push([p, v]); }
    const out = []; let depth = 0, q = '', cur = '';
    for (const c of d.style.cssText) {
      if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '(') depth++; else if (c === ')') depth--;
      if (c === ';' && !depth && !q) { out.push(cur); cur = ''; } else cur += c;
    }
    return [...out.map(s => { const i = s.indexOf(':'); return [s.slice(0, i).trim(), s.slice(i + 1).trim()]; }), ...left];
  });
};

export async function render(model, helper, { debug = false } = {}) {
  const { nodes } = model;
  const kids = n => n.children.filter(c => typeof c === 'number').map(c => nodes[c]);
  const order = []; (function walk(n) { order.push(n); kids(n).forEach(walk); })(nodes[model.body]);
  const styled = order.filter(n => !n.svg || n.tag === 'svg' && !nodes[n.parent]?.svg);
  assignNames(model);

  // ---------- base element rules the author wrote (reset, h1, a, ...) ----------
  const tags = new Set(['html', ...styled.map(n => n.outTag)]), base = {}, usedBase = {};
  for (const [sel, props] of Object.entries(model.base)) {
    const tag = sel.replace(/::.*/, '');
    if (tag === 'html' || tag === 'body' || (tag !== '*' && !tags.has(tag))) continue;
    base[sel] = { ...props }; delete base[sel].content;
  }
  const simOf = (n, pe, p) => {
    for (const sel of [n.outTag + pe, '*' + pe]) if (base[sel]?.[p] !== undefined) return [sel, base[sel][p]];
    return null;
  };
  for (const pass of [0, 1]) {
    for (const n of styled) for (const [pe, props] of Object.entries(n.entries)) for (const [p, l] of Object.entries(props)) {
      const s = simOf(n, pe, p);
      if (s && l[0] && !l[0].cond && !l[0].state && l[0].value === s[1]) (usedBase[s[0]] ||= new Set()).add(p);
    }
    if (!pass) { for (const sel in base) { for (const p in base[sel]) if (!usedBase[sel]?.has(p)) delete base[sel][p]; if (!Object.keys(base[sel]).length) delete base[sel]; } }
  }

  // A page that scrolls on the desktop but was seen locked at some other width (a menu or pop-up was opening and
  // switched scrolling off) keeps scrolling there too: that lock is a moment, not part of the design.
  for (const n of [nodes[model.root], nodes[model.body]]) for (const p of ['overflow', 'overflow-y']) {
    const l = n?.entries['']?.[p];
    if (!l || /hidden|clip/.test(l.find(x => !x.cond && !x.state)?.value || '')) continue;
    n.entries[''][p] = l.filter(x => !(x.cond && !x.state && /hidden|clip/.test(x.value)));
  }

  // ---------- each element's own styles, grouped by context ----------
  const depthTo = (n, anc) => { let d = 0; for (let e = n; e; e = nodes[e.parent]) { if (e.id === anc) return d; d++; } return -1; };
  for (const n of [nodes[model.root], ...styled]) {
    n.own = {};
    for (const [pe, props] of Object.entries(n.entries)) for (const [p, l] of Object.entries(props)) {
      const s = simOf(n, pe, p);
      const rest = l.filter((x, i) => !(i === 0 && !x.cond && !x.state && s && s[1] === x.value));
      const fixed = rest.every(x => !x.cond) && l[0] && !l[0].state ? l[0].value : null; // a hover value equal to the normal one does nothing
      const out = rest.filter(x => !x.state || x.value !== fixed).map(x => ({ ...x, up: x.anc ? depthTo(n, x.anc) : 0 })).filter(x => !x.anc || x.up > 0);
      if (out.length) n.own[pe + '|' + p] = out;
    }
    n.key = JSON.stringify(Object.entries(n.own).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, l]) => [k, l.map(x => [x.cond, x.state, x.up, x.value])]));
  }

  // ---------- class names ----------
  const wantsClass = new Set(model.behaviours.flatMap(b => b.scene ? [b.id, b.pin, ...b.items.map(i => i.id)] : b.page || b.spy || b.reveal || b.text || b.toTop ? b.items.map(i => i.id) : b.dismiss ? b.items.flatMap(i => [i.id, ...i.buttons]) : b.follow ? [b.id, b.area].filter(id => id !== null) : b.scrub ? [b.id] : [b.id]));
  for (const n of styled) for (const l of Object.values(n.own)) for (const x of l) if (x.up) { let e = n; for (let i = 0; i < x.up; i++) e = nodes[e.parent]; wantsClass.add(e.id); }
  const groups = new Map(); // key + role -> elements that share one class
  const keyScope = new Map();
  for (const n of styled) if (n.key !== '[]') { const k = n.key + n.role; if (!keyScope.has(k)) keyScope.set(k, new Set()); keyScope.get(k).add(n.section); }
  for (const n of styled) {
    n.cls = [];
    if (n.id === model.body || (n.key === '[]' && !wantsClass.has(n.id))) continue;
    const shared = !n.fromAuthor && !n.isSection && keyScope.get(n.key + n.role)?.size > 1;
    const name = shared ? (/^(button|link|icon|image|container)$/.test(n.role) ? n.role : `common-${n.role}`) : n.base;
    const id = name + '\n' + n.key + (wantsClass.has(n.id) && n.key === '[]' ? n.base : '');
    if (!groups.has(id)) groups.set(id, { name, members: [], own: n.own, section: shared ? 'shared' : n.section, variants: n.variants || [] });
    groups.get(id).members.push(n);
  }
  const families = new Map();
  for (const g of groups.values()) { if (!families.has(g.name)) families.set(g.name, []); families.get(g.name).push(g); }
  const usedNames = new Set(families.keys()), classes = []; // {name, own, section, members}
  const sameList = (a, b) => JSON.stringify(a?.map(x => [x.cond, x.state, x.up, x.value])) === JSON.stringify(b?.map(x => [x.cond, x.state, x.up, x.value]));
  for (const [name, fam] of families) {
    const common = {};
    if (fam.length > 1) for (const [k, l] of Object.entries(fam[0].own)) if (fam.every(g => sameList(g.own[k], l))) common[k] = l;
    const factor = fam.length > 1 && Object.keys(common).length >= 2;
    if (factor) classes.push({ name, own: common, section: new Set(fam.map(g => g.section)).size > 1 ? 'shared' : fam[0].section, members: fam.flatMap(g => g.members) });
    let no = 2;
    fam.forEach((g, i) => {
      const own = factor ? Object.fromEntries(Object.entries(g.own).filter(([k]) => !common[k])) : g.own;
      if (factor && !Object.keys(own).length) return;
      let cls = name;
      if (factor || i) {
        const v = g.variants.find(x => x.startsWith(name + '-') && !usedNames.has(x)) || g.variants.map(x => `${name}-${x}`).find(x => x.length < 36 && !usedNames.has(x));
        cls = v; while (!cls || usedNames.has(cls)) cls = `${name}-${no++}`;
        usedNames.add(cls);
      }
      classes.push({ name: cls, own, section: g.section, members: g.members });
    });
  }
  for (const c of classes) for (const n of c.members) n.cls.push(c.name);
  model.classes = classes.map(c => ({ name: c.name, ids: c.members.map(n => n.id) }));

  // ---------- turn styles into CSS blocks ----------
  const width = c => { const m = c.match(/(min|max)-width:\s*([\d.]+)(px|em|rem)/) || c.match(/width\s*(>=|<=|>|<)\s*([\d.]+)(px|em|rem)/); if (!m) return 0;
    const px = m[2] * (m[3] === 'px' ? 1 : 16); return m[1] === 'max' || m[1][0] === '<' ? 1e5 - px : 2e5 + px; };
  const stateRank = s => (!s ? 0 : s === '.is-scrolled' || s === '.is-active' ? 2 : s === '.is-hidden' ? 3 : 1);
  const jobs = [], blocks = [];
  function addBlocks(selector, own, section, owner) {
    const ctx = new Map(), before = [];
    for (const [k, l] of Object.entries(own)) {
      const [pe, p] = k.split('|');
      l.forEach((x, i) => {
        const up = x.up ? (() => { let e = owner; for (let j = 0; j < x.up; j++) e = nodes[e.parent]; return e; })() : null;
        const sel = up ? `${up.id === model.body ? 'body' : '.' + up.cls.at(-1)}${x.state} ${selector}${pe}` : `${selector}${x.state}${pe}`;
        const id = `${x.cond}\n${sel}`;
        if (!ctx.has(id)) ctx.set(id, { cond: x.cond, sel, state: x.state, decls: [] });
        ctx.get(id).decls.push([p, x.value]);
        if (i && l[i - 1].cond && x.cond && l[i - 1].cond !== x.cond) before.push([l[i - 1].cond, x.cond]);
      });
    }
    // Narrow screens first, but a value that came later in the original cascade stays later. A few passes of
    // moving one block at a time do not settle a long chain (a container's max-width at five breakpoints), so
    // each block waits until every block it must follow is out. A loop the cascade cannot satisfy falls back to width order.
    const byWidth = [...new Set([...ctx.values()].map(c => c.cond))].sort((a, b) => width(a) - width(b));
    const after = new Map(byWidth.map(c => [c, new Set()]));
    for (const [a, b] of before) if (a !== b) after.get(b)?.add(a);
    const conds = [], placed = new Set();
    while (conds.length < byWidth.length) {
      const next = byWidth.find(c => !placed.has(c) && [...after.get(c)].every(a => placed.has(a) || !after.has(a))) ?? byWidth.find(c => !placed.has(c));
      conds.push(next); placed.add(next);
    }
    for (const c of conds) for (const b of [...ctx.values()].filter(v => v.cond === c).sort((x, y) => stateRank(x.state) - stateRank(y.state))) { blocks.push({ ...b, section }); jobs.push(b.decls); }
  }
  const baseGroups = new Map(), specOf = sel => (sel.startsWith('*') ? 0 : 1);
  for (const [sel, props] of Object.entries(base)) {
    const k = specOf(sel) + JSON.stringify(Object.entries(props).sort());
    if (!baseGroups.has(k)) baseGroups.set(k, []);
    baseGroups.get(k).push(sel);
  }
  for (const [k, sels] of [...baseGroups].sort((x, y) => x[0][0] - y[0][0])) {
    blocks.push({ cond: '', sel: sels.join(', '), section: 'base', decls: [] });
    jobs.push(JSON.parse(k.slice(1)));
  }
  addBlocks('html', nodes[model.root].own, 'base', nodes[model.root]);
  addBlocks('body', nodes[model.body].own, 'base', nodes[model.body]);
  for (const c of classes) addBlocks('.' + c.name, c.own, c.section, c.members[0]);

  const frames = Object.entries(model.keyframes).filter(([name]) => jobs.some(j => j.some(([p, v]) => p === 'animation-name' && v.split(/,\s*/).includes(name))));
  const frameStart = jobs.length;
  for (const [, list] of frames) for (const f of list) jobs.push(f.decls.filter(d => !d.value.includes('var(')).map(d => [d.prop, d.value]));
  const combined = (await helper.evaluate(combineInPage, jobs)).map(decls => decls
    .map(([p, v]) => [p, v === 'initial' && /^border.*style$/.test(p) ? 'none' : tidy(v)]).sort((a, b) => (a[0].startsWith('-') - b[0].startsWith('-')) || rank(a[0]) - rank(b[0])));
  blocks.forEach((b, i) => {
    const collapse = combined[i].some(([p]) => p === 'white-space-collapse');
    b.decls = combined[i].map(([p, v]) => (p === 'text-wrap-mode' && v === 'nowrap' && !collapse ? ['white-space', v] : [p, v])).filter(([p, v]) => !(v === 'initial' && !b.cond && !b.state && NOISE.test(p)) && p !== '-webkit-tap-highlight-color' && p !== '-webkit-text-size-adjust');
  });

  // ---------- colour and font variables ----------
  const vars = makeVariables(blocks, model.tokens);

  // ---------- write style.css ----------
  const rule = (b, pad = '') => `${pad}${b.sel} {\n${b.decls.map(([p, v]) => `${pad}  ${p}: ${v};`).join('\n')}\n${pad}}`;
  const heading = t => `/* ---------- ${t} ---------- */`;
  const pretty = s => s.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
  let css = [];
  if (model.fonts.length) css.push(heading('Fonts'), ...model.fonts.map(f => `@font-face {\n${f.map(([p, v]) => `  ${p}: ${v};`).join('\n')}\n}`));
  if (vars.length) css.push(heading('Variables'), `:root {\n${vars.map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}`);
  const sections = ['base', 'shared', ...new Set(styled.map(n => n.section))];
  for (const s of sections) {
    const mine = blocks.filter(b => b.section === s && b.decls.length); if (!mine.length) continue;
    css.push(heading(pretty(s)));
    css.push(...mine.filter(b => !b.cond).map(b => rule(b)));
    // Media queries are shared inside a section as long as every class keeps its own order.
    const media = [], at = new Map();
    for (const b of mine.filter(x => x.cond)) {
      const owner = b.sel.split(/[\s:]/).filter(x => x.startsWith('.')).pop() || b.sel, from = at.get(owner) ?? 0;
      let i = media.findIndex((m, j) => j >= from && m.cond === b.cond);
      if (i < 0) { media.push({ cond: b.cond, list: [] }); i = media.length - 1; }
      media[i].list.push(b); at.set(owner, i);
    }
    for (const m of media) {
      const conds = m.cond.split(' && ');
      const merged = conds.every(c => c.startsWith('@media') && !c.includes(',')) ? ['@media ' + conds.map(c => c.slice(7)).join(' and ')] : conds;
      css.push(merged.map((c, i) => '  '.repeat(i) + c + ' {').join('\n') + '\n' + m.list.map(b => rule(b, '  '.repeat(merged.length))).join('\n\n') + '\n' + merged.map((c, i) => '  '.repeat(merged.length - 1 - i) + '}').join('\n'));
    }
  }
  if (Object.keys(model.reducedMotion || {}).length) {
    css.push(heading('Visitors who turned animations off'), `@media (prefers-reduced-motion: reduce) {\n  *, *::before, *::after {\n${Object.entries(model.reducedMotion).map(([p, v]) => `    ${p}: ${v} !important;`).join('\n')}\n  }\n}`);
  }
  if (frames.length) {
    css.push(heading('Animations')); let i = frameStart;
    for (const [name, list] of frames) css.push(`@keyframes ${name} {\n${list.map(f => rule({ sel: f.key, decls: combined[i++] }, '  ')).join('\n')}\n}`);
  }
  css = css.join('\n\n').replace(/asset:/g, '../assets/') + '\n';

  // ---------- write index.html ----------
  // React and others split one sentence into several text nodes.
  for (const n of order) n.children = n.children.reduce((l, c) => { if (typeof c === 'string' && typeof l.at(-1) === 'string') l[l.length - 1] += c; else l.push(c); return l; }, []);
  const comp = n => Object.values(model.computed).map(c => c[n.id]?.s).filter(Boolean);
  const blocky = n => { const c = comp(n); return c.length > 0 && c.every(s => s.display === 'none' || (!/^(inline|contents)/.test(s.display) && s.float === 'none' && !/absolute|fixed/.test(s.position))); };
  const boxes = n => { const c = comp(n); return c.length > 0 && c.every(s => /flex|grid/.test(s.display)); };
  const isPre = n => comp(n).some(s => /pre|break-spaces/.test(s['white-space'])) || n.outTag === 'textarea';
  // Attributes the CSS reads with attr() (glyphs drawn by ::before from a data-* value) stay on the element.
  const readByCss = new Set(order.flatMap(n => Object.values(n.entries || {}).flatMap(props => Object.values(props).flatMap(l => l.flatMap(x =>
    [...String(x.value).matchAll(/\battr\(\s*([\w-]+)/g)].map(m => m[1].toLowerCase()))))).filter(k => !/^(on|class$|style$|id$)/.test(k)));
  function attrs(n) {
    const a = {};
    if (n.idUsed) a.id = n.attrs.id;
    if (n.cls?.length) a.class = n.cls.join(' ');
    for (const [k, v] of Object.entries(n.attrs)) {
      if (v === undefined || k === 'class' || k === 'style' || k === 'id') continue;
      if (n.svg) { if (!/^(data-|on|xmlns:|version$|xml:)/.test(k) && !(k === 'xmlns')) a[k === 'xlink:href' ? 'href' : k] = v; }
      else if (k === 'name' && !/^(a|button|input|select|textarea|form|fieldset|output|map|img|slot)$/.test(n.outTag)) continue;
      else if ((KEEP.has(k) || k.startsWith('aria-') || readByCss.has(k)) && !(k === 'value' && n.outTag === 'div')) a[k] = v;
    }
    if (n.svg && n.attrs.id) a.id = n.attrs.id;
    if (n.outTag === 'img') a.alt ??= '';
    if (/^\s*javascript:/i.test(a.href || '')) a.href = '#';
    if (debug) a['data-rc'] = n.id;
    return Object.entries(a).map(([k, v]) => (v === '' && k !== 'alt' && k !== 'value' && k !== 'href' ? ` ${k}` : ` ${k}="${escAttr(hex(String(v))).replace(/asset:/g, 'assets/')}"`)).join('');
  }
  function html(n, pad) {
    const open = `<${n.outTag}${attrs(n)}`;
    if (VOID.has(n.outTag)) return open + '>';
    if (n.svg && !n.children.some(c => typeof c === 'number' || c.trim())) return open + (n.tag === 'svg' ? '></svg>' : ' />');
    const close = `</${n.outTag}>`;
    if (isPre(n)) return `${open}>${n.outTag === 'pre' && /^\n/.test(n.children[0] || '') ? '\n' : ''}${n.children.map(c => (typeof c === 'string' ? esc(c) : html(nodes[c], ''))).join('')}${close}`;
    const svgFree = n.svg && !/^(text|tspan|title|style)$/.test(n.tag), parentFree = boxes(n) || svgFree || /^(table|tbody|thead|tfoot|tr|ul|ol|select|picture|dl)$/.test(n.outTag);
    const inner = pad + '  ', items = []; let space = false;
    for (const c of n.children) {
      if (typeof c === 'string') {
        const t = c.replace(/[ \t\r\n\f]+/g, ' ');
        if (t === ' ' || t === '') { space ||= t === ' '; continue; }
        items.push({ text: esc(t.trim().length ? t.replace(/^ | $/g, '') : t), sp: space || t[0] === ' ' }); space = t.endsWith(' ');
      } else { const k = nodes[c]; items.push({ node: k, block: blocky(k), sp: space }); space = false; }
    }
    if (!items.length) return `${open}>${space && !blocky(n) ? ' ' : ''}${close}`;
    const edge = blocky(n) || svgFree;
    const free = (a, b) => parentFree || a?.block || b?.block || (b ? b.sp : space) || (edge && (!a || !b));
    const strings = items.map(i => i.text ?? html(i.node, inner));
    const long = strings.join(' ').length + open.length > 120;
    if (!items.some(i => i.block) && !strings.some(s => s.includes('\n')) && (items.length === 1 && items[0].text != null || !long) && !(items.length > 1 && parentFree)) {
      return `${open}>${!edge && items[0].sp ? ' ' : ''}${strings.map((s, i) => (i && items[i].sp ? ' ' : '') + s).join('')}${!edge && space ? ' ' : ''}${close}`;
    }
    let out = open + '>';
    items.forEach((it, i) => {
      if (free(items[i - 1], it)) out += (it.node?.isSection && !n.svg ? `\n\n${inner}<!-- ${pretty(it.node.section)} -->` : '') + `\n${inner}`;
      out += strings[i];
    });
    return out + (free(items.at(-1), null) ? `\n${pad}` : '') + close;
  }
  const js = writeScript(model);
  const page = `${model.quirks ? '' : '<!DOCTYPE html>\n'}<html lang="${escAttr(model.lang)}"${nodes[model.root].attrs.dir ? ` dir="${escAttr(nodes[model.root].attrs.dir)}"` : ''}${debug ? ` data-rc="${model.root}"` : ''}>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(model.title)}</title>${model.description ? `\n  <meta name="description" content="${escAttr(model.description)}">` : ''}${/^asset:/.test(model.icon) ? `\n  <link rel="icon" href="${model.icon.replace('asset:', 'assets/')}">` : ''}
  <link rel="stylesheet" href="css/style.css">${js ? '\n  <script src="js/main.js" defer></script>' : ''}
</head>
${html(nodes[model.body], '')}
</html>
`;
  return { html: page, css, js };
}

// The scroll behaviour seen on the original page, as a short plain script.
function writeScript(model) {
  const parts = [writeScrolling(model), writeMouse(model), writeReveal(model), writeText(model), writeScrub(model), writeFollow(model), writeToTop(model), writeDismiss(model)].filter(Boolean).map(p => p.trimEnd());
  return parts.length ? parts.join('\n\n') + '\n' : '';
}

// Boxes whose glow follows the mouse. The site wrote the mouse position into CSS variables, and so does this.
function writeMouse({ behaviours, nodes, body }) {
  const boxes = behaviours.filter(b => b.mouse && nodes[b.id]?.cls?.length);
  if (!boxes.length) return '';
  const find = locate(nodes, body);
  return `// These boxes light up where the mouse is. They tell their parts the mouse position through CSS variables.
const mouseBoxes = [
${boxes.map(b => `  [${find(b.id)}, ${JSON.stringify(b.vars.map(v => [v.name, v.axis, v.unit]))}],`).join('\n')}
].filter(([box]) => box);

for (const [box, vars] of mouseBoxes) {
  box.addEventListener('pointermove', event => {
    const r = box.getBoundingClientRect();
    for (const [name, axis, unit] of vars) {
      const at = axis === 'x' ? event.clientX - r.left : event.clientY - r.top, size = axis === 'x' ? r.width : r.height;
      box.style.setProperty(name, unit === '%' ? \`\${at / size * 100}%\` : unit === 'px' ? \`\${at}px\` : String(at / size));
    }
  });
}
`;
}

// Parts that slide or fade in the first time they come into view, as on the original.
function writeReveal({ behaviours, nodes, body }) {
  const scrolled = new Set(behaviours.filter(b => b.scene || b.page).flatMap(b => b.items.map(i => i.id)));
  const items = behaviours.filter(b => b.reveal).flatMap(b => b.items).filter(i => nodes[i.id]?.cls?.length && !scrolled.has(i.id));
  if (!items.length) return '';
  const find = locate(nodes, body);
  return `// Parts that slide, fade or light up the first time they are scrolled to. Each starts as it waited on the original.
// A part with a line comes in when its top reaches that far down the screen (0.5 is the middle), the rest as soon as they show.
const comingIn = [
${items.map(i => `  [${find(i.id)}, ${JSON.stringify(i.from)}${i.line !== undefined ? `, ${i.line}` : ''}],`).join('\n')}
].filter(([element]) => element);

function bringIn(element, from) {
  // Its own transition if it has one, otherwise a gentle one.
  element.style.removeProperty('transition');
  const own = getComputedStyle(element).transitionDuration.split(', ').some(time => parseFloat(time) > 0);
  if (!own) element.style.transition = 'opacity 0.6s ease-out, transform 0.6s ease-out, filter 0.6s ease-out';
  for (const property of Object.keys(from)) element.style.removeProperty(property);
  if (!own) element.addEventListener('transitionend', () => element.style.removeProperty('transition'), { once: true });
}

// A part that waits pushed out of a box that clips it (a letter under a line) never shows by itself, so its box is watched.
const waitingIn = new Map();
const watcher = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    watcher.unobserve(entry.target);
    for (const [element, from] of waitingIn.get(entry.target)) bringIn(element, from);
  }
}, { threshold: 0.1 });

let waitingForLine = [];
function checkLines() {
  waitingForLine = waitingForLine.filter(([element, from, line]) => {
    if (element.getBoundingClientRect().top > line * innerHeight) return true;
    bringIn(element, from);
    return false;
  });
}

for (const [element, from, line] of comingIn) {
  element.style.transition = 'none'; // waits as it is, without easing there
  for (const [property, value] of Object.entries(from)) element.style.setProperty(property, value);
  if (line === undefined) {
    // The nearest box (up to three levels up) that clips it: a letter under a line is watched through that box.
    let box = element;
    for (let up = element.parentElement, i = 0; up && up !== document.body && i < 3; up = up.parentElement, i++) {
      const clip = getComputedStyle(up);
      if (/hidden|clip/.test(clip.overflowX + clip.overflowY)) { box = up; break; }
    }
    if (!waitingIn.has(box)) { waitingIn.set(box, []); watcher.observe(box); }
    waitingIn.get(box).push([element, from]);
  }
  else waitingForLine.push([element, from, line]);
}
if (waitingForLine.length) {
  addEventListener('scroll', checkLines, { passive: true });
  requestAnimationFrame(checkLines);
}
`;
}

// Notices fixed to the screen that close when one of their buttons is pressed, as on the original.
function writeDismiss({ behaviours, nodes, body }) {
  const items = behaviours.filter(b => b.dismiss).flatMap(b => b.items).filter(i => nodes[i.id]?.cls?.length)
    .map(i => ({ ...i, buttons: i.buttons.filter(id => nodes[id]?.cls?.length) })).filter(i => i.buttons.length);
  if (!items.length) return '';
  const find = locate(nodes, body);
  return `// Notices fixed to the screen (a cookie banner) that close when one of their buttons is pressed, as on the original.
// The choice is remembered on this page, so a closed notice stays closed.
const notices = [
${items.map(i => `  [${find(i.id)}, [${i.buttons.map(find).join(', ')}]],`).join('\n')}
].filter(([notice]) => notice);

notices.forEach(([notice, buttons], k) => {
  const key = \`closed-notice-\${k}:\${location.pathname}\`;
  try { if (localStorage.getItem(key)) notice.style.display = 'none'; } catch {}
  for (const button of buttons) button?.addEventListener('click', event => {
    event.preventDefault();
    notice.style.display = 'none';
    try { localStorage.setItem(key, '1'); } catch {}
  });
});
`;
}

// Buttons that take the page back to the top.
function writeToTop({ behaviours, nodes, body }) {
  const items = behaviours.filter(b => b.toTop).flatMap(b => b.items).filter(i => nodes[i.id]?.cls?.length);
  if (!items.length) return '';
  const find = locate(nodes, body);
  return `// Buttons that take the page back to the top.
for (const button of [${items.map(i => find(i.id)).join(', ')}]) {
  button?.addEventListener('click', event => {
    event.preventDefault();
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}
`;
}

// Text that changes by itself on the original.
function writeText({ behaviours, nodes, body }) {
  const items = behaviours.filter(b => b.text).flatMap(b => b.items).filter(i => nodes[i.id]?.cls?.length);
  if (!items.length) return '';
  const find = locate(nodes, body);
  return `// Text that changes by itself. Each step is [the text, how long it stays in milliseconds].
const changingTexts = [
${items.map(i => `  [${find(i.id)}, ${JSON.stringify(i.steps)}],`).join('\n')}
].filter(([element]) => element);

for (const [element, steps] of changingTexts) {
  // The text goes in the innermost element that holds it, so its styling stays.
  let target = element;
  while (target.children.length === 1 && ![...target.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) target = target.children[0];
  let i = Math.max(0, steps.findIndex(([text]) => text === element.textContent.replace(/\\s+/g, ' ').trim()));
  const next = () => { i = (i + 1) % steps.length; target.textContent = steps[i][0]; setTimeout(next, steps[i][1]); };
  setTimeout(next, steps[i][1]);
}
`;
}

// Videos whose frame follows the mouse.
function writeScrub({ behaviours, nodes, body }) {
  const items = behaviours.filter(b => b.scrub && nodes[b.id]?.cls?.length);
  if (!items.length) return '';
  const find = locate(nodes, body);
  return `// Videos whose frame follows the mouse across the window, so the figure in them turns to look along.
// Each step is [mouse position as a share of the window width, the time in the video in seconds].
const followingVideos = [
${items.map(b => `  [${find(b.id)}, ${JSON.stringify(b.steps)}],`).join('\n')}
].filter(([video]) => video instanceof HTMLVideoElement);

let mouseShare = 0.5;
addEventListener('pointermove', event => { mouseShare = event.clientX / innerWidth; }, { passive: true });

function timeFor(steps, share) {
  const next = steps.findIndex(([at]) => at > share);
  if (next <= 0) return steps[next < 0 ? steps.length - 1 : 0][1];
  const [a, from] = steps[next - 1], [b, to] = steps[next];
  return from + (to - from) * (share - a) / (b - a);
}

for (const [video, steps] of followingVideos) {
  video.pause();
  let now = null;
  const follow = () => {
    const wanted = timeFor(steps, mouseShare);
    // Eases there, and waits for the last frame to show before asking for the next.
    if (video.readyState >= 1 && !video.seeking) {
      now = now === null ? wanted : now + (wanted - now) * 0.16;
      if (Math.abs(video.currentTime - now) > 0.01) video.currentTime = now;
    }
    requestAnimationFrame(follow);
  };
  follow();
}
`;
}

// Parts that follow the mouse over their box, ease after it and tilt while they move.
function writeFollow({ behaviours, nodes, body }) {
  const items = behaviours.filter(b => b.follow && nodes[b.id]?.cls?.length && (b.area === null || nodes[b.area]?.cls?.length));
  if (!items.length) return '';
  const find = locate(nodes, body);
  const pair = v => (v ? `[${v.a}, ${v.b}]` : 'null');
  return `// Parts that follow the mouse over their box. x and y are [a, b]: the part goes to a * the mouse position in the
// box + b, in px (null: that way it stays where it is). It tilts by tilt degrees for each px/s of speed, at most 12.
// With the mouse away it drifts between two places in a round of so many seconds, or goes back to where it rests.
const followers = [
${items.map(b => `  { element: ${find(b.id)}, box: ${b.area === null ? 'null' : find(b.area)}, x: ${pair(b.x)}, y: ${pair(b.y)}, rest: [${b.tx}, ${b.ty}], turn: ${b.rest}, tilt: ${b.tilt}, tiltEase: ${b.tiltEase}, tiltBySpeed: ${b.tiltBySpeed}, drift: ${b.idle ? `{ axis: '${b.idle.axis}', from: ${b.idle.lo}, to: ${b.idle.hi}, seconds: ${b.idle.period} }` : 'null'} },`).join('\n')}
].filter(follower => follower.element);

const driftAt = ({ from, to, seconds }, now) => from + (to - from) * (0.5 + 0.5 * Math.sin(now / 1000 / seconds * 2 * Math.PI));

for (const { element, box, x, y, rest, turn: restTurn, tilt, tiltEase, tiltBySpeed, drift } of followers) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) break;
  let mouse = null, at = [...rest], turn = restTurn, last = performance.now();
  // A part with no box of its own follows the mouse over the whole window.
  const over = box || document.documentElement;
  over.addEventListener('pointermove', event => {
    const r = box ? box.getBoundingClientRect() : { left: 0, top: 0 };
    mouse = [event.clientX - r.left, event.clientY - r.top];
  }, { passive: true });
  over.addEventListener('pointerleave', () => { mouse = null; });
  if (drift) at[drift.axis === 'x' ? 0 : 1] = driftAt(drift, last);

  const move = now => {
    const seconds = Math.min(0.1, (now - last) / 1000), was = [...at];
    last = now;
    const to = [...rest];
    if (mouse) {
      if (x) to[0] = x[0] * mouse[0] + x[1];
      if (y) to[1] = y[0] * mouse[1] + y[1];
    } else if (drift) to[drift.axis === 'x' ? 0 : 1] = driftAt(drift, now);
    const ease = 1 - 0.88 ** (seconds * 60);
    at = at.map((value, i) => value + (to[i] - value) * ease);
    // Tilts while it moves, and settles back when it stops.
    if (seconds > 0) {
      const speed = (tiltBySpeed ? Math.hypot(at[0] - was[0], at[1] - was[1]) : x ? at[0] - was[0] : at[1] - was[1]) / seconds;
      turn += (restTurn + Math.max(-12, Math.min(12, speed * tilt)) - turn) * (1 - (1 - tiltEase) ** (seconds * 60));
    }
    element.style.transform = \`translate3d(\${at[0].toFixed(2)}px, \${at[1].toFixed(2)}px, 0) rotate(\${turn.toFixed(2)}deg)\`;
    requestAnimationFrame(move);
  };
  requestAnimationFrame(move);
}
`;
}

// How main.js finds an element: by its classes, and by its place among elements with the same classes.
function locate(nodes, body) {
  const order = [];
  const walk = id => { for (const c of nodes[id]?.children || []) if (typeof c === 'number' && nodes[c]) { order.push(c); walk(c); } };
  walk(body);
  return id => {
    const want = nodes[id].cls, same = order.filter(o => want.every(c => nodes[o].cls?.includes(c))), sel = '.' + want.join('.');
    return same.length > 1 ? `document.querySelectorAll('${sel}')[${same.indexOf(id)}]` : `document.querySelector('${sel}')`;
  };
}

function writeScrolling({ behaviours, nodes, body }) {
  const list = behaviours.filter(b => !b.scene && !b.page && !b.spy && !b.mouse && !b.reveal && !b.text && !b.scrub && !b.follow && nodes[b.id]?.cls?.length);
  const pinned = behaviours.filter(b => b.scene && nodes[b.id]?.cls?.length && nodes[b.pin]?.cls?.length)
    .map(b => ({ ...b, items: b.items.filter(i => nodes[i.id]?.cls?.length) })).filter(b => b.items.length);
  const whole = behaviours.filter(b => b.page).map(b => ({ ...b, items: b.items.filter(i => nodes[i.id]?.cls?.length) })).filter(b => b.items.length);
  const spies = behaviours.filter(b => b.spy).map(b => ({ ...b, items: b.items.filter(i => nodes[i.id]?.cls?.length) })).filter(b => b.items.length);
  const scenes = [...spies.map(b => writeSpy(b, nodes, body)), ...whole.map(b => writeScene(b, nodes, 'page', body)), ...pinned.map((b, i) => writeScene(b, nodes, `scene${pinned.length > 1 ? i + 1 : ''}`, b.id))];
  const SCENE_HELPERS = [whole.length && PLAY_PAGE, pinned.length && PLAY_SCENE, (whole.length || pinned.length) && VALUE_AT].filter(Boolean).join('\n\n');
  if (!list.length && !scenes.length) return '';
  if (!list.length) return `${scenes.map(s => s.query).join('\n\n')}

${SCENE_HELPERS}

function onScroll() {
${scenes.map(s => s.step).join('\n')}
}

addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll);
onScroll();
`;
  const parts = list.map((b, i) => {
    const name = `element${list.length > 1 ? i + 1 : ''}`, steps = [];
    if (b.scrolled) steps.push(`  // Changes its look after ${b.on}px, and changes back above ${b.off}px.
  if (y > ${b.on}) ${name}.classList.add('is-scrolled');
  else if (y <= ${b.off}) ${name}.classList.remove('is-scrolled');`);
    if (b.hidden) steps.push(`  // Hides while scrolling down, returns while scrolling up.
  if (y <= ${b.hideAfter} || y < lastY - 4) ${name}.classList.remove('is-hidden');
  else if (y > lastY + 4) ${name}.classList.add('is-hidden');`);
    if (b.progress) steps.push(`  // Fills up as the page is read.
  ${name}.style.transform = \`scaleX(\${y / Math.max(1, document.documentElement.scrollHeight - innerHeight)})\`;`);
    if (b.fade) steps.push(`  // Fades along the page.
  ${name}.style.opacity = between(${name}Fade, y / Math.max(1, document.documentElement.scrollHeight - innerHeight));`);
    return { query: `const ${name} = document.querySelector('.${nodes[b.id].cls.join('.')}');${b.fade ? `\n// How visible it is along the page: [part of the page that was read, opacity]\nconst ${name}Fade = ${JSON.stringify(b.fade).replace(/,/g, ', ')};` : ''}`, steps: steps.join('\n') };
  });
  return `${parts.map(p => p.query).join('\n')}${scenes.length ? `\n\n${scenes.map(s => s.query).join('\n\n')}\n\n${SCENE_HELPERS}\n` : ''}
let lastY = scrollY;
${list.some(b => b.fade) ? `
// The value at a point between two steps of a list.
function between(steps, at) {
  const i = Math.max(1, steps.findIndex(([part]) => part >= at)), [a, from] = steps[i - 1], [b, to] = steps[i];
  return from + (to - from) * Math.min(1, Math.max(0, (at - a) / (b - a)));
}
` : ''}
function onScroll() {
  const y = scrollY;

${parts.map(p => p.steps).join('\n\n')}

  if (Math.abs(y - lastY) > 4) lastY = y;${scenes.length ? `\n\n${scenes.map(s => s.step).join('\n')}` : ''}
}

addEventListener('scroll', onScroll, { passive: true });${scenes.length ? `\naddEventListener('resize', onScroll);` : ''}
onScroll();
`;
}

// One pinned scene, or the whole page: where its parts are, and their values along the way.
function writeScene(b, nodes, name, root) {
  const selector = id => '.' + nodes[id].cls.join('.');
  // Elements inside the scene in page order, to tell apart the ones that share a class.
  const order = [];
  const walk = id => { for (const c of nodes[id]?.children || []) if (typeof c === 'number' && nodes[c]) { order.push(c); walk(c); } };
  walk(root);
  const where = b.page ? 'document' : name;
  const find = id => {
    const want = nodes[id].cls, same = order.filter(o => want.every(c => nodes[o].cls?.includes(c)));
    return same.length > 1 ? `${where}.querySelectorAll('${selector(id)}')[${same.indexOf(id)}]` : `${where}.querySelector('${selector(id)}')`;
  };
  const rows = b.items.map(i => `  { element: ${find(i.id)}, property: '${i.prop}', ${i.value ? `value: ${JSON.stringify(i.value)}, ` : ''}steps: ${JSON.stringify(i.steps).replace(/,/g, ', ')}${i.smooth ? ', smooth: true' : ''} },`);
  if (b.page) return {
    query: `// Parts that change while the page is scrolled.
// Each step is [how many screens the page was scrolled, then the numbers for the # marks].
const pageParts = [
${rows.join('\n')}
].filter(part => part.element);`,
    step: '  playPage(pageParts);',
  };
  return {
    query: `// A part that stays on screen while its section is scrolled, and changes on the way.
// Each step is [how far the section was scrolled, from 0 to 1, then the numbers for the # marks].
const ${name} = document.querySelector('${selector(b.id)}');
const ${name}Pin = ${name}?.querySelector('${selector(b.pin)}');
const ${name}Parts = ${name} ? [
${rows.join('\n')}
].filter(part => part.element) : [];`,
    step: `  if (${name}Pin) playScene(${name}, ${name}Pin, ${name}Parts);`,
  };
}

// Menu links that are marked while their part of the page is on screen.
function writeSpy(b, nodes, body) {
  const order = [];
  const walk = id => { for (const c of nodes[id]?.children || []) if (typeof c === 'number' && nodes[c]) { order.push(c); walk(c); } };
  walk(body);
  const find = id => {
    const want = nodes[id].cls, same = order.filter(o => want.every(c => nodes[o].cls?.includes(c))), sel = '.' + want.join('.');
    return same.length > 1 ? `document.querySelectorAll('${sel}')[${same.indexOf(id)}]` : `document.querySelector('${sel}')`;
  };
  return {
    query: `// Menu links, and the stretches of the page (in pixels scrolled) where the original marks each one.
const menuLinks = [
${b.items.map(i => `  [${find(i.id)}, ${JSON.stringify(i.ranges || [])}],`).join('\n')}
].filter(([link]) => link);

function markMenu() {
  const y = scrollY;
  for (const [link, stretches] of menuLinks) link.classList.toggle('is-active', stretches.some(([from, to]) => y >= from && y < to));
}`,
    step: '  markMenu();',
  };
}

const PLAY_PAGE = `function playPage(parts) {
  const at = scrollY / innerHeight;
  for (const part of parts) setPart(part, at);
}`;

const PLAY_SCENE = `// How far a scene has been scrolled: 0 when its pinned part starts to stay, 1 when it leaves.
function playScene(scene, pin, parts) {
  const box = scene.getBoundingClientRect(), top = parseFloat(getComputedStyle(pin).top) || 0;
  const at = (top - box.top) / Math.max(1, box.height - pin.offsetHeight);
  for (const part of parts) setPart(part, at);
}`;

const VALUE_AT = `// Shows a part as it is at this point. Parts marked smooth glide there over a few frames, as on the original.
function setPart(part, at) {
  if (!part.smooth) return part.element.style.setProperty(part.property, valueAt(part, at));
  part.target = at;
  if (part.now === undefined) part.now = at;
  if (part.gliding) return;
  part.gliding = true;
  requestAnimationFrame(function glide() {
    part.now += (part.target - part.now) * 0.12;
    if (Math.abs(part.target - part.now) < 0.0005) part.now = part.target;
    part.element.style.setProperty(part.property, valueAt(part, part.now));
    if (part.now !== part.target) requestAnimationFrame(glide);
    else part.gliding = false;
  });
}

// The value at a point along the steps. Numbers are blended, other values change at their step.
function valueAt({ value, steps }, at) {
  const next = steps.findIndex(([part]) => part > at);
  if (!value) return String(steps[next < 0 ? steps.length - 1 : Math.max(0, next - 1)][1]);
  if (next <= 0) return fill(value, steps[next < 0 ? steps.length - 1 : 0].slice(1));
  const [a, ...from] = steps[next - 1], [b, ...to] = steps[next], k = (at - a) / (b - a);
  return fill(value, from.map((n, i) => n + (to[i] - n) * k));
}

function fill(value, numbers) {
  let i = 0;
  return value.replace(/#/g, () => Math.round(numbers[i++] * 1000) / 1000);
}`;

function makeVariables(blocks, tokens) {
  const COLOR = /#[0-9a-f]{3,8}\b|(?:rgba|oklch|oklab|lab|lch|hsla?|color)\((?:[^()]|\([^()]*\))*\)/gi;
  const stats = new Map(), fonts = new Map();
  for (const b of blocks) for (const [p, v] of b.decls) {
    if (p === 'font-family' && v.length > 12 && v !== 'inherit') fonts.set(v, (fonts.get(v) || 0) + 1);
    for (const c of v.replace(/url\("[^"]*"\)/g, '').match(COLOR) || []) {
      const s = stats.get(c) || { n: 0, use: {} }; s.n++;
      const u = p === 'color' ? 'text' : p.startsWith('background') ? 'background' : /border|outline/.test(p) ? 'border' : 'other';
      s.use[u] = (s.use[u] || 0) + 1; stats.set(c, s);
    }
  }
  const author = {};
  for (const [name, v] of Object.entries(tokens)) {
    const value = hex(v), short = name.slice(2);
    if (/^(tw|wp|bs|swiper|chakra|mantine)-|[A-Z0-9]{5,}|\d{4,}|--|docsearch|DocSearch/.test(short) || short.length > 28) continue;
    if (!author[value] || short.length < author[value].length) author[value] = short;
  }
  const taken = new Set(), names = new Map(), out = [];
  const unique = n => { let u = n, i = 2; while (taken.has(u)) u = `${n}-${i++}`; taken.add(u); return u; };
  const top = [...stats].filter(([, s]) => s.n >= 2).sort((a, b) => b[1].n - a[1].n).slice(0, 24);
  for (const [value, s] of top) {
    const use = Object.entries(s.use).sort((a, b) => b[1] - a[1])[0][0];
    const role = use !== 'other' && !taken.has('--color-' + use) ? use : hue(value);
    const name = unique('--' + (author[value] ? author[value].toLowerCase().replace(/[^a-z0-9-]/g, '-') : 'color-' + role));
    names.set(value, name); out.push([name, value]);
  }
  for (const b of blocks) for (const d of b.decls) if (!d[1].includes('url(')) d[1] = d[1].replace(COLOR, c => (names.has(c) ? `var(${names.get(c)})` : c));
  [...fonts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([v], i) => {
    const name = unique(/monospace/i.test(v) ? '--font-mono' : ['--font-main', '--font-heading', '--font-accent', '--font-extra'][i]);
    out.push([name, v]); for (const b of blocks) for (const d of b.decls) if (d[0] === 'font-family' && d[1] === v) d[1] = `var(${name})`;
  });
  return out;
}

function hue(c) {
  let r, g, b;
  const h = c.match(/^#([0-9a-f]+)$/i);
  if (h) { const s = h[1].length < 6 ? [...h[1]].map(x => x + x).join('') : h[1]; [r, g, b] = [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)); }
  else { const m = c.match(/^rgba\((\d+), (\d+), (\d+)/); if (!m) return 'accent'; [r, g, b] = m.slice(1).map(Number); }
  const soft = c.startsWith('rgba') ? '-soft' : '', max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max - min < 24) return (l > 250 ? 'white' : l < 12 ? 'black' : l > 190 ? 'gray-light' : l > 90 ? 'gray' : 'gray-dark') + soft;
  let a = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  a = (a * 60 + 360) % 360;
  const name = a < 15 || a >= 345 ? 'red' : a < 45 ? 'orange' : a < 70 ? 'yellow' : a < 165 ? 'green' : a < 195 ? 'teal' : a < 255 ? 'blue' : a < 290 ? 'purple' : 'pink';
  return name + (l > 200 ? '-light' : l < 70 ? '-dark' : '') + soft;
}
