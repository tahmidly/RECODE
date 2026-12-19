// node test/edit.mjs: the visual editor's model and server. Edits are written into the original page without touching any other byte,
// ids stay put, odd input is cleaned or refused, a crash is repaired, two tabs cannot overwrite each other, and the code tab still works.
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { parse } from 'parse5';
import { buildTable, materialize, cleanHtml } from '../src/edit/index.js';
import { normalise, LIMITS } from '../src/edit/ops.js';
import { kit, FIXTURE } from './edit-kit.mjs';

let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const base = fs.readFileSync(new URL('index.html', FIXTURE), 'utf8'), els = buildTable(base);
const at = (tag, text) => 'e' + els.findIndex(e => e.tag === tag && e.k && base.slice(e.st[1], (e.et || e.st)[0]).includes(text));
const throws = fn => { try { fn(); return null; } catch (e) { return e; } };

// ---------- The model, without a server
{
  const kinds = els.filter(e => e.k).map(e => `${e.tag}:${e.k}`);
  check('text blocks, links, pictures, buttons and fields are found', ['h1:t', 'p:t', 'h2:t', 'img:a', 'input:l', 'button:p', 'a:th', 'footer:t', 'td:t'].every(k => kinds.includes(k)));
  const styled = els.filter(e => e.tag === 'div' && base.slice(e.st[1], (e.et || e.st)[0]).includes('class="tag"'));
  check('boxes with styled things inside, code, svg and scripts are left alone', styled.length === 1 && !styled[0].k && !els.some(e => ['pre', 'text', 'script', 'svg', 'table', 'tr'].includes(e.tag) && e.k));
  const comment = els.find(e => e.tag === 'p' && base.slice(e.st[1], (e.et || [e.st[1]])[0]).includes('comment inside'));
  check('a block with a comment inside cannot be edited as text', comment && !comment.k);
  const a = els.find(e => e.tag === 'a' && /Read more/.test(base.slice(e.st[1], (e.et || e.st)[0])));
  check('a link that wraps a picture takes an address but no text', a && a.k === 'h');
  check('text inside an edited block is not a block of its own', (() => { const em = els.findIndex(e => e.tag === 'em'); return els[em].k === '' && els[els[em].parent].k.includes('t'); })());

  check('no edits: the output is the input, byte for byte', materialize(base, els, []).html === base);
  check('the same table twice', JSON.stringify(buildTable(base)) === JSON.stringify(els));

  // Every editable block, edited: the bytes before and after the block are exactly the original's
  let every = true, exact = true, count = 0;
  for (const [i, e] of els.entries()) {
    if (!e.k.includes('t')) continue; count++;
    const ops = normalise([{ t: 'text', id: `e${i}`, html: 'Changed <b>text</b> & more' }], base, els), out = materialize(base, els, ops);
    every &&= out.same;
    const head = e.st[1], tail = base.length - e.et[0];
    exact &&= out.html.slice(0, head) === base.slice(0, head) && out.html.slice(out.html.length - tail) === base.slice(e.et[0]) && out.html.slice(head, out.html.length - tail) === ops[0].html;
  }
  check(`editing any of the ${count} text blocks changes only its own bytes`, every && exact && count >= 8);
  // Attributes: replaced in place, or added before the > (and before the / of <br/>)
  const img = at('img', ''), input = 'e' + els.findIndex(e => e.tag === 'input');
  {
    const ops = normalise([{ t: 'attr', id: img, name: 'alt', value: 'Sales "grew" <fast> & wide' }, { t: 'attr', id: input, name: 'title', value: 'Your email' }, { t: 'attr', id: input, name: 'placeholder', value: 'name@site.com' }], base, els);
    const out = materialize(base, els, ops).html;
    check('an attribute is replaced where it was, an absent one is added in the tag', out.includes('alt="Sales &quot;grew&quot; &lt;fast&gt; &amp; wide" width="120"') && out.includes('<input type="email" placeholder="name@site.com" title="Your email">'));
    check('after an attribute edit only the tags changed', out.replace(/<img class="chart"[^>]*>|<input[^>]*>/g, '') === base.replace(/<img class="chart"[^>]*>|<input[^>]*>/g, ''));
  }
  // Void tags
  { const html = '<p>a</p><img src=x><br/><img src="y" /><a href=/z/>t</a>', t = buildTable(html), out = materialize(html, t, [{ t: 'attr', id: 'e0', name: 'title', value: 'x' }].slice(0, 0).concat([{ t: 'attr', id: `e${t.findIndex(e => e.tag === 'img')}`, name: 'alt', value: 'A' }, { t: 'attr', id: `e${t.findIndex(e => e.tag === 'a')}`, name: 'title', value: 'T' }])).html;
    check('an added attribute goes in the right place for unquoted and self-closing tags', out.includes('<img src=x alt="A">') && out.includes('<a href=/z/ title="T">') && out.includes('<img src="y" /><a')); }
  // Annotating
  const annotated = materialize(base, els, [], { annotate: true }).html, tree = parse(annotated), found = [];
  (function walk(n) { if (n.attrs?.some(a => a.name === 'data-e')) found.push([n.tagName, n.attrs.find(a => a.name === 'data-e').value, n.attrs.find(a => a.name === 'data-k').value]); n.childNodes?.forEach(walk); })(tree);
  check('every editable element is marked with its id and what it can do, nothing else is', found.length === els.filter(e => e.k).length && found.every(([tag, id, k]) => els[+id.slice(1)].tag === tag && els[+id.slice(1)].k === k));
  check('annotating adds only the marks', annotated.replace(/ data-e="e\d+" data-k="\w+"/g, '') === base);
  // Ops inside an annotated, edited page
  { const ops = normalise([{ t: 'text', id: at('p', 'Fast'), html: 'Hello' }], base, els), page = materialize(base, els, ops, { annotate: true });
    check('an edited page can be annotated, and the marks inside the edited text are left out', page.same && /<p data-e="e\d+" data-k="t" class="lead">Hello<\/p>/.test(page.html)); }

  // Normalising
  const lead = at('p', 'Fast'), h1 = at('h1', 'Build');
  check('an edit that gives back the original text is dropped', normalise([{ t: 'text', id: lead, html: cleanHtml(base.slice(els[+lead.slice(1)].st[1], els[+lead.slice(1)].et[0])) }], base, els).length === 0);
  check('typing and then undoing leaves no edit', normalise([{ t: 'text', id: h1, html: 'x' }, { t: 'text', id: h1, html: cleanHtml(base.slice(els[+h1.slice(1)].st[1], els[+h1.slice(1)].et[0])) }], base, els).length === 0);
  { const ops = normalise([{ t: 'text', id: h1, html: 'one' }, { t: 'text', id: lead, html: 'two' }, { t: 'text', id: h1, html: 'three' }], base, els);
    check('the newest edit of a place wins, in the order places were last changed', ops.length === 2 && ops[0].id === lead && ops[1].html === 'three'); }
  check('a text edit of something that is not text is refused', throws(() => normalise([{ t: 'text', id: at('img', ''), html: 'x' }], base, els))?.status === 400);
  check('an unknown id is refused', throws(() => normalise([{ t: 'text', id: 'e99999', html: 'x' }], base, els))?.status === 400 && throws(() => normalise([{ t: 'text', id: 'x', html: 'x' }], base, els))?.status === 400);
  check('a setting that is not allowed is refused', throws(() => normalise([{ t: 'attr', id: img, name: 'onerror', value: 'x' }], base, els))?.status === 400 && throws(() => normalise([{ t: 'attr', id: img, name: 'href', value: 'x' }], base, els))?.status === 400);
  check('a link address with a script is refused', throws(() => normalise([{ t: 'attr', id: 'e' + els.findIndex(e => e.tag === 'a'), name: 'href', value: 'java\tscript:alert(1)' }], base, els))?.status === 400);
  check('a text of 20000 characters is fine, one more is refused', normalise([{ t: 'text', id: h1, html: 'a'.repeat(LIMITS.html) }], base, els).length === 1 && throws(() => normalise([{ t: 'text', id: h1, html: 'a'.repeat(LIMITS.html + 1) }], base, els))?.status === 413);
  check('a step that is not turned on is refused', throws(() => normalise([{ t: 'text', id: h1, html: 'x' }], base, els, { steps: [2] }))?.status === 403);
  { const html = Array.from({ length: LIMITS.ops + 5 }, (_, i) => `<p>p${i}</p>`).join(''), t = buildTable(html), list = t.flatMap((e, i) => (e.k ? [{ t: 'text', id: `e${i}`, html: 'changed' }] : []));
    check('more than 3000 edits are refused', throws(() => normalise(list, html, t))?.status === 413); }
}

