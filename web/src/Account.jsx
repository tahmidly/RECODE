import { useEffect, useRef, useState } from 'react';
import { Check, CreditCard, LayoutGrid, LoaderCircle, LogOut, Plus, Receipt, User } from 'lucide-react';
import { api, getProjects } from '@/lib/api';
import { fromPage, getConfig, getMe, leftText, signOut } from '@/lib/account';
import { cn } from '@/lib/utils';
import Brand from './Brand.jsx';
import { AccountMenu, Avatar, box, button, day, Gate, LangSwitch, Waiting } from './ui.jsx';
import Build from './Build.jsx';
import { PayWindow, Sales } from './Pay.jsx';
import Designs, { worthShowing } from './Designs.jsx';

// The dashboard. Each section has its own address: /account, /account/designs, /account/plans and so on.
const SECTIONS = [
  ['', 'Build', Plus],
  ['designs', 'Designs', LayoutGrid],
  ['plans', 'Plan', CreditCard],
  ['sales', 'Payments', Receipt], // only the owner
  ['profile', 'Account', User],
];
const MOVED = { websites: '', payments: 'plans' }; // addresses of earlier versions
// id, name, price in taka, designs, downloads, whole websites
const PLANS = [
  ['free', 'Free', 0, '1 in total', '1 in total', false],
  ['starter', 'Starter', 99, '5', 'All', false],
  ['plus', 'Plus', 299, '15', 'All', false],
  ['pro', 'Premium', 999, 'Unlimited', 'All', true],
];
const PLAN_NAME = Object.fromEntries(PLANS.map(([id, name]) => [id, name]));
const PAYMENT = {
  paid: 'Payment received. Your plan is ready.',
  checking: 'bKash is still confirming your payment. Reload this page in a minute. Do not pay again.',
  cancelled: 'You cancelled the payment. Nothing was charged.',
  failed: 'The payment did not go through. You can try again.',
};

function readPlace() {
  const query = new URLSearchParams(location.search), id = location.pathname.split('/')[2] || '';
  // Landing page links (/account?plan=plus) and older #plans links open the plans
  if (!id && (query.get('plan') || location.hash === '#plans')) return 'plans';
  return MOVED[id] ?? (SECTIONS.some(([s]) => s === id) ? id : '');
}
const address = id => `/account${id ? `/${id}` : ''}`;

function Go({ to, go, className, children, ...rest }) {
  if (to[0] === '/') return <a href={to} className={className}>{children}</a>; // leaves the dashboard
  return <a href={address(to)} className={className} {...rest} onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); go(to); }}>{children}</a>;
}

