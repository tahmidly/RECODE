import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Braces, ChevronDown, CodeXml, Contrast, Download, Globe, Laptop, Lock, Monitor, Pencil, Bookmark, Plus, RefreshCw, Save, Share2, Smartphone, Sparkles, Tablet } from 'lucide-react';
import { motion } from 'motion/react';
import CodeMirror from 'codemirror';
import 'codemirror/lib/codemirror.css';
import 'codemirror/addon/dialog/dialog.css';
import 'codemirror/mode/xml/xml';
import 'codemirror/mode/css/css';
import 'codemirror/mode/javascript/javascript';
import 'codemirror/mode/htmlmixed/htmlmixed';
import 'codemirror/addon/dialog/dialog';
import 'codemirror/addon/search/searchcursor';
import 'codemirror/addon/search/search';
import { api, getProjects, runJob, saveZip } from '@/lib/api';
import { cn } from '@/lib/utils';
import { fromPage, getConfig, getMe } from '@/lib/account';
import { useMotionChoice } from '@/lib/motion';
import Brand from './Brand.jsx';
import ShareDialog from './Share.jsx';
import { BrowserCopyDialog } from './BrowserCopy.jsx';
import Tip from './Tip.jsx';
import { AccountMenu, button, Formats, Gate, GateText, Waiting, zipUrl } from './ui.jsx';

const WIDTHS = [[1920, 'Wide', Monitor], [1440, 'Desktop', Laptop], [768, 'Tablet', Tablet], [390, 'Phone', Smartphone]];
const VIEWS = [['rebuilt', 'Rebuilt', Sparkles], ['original', 'Original', Globe], ['diff', 'Difference', Contrast]];
const FILES = [['html', 'index.html', CodeXml], ['css', 'style.css', Braces]];
const Editor = lazy(() => import('./studio/Editor.jsx')); // the editor is only downloaded when someone opens the Edit tab
const BAKE = () => { const text = 'Saving the code makes your visual edits permanent. Continue?'; return window.recodeLang?.t(text) ?? text; };
const LOSE = () => { const text = 'You have unsaved edits. Open another page and lose them?'; return window.recodeLang?.t(text) ?? text; };
// Both kinds of tabs have one green marker that slides to the chosen tab.
const slide = moving => (moving ? { type: 'spring', stiffness: 480, damping: 38 } : { duration: 0 });

// A build can leave out comparing, or the other screen sizes. Then there is no score or no picture of the original.
const pictured = (p, w) => p.match[w] !== undefined || !!p.widths?.includes(w);

