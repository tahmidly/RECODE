import { useCallback, useEffect, useRef, useState } from 'react';
import { History, Redo2, TriangleAlert, Undo2 } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Waiting, button } from '../ui.jsx';
import { esc } from '../../../src/edit/clean.js';
// oxlint-disable-next-line import/default
import cleanSource from '../../../src/edit/clean.js?raw';
import frameSource from './frame.js?raw';
import Toolbar from './Toolbar.jsx';
import { useEditLog } from './useEditLog.js';

// The page inside the preview gets the shared cleaner, then the frame's own code
const FRAME = `(()=>{${cleanSource.replace(/^export /gm, '')}\n${frameSource}})()`.replace(/<\/script/gi, '<\\/script');
const input = 'block h-11 w-full rounded-xl border border-line bg-white/5 px-3.5 text-sm outline-none placeholder:text-white/35 focus:border-green';
const CHIP = { saved: ['Saved', 'bg-green'], saving: ['Saving…', 'bg-white/50 animate-pulse'], offline: ['Offline, will save', 'bg-destructive'], 'error': ['Not saved', 'bg-destructive'], conflict: ['Not saved', 'bg-destructive'], loading: ['Opening', 'bg-white/50'] };
const time = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function Field({ label, note, value, onChange, onDone, placeholder }) {
  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      {note && <span className="mt-0.5 block text-xs text-muted">{note}</span>}
      <input value={value} onChange={e => onChange(e.target.value)} onBlur={onDone} onKeyDown={e => { if (e.key === 'Enter') onDone(); }} placeholder={placeholder} autoComplete="off" spellCheck="false" className={cn(input, 'mt-2')} />
    </label>
  );
}

