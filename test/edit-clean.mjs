// node test/edit-clean.mjs: the sanitiser of the editor against a corpus of hostile html. Whatever goes in, what comes out holds only text,
// the allowed tags and the allowed attributes, no script runs, no address can run code, and cleaning twice is the same as cleaning once.
import { parseFragment } from 'parse5';
import { cleanHtml, cleanPlain, buildTable, materialize } from '../src/edit/index.js';
import { normalise } from '../src/edit/ops.js';
import { safeHref, TAGS } from '../src/edit/clean.js';

let failed = 0; const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); if (!ok) failed++; };

const CORPUS = [
  '<script>alert(1)</script>', '<SCRIPT SRC=//evil.test/x.js></SCRIPT>', '<scr<script>ipt>alert(1)</scr</script>ipt>', '<script/x>alert(1)</script>',
  '<img src=x onerror=alert(1)>', '<b onclick="alert(1)">bold</b>', '<a href="javascript:alert(1)">x</a>', '<a href="JaVaScRiPt:alert(1)">x</a>',
  '<a href="jav&#x09;ascript:alert(1)">tab</a>', '<a href="jav&#x0A;ascript:alert(1)">newline</a>', '<a href="jav&#x0D;ascript:alert(1)">cr</a>', '<a href="java\tscript:alert(1)">raw tab</a>',
  '<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;alert(1)">decimal</a>', '<a href="&#x6A;avascript&colon;alert(1)">named</a>', '<a href=" \u0001javascript:alert(1)">control</a>',
  '<a href="\u2028javascript:alert(1)">line sep</a>', '<a href="vbscript:msgbox(1)">v</a>', '<a href="data:text/html,<script>alert(1)</script>">data</a>', '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">b64</a>',
  '<a href="file:///etc/passwd">f</a>', '<a href="blob:https://x/y">blob</a>', '<a href="//evil.test/x">protocol relative</a>', '<a href="ftp://x/y">ftp</a>',
  '<svg onload=alert(1)><circle/></svg>', '<svg><script>alert(1)</script></svg>', '<math><mi xlink:href="javascript:alert(1)">x</mi></math>', '<iframe src="javascript:alert(1)"></iframe>', '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  '<object data="javascript:alert(1)"></object>', '<embed src="javascript:alert(1)">', '<form action="javascript:alert(1)"><input type=submit></form>', '<button formaction="javascript:alert(1)">x</button>',
  '<style>@import "javascript:alert(1)";</style>', '<span style="background:url(javascript:alert(1))">s</span>', '<span style="expression(alert(1))">s</span>', '<link rel=stylesheet href=//evil.test/x.css>', '<meta http-equiv=refresh content="0;url=javascript:alert(1)">',
  '<base href="javascript:alert(1)//">', '<template><script>alert(1)</script></template>', '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>', '<textarea></textarea><script>alert(1)</script>',
  '<b><i>unclosed', '</b></i></p></div>text', '<b><i></b></i>', '<p><b>nested <p>block</b> end</p>', '<table><b>foster</b><tr><td>x</td></tr></table>', '<a><a><a>deep</a></a></a>',
  '<a href="https://ok.test" onclick="x" target="_top" rel="opener" class="a b" id="z" style="color:red" data-x="1" aria-label="l">fine</a>', '<span class="a&quot; onmouseover=&quot;alert(1)">s</span>', '<span class=\'" onmouseover="alert(1)\'>s</span>',
  '<b/onclick=alert(1)>x</b>', '<b onclick=alert(1)//>x</b>', '<a href=x onclick=alert(1)>x</a>', '<!--<script>alert(1)</script>-->', '<!--[if IE]><script>alert(1)</script><![endif]-->', '<![CDATA[<script>alert(1)</script>]]>', '<?php echo 1; ?>',
  '&lt;script&gt;alert(1)&lt;/script&gt;', '&#60;script&#62;alert(1)&#60;/script&#62;', '\u0000<script>alert(1)</script>', '<scr\u0000ipt>alert(1)</scr\u0000ipt>', '<img/src=x/onerror=alert(1)>', '<video><source onerror=alert(1)></video>', '<details open ontoggle=alert(1)>',
  '<marquee onstart=alert(1)>', '<input autofocus onfocus=alert(1)>', '<body onload=alert(1)>', '<div><div><div><div><div>deep</div></div></div></div></div>', 'plain text & <3 > 2', 'বাংলা <b>লেখা</b> ঠিক থাকে', '<br><br/><BR>', '',
  '<a href="https://ok.test/a b?x=1&y=2#z">ok</a>', '<a href="mailto:a@b.test">m</a>', '<a href="tel:+8801700000000">t</a>', '<a href="#top">f</a>', '<a href="/relative/path">r</a>', '<a href="relative">r2</a>',
];
// Texts that went in as text stay as text, and the corpus must not leave anything that runs
const FORBIDDEN = /<script|<style|<iframe|<object|<embed|<svg|<math|<form|<input|<button|<img|<link|<meta|<base|<template|<textarea|<!--|\son[a-z]+\s*=|javascript:|vbscript:|data:|\sstyle\s*=|\ssrc\s*=|\sid\s*=/i;
const ATTRS = { a: ['href', 'target', 'rel', 'class'] };
const bad = [];
for (const input of CORPUS) {
  const out = cleanHtml(input), again = cleanHtml(out);
  const tree = parseFragment(out), seen = []; (function walk(n) { for (const c of n.childNodes || []) { if (c.tagName) { seen.push(c); walk(c); } else if (c.nodeName === '#comment') seen.push(c); } })(tree);
  const problems = [];
  if (FORBIDDEN.test(out)) problems.push('forbidden text');
  if (again !== out) problems.push('not idempotent');
  for (const n of seen) {
    if (n.nodeName === '#comment') { problems.push('comment'); continue; }
    if (!TAGS.has(n.tagName)) problems.push(`tag ${n.tagName}`);
    for (const a of n.attrs) {
      if (!(ATTRS[n.tagName] || ['class']).includes(a.name) && !(a.name === 'class')) problems.push(`attribute ${a.name}`);
      if (a.name === 'href' && !safeHref(a.value)) problems.push('unsafe href');
      if (a.name === 'rel' && a.value !== 'noopener noreferrer') problems.push('rel');
      if (a.name === 'target' && a.value !== '_blank') problems.push('target');
      if (a.name === 'class' && !/^[\w -]{1,80}$/.test(a.value)) problems.push('class');
    }
    if (n.tagName === 'a' && !n.attrs.some(a => a.name === 'href')) problems.push('link without address');
  }
  if (problems.length) bad.push(`${JSON.stringify(input)} -> ${JSON.stringify(out)}: ${problems.join(', ')}`);
}
check(`${CORPUS.length} hostile inputs come out clean, allowed and stable`, !bad.length, `\n  ${bad.join('\n  ')}`);