function Plans({ me, chosen, payments, reload }) {
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [paying, setPaying] = useState(null), review = me.payments?.find(p => p.status === 'review');
  async function buy(id) {
    if (me.payTo) { const [, name, price] = PLANS.find(p => p[0] === id); return setPaying({ id, name, price }); }
    setBusy(id); setError('');
    try { location.href = (await (await api(`/api/pay/${id}`, { method: 'POST' })).json()).url; } catch (e) { setError(e.message); setBusy(''); }
  }
  const cell = 'flex justify-between gap-4 md:block', label = 'text-muted md:sr-only';
  return (
    <>
      {error && <p role="alert" className="mb-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {paying && <PayWindow plan={paying} number={me.payTo} onClose={() => setPaying(null)} onSent={async () => { await reload(); setPaying(null); scrollTo({ top: 0, behavior: 'instant' }); }} />}
      {review && <p role="status" className="mb-8 rounded-xl border border-green/40 bg-green/8 px-5 py-4">{`We are checking your payment of ৳${review.amount}, transaction ${review.trx}. ${PLAN_NAME[review.plan]} opens when it is confirmed.`}</p>}
      {me.designs !== null && (
        <div className="mb-10 max-w-md">
          <p className="text-lg">{`You have used ${me.used} of ${me.designs} designs.`}</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-green" style={{ width: `${Math.min(100, (me.used / me.designs) * 100)}%` }} /></div>
          {me.ends && <p className="mt-3 text-sm text-muted">{`${me.planName} ends on ${day(me.ends)}. It does not renew by itself.`}</p>}
        </div>
      )}
      <div role="table" aria-label="Plans" className={cn(box, 'overflow-hidden text-sm')}>
        <div role="row" className="grid grid-cols-[1.3fr_1fr_1fr_1.1fr_1fr_13rem] gap-4 border-b border-line px-6 py-3.5 text-muted max-md:hidden">
          {['Plan', 'Designs', 'Downloads', 'Whole websites', '30 days'].map(t => <span role="columnheader" key={t}>{t}</span>)}<span role="columnheader" className="sr-only">Pay</span>
        </div>
        {PLANS.map(([id, name, price, designs, downloads, sites]) => {
          const mine = me.plan === id, main = id === 'plus';
          return (
            <div role="row" key={id} className={cn('grid items-center gap-4 border-b border-line px-5 py-5 last:border-b-0 md:grid-cols-[1.3fr_1fr_1fr_1.1fr_1fr_13rem] md:px-6', (main || chosen === id) && 'bg-green/6')}>
              <div role="cell" className="flex items-baseline gap-2.5"><span className="text-base font-medium">{name}</span>{mine ? <span className="text-green">Your plan</span> : chosen === id ? <span className="text-green">Chosen</span> : main && <span className="text-green">Recommended</span>}</div>
              <div role="cell" className={cell}><span className={label}>Designs</span><span>{designs}</span></div>
              <div role="cell" className={cell}><span className={label}>Downloads</span><span>{downloads}</span></div>
              <div role="cell" className={cell}><span className={label}>Whole websites</span><span>{sites ? <span className="inline-flex items-center gap-2"><Check className="size-4 text-green" aria-hidden="true" />Up to 50 pages</span> : <span className="text-white/45">No</span>}</span></div>
              <div role="cell" className={cell}><span className={label}>30 days</span><span className="text-lg font-medium tabular-nums">৳{price}</span></div>
              <div role="cell">{price > 0 && (
                <button onClick={() => buy(id)} disabled={!!busy || !payments || !!review} className={cn('flex h-11 w-full items-center justify-center gap-2 rounded-xl font-medium disabled:opacity-50', main ? 'btn-green' : 'btn-line border border-line bg-white/5')}>
                  {busy === id && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{!payments ? 'Opens soon' : mine ? 'Add 30 more days' : `Pay ৳${price} with bKash`}
                </button>
              )}</div>
            </div>
          );
        })}
      </div>
      {!payments && me.plan === 'admin' && <p role="status" className="mt-4 text-sm text-muted">You own RECODE, so everything is open for you. Customers can pay once BKASH_NUMBER is in the .env file.</p>}
      {me.payments?.length > 0 && (
        <section aria-labelledby="payments" className="mt-12">
          <h2 id="payments" className="mb-2 font-medium">Payments</h2>
          <ul className="divide-y divide-line">
            {me.payments.map(p => (
              <li key={p.created} className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 py-4 text-sm sm:grid-cols-[1fr_1.6fr_1fr_auto]">
                <span className="font-medium">{PLAN_NAME[p.plan]}</span>
                <span className="text-muted max-sm:order-3 max-sm:col-span-2">{p.status === 'paid' ? `${day(p.starts)} to ${day(p.ends)}` : p.status === 'review' ? 'Being checked' : p.status === 'rejected' ? 'Not found in bKash. Check the transaction ID and submit it again.' : 'bKash is confirming it'}</span>
                <span translate="no" className="truncate text-muted max-sm:order-4 max-sm:col-span-2">{p.trx && `bKash ${p.trx}`}</span>
                <span className="font-medium tabular-nums">৳{p.amount}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// A new password, also for people who signed in with Google
function PasswordRow({ has, row }) {
  const [open, setOpen] = useState(false), [value, setValue] = useState(''), [state, setState] = useState(''), [error, setError] = useState('');
  async function save(e) {
    e.preventDefault(); setState('saving'); setError('');
    const res = await fetch('/auth/password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: value }) }).catch(() => null);
    if (res?.ok) { setState('saved'); setOpen(false); setValue(''); return; }
    setError((await res?.json().catch(() => null))?.error || 'That did not work. Try again.'); setState('');
  }
  return (
    <div className={row}>
      <div><p className="font-medium">Password</p><p className="mt-0.5 text-sm text-muted">{state === 'saved' ? 'Your new password is saved.' : has ? 'You can sign in with your email and password.' : 'Set one to sign in with your email too.'}</p></div>
      {!open && <button onClick={() => { setOpen(true); setState(''); }} className={button}>{has || state === 'saved' ? 'Change password' : 'Set a password'}</button>}
      {open && (
        <form onSubmit={save} className="flex w-full flex-wrap gap-2">
          <label className="min-w-0 flex-1"><span className="sr-only">New password</span><input type="password" autoComplete="new-password" autoFocus minLength={8} value={value} onChange={e => setValue(e.target.value)} placeholder="New password, at least 8 characters" className="h-10 w-full rounded-xl border border-line bg-white/[0.03] px-3.5 text-sm focus:border-green/70 focus:outline-none" /></label>
          <button disabled={state === 'saving'} className={button}>{state === 'saving' && <LoaderCircle className="animate-spin" aria-hidden="true" />}Save</button>
          <button type="button" onClick={() => { setOpen(false); setError(''); }} className={button}>Cancel</button>
          {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
        </form>
      )}
    </div>
  );
}

function Profile({ me, local, go }) {
  const row = 'flex flex-wrap items-center justify-between gap-4 py-5';
  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-5 pb-7"><Avatar user={me.user} className="size-20 text-xl" /><div className="min-w-0"><p translate="no" className="truncate text-xl font-medium tracking-tight">{me.user.name}</p><p translate="no" className="truncate text-muted">{me.user.email}</p></div></div>
      <div className="divide-y divide-line border-y border-line">
        <div className={row}><div><p className="font-medium">{`${me.planName} plan`}</p><p className="mt-0.5 text-sm text-muted">{me.ends ? `Until ${day(me.ends)}` : leftText(me)}</p></div><button onClick={() => go('plans')} className={button}>See plans</button></div>
        {!local && <PasswordRow has={me.user.password} row={row} />}
        {!local && <div className={row}><div><p className="font-medium">Sign out</p><p className="mt-0.5 text-sm text-muted">{me.user.google ? 'Your name and picture come from Google.' : 'You signed in with your email.'}</p></div><button onClick={() => signOut()} className={button}><LogOut aria-hidden="true" />Sign out</button></div>}
      </div>
    </div>
  );
}

const HEAD = { '': 'New build', designs: 'Designs', plans: 'Plan', sales: 'Payments', profile: 'Account' };

export default function Account() {
  const [query] = useState(() => new URLSearchParams(location.search)), chosen = query.get('plan'), payment = PAYMENT[query.get('payment')];
  const [place, setPlace] = useState(readPlace), [notice, setNotice] = useState(!!payment), title = useRef(null);
  // The page already holds the first data, so nothing has to wait for the server.
  const [me, setMe] = useState(() => fromPage('me') || null), [projects, setProjects] = useState(() => fromPage('projects') || null), [sites, setSites] = useState(() => fromPage('sites') || null), [config, setConfig] = useState(() => fromPage('config') || {}), [error, setError] = useState(''), [gate, setGate] = useState(null);
  useEffect(() => {
    if (me?.user && projects && sites) return;
    (async () => {
      const m = await getMe(true);
      if (!m.user) { location.replace(`/sign-in?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`); return; }
      setConfig(await getConfig()); setMe(m); await reload();
    })().catch(e => setError(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- only the first time
  const readSites = async () => (await api('/api/sites')).json();
  async function reload() { const [m, list, all] = await Promise.all([getMe(true), getProjects(), readSites()]); setMe(m); setProjects(list); setSites(all); return all; }
  // Coming back to this tab shows what another tab started or finished.
  useEffect(() => { const back = () => { if (!document.hidden) reload().catch(() => {}); }; document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // While a website is being built, its progress is read again every few seconds.
  const pages = projects?.filter(p => !p.inSite), shown = sites?.filter(worthShowing), total = (pages?.length || 0) + (shown?.length || 0);
  const owner = me?.plan === 'admin', sections = SECTIONS.filter(([id]) => id !== 'sales' || owner);
  useEffect(() => { if (me?.user && place === 'sales' && !owner) go(''); }, [me, place]); // eslint-disable-line react-hooks/exhaustive-deps
  const loading = !me || ((place === '' || place === 'designs') && (!projects || !sites));
  const building = !!me?.job || !!sites?.some(s => s.pages.some(p => p.status === 'waiting' || p.status === 'building'));
  useEffect(() => { if (!building) return; const t = setInterval(() => { readSites().then(setSites).catch(() => {}); if (me?.job) getMe().then(m => setMe(old => ({ ...old, job: m.job }))).catch(() => {}); }, 1500); return () => clearInterval(t); }, [building, !!me?.job]); // eslint-disable-line react-hooks/exhaustive-deps
  // A single page that finished while another part of the dashboard was open
  const had = useRef(null); useEffect(() => { if (had.current && !me?.job) reload().catch(() => {}); had.current = me?.job?.id; }, [me?.job?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const built = sites?.reduce((n, s) => n + s.pages.filter(p => p.name).length, 0);
  useEffect(() => { if (projects) getProjects().then(setProjects).catch(() => {}); }, [built]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const back = () => setPlace(readPlace()); addEventListener('popstate', back); return () => removeEventListener('popstate', back); }, []);
  useEffect(() => { document.title = `${SECTIONS.find(([id]) => id === place)[1]} | RECODE`; }, [place]);

  function go(id) {
    if (id !== place || location.search) history.pushState(null, '', address(id));
    setPlace(id); setNotice(false); scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  }
  function download(p) {
    if (me.downloadsLeft === 0 && !me.downloaded.includes(p.name)) return setGate({ reason: 'upgrade', text: 'You have used your free download. Pick a plan to download every design.' });
    location.href = `/api/zip/${p.name}`; setTimeout(() => getMe(true).then(setMe).catch(() => {}), 1500);
  }

  function downloadSite(s) {
    if (me.downloadsLeft !== null && s.pages.some(p => p.name && !me.downloaded.includes(p.name))) return setGate({ reason: 'upgrade', premium: true, text: 'Downloading a whole website is part of Premium.' });
    location.href = `/api/site/${s.id}/zip`;
  }

  return (
    <div className="glow min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-ground/60 p-4 lg:flex">
        <div className="flex h-14 items-center px-2"><Brand to="/account" onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(''); }} /></div>
        <nav aria-label="Dashboard" className="mt-5 space-y-1">
          {sections.map(([id, name, Icon]) => (
            <Go key={id} to={id} go={go} aria-current={place === id ? 'page' : undefined} className={cn('flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors', place === id ? 'bg-green/12 text-green' : 'text-muted hover:bg-white/5 hover:text-ink')}>
              <Icon className="size-4.5" aria-hidden="true" />{name}{id === 'designs' && total > 0 && <span className="ml-auto text-xs tabular-nums">{total}</span>}{id === 'sales' && me?.toCheck > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-green px-1.5 text-xs text-night tabular-nums">{me.toCheck}</span>}{id === '' && building && <LoaderCircle className="ml-auto size-4 animate-spin text-green" aria-label="Building" />}
            </Go>
          ))}
        </nav>
        <div className="mt-auto px-2 pb-4"><LangSwitch /></div>
        {me?.user && (
          <div className="flex items-center gap-3 border-t border-line px-2 pt-4">
            <Avatar user={me.user} className="size-9" />
            <div className="min-w-0 flex-1"><p translate="no" className="truncate text-sm font-medium">{me.user.name}</p><p className="truncate text-xs text-muted">{`${me.planName} plan`}</p></div>
            {!config.local && <button onClick={() => signOut()} aria-label="Sign out" title="Sign out" className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-green"><LogOut className="size-4" aria-hidden="true" /></button>}
          </div>
        )}
      </aside>

      <div className="min-w-0">
        <header className="flex h-18 items-center justify-between gap-4 border-b border-line px-5 lg:hidden"><Brand to="/account" onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(''); }} /><div className="flex items-center gap-3"><LangSwitch /><AccountMenu me={me} local={config.local} /></div></header>
        <main className="mx-auto max-w-6xl px-5 pt-8 pb-28 sm:px-8 lg:px-10 lg:pt-10 lg:pb-14">
          {error && <p role="alert" className="mb-6 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
          {loading && !error && <Waiting page text="Loading your account" />}
          {!loading && me.user && (
            <>
              {notice && <p role="status" className={cn('mb-6 rounded-xl border px-4 py-3 text-sm', query.get('payment') === 'paid' ? 'border-green/40 bg-green/10' : 'border-line bg-white/5')}>{payment}</p>}
              <div className="mb-8 flex items-baseline justify-between gap-4">
                <h1 ref={title} tabIndex={-1} className="text-3xl font-medium tracking-tight outline-none">{HEAD[place]}</h1>
                {place === '' && me.left !== null && <button onClick={() => go('plans')} className="text-sm text-muted hover:text-green">{leftText(me)}</button>}
              </div>
              <>
                {place === '' && <Build me={me} sites={sites} projects={projects} reload={reload} download={download} downloadSite={downloadSite} setGate={setGate} go={go} />}
                {place === 'designs' && <Designs me={me} projects={projects} sites={shown} reload={reload} setGate={setGate} download={download} downloadSite={downloadSite} go={go} />}
                {place === 'plans' && <Plans me={me} chosen={PLAN_NAME[chosen] ? chosen : null} payments={config.payments} reload={reload} />}
                {place === 'sales' && owner && <Sales names={PLAN_NAME} onChange={reload} />}
                {place === 'profile' && <Profile me={me} local={config.local} go={go} />}
              </>
            </>
          )}
        </main>
      </div>

      <nav aria-label="Dashboard" className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">
        {sections.map(([id, name, Icon]) => (
          <Go key={id} to={id} go={go} aria-current={place === id ? 'page' : undefined} className={cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', place === id ? 'text-green' : 'text-muted')}><Icon className="size-5" aria-hidden="true" />{name}</Go>
        ))}
      </nav>
      <Gate gate={gate} next="/account" onClose={() => { setGate(null); sessionStorage.removeItem('recode-site'); sessionStorage.removeItem('recode-url'); }} />
    </div>
  );
}
