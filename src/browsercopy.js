// "Copy from your own browser": a page the person opened and cleaned up themselves (closed a pop-up, signed in) arrives as a snapshot.
// RECODE's server never opens the page. It builds from the snapshot, and only fetches the public pictures, fonts and style files the snapshot points to.
// This is not a way around any site's protection: nothing of the person's browser session is sent, only what the page shows.
import { parse, serialize } from 'parse5';
import { reach } from './netguard.js';

export const MAX_SNAPSHOT = 20e6; // bytes of the whole upload: the page, its style, and up to 12 MB of pictures the person's browser fetched

// Elements that run, or that load other pages: never kept.
const REMOVE = new Set(['script', 'noscript', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'base', 'portal']);
const KEEP_LINK = /(^|\s)(stylesheet|icon|apple-touch-icon|shortcut)(\s|$)/i;
const BUTTONS = /^(submit|button|reset|image)$/i;
const JS_URL = /^\s*javascript:/i;

const attr = (n, name) => n.attrs?.find(a => a.name === name)?.value;
const drop = (n, name) => { n.attrs = n.attrs.filter(a => a.name !== name); };

function walk(node) {
  node.childNodes = (node.childNodes || []).filter(c => {
    const tag = c.nodeName;
    if (REMOVE.has(tag)) return false;
    if (tag === 'link' && !KEEP_LINK.test(attr(c, 'rel') || '')) return false;
    if (tag === 'meta' && (/^refresh$/i.test(attr(c, 'http-equiv') || '') || /csrf|token/i.test(attr(c, 'name') || ''))) return false;
    return true;
  });
  for (const c of node.childNodes) {
    if (c.attrs) {
      c.attrs = c.attrs.filter(a => !/^on/i.test(a.name) && a.name !== 'nonce' && a.name !== 'integrity' && !(/^(href|src|action|formaction|xlink:href|poster)$/i.test(a.name) && JS_URL.test(a.value)));
      // A form never goes anywhere from a copy.
      drop(c, 'action'); drop(c, 'formaction');
      if (c.nodeName === 'input') {
        // Typed text, passwords and hidden fields (tokens) are never kept. A button keeps its label.
        if (!BUTTONS.test(attr(c, 'type') || '')) drop(c, 'value');
        drop(c, 'autocomplete');
      }
    }
    if (c.nodeName === 'textarea') c.childNodes = [];
    if (c.content) walk(c.content); // <template>
    walk(c);
  }
}

// Reads what the page sent. Returns the cleaned page as text, or throws a plain error (with .status) for a request that is not a snapshot.
export function cleanSnapshot(body) {
  let snap;
  try { snap = JSON.parse(body); } catch { throw Object.assign(new Error('Request could not be read'), { status: 400 }); }
  if (!snap || snap.type !== 'recode-snapshot' || typeof snap.html !== 'string' || !snap.html.trim()) throw Object.assign(new Error('That is not a copy of a page.'), { status: 400 });
  let url;
  try { url = new URL(String(snap.url || '')); } catch { throw Object.assign(new Error('That is not a copy of a page.'), { status: 400 }); }
  if (!/^https?:$/.test(url.protocol)) throw Object.assign(new Error('That is not a copy of a page.'), { status: 400 });
  const doc = parse(snap.html);
  walk(doc);
  return { url: url.href, title: String(snap.title || '').replace(/\s+/g, ' ').trim().slice(0, 200), width: Number(snap.width) || 0, html: serialize(doc) };
}

// Opens the snapshot in place of the live page, at the page's own address, so relative addresses and the page's name stay what they were.
// Nothing else is allowed through but pictures, fonts, style files and media on public addresses (and the small .svg sprite files icons use).
export async function serveSnapshot(context, url, html, { allowPrivate = false } = {}) {
  const asked = new Map(); // host -> is it public
  const publicHost = async host => { if (!asked.has(host)) asked.set(host, allowPrivate || await reach(host).then(r => r === 'public')); return asked.get(host); };
  const page = (() => { const u = new URL(url); u.hash = ''; return u.href; })();
  await context.route('**/*', async route => {
    const r = route.request(), u = new URL(r.url()), type = r.resourceType();
    if (type === 'document' && r.frame() === r.frame().page().mainFrame() && (() => { u.hash = ''; return u.href === page; })()) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
    const asset = ['image', 'font', 'stylesheet', 'media'].includes(type) || (type === 'fetch' && /\.svg$/i.test(u.pathname));
    if (!asset || !/^https?:$/.test(u.protocol) || !await publicHost(u.hostname)) return route.abort();
    return route.continue();
  });
  return publicHost;
}
