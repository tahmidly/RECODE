// Bangla and English for the whole website. The pages are written in English; the texts in bn.js replace them.
// Runs before the page is drawn and follows every change, so React and the landing page need nothing special.
(() => {
  const { words, patterns } = window.recodeBangla, KEY = 'recode-lang', root = document.documentElement;
  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'], SKIP = '[translate="no"], .CodeMirror, script, style, textarea, code, pre';
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  // Visitors from Bangladesh start in Bangla. A choice made with the switch is remembered.
  const guess = () => (/^bn/i.test(navigator.language) || /Dhaka/.test(Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'bn' : 'en');
  // Pages marked data-english (the dashboard and the editor) stay in English whatever was chosen elsewhere.
  const english = 'english' in root.dataset;
  let lang = english ? 'en' : ['bn', 'en'].includes(read()) ? read() : guess();

  const digits = s => String(s).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
  function bangla(text) {
    const key = text.trim().replace(/\s+/g, ' '); if (!key) return text;
    let out = Object.hasOwn(words, key) ? words[key] : null;
    if (out === null) for (const [test, make] of patterns) { const m = test.exec(key); if (m) { out = typeof make === 'string' ? make.replace(/\$(\d)/g, (_, i) => bangla(m[i] ?? '')) : make(m, bangla, digits); break; } }
    if (out === null && /^[৳\d.,:%\s/+-]+$/.test(key)) out = digits(key); // only a number, a price or a time
    return out === null ? text : text.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a, b) => a + out + b);
  }
  const t = text => (lang === 'bn' ? bangla(text) : text);

  // What every translated text was in English, and what was written over it
  const texts = new WeakMap(), attrs = new WeakMap();
  function doText(node) {
    const was = texts.get(node); if (!was && lang === 'en') return;
    const en = was && node.data === was.shown ? was.en : node.data, shown = t(en);
    texts.set(node, { en, shown }); if (node.data !== shown) node.data = shown;
  }
  function doAttrs(el) {
    for (const a of ATTRS) {
      const now = el.getAttribute(a); if (now === null) continue;
      const all = attrs.get(el) || {}, was = all[a]; if (!was && lang === 'en') continue;
      const en = was && now === was.shown ? was.en : now, shown = t(en);
      all[a] = { en, shown }; attrs.set(el, all); if (now !== shown) el.setAttribute(a, shown);
    }
  }
  const skipped = node => (node.nodeType === 1 ? node : node.parentElement)?.closest(SKIP);
  function walk(node) {
    if (node.nodeType === 3) { if (!skipped(node)) doText(node); return; }
    if (node.nodeType !== 1 || skipped(node)) return;
    const all = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    for (let n = node; n; n = all.nextNode()) { if (n.nodeType === 3) doText(n); else { doAttrs(n); if (n.matches('[data-lang-switch]')) drawSwitch(n); } }
  }

  function drawSwitch(box) {
    if (!box.firstChild) {
      box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'ভাষা / Language'); box.classList.add('lang-switch');
      for (const [id, name] of [['bn', 'বাংলা'], ['en', 'EN']]) { const b = document.createElement('button'); b.type = 'button'; b.lang = id; b.textContent = name; b.dataset.lang = id; b.translate = false; box.append(b); }
    }
    for (const b of box.children) b.setAttribute('aria-pressed', b.dataset.lang === lang);
  }
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-lang-switch] button'); if (b) set(b.dataset.lang); });

  function set(next, keep = true) {
    lang = next; if (keep) try { localStorage.setItem(KEY, next); } catch { /* private window */ }
    root.lang = lang; walk(root); dispatchEvent(new Event('recode-lang'));
  }
  root.lang = lang;
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') { if (!skipped(m.target)) doText(m.target); } else if (!skipped(m.target)) doAttrs(m.target);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  // Another tab of RECODE switched the language
  addEventListener('storage', e => { if (!english && e.key === KEY && e.newValue && e.newValue !== lang) set(e.newValue, false); });

  // source(): the English text of an element, whatever it shows right now
  const source = el => { const all = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let s = ''; while (all.nextNode()) s += texts.get(all.currentNode)?.en ?? all.currentNode.data; return s.trim().replace(/\s+/g, ' '); };
  window.recodeLang = { t, set, source, get now() { return lang; } };
  walk(root);
})();
