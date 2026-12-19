import { useEffect, useRef, useState } from 'react';
import { Check, CreditCard, Gift, LayoutGrid, LoaderCircle, LogOut, MessageSquare, Plus, Receipt, Shield, User } from 'lucide-react';
import { api, getProjects, saveZip } from '@/lib/api';
import { fromPage, getConfig, getMe, leftText, signOut } from '@/lib/account';
import { cn } from '@/lib/utils';
import Brand from './Brand.jsx';
import Follow from './Follow.jsx';
import Gauge from './Gauge.jsx';
import { AccountMenu, Avatar, button, day, Gate, Waiting, zipUrl } from './ui.jsx';
import Build from './Build.jsx';
import { PayWindow, Sales } from './Pay.jsx';
import Designs, { worthShowing } from './Designs.jsx';
import Invite from './Invite.jsx';
import Feedback, { SpeedNote } from './Feedback.jsx';
import Tip from './Tip.jsx';

// The dashboard. Each section has its own address: /account, /account/designs, /account/plans and so on.
const SECTIONS = [
  ['', 'Build', Plus],
  ['designs', 'Designs', LayoutGrid],
  ['plans', 'Plan', CreditCard],
  ['invite', 'Invite', Gift],
  ['sales', 'Payments', Receipt], // only the owner
  ['profile', 'Account', User],
  ['feedback', 'Feedback', MessageSquare],
];
const MOVED = { websites: '', payments: 'plans' }; // addresses of earlier versions
// id, name, price in taka, designs, downloads, whole websites, who it is for, what it includes (as on the landing page)
const PLANS = [
  ['free', 'Free', 0, '5 a month', '5 a month', false, 'To try it out', ['5 designs a month', 'Edit the HTML and CSS', 'Download as ZIP', 'HTML and CSS, or Next.js + Tailwind']],
  ['starter', 'Starter', 99, '10', 'All', false, 'For a landing page or two', ['10 designs', 'Skip the line', 'Download all of them', 'HTML and CSS, or Next.js + Tailwind']],
  ['plus', 'Plus', 299, '30', 'All', false, 'For freelancers', ['30 designs', 'Skip the line', 'Download all of them', 'HTML and CSS, or Next.js + Tailwind']],
  ['pro', 'Premium', 999, 'Unlimited', 'All', true, 'For whole websites', ['Unlimited designs', 'Up to 50 pages per website', 'Skip the line', 'One ZIP with working links']],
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

function Plans({ me, chosen, payments, reload, tipTo, onSpeed }) {
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [paying, setPaying] = useState(null), review = me.payments?.find(p => p.status === 'review');
  async function buy(id) {
    if (me.payTo) { const [, name, price] = PLANS.find(p => p[0] === id); return setPaying({ id, name, price }); }
    setBusy(id); setError('');
    try { location.href = (await (await api(`/api/pay/${id}`, { method: 'POST' })).json()).url; } catch (e) { setError(e.message); setBusy(''); }
  }
  return (
    <>
      {error && <p role="alert" className="mb-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {paying && <PayWindow plan={paying} number={me.payTo} onClose={() => setPaying(null)} onSent={async () => { await reload(); setPaying(null); scrollTo({ top: 0, behavior: 'instant' }); }} />}
      <SpeedNote speed={me.speed} className="mb-8" />
      {review && <p role="status" className="mb-8 rounded-xl border border-green/40 bg-green/8 px-5 py-4">{`We are checking your payment of ৳${review.amount}, transaction ${review.trx}. ${PLAN_NAME[review.plan]} opens when it is confirmed.`}</p>}
      {me.designs !== null && (
        <div className="mb-10 max-w-md">
          <p className="text-lg">{me.renews ? `You have used ${me.used} of ${me.designs} designs this month.` : `You have used ${me.used} of ${me.designs} designs.`}</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-green" style={{ width: `${Math.min(100, (me.used / me.designs) * 100)}%` }} /></div>
          {me.bonus > 0 && <p className="mt-3 text-sm text-green">{me.bonus === 1 ? '+ 1 bonus build' : `+ ${me.bonus} bonus builds`}</p>}
          {me.renews && <p className="mt-3 text-sm text-muted">{`You get ${me.designs} new designs on ${day(me.renews)}.`}</p>}
          {me.ends && <p className="mt-3 text-sm text-muted">{`${me.planName} ends on ${day(me.ends)}. It does not renew by itself.`}</p>}
        </div>
      )}
      {/* The same cards as the pricing on the landing page. */}
      <ul aria-label="Plans" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {PLANS.map(([id, name, price, , , , forWhom, features]) => {
          const mine = me.plan === id, main = id === 'plus', tag = mine ? 'Your plan' : chosen === id ? 'Chosen' : main ? 'Recommended' : '';
          return (
            <li key={id} className={cn('flex flex-col rounded-[22px] border bg-[#080b0a] p-7', main || chosen === id || mine ? 'border-green' : 'border-line')}>
              <h2 className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 text-[22px] font-medium tracking-tight">{name}{tag && <span className={cn('rounded-lg px-2.5 py-1 text-[13px] font-semibold tracking-normal', main && !mine && chosen !== id ? 'bg-green text-night' : 'bg-green/15 text-green')}>{tag}</span>}</h2>
              <p className="mt-1.5 text-sm text-muted">{forWhom}</p>
              <p className="mt-6 mb-6 text-sm whitespace-nowrap text-muted"><span className="text-[42px] leading-none font-medium tracking-[-0.04em] text-ink tabular-nums">৳{price}</span> {price ? '/ 30 days' : '/ no end date'}</p>
              <ul className="mb-8 grid gap-3 text-sm">
                {features.map(t => <li key={t} className="flex items-center gap-2.5"><Check className="size-[18px] shrink-0 text-green" aria-hidden="true" />{t}</li>)}
              </ul>
              {price > 0 ? (
                <button onClick={() => buy(id)} disabled={!!busy || !payments || !!review} className={cn('mt-auto flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium disabled:opacity-50', main ? 'btn-green' : 'btn-line border border-line bg-white/5')}>
                  {busy === id && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{!payments ? 'Opens soon' : mine ? 'Add 30 more days' : `Pay ৳${price} with bKash`}
                </button>
              ) : <p className="mt-auto grid h-12 place-items-center rounded-xl border border-line text-sm text-muted">{mine ? 'Your plan' : 'Included for everyone'}</p>}
            </li>
          );
        })}
      </ul>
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
      {tipTo && <p className="mt-12 text-sm text-muted"><button onClick={onSpeed} className="hover:text-green hover:underline">Buy us a Speed ৳30</button></p>}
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

const HEAD = { '': 'New build', designs: 'Designs', plans: 'Plan', invite: 'Invite', sales: 'Payments', profile: 'Account', feedback: 'Feedback' };

export default function Account() {
  const [query] = useState(() => new URLSearchParams(location.search)), chosen = query.get('plan'), payment = PAYMENT[query.get('payment')];
  const [toast, setToastState] = useState({}), setToast = (text, error = false) => setToastState({ text, error });
  const [place, setPlace] = useState(readPlace), [notice, setNotice] = useState(!!payment), title = useRef(null);
  // The Speed popup: something asks for it (ask), and the rating row steps aside while it is open.
  const [ask, setAsk] = useState(null), [speedOpen, setSpeedOpen] = useState(false), [speedSeen, setSpeedSeen] = useState(false);
  const askSpeed = (why, name = '', force = false) => setAsk({ id: Math.random(), why, name, force });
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
  useEffect(() => { if (!building) return; const t = setInterval(() => { readSites().then(setSites).catch(() => {}); if (me?.job) getMe().then(m => setMe(old => ({ ...old, job: m.job }))).catch(() => {}); }, 3000); return () => clearInterval(t); }, [building, !!me?.job]); // eslint-disable-line react-hooks/exhaustive-deps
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
  // Without a format it only checks that the design may be downloaded, so the formats can be shown.
  function download(p, format) {
    if (me.downloadsLeft === 0 && !me.downloaded.includes(p.name)) { setGate({ reason: 'upgrade', text: 'You have used your free downloads for this month. Pick a plan to download every design.' }); return false; }
    if (!format) return true;
    setToast('Preparing your download');
    saveZip(zipUrl(p.name, format)).then(() => { setToast(''); askSpeed('download', p.name); // the popup comes right after the download is on its way
      getMe(true).then(setMe).catch(() => {}); })
      .catch(e => { setToast(''); if (e.reason) setGate({ reason: e.reason, text: e.message }); else setToast(e.message, true); });
    return true;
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
              <Icon className="size-4.5" aria-hidden="true" />{name}{id === 'invite' && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-green px-1.5 text-xs text-night">{`+${me?.invite?.reward ?? 3}`}</span>}{id === 'designs' && total > 0 && <span className="ml-auto text-xs tabular-nums">{total}</span>}{id === 'sales' && me?.toCheck > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-green px-1.5 text-xs text-night tabular-nums">{me.toCheck}</span>}{id === '' && building && <LoaderCircle className="ml-auto size-4 animate-spin text-green" aria-label="Building" />}
            </Go>
          ))}
        </nav>
        <div className="mt-auto">
          <Follow wide />
          {config.tipTo && <button onClick={() => askSpeed('link', '', true)} className="mt-2 w-full text-center text-xs text-muted hover:text-green hover:underline">Buy us a Speed ৳30</button>}
        </div>
        {owner && <a href="/admin" className="mt-3 flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:bg-white/5 hover:text-ink"><Shield className="size-4.5" aria-hidden="true" />Admin panel</a>}
        {me?.user && (
          <div className="mt-3 flex items-center gap-3 border-t border-line px-2 pt-4">
            <Avatar user={me.user} className="size-9" />
            <div className="min-w-0 flex-1"><p translate="no" className="truncate text-sm font-medium">{me.user.name}</p><p className="truncate text-xs text-muted">{`${me.planName} plan`}</p></div>
            {!config.local && <button onClick={() => signOut()} aria-label="Sign out" title="Sign out" className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-green"><LogOut className="size-4" aria-hidden="true" /></button>}
          </div>
        )}
      </aside>

      <div className="min-w-0">
        <header className="flex h-18 items-center justify-between gap-4 border-b border-line px-5 lg:hidden"><Brand to="/account" onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(''); }} /><AccountMenu me={me} local={config.local} /></header>
        <main className="mx-auto max-w-6xl px-5 pt-8 pb-28 sm:px-8 lg:px-10 lg:pt-10 lg:pb-14">
          {error && <p role="alert" className="mb-6 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
          {loading && !error && <Waiting page text="Loading your account" />}
          {!loading && me.user && (
            <>
              {notice && <p role="status" className={cn('mb-6 rounded-xl border px-4 py-3 text-sm', query.get('payment') === 'paid' ? 'border-green/40 bg-green/10' : 'border-line bg-white/5')}>{payment}</p>}
              <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
                <h1 ref={title} tabIndex={-1} className="text-3xl font-medium tracking-tight outline-none">{HEAD[place]}</h1>
                {place === '' && <Gauge me={me} onClick={() => go('plans')} />}
              </div>
              <>
                {place === '' && <Build me={me} sites={sites} projects={projects} reload={reload} download={download} downloadSite={downloadSite} setGate={setGate} go={go} onSpeed={askSpeed} speedOpen={speedOpen} speedSeen={speedSeen} />}
                {place === 'designs' && <Designs me={me} projects={projects} sites={shown} reload={reload} setGate={setGate} download={download} downloadSite={downloadSite} go={go} />}
                {place === 'plans' && <Plans me={me} chosen={PLAN_NAME[chosen] ? chosen : null} payments={config.payments} reload={reload} tipTo={config.tipTo} onSpeed={() => askSpeed('link', '', true)} />}
                {place === 'invite' && <Invite me={me} />}
                {place === 'sales' && owner && <Sales names={PLAN_NAME} onChange={reload} />}
                {place === 'feedback' && <Feedback me={me} />}
                {place === 'profile' && <Profile me={me} local={config.local} go={go} />}
              </>
              <Follow className="mt-10 lg:hidden" />
            </>
          )}
        </main>
      </div>

      <nav aria-label="Dashboard" className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">
        {sections.map(([id, name, Icon]) => (
          <Go key={id} to={id} go={go} aria-current={place === id ? 'page' : undefined} className={cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', place === id ? 'text-green' : 'text-muted')}><Icon className="size-5" aria-hidden="true" />{name}</Go>
        ))}
      </nav>
      {toast.text && <p role={toast.error ? 'alert' : 'status'} className={`fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-xl border bg-panel px-4 py-3 text-sm ${toast.error ? 'border-destructive/50 text-destructive' : 'border-line'}`}>{toast.text}</p>}
      <Tip ask={ask} onOpen={() => { setSpeedOpen(true); setSpeedSeen(true); }} onClose={() => setSpeedOpen(false)} onPaid={() => reload().catch(() => {})} />
      <Gate gate={gate} next="/account" onClose={() => { setGate(null); sessionStorage.removeItem('recode-site'); sessionStorage.removeItem('recode-url'); }} />
    </div>
  );
}