// The Edit tab: the page on the left, what can be changed about the selected part on the right.
// header: the studio's tabs. onEdited: called after something changed, so the studio knows its code is out of date.
export default function Editor({ project, header, width, onEdited, register }) {
  const log = useEditLog(project.name), { record, load, replace, takeLatest, overwrite } = log;
  const stage = useRef(null), frame = useRef(null), port = useRef(null), y = useRef(0), pending = useRef([]), [size, setSize] = useState([0, 0]);
  const [doc, setDoc] = useState(null), [ready, setReady] = useState(false), [failed, setFailed] = useState(''), [sel, setSel] = useState(null), [fmt, setFmt] = useState({}), [draft, setDraft] = useState({});
  const [versions, setVersions] = useState(null), [busy, setBusy] = useState(false);
  const field = useRef(null);

  const send = useCallback(m => port.current?.postMessage(m), []);
  const { name, base } = project;
  const page = useCallback(async () => {
    const text = await (await api(`/api/edit/${name}/page`)).text();
    setReady(false); port.current = null;
    setDoc(text.replace(/<head>/i, () => `<head><base href="${base}"><script>${FRAME}</script>`));
  }, [name, base]);
  const start = useCallback(async () => {
    setFailed('');
    try { await load(); await page(); } catch (e) { setFailed(e.message); }
  }, [load, page]);
  useEffect(() => { start(); }, [start]);
  useEffect(() => { register?.(() => log.flush()); return () => register?.(null); }); // the studio asks for a save before it leaves this tab
  useEffect(() => { if (doc !== null && frame.current) frame.current.srcdoc = doc; }, [doc]);
  useEffect(() => { pending.current = log.pending; }, [log.pending]);
  useEffect(() => { const o = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height])); o.observe(stage.current); return () => o.disconnect(); }, []);
  useEffect(() => { if (log.edits) onEdited?.(); }, [log.edits, onEdited]);

  // The page says hello when it can be used: it gets a private channel, and everything else goes through that
  useEffect(() => {
    const hello = e => {
      if (e.source !== frame.current?.contentWindow || e.data?.recodeEdit !== 'hello' || port.current) return;
      const channel = new MessageChannel(); port.current = channel.port1;
      channel.port1.onmessage = ({ data: m }) => {
        if (m.t === 'ready') { setReady(true); for (const op of pending.current) channel.port1.postMessage({ t: 'apply', op }); pending.current = []; }
        else if (m.t === 'sel') { setSel(m.id ? m : null); setFmt({}); setDraft(m.id ? { ...m.values, text: m.text } : {}); }
        else if (m.t === 'rect') setSel(s => (s ? { ...s, rect: m.rect } : s));
        else if (m.t === 'fmt') setFmt(m);
        else if (m.t === 'scroll') y.current = m.y;
        else if (m.t === 'op') record(m.op, { t: 'text', id: m.op.id, html: m.prev });
        else if (m.t === 'undo') { const op = log.undo(); if (op) channel.port1.postMessage({ t: 'apply', op }); }
        else if (m.t === 'redo') { const op = log.redo(); if (op) channel.port1.postMessage({ t: 'apply', op }); }
      };
      e.source.postMessage({ recodeEdit: 'init', y: y.current }, '*', [channel.port2]);
    };
    addEventListener('message', hello); return () => removeEventListener('message', hello);
  }, [record, log.undo, log.redo]); // eslint-disable-line

  const undoNow = () => { const op = log.undo(); if (op) send({ t: 'apply', op }); };
  const redoNow = () => { const op = log.redo(); if (op) send({ t: 'apply', op }); };

  // A change typed in the side panel: shown in the page at once, and logged with the op that takes it back
  function change(name) {
    if (!sel) return;
    const was = name === 'text' ? sel.text ?? '' : sel.values[name], now = draft[name] ?? '';
    if (now === was) return;
    const op = name === 'text' ? { t: 'text', id: sel.id, html: esc(now) } : { t: 'attr', id: sel.id, name, value: now };
    const back = name === 'text' ? { t: 'text', id: sel.id, html: esc(was) } : { t: 'attr', id: sel.id, name, value: was };
    record(op, back); send({ t: 'apply', op });
    setSel(s => (name === 'text' ? { ...s, text: now } : { ...s, values: { ...s.values, [name]: now } }));
  }
  // The change is logged when the field is left, on Enter, or after a pause in typing
  const again = useRef(null); useEffect(() => { again.current = change; });
  const typing = name => v => { setDraft(d => ({ ...d, [name]: v })); clearTimeout(field.current); field.current = setTimeout(() => again.current(name), 900); };
  useEffect(() => () => clearTimeout(field.current), []);

  async function showVersions() {
    if (versions) return setVersions(null);
    await log.save();
    try { setVersions((await (await api(`/api/edit/${name}/history`)).json()).list); } catch (e) { setFailed(e.message); }
  }
  async function restore(rev) {
    setBusy(true);
    try {
      await log.save();
      const r = await (await api(`/api/edit/${name}/restore`, { method: 'POST', body: JSON.stringify({ rev, baseRev: log.rev() }) })).json();
      replace(r.rev, r.ops); onEdited?.(); setVersions(null); setSel(null); await page();
    } catch (e) { setFailed(e.message); }
    setBusy(false);
  }
  const latest = async () => { await takeLatest(); onEdited?.(); setSel(null); await page(); };

  const scale = Math.min(1, size[0] / width || 1), left = Math.max(0, (size[0] - width * scale) / 2);
  const r = sel?.rect, floating = sel && /t/.test(sel.k) && r && r.y + r.h > 0 && r.y < (size[1] / scale || 0);
  const at = floating ? { left: Math.max(6, Math.min(left + r.x * scale, size[0] - 280)), top: r.y * scale > 56 ? r.y * scale - 50 : (r.y + r.h) * scale + 8 } : null;
  const [label, dot] = CHIP[log.status] || CHIP.saved;
  const k = sel?.k || '';

  return (
    <>
      <section aria-label="Editor" className="flex min-h-0 min-w-0 flex-col">
        <div className="flex h-12 items-center border-b border-line">
          {header}
          <span role="status" className="ml-auto flex items-center gap-2 px-4 text-xs text-muted"><span className={cn('size-1.5 rounded-full', dot)} />{label}</span>
          <div className="flex pr-2">
            <button aria-label="Undo" title="Undo" disabled={!log.canUndo} onClick={undoNow} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-white/10 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"><Undo2 className="size-4" aria-hidden="true" /></button>
            <button aria-label="Redo" title="Redo" disabled={!log.canRedo} onClick={redoNow} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-white/10 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"><Redo2 className="size-4" aria-hidden="true" /></button>
          </div>
        </div>
        <div ref={stage} className="relative min-h-0 flex-1 overflow-hidden bg-ground">
          <iframe ref={frame} title="Page to edit" sandbox="allow-scripts" className="absolute top-0 border-0 bg-white" style={{ width, height: size[1] / scale || 0, left, transform: `scale(${scale})`, transformOrigin: '0 0' }} />
          {at && <Toolbar at={at} fmt={fmt} send={send} />}
          {(!ready || !log.ready) && !failed && <div className="absolute inset-0 grid place-items-center bg-ground/80"><Waiting text="Opening the editor" /></div>}
          {failed && <div role="alert" className="absolute inset-0 grid place-items-center bg-ground p-6 text-center text-sm text-destructive">{failed}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-line px-4 py-2.5 text-sm text-muted">Click any text to change it. Your changes save by themselves.</div>
      </section>
      <section aria-label="Edit panel" className="flex min-h-0 min-w-0 flex-col border-line max-lg:border-t lg:border-l">
        <div className="flex h-12 items-center gap-2 border-b border-line px-4 text-sm font-medium">Edit</div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          {log.conflict && (
            <div role="alert" className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
              <p className="flex items-center gap-2 font-medium text-destructive"><TriangleAlert className="size-4" aria-hidden="true" />This design was changed somewhere else.</p>
              <p className="mt-1 text-muted">Another tab or device saved newer edits. Choose which ones to keep.</p>
              <div className="mt-3 flex gap-2"><button className={button} onClick={latest}>Load latest</button><button className={button} onClick={overwrite}>Keep mine</button></div>
            </div>
          )}
          {log.status === 'error' && <p role="alert" className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{log.error}</p>}
          {log.tab && <p className="rounded-2xl border border-line bg-white/5 p-4 text-sm text-muted">This design is also open in another tab. Edits made there can replace yours.</p>}
          {!sel && <div className="rounded-2xl border border-line bg-panel p-4 text-sm text-muted"><p className="font-medium text-ink">Nothing selected</p><p className="mt-1">Click any text on the page and type to change it. Pictures, links, buttons and form fields show their settings here.</p></div>}
          {sel && (
            <div className="space-y-4">
              {k.includes('t') && <p className="text-sm text-muted">Type to change the text. Select words to make them bold, italic or a link.</p>}
              {k.includes('p') && <Field label="Button text" value={draft.text ?? ''} onChange={typing('text')} onDone={() => change('text')} />}
              {k.includes('a') && <Field label="Picture description" note="Read aloud to people who cannot see the picture." value={draft.alt ?? ''} onChange={typing('alt')} onDone={() => change('alt')} />}
              {k.includes('h') && <Field label="Link address" note="Where this link goes." value={draft.href ?? ''} onChange={typing('href')} onDone={() => change('href')} placeholder="https://" />}
              {k.includes('l') && <Field label="Placeholder text" note="The grey words inside the empty field." value={draft.placeholder ?? ''} onChange={typing('placeholder')} onDone={() => change('placeholder')} />}
            </div>
          )}
          <div>
            <button className={button} onClick={showVersions} aria-expanded={!!versions}><History aria-hidden="true" />Earlier versions</button>
            {versions && (
              <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-panel text-sm">
                {versions.map(v => <li key={v.rev} className="flex items-center gap-3 px-4 py-3"><span className="tabular-nums">{time(v.created)}</span><span className="text-muted">{v.edits} {v.edits === 1 ? 'change' : 'changes'}</span><button disabled={busy} onClick={() => restore(v.rev)} className="ml-auto text-green underline underline-offset-4 disabled:opacity-50">Restore</button></li>)}
                <li className="flex items-center gap-3 px-4 py-3"><span>As it was built</span><button disabled={busy} onClick={() => restore(-1)} className="ml-auto text-green underline underline-offset-4 disabled:opacity-50">Restore</button></li>
              </ul>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
