import { useCallback, useEffect, useRef, useState } from 'react';
import { Braces, Check, ChevronDown, CodeXml, Contrast, Download, Globe, Laptop, LoaderCircle, Lock, Monitor, Plus, RefreshCw, Save, Smartphone, Sparkles, Tablet } from 'lucide-react';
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
import { BorderBeam } from '@/components/ui/border-beam';
import { api, getProjects, host, runJob, takePendingUrl } from '@/lib/api';
import { cn } from '@/lib/utils';
import { getConfig, getMe, leftText } from '@/lib/account';
import { useMotionChoice } from '@/lib/motion';
import Brand from './Brand.jsx';
import { AccountMenu, button, Gate, GateText } from './ui.jsx';
import UrlForm from './UrlForm.jsx';

const WIDTHS = [[1920, 'Wide', Monitor], [1440, 'Desktop', Laptop], [768, 'Tablet', Tablet], [390, 'Phone', Smartphone]];
const VIEWS = [['rebuilt', 'Rebuilt', Sparkles], ['original', 'Original', Globe], ['diff', 'Difference', Contrast]];
const FILES = [['html', 'index.html', CodeXml], ['css', 'style.css', Braces]];
// What the server reports, grouped into the steps a visitor cares about.
const STEPS = [
  ['Open the page', /^(Starting|Opening|Scrolling to load)/],
  ['Read layout and styles', /^(Reading|Taking)/],
  ['Watch it scroll', /^(Recording|Scrolling the|Scroll behaviour)/],
  ['Write clean code', /^(Cleaning|Saving images|Writing|Removing|Removed)/],
  ['Compare with the original', /^(Comparing|Match|Repair|No further|Saving files)/],
];

// Both kinds of tabs have one green marker that slides to the chosen tab.
const slide = moving => (moving ? { type: 'spring', stiffness: 480, damping: 38 } : { duration: 0 });

