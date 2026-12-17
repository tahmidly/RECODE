import { Fragment, useState } from 'react';
import { ChevronDown, CircleAlert, Download, Globe, LoaderCircle, RotateCw, Search, X } from 'lucide-react';
import { api, host } from '@/lib/api';
import { cn } from '@/lib/utils';
import { box, button, day } from './ui.jsx';
import { LiveBuild, PageList, Scores, widthsOf } from './Building.jsx';
import Compare from './Compare.jsx';

const icon = cn(button, 'w-10 shrink-0 justify-center px-0');
const running = s => s.pages.some(p => p.status === 'waiting' || p.status === 'building');

// A website that was cancelled before its first page was done leaves nothing to show.
export const worthShowing = s => s.pages.some(p => p.status !== 'stopped');

// What opens under a row: the original and the rebuilt page, the scores, and for a website its pages
function Details({ page, site, byName }) {
  const [pick, setPick] = useState(null), p = page || byName.get(pick) || byName.get(site.pages.find(x => x.name)?.name);
  const facts = p && [['Address', <a href={p.url} target="_blank" rel="noreferrer" className="break-all text-green hover:underline">{p.url.replace(/^https?:\/\//, '')}</a>], ['Built', new Date(p.checked).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })], p.seconds && ['Time needed', p.seconds < 60 ? `${p.seconds} seconds` : `${Math.floor(p.seconds / 60)} min ${p.seconds % 60} s`], p.scroll && ['Match while scrolling', `${p.scroll.match}%`]].filter(Boolean);
  return (
    <>
      {site?.live && <LiveBuild key={site.live.url} {...site.live} />}
      {p && (
        <div className={cn('grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-8', site?.live && 'border-t border-line')}>
          <Compare page={p} className="aspect-[16/10]" />
          <div className="min-w-0">
            <Scores list={widthsOf(p)} className="lg:grid-cols-2 xl:grid-cols-4" />
            <dl className="mt-5 space-y-2.5 border-t border-line pt-5 text-sm">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="shrink-0 text-muted">{k}</dt><dd className="min-w-0 text-right">{v}</dd></div>)}</dl>
            <a href={`/studio#${p.name}`} className="btn-green mt-6 inline-flex h-10 items-center rounded-xl px-5 text-sm font-medium">Open in studio</a>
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
      <span className="min-w-0"><span className="flex items-center gap-1.5"><span className="truncate font-medium group-hover:text-green">{title}</span><ChevronDown className={cn('size-4 shrink-0 text-muted transition-transform', open && 'rotate-180')} aria-hidden="true" /></span><span className="mt-0.5 block truncate text-xs text-muted">{host(url)}</span></span>
    </button>
  );
}

// One table with everything this account built: single pages and whole websites, newest first.
export default function Designs({ me, projects, sites, reload, setGate, download, downloadSite, build }) {
  const [find, setFind] = useState(''), [open, setOpen] = useState(() => new Set()), [error, setError] = useState('');
  const byName = new Map(projects.map(p => [p.name, p]));
  const rows = [
    ...projects.filter(p => !p.inSite).map(p => ({ key: p.name, title: p.title || p.name, url: p.url, time: Date.parse(p.checked), page: p })),
    ...sites.map(s => ({ key: s.id, title: s.title, url: s.url, time: s.created, site: s })),
  ].sort((a, b) => b.time - a.time);
  if (!rows.length) return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      <p className="font-medium">No designs yet</p><p className="mx-auto mt-1.5 mb-6 max-w-sm text-sm text-muted">Every page and website you build is listed here.</p>
      <button onClick={build} className="btn-green h-11 rounded-xl px-5 text-sm font-medium">New build</button>
    </div>
  );
  const words = find.trim().toLowerCase(), list = rows.filter(r => `${r.title} ${r.url} ${r.page?.name || ''}`.toLowerCase().includes(words));
  const fold = key => setOpen(old => { const next = new Set(old); if (!next.delete(key)) next.add(key); return next; });

  async function act(site, what) {
    setError('');
    try { await api(`/api/site/${site.id}/${what}`, { method: 'POST' }); await reload(); } catch (e) { if (e.reason) setGate({ reason: e.reason, text: e.message, premium: true }); else setError(e.message); }
  }
  // The whole row can be clicked. Its buttons and links keep doing their own thing.
  const row = key => ({ className: 'cursor-pointer hover:bg-white/[0.03]', onClick: e => { if (!e.target.closest('a, button')) fold(key); } });
  const details = (key, props) => open.has(key) && <tr><td colSpan={5} className="bg-black/25 p-0"><Details {...props} byName={byName} /></td></tr>;

  function siteRow({ key, title, url, time, site }) {
    const done = site.pages.filter(p => p.name), total = site.pages.length, busy = running(site), failed = site.pages.some(p => p.status === 'failed');
    return (
      <Fragment key={key}>
        <tr {...row(key)}>
          <td className="py-3.5 pl-5"><Name picture={byName.get(done[0]?.name)} title={title} url={url} open={open.has(key)} onOpen={() => fold(key)} /></td>
          <td className="px-3 text-muted max-md:hidden">Website</td>
          <td className="px-3 whitespace-nowrap max-sm:px-2"><span className="flex items-center gap-1.5">{busy && <LoaderCircle className="size-3.5 animate-spin text-green" aria-label="Building" />}{!busy && failed && <CircleAlert className="size-3.5 text-destructive" aria-label="Some pages failed" />}{done.length === total ? `${total} ${total === 1 ? 'page' : 'pages'}` : `${done.length} of ${total} ${total === 1 ? 'page' : 'pages'}`}</span></td>
          <td className="px-3 whitespace-nowrap text-muted max-lg:hidden">{day(time)}</td>
          <td className="py-3.5 pr-5 pl-2">
            <div className="flex justify-end gap-2">
              {busy && <button onClick={() => act(site, 'stop')} aria-label={`Cancel ${host(url)}`} title="Cancel" className={icon}><X aria-hidden="true" /></button>}
              {!busy && done.length < total && me.sites && <button onClick={() => act(site, 'continue')} aria-label={`Build the missing pages of ${host(url)}`} title="Build the missing pages" className={icon}><RotateCw aria-hidden="true" /></button>}
              {total === 1 && done.length > 0 && <a href={`/studio#${done[0].name}`} className={cn(button, 'max-sm:hidden')}>Open</a>}
              {done.length > 0 && <button onClick={() => downloadSite(site)} aria-label={`Download website ${host(url)}`} title="Download ZIP" className={icon}><Download aria-hidden="true" /></button>}
            </div>
          </td>
        </tr>
        {details(key, { site })}
      </Fragment>
    );
  }

  const pageRow = ({ key, title, url, time, page }) => (
    <Fragment key={key}>
      <tr {...row(key)}>
        <td className="py-3.5 pl-5"><Name picture={page} title={title} url={url} open={open.has(key)} onOpen={() => fold(key)} /></td>
        <td className="px-3 text-muted max-md:hidden">Page</td>
        <td className="px-3 whitespace-nowrap max-sm:px-2">1 page</td>
        <td className="px-3 whitespace-nowrap text-muted max-lg:hidden">{day(time)}</td>
        <td className="py-3.5 pr-5 pl-2">
          <div className="flex justify-end gap-2">
            <a href={`/studio#${page.name}`} className={cn(button, 'max-sm:hidden')}>Open</a>
            <button onClick={() => download(page)} aria-label={`Download ${page.name}`} title="Download ZIP" className={icon}><Download aria-hidden="true" /></button>
          </div>
        </td>
      </tr>
      {details(key, { page })}
    </Fragment>
  );

  return (
    <>
      {error && <p role="alert" className="mb-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      <label className="mb-5 flex h-11 max-w-sm items-center gap-2.5 rounded-xl border border-line bg-white/5 px-3.5 focus-within:border-green">
        <Search className="size-4 text-muted" aria-hidden="true" /><span className="sr-only">Search designs</span>
        <input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Search by name or address" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted" />
      </label>
      {!list.length ? <p role="status" className="text-sm text-muted">No design matches “{find.trim()}”.</p> : (
        <div className={cn(box, 'overflow-hidden')}>
          <table className="w-full table-fixed text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr><th className="py-3 pl-5 font-medium">Name</th><th className="w-24 px-3 font-medium max-md:hidden">Type</th><th className="w-40 px-3 font-medium max-sm:w-28 max-sm:px-2">Pages</th><th className="w-32 px-3 font-medium max-lg:hidden">Date</th><th className="w-36 pr-5 max-sm:w-28"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody className="divide-y divide-line">{list.map(r => (r.site ? siteRow(r) : pageRow(r)))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