function DeviceTabs({ items, value, onChange, match, moving }) {
  return (
    <div role="group" aria-label="Screen width" className="flex rounded-2xl border border-line bg-black/40 p-1 shadow-[inset_0_1px_rgb(255_255_255/0.05),0_12px_32px_-16px_#000]">
      {items.map(([id, text, Icon]) => {
        const on = value === id;
        return (
          <button key={id} aria-pressed={on} aria-label={match[id] === undefined ? text : `${text}, ${match[id]}% match`} onClick={() => onChange(id)}
            className={`relative flex h-11 flex-1 items-center justify-center gap-2.5 rounded-xl px-3.5 text-left whitespace-nowrap transition-colors ${on ? 'text-night' : 'text-muted hover:text-ink'}`}>
            {on && <motion.span layoutId="device" transition={slide(moving)} className="btn-green absolute inset-0 rounded-xl shadow-[0_0_28px_-6px_#2ef58e]" />}
            <Icon className="relative size-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span className="relative leading-none max-sm:hidden">
              <span className="block text-[13px] font-medium">{text}</span>
              {match[id] !== undefined && <span className={`mt-1 block text-[11px] tabular-nums ${on ? 'text-night/75' : ''}`}>{`${match[id]}%`}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function LineTabs({ label, items, value, onChange, moving, locked }) {
  return (
    <div role="group" aria-label={label} className="flex self-stretch">
      {items.map(([id, text, Icon]) => {
        const on = value === id;
        return (
          <button key={id} aria-pressed={on} onClick={() => onChange(id)}
            className={`relative flex h-12 items-center gap-2 px-4 text-sm whitespace-nowrap transition-colors focus-visible:outline-offset-[-4px] ${on ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`}>
            {on && <motion.span layoutId={label} transition={slide(moving)} className="absolute inset-0 border-b-2 border-green bg-linear-to-t from-green/15 to-transparent" />}
            <Icon className={`relative size-4 ${on ? 'text-green' : ''}`} aria-hidden="true" />
            <span className="relative">{text}</span>
            {locked === id && <Lock className="relative size-3.5" aria-label="Locked" />}
          </button>
        );
      })}
    </div>
  );
}

// Runs inside the isolated preview: keeps the scroll position between edits, stops links from leaving.
const BRIDGE = `(y => {
  addEventListener('load', () => scrollTo({ top: y, behavior: 'instant' }));
  addEventListener('scroll', () => parent.postMessage({ recodeY: scrollY }, '*'), { passive: true });
  addEventListener('click', e => { if (e.target.closest && e.target.closest('a')) e.preventDefault(); });
  addEventListener('submit', e => e.preventDefault());
})`;

function Preview({ project, docs, version, width, view }) {
  const stage = useRef(null), frame = useRef(null), y = useRef(0), [size, setSize] = useState([0, 0]);
  useEffect(() => { const o = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height])); o.observe(stage.current); return () => o.disconnect(); }, []);
  useEffect(() => { const f = e => { if (e.source === frame.current?.contentWindow && typeof e.data?.recodeY === 'number') y.current = e.data.recodeY; }; addEventListener('message', f); return () => removeEventListener('message', f); }, []);
  useEffect(() => { y.current = 0; }, [project.name]);
  useEffect(() => {
    if (view !== 'rebuilt' || project.locked) return;
    const css = docs.css.getValue().replace(/\.\.\/assets\//g, 'assets/').replace(/<\/style/gi, '<\\/style');
    frame.current.srcdoc = docs.html.getValue()
      .replace(/<head>/i, () => `<head><base href="${project.base}"><script>${BRIDGE}(${y.current})</script>`)
      .replace(/<link[^>]+href="css\/style\.css"[^>]*>/i, () => `<style>${css}</style>`);
  }, [docs, version, view, project]);
  // Without an account the CSS never reaches the browser, so the rebuilt page is shown as a picture.
  const live = view === 'rebuilt' && !project.locked;
  const scale = Math.min(1, size[0] / width || 1), left = Math.max(0, (size[0] - width * scale) / 2);
  return (
    <div ref={stage} className={`relative min-h-0 flex-1 bg-ground ${live ? 'overflow-hidden' : 'overflow-auto'}`}>
      {live
        ? <iframe ref={frame} title="Rebuilt page" sandbox="allow-scripts" className="absolute top-0 border-0 bg-white" style={{ width, height: size[1] / scale || 0, left, transform: `scale(${scale})`, transformOrigin: '0 0' }} />
        : <img src={`${project.base}report/${view}-${width}.png?${project.checked}`} alt={`${VIEWS.find(([v]) => v === view)[1]} at ${width}px`} style={{ width: width * scale, marginLeft: left, maxWidth: 'none' }} />}
    </div>
  );
}

export default function Studio() {
  const { moving } = useMotionChoice();
  const [projects, setProjects] = useState([]), [project, setProject] = useState(null), [docs, setDocs] = useState(null);
  const [busy, setBusy] = useState(false), [note, setNote] = useState(null), [ask, setAsk] = useState(null), [own, setOwn] = useState(false); // ask: the Speed popup after a download
  const [width, setWidth] = useState(1440), [view, setView] = useState('rebuilt'), [file, setFile] = useState('html');
  const [version, setVersion] = useState(0), [dirty, setDirty] = useState(false);
  const [me, setMe] = useState(null), [local, setLocal] = useState(false), [editor, setEditor] = useState(false), [gate, setGate] = useState(null), [failed, setFailed] = useState(false), [formats, setFormats] = useState(null), [sharing, setSharing] = useState(false);
  const host_ = useRef(null), editor_ = useRef(null), edited = useRef(false), flush = useRef(null), saved = useRef({}), started = useRef(false), saveRef = useRef(null);

  const refresh = useCallback(async () => { const first = [fromPage('me'), fromPage('projects')], [m, list] = first.every(Boolean) ? first : await Promise.all([getMe(), getProjects()]); setMe(m); setProjects(list); return [list, m]; }, []);
  // A refusal that an account or a plan would solve opens the window that offers it.
  const fail = useCallback((e, text = e.message) => (e.reason ? setGate({ reason: e.reason, text: e.message }) : setNote({ error: true, text })), []);
  const open = useCallback(async p => {
    const [html, css] = await Promise.all(['html', 'css'].map(async f => (f === 'css' && p.locked ? '' : (await api(`/api/files/${p.name}/${f}`)).text())));
    const next = { html: CodeMirror.Doc(html, 'htmlmixed'), css: CodeMirror.Doc(css, 'css') };
    saved.current = { html: next.html.getValue(), css: next.css.getValue() };
    let timer;
    const edited = () => { setDirty(['html', 'css'].some(f => next[f].getValue() !== saved.current[f])); clearTimeout(timer); timer = setTimeout(() => setVersion(v => v + 1), 400); };
    next.html.on('change', edited); next.css.on('change', edited);
    setDirty(false); setDocs(next); setProject(p);
    setWidth(w => (pictured(p, w) ? w : 1440)); setView(v => (v === 'diff' && p.match[1440] === undefined ? 'rebuilt' : v));
    history.replaceState(null, '', `/studio#${p.name}`);
  }, []);

  // The studio edits one design. Without one, this is the wrong place: building happens on the dashboard, after signing in.
  useEffect(() => {
    if (started.current) return; started.current = true;
    (async () => {
      getConfig().then(c => { setLocal(c.local); setEditor(c.editor); }).catch(() => {});
      const [list, m] = await refresh(), name = location.hash.slice(1) || new URLSearchParams(location.search).get('open'), p = list.find(x => x.name === name) || (!m.user && !sessionStorage.getItem('recode-url') && list[0]);
      if (p) await open(p); else location.replace('/account');
    })().catch(e => { setFailed(true); setNote({ error: true, text: e.message }); });
  }, [open, refresh]);

  async function save() {
    try {
      for (const f of ['html', 'css']) {
        const text = docs[f].getValue(); if (text === saved.current[f]) continue;
        // After visual edits the code can only be saved over them, and only if the person agrees
        try { await api(`/api/files/${project.name}/${f}`, { method: 'PUT', body: text }); }
        catch (e) { if (e.reason !== 'edits' || !confirm(BAKE())) throw e; await api(`/api/files/${project.name}/${f}?bake=1&rev=${e.rev}`, { method: 'PUT', body: text }); }
        saved.current[f] = text;
      }
      setDirty(false); setNote({ text: 'Saved' }); return true;
    } catch (e) { fail(e, `Could not save: ${e.message}`); return false; }
  }
  useEffect(() => { saveRef.current = save; });
  // Edits made in the Edit tab are sent before anything reads the files
  const settle = () => flush.current?.();
  async function changeView(v) {
    if (v === view) return;
    if (v === 'edit') { if (dirty && !await save()) return; }
    else if (view === 'edit') {
      await settle();
      // The code and the rebuilt preview still show the page as it was before the edits
      if (edited.current) { edited.current = false; try { await open(project); } catch (e) { setNote({ error: true, text: e.message }); } }
    }
    setView(v); if (v !== 'rebuilt' && v !== 'edit' && !pictured(project, width)) setWidth(1440);
  }
  const marked = useCallback(() => { edited.current = true; }, []);
  async function measure() {
    await settle();
    if (dirty && !await save()) return;
    setBusy(true); setNote({ text: 'Measuring your version' });
    try { setProject(await runJob(`/api/recheck/${project.name}`, {}, text => setNote({ text }))); await refresh(); setNote({ text: 'Scores updated for your version' }); }
    catch (e) { setNote(null); fail(e); }
    setBusy(false);
  }

  function chooseFormat(e) {
    if (project.locked) return setGate({ reason: 'signin', text: 'A free account lets you download 5 designs a month as ZIP files, with HTML, CSS, images and fonts.' });
    if (me?.downloadsLeft === 0 && !me.downloaded.includes(project.name)) return setGate({ reason: 'upgrade', text: 'You have used your free downloads for this month. Pick a plan to download every design.' });
    setFormats(e.currentTarget);
  }
  async function download(format) {
    await settle();
    if (dirty && !await save()) return;
    setNote({ text: 'Preparing your download' });
    try { await saveZip(zipUrl(project.name, format)); setNote(null); setAsk({ id: Math.random(), why: 'download', name: project.name }); getMe().then(setMe).catch(() => {}); }
    catch (e) { setNote(null); fail(e); }
  }

  const tabItems = [...(project && docs && editor && !project.locked ? [['edit', 'Edit', Pencil]] : []), ...VIEWS.filter(([v]) => v !== 'diff' || project?.match[1440] !== undefined)];
  const ready = project && docs, cssLocked = ready && project.locked && file === 'css';
  useEffect(() => {
    if (!ready) { editor_.current = null; return; }
    editor_.current ||= CodeMirror(host_.current, { lineNumbers: true, lineWrapping: true, tabSize: 2, extraKeys: { 'Ctrl-S': () => saveRef.current(), 'Cmd-S': () => saveRef.current() } });
    if (editor_.current.getDoc() !== docs[file]) editor_.current.swapDoc(docs[file]);
    editor_.current.setOption('readOnly', !!project.locked);
    editor_.current.refresh();
  }, [ready, docs, file, project]);
  useEffect(() => { if (view !== 'edit' && editor_.current) editor_.current.refresh(); }, [view]);
  useEffect(() => { const f = e => { if (dirty) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);

  return (
    <div className="glow flex min-h-screen flex-col lg:h-screen">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line px-4 py-3 xl:grid xl:grid-cols-[1fr_auto_1fr]">
        <div className="flex min-w-0 items-center gap-4 max-sm:w-full">
          <Brand to="/account" />
          {projects.length > 0 && (
            <div className="relative min-w-0 border-l border-line pl-4">
              <select aria-label="Converted pages" value={project?.name || ''} className="h-10 w-full max-w-56 cursor-pointer appearance-none truncate rounded-xl bg-transparent pr-8 pl-2 text-sm font-medium text-muted hover:bg-white/5 hover:text-ink"
                onChange={async e => { const p = projects.find(x => x.name === e.target.value); if (p && (!dirty || confirm(LOSE()))) { await settle(); edited.current = false; setNote(null); open(p).catch(err => setNote({ error: true, text: err.message })); } }}>
                <option value="" disabled>Converted pages</option>
                {projects.map(p => <option key={p.name} value={p.name} translate="no">{p.title || p.name}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute top-3 right-2 size-4 text-muted" aria-hidden="true" />
            </div>
          )}
        </div>
        {ready && (
          <div className="max-xl:order-last max-xl:w-full">
            <DeviceTabs value={width} onChange={setWidth} moving={moving} match={project.match} items={WIDTHS.filter(([w]) => pictured(project, w) || view === 'rebuilt' || view === 'edit')} />
          </div>
        )}
        {ready && (
          <div className="ml-auto flex items-center justify-end gap-2">
            <a href="/account" aria-label="New build" title="New build" className={cn(button, 'w-10 justify-center px-0')}><Plus aria-hidden="true" /></a>
            {!project.locked && <button className={cn(button, 'max-sm:w-10 max-sm:justify-center max-sm:px-0')} disabled={busy} onClick={measure} aria-label="Measure" title="Compare with the original again"><RefreshCw className={busy ? 'animate-spin' : ''} aria-hidden="true" /><span className="max-sm:hidden">Measure</span></button>}
            {!project.locked && <button className={cn(button, dirty && 'border-green text-green hover:border-green', 'max-sm:w-10 max-sm:justify-center max-sm:px-0')} disabled={!dirty} onClick={save} aria-label="Save"><Save aria-hidden="true" /><span className="max-sm:hidden">Save</span></button>}
            {!project.locked && <button className={cn(button, 'max-sm:w-10 max-sm:justify-center max-sm:px-0')} onClick={() => setOwn(true)} aria-label="Not right? Copy it from your own browser" title="Not right? Copy it from your own browser"><Bookmark aria-hidden="true" /></button>}
            {!project.locked && !local && project.source !== 'browser' && <button className={cn(button, 'max-sm:w-10 max-sm:justify-center max-sm:px-0')} onClick={() => setSharing(true)} aria-label="Share" title="Share a before and after page"><Share2 aria-hidden="true" /><span className="max-sm:hidden">Share</span></button>}
            <button className="btn-green inline-flex h-10 items-center gap-3 rounded-xl py-1 pr-1 pl-4 text-sm font-medium" onClick={chooseFormat} aria-haspopup={project.locked ? 'dialog' : 'menu'} aria-expanded={!!formats}>
              ZIP{!project.locked && <ChevronDown className={`-ml-1.5 size-4 transition-transform ${formats ? 'rotate-180' : ''}`} aria-hidden="true" />}<span className="grid size-8 place-items-center rounded-lg bg-night text-green">{project.locked ? <Lock className="size-4" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}</span>
            </button>
            <Formats at={formats} onPick={download} onClose={() => setFormats(null)} />
            <AccountMenu me={me} local={local} />
          </div>
        )}
        {!ready && <div className="ml-auto flex xl:col-start-3 xl:justify-self-end"><AccountMenu me={me} local={local} /></div>}
      </header>
      <Tip ask={ask} />
      <ShareDialog page={sharing ? project : null} onClose={() => setSharing(false)} />
      <BrowserCopyDialog open={own} onClose={() => setOwn(false)} />
      {note && <p role={note.error ? 'alert' : 'status'} className={`border-b border-line px-5 py-2.5 text-sm ${note.error ? 'bg-destructive/10 text-destructive' : 'bg-ground'}`}>{note.text}</p>}

      {!ready && !failed && <main className="grid flex-1 place-items-center"><Waiting text="Opening the design" /></main>}
      {ready && (
        <main className="grid min-h-0 flex-1 grid-rows-[70vh_70vh] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-1">
          {view === 'edit' && (
            <Suspense fallback={<section className="grid place-items-center lg:col-span-2"><Waiting text="Opening the editor" /></section>}>
              <Editor key={project.name} project={project} width={width} onEdited={marked} register={fn => { flush.current = fn; }}
                header={<LineTabs label="What to show" value={view} onChange={changeView} items={tabItems} moving={moving} />} />
            </Suspense>
          )}
          {view !== 'edit' && <section aria-label="Preview" className="flex min-h-0 min-w-0 flex-col">
            <div className="flex h-12 items-center border-b border-line">
              <LineTabs label="What to show" value={view} onChange={changeView} items={tabItems} moving={moving} />
              <span className="ml-auto px-4 text-xs text-muted tabular-nums max-sm:hidden">{`${width}px wide`}</span>
            </div>
            <Preview project={project} docs={docs} version={version} width={width} view={view} />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-line px-4 py-2.5 text-sm">
              {project.match[width] === undefined ? <span className="text-muted">Not compared yet. Choose Measure to get a score.</span> : <span><span className="font-semibold tabular-nums">{`${project.match[width]}%`}</span>{` match at ${width}px`}</span>}
              {project.scroll && <span><span className="font-semibold tabular-nums">{`${project.scroll.match}%`}</span>{' while scrolling'}</span>}
              <a href={`${project.base}report.html`} target="_blank" rel="noreferrer" className="ml-auto underline underline-offset-4">Full report</a>
            </div>
          </section>}
          <section aria-label="Code" className={cn('flex min-h-0 min-w-0 flex-col border-line max-lg:border-t lg:border-l', view === 'edit' && 'hidden')}>
            <div className="flex h-12 items-center border-b border-line">
              <LineTabs label="File" value={file} onChange={setFile} items={FILES} moving={moving} locked={project.locked ? 'css' : null} />
              {dirty && <span className="ml-auto flex items-center gap-2 px-4 text-xs text-green"><span className="size-1.5 rounded-full bg-green" />Not saved yet</span>}
            </div>
            {project.locked && !cssLocked && <p className="border-b border-line px-4 py-2.5 text-xs text-muted">Preview of the HTML. Sign in with Google to edit it and open the CSS.</p>}
            {cssLocked && <div className="grid flex-1 place-items-center p-6 text-center"><div className="w-full max-w-sm"><GateText reason="signin" text="The stylesheet is ready. A free Google sign-in opens it, and this design stays yours." next={`/studio?open=${project.name}`} /></div></div>}
            <div ref={host_} className={cn('min-h-0 flex-1', cssLocked && 'hidden')} />
          </section>
        </main>
      )}
      <Gate gate={gate} next={project && gate?.reason === 'signin' ? `/studio?open=${project.name}` : '/studio'} onClose={() => setGate(null)} />
    </div>
  );
}
