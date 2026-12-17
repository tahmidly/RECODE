import { Fragment, useEffect, useRef, useState } from 'react';
import { ChevronDown, CircleAlert, Download, Ellipsis, ExternalLink, Globe, Pencil, RefreshCw, RotateCw, Search, TextCursorInput, Trash2, X } from 'lucide-react';
import { api, cancelJob, host } from '@/lib/api';
import { cn } from '@/lib/utils';
import { box, button, Confirm, day, Dialog, Ring } from './ui.jsx';
import { PageList, progress, Scores, widthsOf } from './Building.jsx';
import Compare from './Compare.jsx';
import Trash from './Trash.jsx';

const icon = cn(button, 'w-10 shrink-0 justify-center px-0');
const running = s => s.pages.some(p => p.status === 'waiting' || p.status === 'building');

// A website that was cancelled before its first page was done leaves nothing to show.
export const worthShowing = s => s.pages.some(p => p.status !== 'stopped');

// What opens under a row: the original and the rebuilt page, the scores, and for a website its pages
function Details({ page, site, byName }) {
  const [pick, setPick] = useState(null), p = page || byName.get(pick) || byName.get(site.pages.find(x => x.name)?.name);
  const facts = p && [['Address', <a key="address" href={p.url} translate="no" target="_blank" rel="noreferrer" className="break-all text-green hover:underline">{p.url.replace(/^https?:\/\//, '')}</a>], ['Built', new Date(p.checked).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })], p.seconds && ['Time needed', p.seconds < 60 ? `${p.seconds} seconds` : `${Math.floor(p.seconds / 60)} min ${p.seconds % 60} s`], p.scroll && ['Match while scrolling', `${p.scroll.match}%`]].filter(Boolean);
  return (
    <>
      {p && (
        <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-8">
          <Compare page={p} className="aspect-[16/10]" />
          <div className="min-w-0">
            {widthsOf(p).length ? <Scores list={widthsOf(p)} className="lg:grid-cols-2 xl:grid-cols-4" /> : <p className="text-sm text-muted">Not compared yet. Choose Measure in the studio to get a score.</p>}
            <dl className="mt-5 space-y-2.5 border-t border-line pt-5 text-sm">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="shrink-0 text-muted">{k}</dt><dd className="min-w-0 text-right">{v}</dd></div>)}</dl>
            <a href={`/studio#${p.name}`} className="btn-green mt-6 inline-flex h-10 items-center rounded-xl px-5 text-sm font-medium">Edit in studio</a>
          </div>
        </div>
      )}
      {site && (site.pages.length > 1 || !p) && <PageList site={site} picked={p?.name} onPick={setPick} className="border-t border-line" />}
    </>
  );
}

function Name({ picture, title, url, open, onOpen }) {
  return (
    <button onClick={onOpen} aria-expanded={open} className="group flex w-full items-center gap-3.5 text-left">
      <span className="grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-white/5 text-muted max-sm:hidden">{picture ? <img src={`${picture.base}report/rebuilt-1440.png?${picture.checked}`} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top" /> : <Globe className="size-4" aria-hidden="true" />}</span>
      <span className="min-w-0"><span className="flex items-center gap-1.5"><span translate="no" className="truncate font-medium group-hover:text-green">{title}</span><ChevronDown className={cn('size-4 shrink-0 text-muted transition-transform', open && 'rotate-180')} aria-hidden="true" /></span><span translate="no" className="mt-0.5 block truncate text-xs text-muted">{host(url)}</span></span>
    </button>
  );
}

// Type and date are hidden on small screens. A row that spans hidden columns would squeeze the others.
const columns = () => (innerWidth < 640 ? 3 : innerWidth < 768 ? 4 : innerWidth < 1024 ? 5 : 6);
function useColumns() {
  const [n, setN] = useState(columns);
  useEffect(() => { const f = () => setN(columns()); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  return n;
}

// What is being built right now, with the way to its progress and to stop it
function Now({ me, sites, go, cancel }) {
  const site = sites.find(running), job = me.job; if (!site && !job) return null;
  const live = site ? site.live : job, queue = site ? site.queue : job.queue, url = live?.url || site.url, state = progress(live?.log || [], live?.off);
  const total = site?.pages.length || 1, over = site ? site.pages.filter(p => p.status === 'done' || p.status === 'failed').length : 0, part = ((over + state.part) / total) * 100;
  return (
    <section aria-labelledby="now" className={cn(box, 'mb-6 overflow-hidden')}>
      <div className="flex items-center gap-4 p-4 max-sm:flex-wrap sm:px-5">
        <Ring className="size-11 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 id="now" translate="no" className="truncate font-medium">{site?.title || host(url)}</h2>
          <p role="status" className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-muted">{queue?.ahead ? <span>{queue.ahead === 1 ? 'You are next' : `${queue.ahead} builds ahead of you`}</span> : <><span>{state.name}</span><span>{`Step ${state.place} of ${state.count}`}</span></>}{total > 1 && <span>{`Page ${Math.min(over + 1, total)} of ${total}`}</span>}</p>
        </div>
        <div className="flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1 max-sm:[&>*]:justify-center">
          <button onClick={() => go('')} className="btn-green inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium">See progress</button>
          <button onClick={() => cancel(site)} className={button}><X aria-hidden="true" />Cancel</button>
        </div>
      </div>
      <div role="progressbar" aria-label="Progress" aria-valuenow={Math.round(part)} aria-valuemin={0} aria-valuemax={100} className="h-1 bg-white/10"><div className="h-full bg-green transition-[width] duration-700" style={{ width: `${Math.max(2, part)}%` }} /></div>
    </section>
  );
}

// The menu of one row. It opens above everything else, so the table cannot cut it off.
function Menu({ at, onClose, children }) {
  const menu = useRef(null);
  useEffect(() => {
    const el = menu.current; if (!at) return;
    // It stays next to its button, also while the page scrolls.
    const put = () => { const r = at.getBoundingClientRect(), h = el.offsetHeight; el.style.left = `${Math.max(12, r.right - el.offsetWidth)}px`; el.style.top = `${r.bottom + 8 + h > innerHeight ? Math.max(12, r.top - h - 8) : r.bottom + 8}px`; };
    el.showPopover(); put(); el.querySelector('a, button')?.focus({ preventScroll: true });
    addEventListener('scroll', put, { passive: true }); addEventListener('resize', put);
    return () => { removeEventListener('scroll', put); removeEventListener('resize', put); };
  }, [at]);
  const move = e => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!step) return; e.preventDefault();
    const all = [...menu.current.querySelectorAll('a, button')]; all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
  };
  return <div ref={menu} popover="auto" className="menu" onKeyDown={move} onToggle={e => { if (e.newState === 'closed') onClose(); }} onClick={() => menu.current.hidePopover()}>{at && children}</div>;
}

function Rename({ row, onSave, onClose }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function save(e) {
    e.preventDefault(); const title = new FormData(e.target).get('title').trim(); if (!title) return setError('Enter a name.');
    setBusy(true); setError('');
    try { await onSave(row, title); } catch (err) { setError(err.message); }
    setBusy(false);
  }
  return (
    <Dialog open={!!row} onClose={onClose} label="Rename">
      <form onSubmit={save} noValidate>
        <label htmlFor="new-name" className="text-lg font-medium">Rename</label>
        <input id="new-name" name="title" autoFocus defaultValue={row?.title} maxLength={120} onFocus={e => e.target.select()} autoComplete="off" className="mt-4 block h-12 w-full rounded-xl border border-line bg-white/5 px-4 outline-none focus:border-green" />
        {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
        <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={onClose} className={button}>Cancel</button><button disabled={busy} className="btn-green h-10 rounded-xl px-5 text-sm font-medium disabled:opacity-50">Save</button></div>
      </form>
    </Dialog>
  );
}

const VIEWS = [['all', 'All'], ['page', 'Pages'], ['site', 'Websites'], ['trash', 'Trash']];
const ORDER = { new: ['Newest first', (a, b) => b.time - a.time], old: ['Oldest first', (a, b) => a.time - b.time], name: ['Name', (a, b) => a.title.localeCompare(b.title)] };
const PER_VIEW = 20;

// One table with everything this account built: single pages and whole websites. They can be renamed, built again and deleted.
export default function Designs({ me, projects, sites, reload, setGate, download, downloadSite, go }) {
  const [find, setFind] = useState(''), [view, setView] = useState('all'), [order, setOrder] = useState('new'), [most, setMost] = useState(PER_VIEW);
  const [open, setOpen] = useState(() => new Set()), [picked, setPicked] = useState(() => new Set()), [error, setError] = useState(''), span = useColumns();
  const [menu, setMenu] = useState(null), [naming, setNaming] = useState(null), [removing, setRemoving] = useState(null), [busy, setBusy] = useState(false), [undo, setUndo] = useState(null);
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 9000); return () => clearTimeout(t); }, [undo]);
  const byName = new Map(projects.map(p => [p.name, p]));
  const rows = [
    ...projects.filter(p => !p.inSite).map(p => ({ key: p.name, kind: 'page', title: p.title || p.name, url: p.url, time: Date.parse(p.checked), page: p })),
    ...sites.filter(s => !running(s)).map(s => ({ key: s.id, kind: 'site', title: s.title, url: s.url, time: s.created, site: s })),
  ].sort(ORDER[order][1]);
  const words = find.trim().toLowerCase(), list = rows.filter(r => (view === 'all' || r.kind === view) && `${r.title} ${r.url} ${r.page?.name || ''}`.toLowerCase().includes(words)), shown = list.slice(0, most);
  const chosen = rows.filter(r => picked.has(r.key)), all = shown.length > 0 && shown.every(r => picked.has(r.key));
  const flip = set => key => set(old => { const next = new Set(old); if (!next.delete(key)) next.add(key); return next; }), fold = flip(setOpen), pick = flip(setPicked);
  const path = r => (r.site ? `/api/site/${r.key}` : `/api/designs/${r.key}`), post = (url, body) => api(url, { method: 'POST', body: JSON.stringify(body || {}) });

  async function act(work) {
    setError('');
    try { await work(); await reload(); } catch (e) { if (e.reason) setGate({ reason: e.reason, text: e.message, premium: true }); else { setError(e.message); await reload().catch(() => {}); } }
  }
  const cancel = site => act(() => (site ? post(`/api/site/${site.id}/stop`) : cancelJob(me.job.id)));
  async function rename(r, title) { await post(`${path(r)}/rename`, { title }); await reload(); setNaming(null); }
  async function remove() {
    const gone = []; setBusy(true);
    await act(async () => { for (const r of removing) { await post(`${path(r)}/delete`); gone.push(r); } });
    setBusy(false); setRemoving(null); setPicked(new Set()); if (gone.length) setUndo(gone);
  }
  const putBack = () => { const gone = undo; setUndo(null); act(async () => { for (const r of gone) await post(`/api/trash/${r.key}/restore`); }); };
  function again(r) { sessionStorage.setItem('recode-again', JSON.stringify({ url: r.url, kind: r.kind })); go(''); }

  function row(r) {
    const { key, title, url, time, page, site } = r, done = site?.pages.filter(p => p.name) || [], total = site ? site.pages.length : 1, failed = site?.pages.some(p => p.status === 'failed');
    const first = page || byName.get(done[0]?.name), ready = page ? 1 : done.length;
    return (
      <Fragment key={key}>
        {/* The whole row can be clicked. Its buttons and links keep doing their own thing. */}
        <tr className={cn('cursor-pointer hover:bg-white/[0.03]', picked.has(key) && 'bg-green/6')} onClick={e => { if (!e.target.closest('a, button, input, label')) fold(key); }}>
          <td className="py-3.5 pl-5 max-sm:hidden"><label className="grid size-6 cursor-pointer place-items-center"><input type="checkbox" checked={picked.has(key)} onChange={() => pick(key)} aria-label={`Select ${title}`} className="size-4 accent-green" /></label></td>
          <td className="py-3.5 pl-3 max-sm:pl-5"><Name picture={first} title={title} url={url} open={open.has(key)} onOpen={() => fold(key)} /></td>
          <td className="px-3 text-muted max-md:hidden">{site ? 'Website' : 'Page'}</td>
          <td className="px-3 max-sm:px-2"><span className="flex items-center gap-1.5">{failed && <CircleAlert className="size-3.5 text-destructive" aria-label="Some pages failed" />}{ready === total ? `${total} ${total === 1 ? 'page' : 'pages'}` : `${ready} of ${total} ${total === 1 ? 'page' : 'pages'}`}</span></td>
          <td className="px-3 whitespace-nowrap text-muted max-lg:hidden">{day(time)}</td>
          <td className="py-3.5 pr-5 pl-2">
            <div className="flex justify-end gap-2">
              {first && <a href={`/studio#${first.name}`} className={cn(button, 'max-sm:hidden')}>Edit</a>}
              <button onClick={e => setMenu({ at: e.currentTarget, row: r, first, ready, total })} aria-haspopup="menu" aria-label={`More for ${title}`} title="More" className={icon}><Ellipsis aria-hidden="true" /></button>
            </div>
          </td>
        </tr>
        {open.has(key) && <tr><td colSpan={span} className="bg-black/25 p-0"><Details page={page} site={site} byName={byName} /></td></tr>}
      </Fragment>
    );
  }

  const m = menu?.row;
  return (
    <>
      {error && <p role="alert" className="mb-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      <Now me={me} sites={sites} go={go} cancel={cancel} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="What to show" className="flex rounded-xl bg-white/5 p-1 max-sm:w-full">
          {VIEWS.map(([id, name]) => <button key={id} aria-pressed={view === id} onClick={() => { setView(id); setUndo(null); setPicked(new Set()); setMost(PER_VIEW); }} className={cn('h-9 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-colors max-sm:flex-1 max-sm:px-2', view === id ? 'bg-white/12 text-ink' : 'text-muted hover:text-ink')}>{name}</button>)}
        </div>
        {view !== 'trash' && <>
          <label className="flex h-11 min-w-52 flex-1 items-center gap-2.5 rounded-xl border border-line bg-white/5 px-3.5 focus-within:border-green">
            <Search className="size-4 text-muted" aria-hidden="true" /><span className="sr-only">Search designs</span>
            <input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Search by name or address" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted" />
          </label>
          <span className="relative"><select aria-label="Order" value={order} onChange={e => setOrder(e.target.value)} className="h-11 appearance-none rounded-xl border border-line bg-panel pr-10 pl-3.5 text-sm">{Object.entries(ORDER).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}</select><ChevronDown className="pointer-events-none absolute top-3.5 right-3.5 size-4 text-muted" aria-hidden="true" /></span>
        </>}
      </div>

      {view === 'trash' ? <Trash onChange={reload} /> : !rows.length ? (
        <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
          <p className="font-medium">No designs yet</p><p className="mx-auto mt-1.5 mb-6 max-w-sm text-sm text-muted">Every page and website you build is listed here.</p>
          <button onClick={() => go('')} className="btn-green h-11 rounded-xl px-5 text-sm font-medium">New build</button>
        </div>
      ) : !list.length ? <p role="status" className="text-sm text-muted">{words ? `No design matches “${find.trim()}”.` : 'Nothing here yet.'}</p> : (
        <>
          <div className={cn(box, 'overflow-hidden')}>
            {chosen.length > 0 && (
              <div className="flex h-14 items-center gap-3 border-b border-line bg-green/8 px-5 text-sm">
                <span role="status" className="mr-auto font-medium">{`${chosen.length} selected`}</span>
                <button onClick={() => setPicked(new Set())} className="px-2 text-muted hover:text-ink">Clear</button>
                <button onClick={() => setRemoving(chosen)} className={cn(button, 'h-9 text-destructive')}><Trash2 aria-hidden="true" />Delete</button>
              </div>
            )}
            <table className="w-full table-fixed text-left text-sm">
              <thead className="border-b border-line text-xs text-muted">
                <tr><th className="w-11 py-2 pl-5 max-sm:hidden"><label className="grid size-6 cursor-pointer place-items-center"><input type="checkbox" checked={all} onChange={() => setPicked(new Set(all ? [] : shown.map(r => r.key)))} aria-label="Select all" className="size-4 accent-green" /></label></th><th className="py-3 pl-3 font-medium max-sm:pl-5">Name</th><th className="w-24 px-3 font-medium max-md:hidden">Type</th><th className="w-32 px-3 font-medium max-sm:w-20 max-sm:px-2">Pages</th><th className="w-36 px-3 font-medium max-lg:hidden">Date</th><th className="w-38 pr-5 max-sm:w-18"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody className="divide-y divide-line">{shown.map(row)}</tbody>
            </table>
          </div>
          {list.length > most && <button onClick={() => setMost(most + PER_VIEW)} className={cn(button, 'mx-auto mt-5 flex')}>Show more</button>}
        </>
      )}

      <Menu at={menu?.at} onClose={() => setMenu(null)}>
        {m && <>
          {menu.first && <a href={`/studio#${menu.first.name}`}><Pencil aria-hidden="true" />Edit in studio</a>}
          <button onClick={() => setNaming(m)}><TextCursorInput aria-hidden="true" />Rename</button>
          {menu.ready > 0 && <button onClick={() => (m.site ? downloadSite(m.site) : download(m.page))}><Download aria-hidden="true" />Download ZIP</button>}
          {m.site && menu.ready < menu.total && me.sites && <button onClick={() => act(() => post(`${path(m)}/continue`))}><RotateCw aria-hidden="true" />Build the missing pages</button>}
          <button onClick={() => again(m)}><RefreshCw aria-hidden="true" />Build again</button>
          <a href={m.url} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" />Open the original</a>
          <hr />
          <button onClick={() => setRemoving([m])} className="text-destructive"><Trash2 aria-hidden="true" />Delete</button>
        </>}
      </Menu>
      <Rename row={naming} onSave={rename} onClose={() => setNaming(null)} />
      <Confirm open={!!removing} title={removing?.length > 1 ? `Delete ${removing.length} designs?` : 'Delete this design?'} name={removing?.length === 1 ? removing[0].title : ''} text="It stays in the trash for 30 days. Deleting does not give back a used design." action="Delete" busy={busy} onYes={remove} onClose={() => setRemoving(null)} />
      {undo && <div role="status" className="fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-5 rounded-xl border border-line bg-[#141c18] py-2.5 pr-3 pl-5 text-sm whitespace-nowrap max-lg:bottom-22"><span>{undo.length > 1 ? `${undo.length} designs deleted` : 'Design deleted'}</span><button onClick={putBack} className="h-9 rounded-lg px-3 font-medium text-green hover:bg-white/5">Undo</button></div>}
    </>
  );
}