// What must survive
check('text and allowed tags survive', cleanHtml('Hi <b>there</b>, <i>you</i> &amp; <u>me</u><br>line') === 'Hi <b>there</b>, <i>you</i> &amp; <u>me</u><br>line');
check('Bangla survives', cleanHtml('বাংলা <b>লেখা</b>') === 'বাংলা <b>লেখা</b>');
check('a good link is kept with a safe rel, a bad one is only its text', cleanHtml('<a href="https://ok.test/x?a=1&b=2" onclick="x">go</a> <a href="javascript:x">no</a>') === '<a href="https://ok.test/x?a=1&amp;b=2" rel="noopener noreferrer">go</a> no');
check('target _blank stays, any other target goes', cleanHtml('<a href="/x" target="_blank">a</a><a href="/y" target="_top">b</a>') === '<a href="/x" target="_blank" rel="noopener noreferrer">a</a><a href="/y" rel="noopener noreferrer">b</a>');
check('blocks turn into line breaks', cleanHtml('<p>one</p><p>two</p><div>three</div>') === 'one<br>two<br>three');
check('script and style content vanishes', cleanHtml('a<script>evil()</script>b<style>x{}</style>c') === 'abc');
check('a plain-text block (a button) keeps only text', cleanPlain('Buy <b>now</b><script>x</script> & <i>save</i>') === 'Buy now &amp; save');
check('angle brackets typed as text come back escaped', cleanHtml('1 &lt; 2 &amp;&amp; 3 &gt; 2') === '1 &lt; 2 &amp;&amp; 3 &gt; 2');

// Addresses
const GOOD = ['https://a.test/x', 'http://a.test', 'mailto:a@b.test', 'tel:+123', '#x', '/x', 'x/y', '?q=1', '//a.test/x'], BAD = ['javascript:alert(1)', ' javascript:1', 'JAVASCRIPT:1', 'java\nscript:1', 'java\tscript:1', 'data:text/html,x', 'vbscript:x', 'file:///x', 'blob:x', '', '   ', 'x'.repeat(2001), null, 5, 'jav\u00a0ascript:1', '\u200bjavascript:1'];
check('addresses that are safe are kept', GOOD.every(h => safeHref(h) === h), GOOD.filter(h => safeHref(h) !== h).join());
check('addresses that can run code or are not web addresses are refused', BAD.every(h => safeHref(h) === null), BAD.filter(h => safeHref(h) !== null).join());

// What the whole chain does with it: through normalise and materialize, the risk counters of the page never rise
{
  const base = '<!DOCTYPE html><html><body><h1>Title</h1><p>Text <a href="/x">link</a></p><a class="b" href="/y">Y</a></body></html>', els = buildTable(base);
  const ids = els.flatMap((e, i) => (e.k.includes('t') ? [`e${i}`] : []));
  const ops = normalise(CORPUS.slice(0, 80).flatMap(html => ids.map(id => ({ t: 'text', id, html }))), base, els), out = materialize(base, els, ops);
  check('every hostile text written into a page leaves it without scripts, handlers or script addresses', out.same && !/<script|\son\w+=|javascript:/i.test(out.html) && ops.length === ids.length);
}
// Size
{
  const base = '<p>x</p>', els = buildTable(base);
  let error = null; try { normalise([{ t: 'text', id: `e${els.findIndex(e => e.k)}`, html: '<b>'.repeat(7000) + 'x' }], base, els); } catch (e) { error = e; }
  check('a text over 20000 characters is refused before it is parsed', error?.status === 413);
  check('20000 characters of deep tags are still cleaned in good time', (() => { const t = Date.now(); cleanHtml('<b>'.repeat(6600)); return Date.now() - t < 500; })());
}
console.log(failed ? `\n${failed} FAILED` : '\nAll edit-clean checks passed');
process.exit(failed ? 1 : 0);
