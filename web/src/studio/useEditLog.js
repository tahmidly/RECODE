// The edit log of one design in the browser: the ops, undo and redo, saving by itself, and keeping the work if the connection or the tab goes away.
// The server keeps the real log. This keeps a copy in memory (and in localStorage while something is unsaved) and sends the whole log, with the revision it was based on.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

const SAVE_AFTER = 3000, STEPS = 100, KEEPALIVE_MAX = 60000;
const keyOf = op => (op.t === 'attr' ? `a|${op.id}|${op.name}` : `t|${op.id}`);
const mirror = name => `recode-edit:${name}`;
const read = name => { try { return JSON.parse(localStorage.getItem(mirror(name))); } catch { return null; } };

export function useEditLog(name) {
  const log = useRef(new Map()), server = useRef({ rev: 0, epoch: 0 }), undo = useRef([]), redo = useRef([]);
  const again = useRef(null), edits = useRef(0), conflicted = useRef(false), dirty = useRef(false), flying = useRef(null), timer = useRef(0), tries = useRef(0), alive = useRef(true), other = useRef(null);
  const [state, setState] = useState({ ready: false, status: 'loading', error: '', conflict: null, canUndo: false, canRedo: false, tab: false, pending: [], edits: 0 });
  const set = patch => alive.current && setState(s => ({ ...s, ...patch }));
  const body = () => JSON.stringify({ baseRev: server.current.rev, epoch: server.current.epoch, ops: [...log.current.values()] });
  const keep = useCallback(() => { try { if (dirty.current) localStorage.setItem(mirror(name), JSON.stringify({ ...server.current, ops: [...log.current.values()] })); else localStorage.removeItem(mirror(name)); } catch { /* storage is full or off */ } }, [name]);
  const steps = () => set({ canUndo: undo.current.length > 0, canRedo: redo.current.length > 0 });

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (flying.current) return flying.current;
    if (!dirty.current) return;
    const sent = body(), mine = flying.current = (async () => {
      set({ status: 'saving' });
      try {
        const res = await fetch(`/api/edit/${name}`, { method: 'PUT', body: sent });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          server.current = { ...server.current, rev: data.rev }; tries.current = 0;
          if (body() === JSON.stringify({ ...JSON.parse(sent), baseRev: data.rev })) { dirty.current = false; keep(); set({ status: 'saved', error: '' }); other.current?.postMessage({ t: 'saved' }); }
          else { keep(); timer.current = setTimeout(() => again.current(), 300); }
        } else if (res.status === 409 && data.reason === 'stale') { keep(); conflicted.current = true; set({ status: 'conflict', conflict: { rev: data.rev, epoch: data.epoch, ops: data.ops } }); }
        else if (res.status === 429 || res.status === 503 || res.status >= 500) throw new Error(String(res.status));
        else { keep(); set({ status: 'error', error: data.error || 'Could not save' }); }
      } catch {
        keep(); tries.current++;
        set({ status: 'offline' });
        timer.current = setTimeout(() => again.current(), Math.min(30000, 2000 * 2 ** Math.min(tries.current, 4)));
      } finally { flying.current = null; }
    })();
    return mine;
  }, [name, keep]);
  useEffect(() => { again.current = save; });

  const later = useCallback(() => { edits.current++; set({ edits: edits.current }); dirty.current = true; keep(); clearTimeout(timer.current); timer.current = setTimeout(() => again.current(), SAVE_AFTER); if (!conflicted.current) set({ status: 'saving', error: '' }); }, [keep]);

  // Starts with what the server has. Edits that were kept here but never saved (same revision) come back as pending: the studio applies them to the page.
  const load = useCallback(async () => {
    conflicted.current = false; set({ ready: false, status: 'loading', conflict: null });
    const data = await (await api(`/api/edit/${name}`)).json();
    server.current = { rev: data.rev, epoch: data.epoch };
    log.current = new Map(data.ops.map(op => [keyOf(op), op])); undo.current = []; redo.current = []; dirty.current = false;
    const kept = read(name); let pending = [];
    if (kept && kept.rev === data.rev && kept.epoch === data.epoch && kept.ops?.length) {
      for (const op of kept.ops) { if (!log.current.has(keyOf(op)) || JSON.stringify(log.current.get(keyOf(op))) !== JSON.stringify(op)) { log.current.set(keyOf(op), op); pending.push(op); } }
      if (pending.length) { dirty.current = true; timer.current = setTimeout(() => again.current(), 800); }
    } else if (kept) localStorage.removeItem(mirror(name));
    if (pending.length) edits.current++;
    set({ ready: true, status: dirty.current ? 'saving' : 'saved', pending, edits: edits.current, canUndo: false, canRedo: false });
    return data;
  }, [name]);

  // A change made in the page: the op, and the op that undoes it
  const record = useCallback((op, inverse) => {
    log.current.delete(keyOf(op)); log.current.set(keyOf(op), op);
    undo.current.push({ op, inverse }); if (undo.current.length > STEPS) undo.current.shift(); redo.current = [];
    later(); steps();
  }, [later]);
  const step = useCallback((from, to, which) => {
    const e = from.current.pop(); if (!e) return null;
    const op = which === 'undo' ? e.inverse : e.op; log.current.delete(keyOf(op)); log.current.set(keyOf(op), op);
    to.current.push(e); later(); steps(); return op;
  }, [later]);
  const doUndo = useCallback(() => step(undo, redo, 'undo'), [step]);
  const doRedo = useCallback(() => step(redo, undo, 'redo'), [step]);

  // Everything that is waiting goes to the server now (the studio asks before it reads the files or leaves the tab)
  const flush = useCallback(async () => {
    for (let i = 0; i < 4 && dirty.current && !conflicted.current; i++) { await save(); if (tries.current) break; }
  }, [save]);
  // The server has newer edits than this tab: take them (and the studio reloads the page), or keep ours and send them over the top
  const takeLatest = useCallback(async () => { dirty.current = false; keep(); await load(); return true; }, [load, keep]);
  const overwrite = useCallback(() => { const c = state.conflict; conflicted.current = false; server.current = { rev: c.rev, epoch: c.epoch }; set({ conflict: null, status: 'saving' }); dirty.current = true; return save(); }, [state.conflict, save]);
  // Used after a restore: the server's answer is the new log
  const replace = useCallback((rev, ops) => { server.current = { ...server.current, rev }; log.current = new Map(ops.map(op => [keyOf(op), op])); undo.current = []; redo.current = []; dirty.current = false; conflicted.current = false; keep(); steps(); set({ status: 'saved', conflict: null }); }, []); // eslint-disable-line

  useEffect(() => {
    alive.current = true;
    const hide = () => {
      if (!dirty.current || flying.current || conflicted.current) return;
      const text = body();
      if (text.length < KEEPALIVE_MAX) fetch(`/api/edit/${name}`, { method: 'PUT', body: text, keepalive: true }).catch(() => {}); else save();
    };
    const visible = () => { if (document.visibilityState === 'hidden') hide(); };
    document.addEventListener('visibilitychange', visible); addEventListener('pagehide', hide);
    const online = () => { if (dirty.current) save(); }; addEventListener('online', online);
    // A second tab on the same design would write over this one
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(mirror(name)); other.current = ch;
      ch.onmessage = e => { if (e.data.t === 'open') { ch.postMessage({ t: 'here' }); set({ tab: true }); } else if (e.data.t === 'here') set({ tab: true }); };
      ch.postMessage({ t: 'open' });
    }
    return () => { alive.current = false; document.removeEventListener('visibilitychange', visible); removeEventListener('pagehide', hide); removeEventListener('online', online); other.current?.close(); clearTimeout(timer.current); };
  }, [name]); // eslint-disable-line

  return { ...state, load, record, undo: doUndo, redo: doRedo, save, flush, takeLatest, overwrite, replace, rev: () => server.current.rev, dirty: () => dirty.current };
}
