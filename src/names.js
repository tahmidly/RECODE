// Picks human class names. Reuses the author's names when they mean something,
// otherwise names an element by its section and role (hero-title, features-card, nav-link).

const UTILITY = new RegExp('^(' + [
  '-?[mp][trblxyse]?-', '(min-|max-)?[wh]-', 'text-', 'bg-', 'font-', 'leading-', 'tracking-', 'flex', 'inline', 'block$', 'hidden', 'grid',
  'cols?-', 'col$', 'rows?-', 'row$', 'gap-', 'space-', 'items-', 'justify-', 'self-', 'content-', 'place-', 'order-', 'rounded', 'border', 'shadow',
  'opacity-', 'z-', '-?(top|left|right|bottom|inset)-', 'absolute', 'relative', 'fixed', 'sticky', 'static', 'overflow-', 'object-', 'cursor-',
  'select-', 'pointer-', 'transition', 'duration-', 'ease-', 'delay-', 'animate', 'transform', '-?translate-', 'scale-', '-?rotate-', 'sr-only', 'not-',
  'group', 'peer', 'ring', 'outline', 'divide-', 'list-', 'align', 'whitespace-', 'break-', 'truncate', 'uppercase', 'lowercase', 'capitalize', 'italic',
  'underline', 'no-', 'antialiased', 'd-', 'float-', 'clearfix', 'position-', 'f[ws]-', 'img-fluid', 'js-', 'is-', 'has-', 'u-', 'size-', 'basis-',
  'grow', 'shrink', 'aspect-', 'backdrop-', 'fill-', 'stroke-', '(from|to|via)-', 'line-clamp', 'tabular', 'isolate', 'aos', 'lazy', 'loaded', 'visible',
  'open$', 'show$', 'active', 'current', 'selected', 'disabled', 'entered', 'wp-image', 'post-\\d', 'odd$', 'even$', 'first$', 'last$', 'notranslate', 'dark$', 'light$',
].join('|') + ')');
const GENERATED = /^(css|sc|jsx|svelte|astro|framer|chakra|mui|makestyles|e-con|elementor-element|styled|emotion|data)-/i;
const SHORT_OK = new Set(['btn', 'nav', 'top', 'box', 'tag', 'img', 'cta', 'faq', 'bar', 'tab', 'map', 'ad', 'card', 'logo']);
const STOP = new Set('the a an and or of to for in on with your our you we is are it its that this from by at as be how what why all more'.split(' '));

export const kebab = s => s
  .replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^a-zA-Z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();

