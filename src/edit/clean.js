// The one sanitiser for text that the editor puts into a page. The server decides what is kept (src/edit/ops.js),
// the browser runs the same code so what a person sees is what is saved. No imports: the preview frame gets this file as plain text.
// A tree is read through an adapter { text(n), tag(n), attr(n, name), attrs(n), kids(n) }, so it works on parse5 nodes and on browser nodes.
export const MAX_HTML = 20000;
export const TAGS = new Set('b strong i em u br a span sup sub small mark'.split(' '));
const GONE = new Set('script style template noscript iframe object embed title head svg math textarea select option audio video canvas'.split(' '));
const BLOCKS = new Set('div p li ul ol dl dt dd h1 h2 h3 h4 h5 h6 blockquote pre section article aside header footer main nav tr table figure address form'.split(' '));
const CLASS = /^[\w -]{1,80}$/, SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:']);
export const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = t => esc(t).replace(/"/g, '&quot;');
const noControl = t => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');

// An address that is safe to put in a link: http, https, mailto, tel, #fragment, or a relative one. Null for anything else.
export function safeHref(value) {
  if (typeof value !== 'string' || value.length > 2000) return null;
  const href = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  // Browsers ignore tabs, new lines and blanks of any kind inside a scheme, so the check looks at the text without them.
  const probe = value.replace(/[\u0000-\u0020\u007f-\u00a0\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u3000\ufeff]/g, '');
  const scheme = /^([a-z][a-z0-9+.-]*:)/i.exec(probe);
  if (scheme && !SCHEMES.has(scheme[1].toLowerCase())) return null;
  if (!href) return null;
  try { new URL(href, 'http://example.invalid/'); } catch { return null; }
  return href;
}
// A link address the page may keep, as the cleaned html would write it: only what a person can read in a link
const linkOf = (a, n) => { const href = safeHref(a.attr(n, 'href') ?? ''); return href && { href, blank: a.attr(n, 'target') === '_blank' }; };

// The cleaned html of the children of a node. Allowed tags stay, unknown tags turn into their text, scripts and the like vanish.
export function cleanKids(root, a) {
  let out = '', gap = false;
  const walk = n => {
    for (const c of a.kids(n)) {
      const tag = a.tag(c);
      if (tag === null) { const t = a.text(c); if (t != null) { if (gap && t) { out += '<br>'; gap = false; } out += esc(noControl(t)); } continue; }
      if (tag === '') continue; // a comment
      if (GONE.has(tag)) continue;
      if (!TAGS.has(tag)) {
        const block = BLOCKS.has(tag);
        if (block && out) gap = true;
        walk(c);
        if (block && out) gap = true;
        continue;
      }
      if (gap) { out += '<br>'; gap = false; }
      if (tag === 'br') { out += '<br>'; continue; }
      let open = `<${tag}`;
      if (tag === 'a') {
        const link = linkOf(a, c);
        if (!link) { walk(c); continue; } // a link without a safe address is only text
        open += ` href="${escAttr(link.href)}"${link.blank ? ' target="_blank"' : ''} rel="noopener noreferrer"`;
      }
      const cls = a.attr(c, 'class'); if (cls != null && CLASS.test(cls.trim())) open += ` class="${escAttr(cls.trim())}"`;
      out += `${open}>`; walk(c); out += `</${tag}>`;
    }
  };
  walk(root);
  return out;
}
// True when cleaning the children would not lose anything: only text and the allowed tags with the allowed attributes.
// A block like this can be edited in place. One with a picture, a styled box or a comment inside cannot.
export function isPlain(root, a) {
  for (const c of a.kids(root)) {
    const tag = a.tag(c);
    if (tag === null) continue;
    if (!TAGS.has(tag)) return false;
    for (const [name, value] of a.attrs(c)) {
      if (name === 'class' && CLASS.test(value.trim())) continue;
      if (tag === 'a' && (name === 'rel' || (name === 'href' && safeHref(value)) || (name === 'target' && value === '_blank'))) continue;
      return false;
    }
    if (!isPlain(c, a)) return false;
  }
  return true;
}
// Text only, for a button: no tags at all
export function plainText(root, a) {
  let out = '';
  const walk = n => { for (const c of a.kids(n)) { const tag = a.tag(c); if (tag === null) out += a.text(c) ?? ''; else if (tag !== '' && !GONE.has(tag)) { if (tag === 'br') out += ' '; walk(c); } } };
  walk(root);
  return esc(noControl(out));
}
// What a browser calls a node. Used by the frame and the page.
export const domAdapter = {
  tag: n => (n.nodeType === 3 ? null : n.nodeType === 1 ? n.localName : ''),
  text: n => n.nodeValue, kids: n => n.childNodes,
  attr: (n, k) => n.getAttribute(k),
  attrs: n => Array.from(n.attributes, x => [x.name, x.value]),
};