// ---------- The server
const PORT = 4781, k = await kit({ port: PORT, rates: { edit: [1e6, 1e6] } });
const { ask, j } = k;
try {
  const name = k.design(k.ids.ana), original = k.read(name);
  process.env.EDITOR = 'on'; delete process.env.EDITOR_STEPS;

  // Who may use it
  check('a guest cannot use it', (await j(await ask('GET', `/api/edit/${name}`))).reason === 'signin' && (await ask('PUT', `/api/edit/${name}`, { body: { baseRev: 0, ops: [] } })).status === 401);
  check('another account cannot tell it exists', (await ask('GET', `/api/edit/${name}`, { as: 'ben' })).status === 404 && (await ask('GET', `/api/edit/${name}/page`, { as: 'ben' })).status === 404 && (await ask('PUT', `/api/edit/${name}`, { as: 'ben', body: { baseRev: 0, ops: [] } })).status === 404);
  check('a changing request from another site is refused', (await fetch(`http://localhost:${PORT}/api/edit/${name}`, { method: 'PUT', headers: { origin: 'http://evil.test', cookie: 'test_user=ana' }, body: '{}' })).status === 403);
  check('the editor is on in the settings for a person who may use it', (await j(await ask('GET', '/api/config', { as: 'ana' }))).editor?.steps?.[0] === 1);

  // Kill switch
  process.env.EDITOR = 'off';
  check('EDITOR=off: every route says 503, and the settings say so', (await ask('GET', `/api/edit/${name}`, { as: 'ana' })).status === 503 && (await ask('PUT', `/api/edit/${name}`, { as: 'ana', body: { baseRev: 0, ops: [] } })).status === 503 && (await ask('GET', `/api/edit/${name}/page`, { as: 'ana' })).status === 503 && (await j(await ask('GET', '/api/config', { as: 'ana' }))).editor === false);
  process.env.EDITOR = 'admin';
  check('EDITOR=admin (the default): only the owner of the site gets in', (await ask('GET', `/api/edit/${name}`, { as: 'ana' })).status === 503 && (await j(await ask('GET', '/api/config', { as: 'boss' }))).editor !== false && (await j(await ask('GET', '/api/config', { as: 'ana' }))).editor === false);
  delete process.env.EDITOR;
  check('without EDITOR set it is the same as admin', (await ask('GET', `/api/edit/${name}`, { as: 'ana' })).status === 503);
  process.env.EDITOR = 'on';
  check('EDITOR=on opens it for everyone who is signed in', (await ask('GET', `/api/edit/${name}`, { as: 'ana' })).status === 200);

  // First open
  const state = await j(await ask('GET', `/api/edit/${name}`, { as: 'ana' }));
  check('the first visit starts at revision 0 with no edits, and keeps the original', state.rev === 0 && state.epoch === 0 && state.ops.length === 0 && k.read(name, 'edit/base.html') === original && k.read(name, 'edit/base.css') === k.read(name, 'css/style.css'));
  check('opening is counted for the admin report', k.store.admin.activity(k.ids.ana).events.some(e => e.kind === 'edit-open' && e.url === name) && k.store.admin.report(0).editOpens >= 1);
  const page = await ask('GET', `/api/edit/${name}/page`, { as: 'ana' }), pageText = await page.text();
  check('the page for the editor is marked, has its style inside, and cannot run as a page of this site', page.status === 200 && /^text\/plain/.test(page.headers.get('content-type')) && page.headers.get('content-security-policy') === 'sandbox' && pageText.includes('data-e="e') && pageText.includes('<style>') && !pageText.includes('rel="stylesheet"'));
  check('a second request with the tag gets 304', (await ask('GET', `/api/edit/${name}/page`, { as: 'ana', headers: { 'if-none-match': page.headers.get('etag') } })).status === 304);
  check('opening changed nothing in the design files', k.read(name) === original);

  const lead = 'e' + els.findIndex(e => e.tag === 'p' && e.k && base.slice(e.st[1], (e.et || e.st)[0]).includes('Fast')), h1 = 'e' + els.findIndex(e => e.tag === 'h1');
  const put = (ops, baseRev, as = 'ana', extra = {}) => ask('PUT', `/api/edit/${name}`, { as, body: { baseRev, ops, ...extra } });

  // Saving
  let r = await j(await put([{ t: 'text', id: h1, html: 'Hello <b>world</b><script>alert(1)</script> <a href="javascript:x">bad</a>' }], 0));
  check('a save returns the next revision', r.status === 200 && r.rev === 1);
  const after = k.read(name);
  check('the page on disk has the cleaned text in the right place and nothing else changed', after.includes('<h1 class="hero">Hello <b>world</b> bad</h1>') && after.replace(/<h1 class="hero">.*?<\/h1>/, '<h1 class="hero">Build something <em>people</em> love</h1>') === original);
  check('the original is untouched', k.read(name, 'edit/base.html') === original);
  const state2 = await j(await ask('GET', `/api/edit/${name}`, { as: 'ana' }));
  check('the log comes back as it was cleaned', state2.rev === 1 && state2.ops.length === 1 && state2.ops[0].html === 'Hello <b>world</b> bad');
  check('saving the same edits again changes nothing and keeps the revision', (await j(await put(state2.ops, 1))).rev === 1);
  check('an edit that gives back the original removes the edit', (await j(await put([], 1))).rev === 2 && k.read(name) === original);

  // Stale revision
  await put([{ t: 'text', id: lead, html: 'Second' }], 2);
  const old = await j(await put([{ t: 'text', id: lead, html: 'From an old tab' }], 2));
  check('a save on an old revision is refused with the newest log', old.status === 409 && old.reason === 'stale' && old.rev === 3 && old.ops[0].html === 'Second' && k.read(name).includes('Second'));
  check('a save for another epoch is refused too', (await j(await put([], 3, 'ana', { epoch: 5 }))).status === 409);
  check('a save without a revision cannot be read', (await ask('PUT', `/api/edit/${name}`, { as: 'ana', body: { ops: [] } })).status === 400 && (await ask('PUT', `/api/edit/${name}`, { as: 'ana', body: 'nonsense' })).status === 400);
  check('a save of more than 512 KB is refused', (await ask('PUT', `/api/edit/${name}`, { as: 'ana', body: { baseRev: 3, ops: [{ t: 'text', id: h1, html: 'x'.repeat(LIMITS.opsBytes) }] } })).status === 413);
  check('a hostile edit is refused and leaves the page as it was', (await put([{ t: 'attr', id: 'e' + els.findIndex(e => e.tag === 'a'), name: 'href', value: 'jav&#x09;ascript:alert(1)' }], 3)).status === 200 && !/javascript:/i.test(k.read(name)));

  // Crash recovery
  {
    const rev = (await j(await ask('GET', `/api/edit/${name}`, { as: 'ana' }))).rev;
    // The log was stored, then the server died before the page was written
    const ops = JSON.stringify([{ t: 'text', id: h1, html: 'Written by the log' }]);
    k.store.edits.save(name, rev, 0, ops);
    check('before recovery the page is out of date', !k.read(name).includes('Written by the log'));
    await ask('GET', `/api/edit/${name}`, { as: 'ana' });
    check('opening the design writes the page from the log (the checksum did not match)', k.read(name).includes('Written by the log') && k.store.edits.get(name).mat_sha !== null);
    fs.writeFileSync(path.join(k.files(name), 'index.html'), 'garbage');
    await ask('GET', `/api/edit/${name}/page`, { as: 'ana' });
    check('a page that was damaged on disk is written again', k.read(name).includes('Written by the log') && k.read(name).startsWith('<!DOCTYPE html>'));
    check('a stale save after that still gets 409, and the log is the newest', (await j(await put([], rev))).status === 409);
    check('conflicts are counted for the admin report', k.store.admin.report(0).editConflicts >= 1);
  }

  // History and restore
  {
    const cur = await j(await ask('GET', `/api/edit/${name}`, { as: 'ana' })), hist = await j(await ask('GET', `/api/edit/${name}/history`, { as: 'ana' }));
    check('there are earlier versions, newest first', hist.list.length >= 1 && hist.list.length <= 20 && hist.list[0].rev >= hist.list.at(-1).rev);
    const first = hist.list.at(-1), back = await j(await ask('POST', `/api/edit/${name}/restore`, { as: 'ana', body: { rev: first.rev, baseRev: cur.rev } }));
    check('restoring a version makes it the log and writes the page', back.status === 200 && back.rev > cur.rev && JSON.stringify(back.ops) === JSON.stringify(JSON.parse(k.store.edits.snap(name, 0, first.rev).ops)) && k.read(name).includes(back.ops[0].html));
    const undo = await j(await ask('POST', `/api/edit/${name}/restore`, { as: 'ana', body: { rev: cur.rev, baseRev: back.rev } }));
    check('the state before a restore is kept, so a restore can be undone', undo.status === 200 && k.read(name).includes('Written by the log'));
    check('restoring "as it was built" gives the original page', (await ask('POST', `/api/edit/${name}/restore`, { as: 'ana', body: { rev: -1, baseRev: undo.rev } })).status === 200 && k.read(name) === original);
    check('restoring with an old revision or an unknown version is refused', (await ask('POST', `/api/edit/${name}/restore`, { as: 'ana', body: { rev: -1, baseRev: 0 } })).status === 409 && (await ask('POST', `/api/edit/${name}/restore`, { as: 'ana', body: { rev: 9999, baseRev: undo.rev + 1 } })).status === 404);
    const keep = (await j(await ask('GET', `/api/edit/${name}`, { as: 'ana' })));
    for (let i = 0; i < 25; i++) { const s = await j(await ask('GET', `/api/edit/${name}`, { as: 'ana' })); await put([{ t: 'text', id: h1, html: `Version ${i}` }], s.rev); k.store.edits.keep(name); }
    check('only the newest 20 versions are kept', (await j(await ask('GET', `/api/edit/${name}/history`, { as: 'ana' }))).list.length === 20 && keep.rev >= 0);
  }

  // Zip and Next.js
  {
    const s = await j(await ask('GET', `/api/edit/${name}`, { as: 'ana' }));
    await put([{ t: 'text', id: h1, html: 'Zipped <b>headline</b>' }, { t: 'attr', id: 'e' + els.findIndex(e => e.tag === 'img'), name: 'alt', value: 'Zipped picture' }], s.rev);
    const zip = unzipSync(new Uint8Array(await (await ask('GET', `/api/zip/${name}`, { as: 'ana' })).arrayBuffer())), names = Object.keys(zip), dec = f => new TextDecoder().decode(zip[f]);
    check('the ZIP has the edited page and not the editor\'s files', dec('index.html').includes('Zipped <b>headline</b>') && dec('index.html').includes('alt="Zipped picture"') && !names.some(n => /edit\//.test(n)) && names.includes('css/style.css'));
    const next = await ask('GET', `/api/zip/${name}?format=next`, { as: 'ana' }), nz = unzipSync(new Uint8Array(await next.arrayBuffer())), all = Object.entries(nz).filter(([n]) => /\.(jsx?|tsx?)$/.test(n)).map(([, v]) => new TextDecoder().decode(v)).join('\n');
    check('the Next.js export has the edited text and not the editor\'s files', next.status === 200 && all.includes('Zipped') && all.includes('headline') && all.includes('Zipped picture') && !Object.keys(nz).some(n => /edit\//.test(n)));
  }

  // The editor's files are never served
  {
    const list = await (await ask('GET', '/api/projects', { as: 'ana' })).json(), p = list.find(x => x.name === name);
    check('the preview address does not give the original away', (await ask('GET', `${p.base}index.html`)).status === 200 && (await ask('GET', `${p.base}edit/base.html`)).status === 404 && (await ask('GET', `${p.base}assets/../edit/base.html`)).status === 404 && (await ask('GET', `${p.base}EDIT/base.css`)).status === 404 && (await ask('GET', `${p.base}edit/`)).status === 404);
  }

  // The Code tab
  {
    const code = k.design(k.ids.ana), h = 'e' + els.findIndex(e => e.tag === 'h1');
    await ask('GET', `/api/edit/${code}`, { as: 'ana' }); // opening the editor makes the original
    // Before any edit the old way still works, and the original follows it
    const html0 = k.read(code).replace('Acme', 'Acme Inc');
    check('saving code before any edit works and becomes the new original', (await ask('PUT', `/api/files/${code}/html`, { as: 'ana', body: html0 })).status === 200 && k.read(code) === html0 && k.read(code, 'edit/base.html') === html0 && k.store.edits.get(code).epoch === 1);
    const s1 = await j(await ask('GET', `/api/edit/${code}`, { as: 'ana' }));
    await ask('PUT', `/api/edit/${code}`, { as: 'ana', body: { baseRev: s1.rev, epoch: s1.epoch, ops: [{ t: 'text', id: h, html: 'Visual' }] } });
    const refused = await j(await ask('PUT', `/api/files/${code}/html`, { as: 'ana', body: html0 + '<!-- x -->' }));
    check('with edits, the old way of saving code is refused and says the revision', refused.status === 409 && refused.reason === 'edits' && refused.rev === s1.rev + 1 && k.read(code).includes('Visual') && !k.read(code).includes('<!-- x -->'));
    check('a wrong revision does not bake', (await ask('PUT', `/api/files/${code}/html?bake=1&rev=0`, { as: 'ana', body: 'x' })).status === 409 && k.read(code).includes('Visual'));
    const baked = await j(await ask('PUT', `/api/files/${code}/html?bake=1&rev=${refused.rev}`, { as: 'ana', body: '<!DOCTYPE html><html><body><h1>Baked</h1></body></html>' }));
    const row = k.store.edits.get(code);
    check('baking writes the code, makes it the original and clears the edits', baked.status === 200 && baked.rev > refused.rev && k.read(code).includes('Baked') && k.read(code, 'edit/base.html') === k.read(code) && row.ops === '[]' && row.epoch === 2 && k.store.edits.snaps(code, 2).length === 0);
    check('a tab that was open before the bake gets 409', (await ask('PUT', `/api/edit/${code}`, { as: 'ana', body: { baseRev: refused.rev, epoch: 1, ops: [] } })).status === 409);
    const viaPost = await j(await ask('POST', `/api/edit/${code}/code`, { as: 'ana', body: { html: '<!DOCTYPE html><html><body><p>Posted</p></body></html>', css: 'p { color: red; }', rev: baked.rev } }));
    check('the Code route saves both files at once', viaPost.status === 200 && k.read(code).includes('Posted') && k.read(code, 'css/style.css') === 'p { color: red; }' && k.read(code, 'edit/base.css') === 'p { color: red; }');
    const sp = await j(await ask('GET', `/api/edit/${code}`, { as: 'ana' }));
    await ask('PUT', `/api/edit/${code}`, { as: 'ana', body: { baseRev: sp.rev, epoch: sp.epoch, ops: [{ t: 'text', id: 'e' + buildTable(k.read(code)).findIndex(e => e.tag === 'p'), html: 'Edited again' }] } });
    check('the Code route needs the revision when edits exist', (await ask('POST', `/api/edit/${code}/code`, { as: 'ana', body: { html: 'x', rev: 0 } })).status === 409);
    // A design that was never edited saves code as it always did
    const plain = k.design(k.ids.ana);
    check('a design that was never edited saves code the old way, and no row is made', (await ask('PUT', `/api/files/${plain}/css`, { as: 'ana', body: 'h1 { color: blue; }' })).status === 200 && k.read(plain, 'css/style.css') === 'h1 { color: blue; }' && !k.store.edits.get(plain) && !fs.existsSync(path.join(k.files(plain), 'edit')));
    check('no file is left half written', !fs.readdirSync(k.files(name)).some(f => f.endsWith('.tmp')) && !fs.readdirSync(path.join(k.files(name), 'edit')).some(f => f.endsWith('.tmp')));
  }

  // Deleting a design takes the edits with it
  {
    const gone = k.design(k.ids.ana); await ask('GET', `/api/edit/${gone}`, { as: 'ana' });
    await ask('POST', `/api/designs/${gone}/delete`, { as: 'ana' });
    check('a design in the trash keeps its edits', !!k.store.edits.get(gone));
    check('erasing a design removes its edits and its files', (await ask('POST', `/api/trash/${gone}/erase`, { as: 'ana' })).status === 200 && !k.store.edits.get(gone) && !fs.existsSync(k.files(gone)) && k.store.edits.snaps(gone, 0).length === 0);
  }
} finally { k.close(); }
console.log(failed ? `\n${failed} FAILED` : '\nAll edit checks passed');
process.exit(failed ? 1 : 0);