export function slug(text, words = 3) {
  const list = kebab(text.normalize('NFKD').replace(/[̀-ͯ'’]/g, '')).split('-').filter(w => w && !STOP.has(w));
  return list.slice(0, words).join('-').slice(0, 28).replace(/^[\d-]+|-$/g, '');
}

function clean(token) {
  if (/[:[\]/!@%.&]/.test(token) || GENERATED.test(token)) return '';
  let t = token;
  const mod = t.match(/^([A-Za-z][\w-]*?)_{1,2}([A-Za-z][A-Za-z0-9-]*?)__?[-\w]{4,8}$/); // Hero_title__a1B2c
  const vite = t.match(/^_([A-Za-z][A-Za-z0-9-]*)_[a-z0-9]{4,7}_\d+$/); //                   _title_x8a2k_12
  if (mod && /[A-Z0-9]/.test(t.slice(-6))) t = `${mod[1].replace(/(^|-)(styles?|module)(?=-|$)/gi, '')}-${mod[2]}`;
  else if (vite) t = vite[1];
  if (UTILITY.test(t)) return '';
  const k = kebab(t);
  if (!/^[a-z]/.test(k) || k.length > 34 || UTILITY.test(k)) return '';
  if (k.length < 4 && !SHORT_OK.has(k)) return '';
  for (const w of k.split('-')) {
    if (/\d{3,}/.test(w) || (/\d/.test(w) && /[a-z]/.test(w) && w.length > 4)) return ''; // hash
    if (w.length > 4 && !/[aeiouy]/.test(w)) return '';
  }
  return k;
}
export const authorNames = node => [...new Set((node.classes || []).map(clean).filter(Boolean))];

export function assignNames(model) {
  const { nodes } = model, taken = new Set();
  const kids = n => n.children.filter(c => typeof c === 'number').map(c => nodes[c]);
  const textOf = n => n.children.map(c => (typeof c === 'number' ? textOf(nodes[c]) : c)).join(' ').replace(/\s+/g, ' ').trim();
  const find = (n, test) => { for (const k of kids(n)) { if (test(k)) return k; const f = find(k, test); if (f) return f; } return null; };
  const shape = (n, d = 2) => n.outTag + (d ? `(${kids(n).map(k => shape(k, d - 1)).join()})` : '');
  const val = (n, p) => n.entries['']?.[p]?.find(x => !x.state)?.value || '';

  function sectionName(n, i) {
    const map = { header: 'header', footer: 'footer', nav: 'nav', main: 'main', aside: 'sidebar' };
    let name = map[n.outTag] || '';
    if (!name && n.attrs.id) name = clean(n.attrs.id);
    if (!name) name = authorNames(n).find(x => !/^(section|wrapper|container|content|inner|main|page)$/.test(x)) || '';
    if (!name && find(n, k => k.outTag === 'h1')) name = 'hero';
    if (!name) { const h = find(n, k => /^h[2-4]$/.test(k.outTag)); if (h) name = slug(textOf(h)); }
    if (!name && previous) name = `${previous}-content`.replace(/(-content)+$/, '-content');
    name ||= `section-${i}`;
    if (n.outTag !== 'header') previous = name;
    let u = name, k = 2; while (taken.has(u)) u = `${name}-${k++}`;
    taken.add(u); return u;
  }

  function role(n, ctx) {
    const t = n.outTag, ks = kids(n), hasText = n.children.some(c => typeof c === 'string' && c.trim());
    if (/^h[1-6]$/.test(t)) return ctx.heading ? 'subtitle' : (ctx.heading = true, 'title');
    if (t === 'a' || t === 'button') {
      const filled = /^(?!initial|transparent|rgba\(0, 0, 0, 0\)|none).+/.test(val(n, 'background-color'));
      const framed = val(n, 'border-top-style') === 'solid' && val(n, 'border-top-width') !== '0px';
      if (t === 'button' || ((filled || framed) && parseFloat(val(n, 'padding-left')) > 0)) return 'button';
      if (ks.length === 1 && /^(img|svg)$/.test(ks[0].outTag) && ctx.section === 'header') return 'logo';
      return 'link';
    }
    const fixed = { p: 'text', img: 'image', picture: 'picture', svg: 'icon', ul: 'list', ol: 'list', li: 'item', nav: 'nav', form: 'form', label: 'label',
      input: 'input', textarea: 'input', select: 'select', figure: 'figure', figcaption: 'caption', blockquote: 'quote', table: 'table', tr: 'row', td: 'cell',
      th: 'heading-cell', thead: 'table-head', tbody: 'table-body', strong: 'strong', em: 'emphasis', time: 'time', hr: 'divider', code: 'code', pre: 'code-block',
      article: 'article', aside: 'aside', span: 'label', header: 'header', footer: 'footer', dl: 'list', dt: 'term', dd: 'detail', video: 'video', iframe: 'embed' };
    if (fixed[t] && !(t === 'span' && ks.length)) return fixed[t];
    const twins = n.parent ? kids(nodes[n.parent]).filter(k => k.outTag === t && shape(k) === shape(n)).length : 0;
    if (twins > 1 && ks.length > 1) return 'card';
    if (hasText) return 'text';
    const d = val(n, 'display');
    if (/grid/.test(d)) return 'grid';
    if (val(n, 'max-width') && val(n, 'margin-left') === 'auto') return 'container';
    if (/flex/.test(d)) return val(n, 'flex-direction') === 'column' ? 'stack' : 'row';
    if (ks.length === 1 && /^(img|picture|svg)$/.test(ks[0].outTag)) return 'media';
    return ks.length ? 'content' : 'shape';
  }

  let sectionNo = 0, previous = '';
  (function visit(n, ctx) {
    if (n.isSection) ctx = { section: sectionName(n, ++sectionNo), prefix: '', heading: false };
    n.section = ctx.section;
    const own = authorNames(n);
    if (n.isSection) { n.role = 'section'; n.base = ctx.section; }
    else {
      n.role = role(n, ctx);
      n.base = own[0] || [ctx.section === 'page' ? '' : ctx.section, ctx.prefix, n.role].filter(Boolean).join('-');
      n.variants = own.slice(1);
      n.fromAuthor = !!own[0];
    }
    let inner = ctx;
    if (n.role === 'card') inner = { ...ctx, prefix: 'card', heading: false };
    else if (n.role === 'nav' && !n.isSection) inner = { ...ctx, prefix: 'nav' };
    for (const k of kids(n)) visit(k, inner);
    if (inner !== ctx) return;
  })(nodes[model.body], { section: 'page', prefix: '', heading: false });
}