function DeviceTabs({ items, value, onChange, match, moving }) {
  return (
    <div role="group" aria-label="Screen width" className="flex rounded-2xl border border-line bg-black/40 p-1 shadow-[inset_0_1px_rgb(255_255_255/0.05),0_12px_32px_-16px_#000]">
      {items.map(([id, text, Icon]) => {
        const on = value === id;
        return (
          <button key={id} aria-pressed={on} aria-label={`${text}, ${match[id]}% match`} onClick={() => onChange(id)}
            className={`relative flex h-11 flex-1 items-center justify-center gap-2.5 rounded-xl px-3.5 text-left whitespace-nowrap transition-colors ${on ? 'text-night' : 'text-muted hover:text-ink'}`}>
            {on && <motion.span layoutId="device" transition={slide(moving)} className="btn-green absolute inset-0 rounded-xl shadow-[0_0_28px_-6px_#2ef58e]" />}
            <Icon className="relative size-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span className="relative leading-none max-sm:hidden">
              <span className="block text-[13px] font-medium">{text}</span>
              <span className={`mt-1 block text-[11px] tabular-nums ${on ? 'text-night/75' : ''}`}>{match[id]}%</span>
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

function Progress({ url, step, line, moving }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => { const t = setInterval(() => setSeconds(s => s + 1), 1000); return () => clearInterval(t); }, []);
  return (
    <main className="grid flex-1 place-items-center px-5 py-16">
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-panel p-8 shadow-[0_30px_80px_-40px_rgba(10,10,10,0.35)]">
        <img src="/brand/recode-mark.svg" alt="" className={`mb-5 size-11 ${moving ? 'animate-pulse' : ''}`} />
        <h1 className="truncate text-2xl font-semibold tracking-tight">Converting {host(url)}</h1>
        <p className="mt-1.5 text-sm text-muted">This usually takes one to two minutes. <span className="tabular-nums">{seconds}s</span></p>
        <ol className="mt-8 space-y-4">
          {STEPS.map(([name], i) => (
            <li key={name} className={`flex items-center gap-3 ${i > step ? 'text-muted' : ''}`} aria-current={i === step ? 'step' : undefined}>
              <span className={`grid size-6 shrink-0 place-items-center rounded-full ${i < step ? 'bg-green text-night' : 'border border-line'}`}>
                {i < step ? <Check className="size-3.5" aria-hidden="true" /> : i === step ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : null}
              </span>
              <span className={i === step ? 'font-medium' : ''}>{name}</span>
            </li>
          ))}
        </ol>
        <p role="status" className="mt-8 truncate border-t border-line pt-5 font-mono text-xs text-muted">{line}</p>
        {moving && <BorderBeam size={180} duration={7} colorFrom="#2ef58e" colorTo="#0f7d49" />}
      </div>
    </main>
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
        : <img src={`${project.base}report/${view}-${width}.png?${project.checked}`} alt={`${view} at ${width}px`} style={{ width: width * scale, marginLeft: left, maxWidth: 'none' }} />}
    </div>
  );
}

export default function Studio() {
  const { moving } = useMotionChoice();
  const [projects, setProjects] = useState([]), [project, setProject] = useState(null), [docs, setDocs] = useState(null);
  const [job, setJob] = useState(null), [busy, setBusy] = useState(false), [note, setNote] = useState(null);
  const [width, setWidth] = useState(1440), [view, setView] = useState('rebuilt'), [file, setFile] = useState('html');
  const [version, setVersion] = useState(0), [dirty, setDirty] = useState(false);
  const [me, setMe] = useState(null), [local, setLocal] = useState(false), [gate, setGate] = useState(null);
  const host_ = useRef(null), editor = useRef(null), saved = useRef({}), started = useRef(false), saveRef = useRef(null);

  const refresh = useCallback(async () => { setMe(await getMe()); const list = await getProjects(); setProjects(list); return list; }, []);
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
    setWidth(w => (p.match[w] === undefined ? 1440 : w));
    history.replaceState(null, '', `/studio#${p.name}`);
  }, []);

  const convert = useCallback(async url => {
    setNote(null); setJob({ url, step: 0, line: 'Starting' });
    try {
      const result = await runJob('/api/convert', { url }, line => setJob(j => { const i = STEPS.findIndex(([, test]) => test.test(line)); return { ...j, line, step: Math.max(j.step, i) }; }));
      await refresh(); await open(result);
    } catch (e) {
      if (e.reason) sessionStorage.setItem('recode-url', url); // goes on by itself after signing in or paying
      fail(e);
    }
    setJob(null);
  }, [fail, open, refresh]);

  useEffect(() => {
    if (started.current) return; started.current = true;
    const url = takePendingUrl();
    getConfig().then(c => setLocal(c.local)).catch(() => {});
    refresh().then(list => { if (url) return convert(url); const name = location.hash.slice(1) || new URLSearchParams(location.search).get('open'), p = list.find(x => x.name === name); if (p) return open(p); }).catch(e => setNote({ error: true, text: e.message }));
  }, [convert, open, refresh]);

  async function save() {
    try {
      for (const f of ['html', 'css']) { const text = docs[f].getValue(); if (text !== saved.current[f]) { await api(`/api/files/${project.name}/${f}`, { method: 'PUT', body: text }); saved.current[f] = text; } }
      setDirty(false); setNote({ text: 'Saved' }); return true;
    } catch (e) { fail(e, `Could not save: ${e.message}`); return false; }
  }
  saveRef.current = save;
  async function measure() {
    if (dirty && !await save()) return;
    setBusy(true); setNote({ text: 'Measuring your version' });
    try { setProject(await runJob(`/api/recheck/${project.name}`, {}, text => setNote({ text }))); await refresh(); setNote({ text: 'Scores updated for your version' }); }
    catch (e) { setNote(null); fail(e); }
    setBusy(false);
  }

  async function download(e) {
    e.preventDefault();
    if (project.locked) return setGate({ reason: 'signin', text: 'A free account lets you download one design as a ZIP, with HTML, CSS, images and fonts.' });
    if (me?.downloadsLeft === 0 && !me.downloaded.includes(project.name)) return setGate({ reason: 'upgrade', text: 'You have used your free download. Pick a plan to download every design.' });
    if (dirty && !await save()) return;
    location.href = `/api/zip/${project.name}`;
    setTimeout(() => getMe().then(setMe).catch(() => {}), 1500);
  }

  const ready = !job && project && docs, cssLocked = ready && project.locked && file === 'css';
  useEffect(() => {
    if (!ready) { editor.current = null; return; }
    editor.current ||= CodeMirror(host_.current, { lineNumbers: true, lineWrapping: true, tabSize: 2, extraKeys: { 'Ctrl-S': () => saveRef.current(), 'Cmd-S': () => saveRef.current() } });
    if (editor.current.getDoc() !== docs[file]) editor.current.swapDoc(docs[file]);
    editor.current.setOption('readOnly', !!project.locked);
    editor.current.refresh();
  }, [ready, docs, file, project]);
  useEffect(() => { const f = e => { if (dirty) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);

  return (
    <div className="glow flex min-h-screen flex-col lg:h-screen">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line px-4 py-3 xl:grid xl:grid-cols-[1fr_auto_1fr]">
        <div className="flex min-w-0 items-center gap-4">
          <Brand />
          {projects.length > 0 && !job && (
            <div className="relative min-w-0 border-l border-line pl-4">
              <select aria-label="Converted pages" value={project?.name || ''} className="h-10 w-full max-w-56 cursor-pointer appearance-none truncate rounded-xl bg-transparent pr-8 pl-2 text-sm font-medium text-muted hover:bg-white/5 hover:text-ink"
                onChange={e => { const p = projects.find(x => x.name === e.target.value); if (p && (!dirty || confirm('You have unsaved edits. Open another page and lose them?'))) { setNote(null); open(p).catch(err => setNote({ error: true, text: err.message })); } }}>
                <option value="" disabled>Converted pages</option>
                {projects.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute top-3 right-2 size-4 text-muted" aria-hidden="true" />
            </div>
          )}
        </div>
        {ready && (
          <div className="max-xl:order-last max-xl:w-full">
            <DeviceTabs value={width} onChange={setWidth} moving={moving} match={project.match} items={WIDTHS.filter(([w]) => project.match[w] !== undefined)} />
          </div>
        )}
        {ready && (
          <div className="ml-auto flex items-center justify-end gap-2">
            <a href="/studio" aria-label="New page" title="New page" className={cn(button, 'w-10 justify-center px-0')}><Plus aria-hidden="true" /></a>
            {!project.locked && <button className={cn(button, 'max-sm:w-10 max-sm:justify-center max-sm:px-0')} disabled={busy} onClick={measure} aria-label="Measure" title="Compare with the original again"><RefreshCw className={busy ? 'animate-spin' : ''} aria-hidden="true" /><span className="max-sm:hidden">Measure</span></button>}
            {!project.locked && <button className={cn(button, dirty && 'border-green text-green hover:border-green', 'max-sm:w-10 max-sm:justify-center max-sm:px-0')} disabled={!dirty} onClick={save} aria-label="Save"><Save aria-hidden="true" /><span className="max-sm:hidden">Save</span></button>}
            <a className="btn-green inline-flex h-10 items-center gap-3 rounded-xl py-1 pr-1 pl-4 text-sm font-medium" href={`/api/zip/${project.name}`} onClick={download}>
              ZIP<span className="grid size-8 place-items-center rounded-lg bg-night text-green">{project.locked ? <Lock className="size-4" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}</span>
            </a>
            <AccountMenu me={me} local={local} />
          </div>
        )}
        {!ready && <div className="ml-auto flex xl:col-start-3 xl:justify-self-end"><AccountMenu me={me} local={local} /></div>}
      </header>
      {note && !job && <p role={note.error ? 'alert' : 'status'} className={`border-b border-line px-5 py-2.5 text-sm ${note.error ? 'bg-destructive/10 text-destructive' : 'bg-ground'}`}>{note.text}</p>}

      {job && <Progress {...job} moving={moving} />}
      {!job && !ready && (
        <main className="grid flex-1 place-items-center px-5 py-20 text-center">
          <div className="w-full"><img src="/brand/recode-icon.svg" alt="" className="mx-auto mb-7 size-20 rounded-[20px] shadow-[0_0_0_1px_rgb(46_245_142/0.25),0_0_70px_-10px_rgb(46_245_142/0.55)]" /><h1 className="mb-8 text-4xl font-semibold tracking-tight">Convert a page</h1><UrlForm id="studio-url" />{me && !local && <p className="mt-5 text-sm text-muted">{leftText(me)}{!me.user && <>. <a href="/sign-in" className="text-green underline underline-offset-4">Sign in</a> for 3</>}</p>}</div>
        </main>
      )}
      {ready && (
        <main className="grid min-h-0 flex-1 grid-rows-[70vh_70vh] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-1">
          <section aria-label="Preview" className="flex min-h-0 min-w-0 flex-col">
            <div className="flex h-12 items-center border-b border-line">
              <LineTabs label="What to show" value={view} onChange={setView} items={VIEWS} moving={moving} />
              <span className="ml-auto px-4 text-xs text-muted tabular-nums max-sm:hidden">{width}px wide</span>
            </div>
            <Preview project={project} docs={docs} version={version} width={width} view={view} />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-line px-4 py-2.5 text-sm">
              <span><span className="font-semibold tabular-nums">{project.match[width]}%</span> match at {width}px</span>
              {project.scroll && <span><span className="font-semibold tabular-nums">{project.scroll.match}%</span> while scrolling</span>}
              <a href={`${project.base}report.html`} target="_blank" rel="noreferrer" className="ml-auto underline underline-offset-4">Full report</a>
            </div>
          </section>
          <section aria-label="Code" className="flex min-h-0 min-w-0 flex-col border-line max-lg:border-t lg:border-l">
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
      <Gate gate={gate} next={project && gate?.reason === 'signin' ? `/studio?open=${project.name}` : '/studio'} onClose={() => { setGate(null); sessionStorage.removeItem('recode-url'); }} />
    </div>
  );
}
