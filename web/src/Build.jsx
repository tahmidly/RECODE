import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, LoaderCircle, X } from 'lucide-react';
import { api, cancelJob, followJob, host, runJob, startJob } from '@/lib/api';
import { savedOptions } from '@/lib/options';
import { cn } from '@/lib/utils';
import { asIs, box, button, Formats, shortPath, Waiting } from './ui.jsx';
import { LiveBuild, PageList, partDone, Scores, widthsOf } from './Building.jsx';
import Compare from './Compare.jsx';
import NewBuild from './NewBuild.jsx';
import BrowserCopy, { BrowserCopyDialog } from './BrowserCopy.jsx';
import { AfterBuild, FeedbackDialog } from './Feedback.jsx';
import ShareDialog from './Share.jsx';

// Which of the found pages to build
function Choose({ found, busy, onBuild, onCancel }) {
  const main = found.pages.map(p => p.url), [picked, setPicked] = useState(() => new Set(main.slice(0, found.limit))), [open, setOpen] = useState(() => new Set()), none = !picked.size, tooMany = picked.size > found.limit;
  const toggle = set => url => set(old => { const next = new Set(old); if (!next.delete(url)) next.add(url); return next; }), flip = toggle(setPicked), fold = toggle(setOpen);
  const tick = (url, inner) => <label className={cn('flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-3 pr-3 text-sm', inner ? 'pl-12 text-muted sm:pl-13' : 'pl-5 sm:pl-6')}><input type="checkbox" checked={picked.has(url)} onChange={() => flip(url)} className="size-4 shrink-0 accent-green" /><span translate={asIs(url)} className="truncate">{shortPath(url)}</span></label>;
  return (
    <section aria-labelledby="choose" className={box}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:px-6">
        <div className="min-w-0">
          <h2 id="choose" className="truncate font-medium">{`${main.length} ${main.length === 1 ? 'page' : 'pages'} on ${host(found.url)}`}</h2>
          <p className="mt-1 text-sm text-muted">{found.pages.some(p => p.similar.length) ? 'Pages with the same design, such as products, are shown once.' : 'Untick the pages you do not need.'}</p>
        </div>
        {main.length > 1 && <button onClick={() => setPicked(new Set(none ? main.slice(0, found.limit) : []))} className="text-sm text-green hover:underline">{none ? 'Tick all' : 'Untick all'}</button>}
      </div>
      <ul className="max-h-96 divide-y divide-line overflow-y-auto border-y border-line">
        {found.pages.map(({ url, similar }) => (
          <li key={url}>
            <div className="flex items-center hover:bg-white/5">
              {tick(url)}
              {similar.length > 0 && <button onClick={() => fold(url)} aria-expanded={open.has(url)} className="flex shrink-0 items-center gap-1.5 py-3 pr-5 text-xs text-muted hover:text-ink sm:pr-6">{`${similar.length} similar`}<ChevronDown className={cn('size-4 transition-transform', open.has(url) && 'rotate-180')} aria-hidden="true" /></button>}
            </div>
            {open.has(url) && <ul className="border-t border-line bg-black/20">{similar.map(u => <li key={u} className="flex hover:bg-white/5">{tick(u, true)}</li>)}</ul>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:px-6">
        <p role="status" className={cn('text-sm', tooMany ? 'text-destructive' : 'text-muted')}>{tooMany ? `One website can have up to ${found.limit} pages. Untick ${picked.size - found.limit}.` : 'One to two minutes per page. You can close this tab.'}</p>
        <div className="flex gap-2">
          <button onClick={onCancel} className={button}>Cancel</button>
          <button disabled={none || tooMany || busy} onClick={() => onBuild(found.pages.flatMap(p => [p.url, ...p.similar]).filter(u => picked.has(u)))} className="btn-green inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-medium disabled:opacity-50">{busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{`Build ${picked.size} ${picked.size === 1 ? 'page' : 'pages'}`}</button>
        </div>
      </div>
    </section>
  );
}

const running = s => s.pages.some(p => p.status === 'waiting' || p.status === 'building');

function Steps({ now, names }) {
  return (
    <ol aria-label="Steps" className="mb-5 flex gap-1.5">
      {names.map((name, i) => (
        <li key={name} aria-current={i === now ? 'step' : undefined} className={cn('flex-1 border-t-2 pt-2.5 text-sm', i < now ? 'border-green text-muted' : i === now ? 'border-green font-medium' : 'border-white/12 text-white/45')}>{name}</li>
      ))}
    </ol>
  );
}

// What happens right now. Used for one page and for a whole website.
export function Progress({ title, note, done, cancel, children }) {
  const [busy, setBusy] = useState(false);
  return (
    <section aria-labelledby="building" className={cn(box, 'overflow-hidden')}>
      <div className="flex items-center justify-between gap-4 p-5 sm:px-6">
        <div className="min-w-0"><h2 id="building" translate="no" className="truncate text-lg font-medium">{title}</h2>{note && <p className="mt-0.5 truncate text-sm text-muted">{note}</p>}</div>
        <button disabled={busy} onClick={() => { setBusy(true); Promise.resolve(cancel()).finally(() => setBusy(false)); }} className={cn(button, 'shrink-0')}>{busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <X aria-hidden="true" />}Cancel</button>
      </div>
      <div role="progressbar" aria-label="Progress" aria-valuenow={Math.round(done)} aria-valuemin={0} aria-valuemax={100} className="h-1 bg-white/10"><div className="h-full bg-green transition-[width] duration-700" style={{ width: `${done}%` }} /></div>
      {children}
    </section>
  );
}

function BuildSite({ site, cancel, reload }) {
  const total = site.pages.length, over = site.pages.filter(p => p.status === 'done' || p.status === 'failed').length, { live } = site;
  return (
    <Progress title={site.title} note={total > 1 ? `Page ${Math.min(over + 1, total)} of ${total}` : host(site.url)} done={((over + (live ? partDone(live.log, live.off) : 0)) / total) * 100} cancel={cancel}>
      <LiveBuild key={live?.url || 'waiting'} address={live && `/api/site/${site.id}`} onSkip={reload} off={live?.off} url={live?.url || site.url} log={live?.log || []} picture={live?.picture} seconds={live?.seconds} queue={site.queue} />
      {total > 1 && <PageList site={site} className="border-t border-line" />}
    </Progress>
  );
}

function Ready({ me, page, site, download, onAgain, go, reward, onShare, onSpeed, speedOpen, speedSeen }) {
  const [formats, setFormats] = useState(null), [own, setOwn] = useState(false);
  const done = site ? site.pages.filter(p => p.name).length : 1, total = site ? site.pages.length : 1;
  const heading = !site ? 'Your page is ready' : done === total ? 'Your website is ready' : done ? `${done} of ${total} pages are ready` : 'No page could be built';
  return (
    <section aria-labelledby="ready">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0"><h2 id="ready" className="text-2xl font-medium tracking-tight">{heading}</h2><p translate="no" className="mt-0.5 truncate text-sm text-muted">{host((site || page).url)}</p></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={onAgain} className={button}>New build</button>
          {page && <a href={`/studio#${page.name}`} className={button}>Open in studio</a>}
          {done > 0 && <button onClick={e => { if (download() === true) setFormats(e.currentTarget); }} aria-haspopup={site ? undefined : 'menu'} aria-expanded={site ? undefined : !!formats} className="btn-green inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-medium"><Download className="size-4" aria-hidden="true" />Download ZIP{!site && <ChevronDown className={`-mr-1 size-4 transition-transform ${formats ? 'rotate-180' : ''}`} aria-hidden="true" />}</button>}
        </div>
      </div>
      {done > 0 && <AfterBuild key={page?.name || site.id} me={me} design={page?.name || site.pages.find(p => p.name)?.name} go={go} reward={reward} onShare={page && onShare} onSpeed={onSpeed} speedOpen={speedOpen} speedSeen={speedSeen} />}
      {page && <Compare page={page} className="aspect-[16/9] max-sm:aspect-[4/5]" />}
      {page && (widthsOf(page).length ? <Scores list={widthsOf(page)} className="mt-5" /> : <p className="mt-4 text-sm text-muted">Not compared yet. Choose Measure in the studio to get a score.</p>)}
      {page?.missingImages > 0 && <p role="status" className="mt-4 text-sm text-muted">Some pictures could not be copied.</p>}
      {page && <button onClick={() => setOwn(true)} className="mt-4 block text-sm text-muted underline hover:text-ink">Not right? Copy it from your own browser</button>}
      <BrowserCopyDialog open={own} onClose={() => setOwn(false)} />
      {site && (total > 1 || done < total) && <div className={cn(box, 'mt-6 overflow-hidden')}><PageList site={site} /></div>}
      <Formats at={formats} onPick={download} onClose={() => setFormats(null)} />
    </section>
  );
}

function Recent({ projects, go }) {
  if (!projects?.length) return null;
  return (
    <section aria-labelledby="recent" className="mt-14">
      <div className="mb-4 flex items-baseline justify-between"><h2 id="recent" className="font-medium">Recent designs</h2><button onClick={() => go('designs')} className="text-sm text-muted hover:text-green">See all</button></div>
      <ul className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-8 lg:grid-cols-3">
        {projects.slice(0, 4).map((p, i) => (
          <li key={p.name} className={i === 3 ? 'lg:hidden' : undefined}><a href={`/studio#${p.name}`} className="group block">
            <span className="block aspect-[16/10] overflow-hidden rounded-lg bg-white/5 ring-1 ring-line transition-shadow group-hover:ring-2 group-hover:ring-green"><img src={`${p.base}report/cover.png?${p.checked}`} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top" /></span>
            <span translate="no" className="mt-3 block truncate text-sm font-medium">{p.title || p.name}</span><span translate="no" className="block truncate text-sm text-muted">{host(p.url)}</span>
          </a></li>
        ))}
      </ul>
    </section>
  );
}

// Everything about building happens here: the address, choosing pages, watching, and the result.
export default function Build({ me, sites, projects, reload, download, downloadSite, setGate, go, onSpeed, speedOpen, speedSeen }) {
  const [found, setFound] = useState(null), [line, setLine] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [page, setPage] = useState(null), [ready, setReady] = useState(null), [last, setLast] = useState(null), [sharing, setSharing] = useState(null), seen = useRef(new Set());
  // A build that failed: its address and message go with "Tell us about it"
  const [failure, setFailure] = useState(null), [telling, setTelling] = useState(null), [copyOwn, setCopyOwn] = useState(false);
  // 'blocked': the site refuses RECODE's server or wants a sign-in. The person can copy the page from their own browser instead.
  const fail = (e, premium, url) => { setFailure(null); setCopyOwn(false); if (e.reason && e.reason !== 'blocked') return setGate({ reason: e.reason, text: e.message, premium }); if (e.cancelled) return; setError(e.message); setCopyOwn(e.reason === 'blocked' || e.help === 'browser'); if (url && !e.lost) setFailure({ url, text: e.message }); };
  const current = sites.find(running), finished = !current && sites.find(s => s.id === last);
  useEffect(() => { if (current) setLast(current.id); }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // One page
  async function follow(id, url, seconds = 0) {
    if (seen.current.has(id)) return; seen.current.add(id);
    setPage({ id, url, seconds, log: [] }); setReady(null);
    try { const r = await followJob(id, text => setPage(p => ({ ...p, log: [...p.log, text] })), picture => setPage(p => ({ ...p, picture })), queue => setPage(p => ({ ...p, queue })), off => setPage(p => ({ ...p, off }))); await reload(); setReady(r); } catch (e) { fail(e, false, url); await reload().catch(() => {}); }
    setPage(null);
  }
  async function buildPage(url) {
    setError(''); setCopyOwn(false);
    try { const going = follow(await startJob('/api/convert', { url, options: savedOptions() }), url); reload().catch(() => {}); await going; } catch (e) { if (e.reason) sessionStorage.setItem('recode-url', url); fail(e, false, url); } // goes on by itself after paying
  }
  // A build that was started in another tab, or before a reload
  useEffect(() => { if (me.job) follow(me.job.id, me.job.url, me.job.seconds); }, [me.job?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // A whole website
  async function look(url) {
    setError(''); setFound(null);
    if (!me.sites) {
      sessionStorage.setItem('recode-site', url); // goes on by itself after paying
      return setGate({ reason: 'upgrade', premium: true, text: `Premium finds the pages of ${host(url)} and builds them for you, up to 50 per website.` });
    }
    setLine('Starting');
    sessionStorage.setItem('recode-scan', url); // leaving this page and coming back joins the same search
    try { setFound(await runJob('/api/site/scan', { url }, setLine)); } catch (e) { if (!e.lost) sessionStorage.removeItem('recode-scan'); fail(e, true); } // a reload also cuts the line, and the search goes on
    setLine('');
  }
  function close() { sessionStorage.removeItem('recode-scan'); setFound(null); }
  async function buildSite(pages) {
    setBusy(true); setError('');
    try { const { id } = await (await api('/api/site', { method: 'POST', body: JSON.stringify({ url: found.url, title: found.title, pages, options: savedOptions() }) })).json(); await reload(); setLast(id); close(); scrollTo({ top: 0, behavior: 'instant' }); } catch (e) { fail(e, true); }
    setBusy(false);
  }
  async function cancelSite() {
    const empty = !current.pages.some(p => p.name);
    try { await api(`/api/site/${current.id}/stop`, { method: 'POST' }); for (let i = 0; i < 20 && running((await reload()).find(s => s.id === current.id)); i++) await new Promise(r => setTimeout(r, 300)); if (empty) setLast(null); } catch (e) { fail(e); }
  }
  // What the visitor asked for on the landing page, or before signing in or paying
  useEffect(() => {
    const url = sessionStorage.getItem('recode-url'), site = sessionStorage.getItem('recode-site'), scan = sessionStorage.getItem('recode-scan');
    if (url && me.left !== 0) { sessionStorage.removeItem('recode-url'); buildPage(url); } else if (me.sites && (site || scan)) { sessionStorage.removeItem('recode-site'); look(site || scan); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const step = page ? 'page' : line ? 'look' : found ? 'choose' : current ? 'site' : ready ? 'ready' : finished ? 'ready' : 'form';
  const path = page || (step === 'ready' && ready) ? ['Address', 'Build', 'Ready'] : ['Address', 'Choose pages', 'Build', 'Ready'];
  const result = step === 'ready' && (ready || projects.find(p => finished.pages.some(x => x.name === p.name)));
  return (
    <div>
      {step !== 'form' && <Steps names={path} now={{ page: 1, look: 0, choose: 1, site: 2, ready: path.length - 1 }[step]} />}
      {error && <p role="alert" className="mb-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}{failure && <> <button onClick={() => setTelling(failure)} className="ml-1 text-muted underline hover:text-ink">Tell us about it</button></>}</p>}
      {error && copyOwn && step === 'form' && <BrowserCopy />}
      {step === 'form' && <NewBuild me={me} onSite={look} onPage={buildPage} plans={() => go('plans')} invite={() => go('invite')} first={!projects?.length} />}
      {step === 'look' && <div className={box}><Waiting text={line} /></div>}
      {step === 'choose' && <Choose key={found.url} found={found} busy={busy} onBuild={buildSite} onCancel={close} />}
      {step === 'page' && <Progress title={host(page.url)} done={partDone(page.log, page.off) * 100} cancel={() => cancelJob(page.id).catch(fail)}><LiveBuild key={page.id} {...page} address={`/api/jobs/${page.id}`} /></Progress>}
      {step === 'site' && <BuildSite site={current} cancel={cancelSite} reload={reload} />}
      {step === 'ready' && <Ready me={me} onSpeed={onSpeed} speedOpen={speedOpen} speedSeen={speedSeen} page={result} site={ready ? null : finished} download={format => (ready ? download(ready, format) : downloadSite(finished))} onAgain={() => { setReady(null); setLast(null); }} go={go} reward={me.invite?.reward} onShare={me.user?.email && result.source !== 'browser' ? () => setSharing(projects.find(p => p.name === result.name) || result) : undefined} />}
      <ShareDialog page={sharing} onChange={reload} onClose={() => setSharing(null)} />
      {step === 'form' && <Recent projects={projects} go={go} />}
      <FeedbackDialog failure={telling} onClose={() => setTelling(null)} />
    </div>
  );
}
