import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, LogOut, ShieldCheck, Ban, BarChart3, CircleX, CreditCard, CupSoda, Download, ExternalLink, Gift, Globe, LogIn, Trash2, UserPlus, Wand2, LayoutDashboard, LayoutGrid, LoaderCircle, MessageSquare, Receipt, Search, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { getMe, signOut } from '@/lib/account';
import { cn } from '@/lib/utils';
import Brand from './Brand.jsx';
import { progress } from './Building.jsx';
import { Avatar, box, button, Confirm, day, Dialog, GoogleButton, Waiting } from './ui.jsx';
import { Sales } from './Pay.jsx';

// The admin panel at /admin, only for the owners in ADMIN_EMAIL. English only, like the dashboard.
const SECTIONS = [
  ['', 'Overview', LayoutDashboard],
  ['report', 'Report', BarChart3],
  ['users', 'Users', Users],
  ['designs', 'Designs', LayoutGrid],
  ['subscriptions', 'Subscriptions', CreditCard],
  ['payments', 'Payments', Receipt],
  ['speed', 'Speed', CupSoda],
  ['feedback', 'Feedback', MessageSquare],
];
const PLANS = [['starter', 'Starter', 99], ['plus', 'Plus', 299], ['pro', 'Premium', 999]];
const PLAN_NAME = Object.fromEntries(PLANS.map(([id, name]) => [id, name]));
const DAY_CHOICES = [7, 30, 90, 365];
const readPlace = () => { const p = location.pathname.split('/')[2] || ''; return SECTIONS.some(([id]) => id === p) ? p : ''; };
const readWho = () => { const p = location.pathname.split('/'); return (p[2] === 'users' && p[3]) || null; };
const address = (id, who) => (who ? `/admin/users/${who}` : id ? `/admin/${id}` : '/admin');
const read = async path => (await api(path)).json();
const send = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) }).then(r => r.json());
const taka = n => `৳${n.toLocaleString('en-US')}`;
const host = url => { try { return new URL(url).host.replace(/^www\./, ''); } catch { return url; } };
const daysLeft = ends => Math.max(0, Math.ceil((ends - Date.now()) / 864e5));
const card = cn(box, 'p-5 sm:p-6');

export default function Admin() {
  const [me, setMe] = useState(null), [place, setPlace] = useState(readPlace), [error, setError] = useState(''), [toast, setToast] = useState('');
  const [report, setReport] = useState(null), [period, setPeriod] = useState('30');
  const [overview, setOverview] = useState(null), [users, setUsers] = useState(null), [designs, setDesigns] = useState(null), [subs, setSubs] = useState(null), [speeds, setSpeeds] = useState(null), [feedback, setFeedback] = useState(null);
  const [who, setWho] = useState(readWho), [person, setPerson] = useState(null);
  const title = useRef(null);

  useEffect(() => { getMe().then(setMe).catch(e => setError(e.message)); }, []);
  useEffect(() => { const back = () => { setPlace(readPlace()); setWho(readWho()); }; addEventListener('popstate', back); return () => removeEventListener('popstate', back); }, []);
  const heading = who ? person?.user.name || 'Person' : SECTIONS.find(([id]) => id === place)[1];
  useEffect(() => { document.title = `${heading} | RECODE admin`; }, [heading]);
  // Each section loads when it is opened, and again after a plan changes.
  const load = {
    '': () => read('/api/admin/overview').then(setOverview),
    report: () => read(`/api/admin/report?days=${period}`).then(setReport),
    users: () => (who ? read(`/api/admin/users/${who}`).then(setPerson) : read('/api/admin/users').then(setUsers)),
    designs: () => read('/api/admin/designs').then(setDesigns),
    subscriptions: () => read('/api/admin/subscriptions').then(setSubs),
    payments: async () => {},
    speed: () => read('/api/admin/speed').then(setSpeeds),
    feedback: () => read('/api/admin/feedback').then(setFeedback),
  };
  const allowed = !!me?.panel;
  useEffect(() => { if (!allowed) return; setError(''); load[place]().catch(e => setError(e.message)); }, [allowed, place, who, place === 'report' && period]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);

  function go(id, to = null) {
    if (address(id, to) !== location.pathname) history.pushState(null, '', address(id, to));
    if (to !== who) setPerson(null);
    setPlace(id); setWho(to); scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  }
  // After giving or ending a plan, the lists that show plans are read again.
  async function changed(text) {
    setToast(text); setUsers(null); setSubs(null); setOverview(null); setPerson(null); setFeedback(null); setSpeeds(null);
    await load[place]().catch(e => setError(e.message));
  }

  if (!me) return error ? <p role="alert" className="p-8 text-destructive">{error}</p> : <Waiting text="Loading" page />;
  if (!allowed) return <Gate me={me} />;
  const link = (id, extra) => ({ href: address(id), onClick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(id); }, ...extra });
  return (
    <div className="glow min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-ground/60 p-4 lg:flex">
        <div className="flex h-14 items-center gap-2 px-2"><Brand to="/admin" onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(''); }} /><span className="rounded-md border border-green/40 px-1.5 py-0.5 text-[11px] font-medium text-green">Admin</span></div>
        <nav aria-label="Admin" className="mt-5 space-y-1">
          {SECTIONS.map(([id, name, Icon]) => (
            <a key={id} {...link(id)} aria-current={place === id && !who ? 'page' : undefined} className={cn('flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors', place === id ? 'bg-green/12 text-green' : 'text-muted hover:bg-white/5 hover:text-ink')}>
              <Icon className="size-4.5" aria-hidden="true" />{name}
              {id === 'speed' && overview?.speedToCheck > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-green px-1.5 text-xs text-night tabular-nums">{overview.speedToCheck}</span>}
              {id === 'feedback' && overview?.feedbackOpen > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-green px-1.5 text-xs text-night tabular-nums">{overview.feedbackOpen}</span>}
              {id === 'payments' && overview?.toCheck > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-green px-1.5 text-xs text-night tabular-nums">{overview.toCheck}</span>}
            </a>
          ))}
        </nav>
        <div className="mt-auto space-y-3 border-t border-line pt-4">
          <a href="/account" className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-white/5 hover:text-ink"><ArrowLeft className="size-4" aria-hidden="true" />Back to the dashboard</a>
          {me?.user && <div className="flex items-center gap-3 px-2"><Avatar user={me.user} className="size-9" /><div className="min-w-0 flex-1"><p translate="no" className="truncate text-sm font-medium">{me.user.name}</p><p translate="no" className="truncate text-xs text-muted">{me.user.email}</p></div></div>}
          <button onClick={() => signOut('/admin')} className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-white/5 hover:text-destructive"><LogOut className="size-4" aria-hidden="true" />Sign out</button>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="flex h-16 items-center justify-between gap-4 border-b border-line px-5 lg:hidden">
          <span className="flex items-center gap-2"><Brand to="/admin" /><span className="rounded-md border border-green/40 px-1.5 py-0.5 text-[11px] font-medium text-green">Admin</span></span>
          <span className="flex items-center gap-4"><a href="/account" className="text-sm text-muted hover:text-green">Dashboard</a><button onClick={() => signOut('/admin')} aria-label="Sign out" className="grid size-9 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-destructive"><LogOut className="size-4.5" aria-hidden="true" /></button></span>
        </header>
        <main className="mx-auto max-w-7xl px-5 pt-8 pb-28 sm:px-8 lg:px-10 lg:pt-10 lg:pb-14">
          <h1 ref={title} tabIndex={-1} className="mb-8 text-3xl font-medium tracking-tight outline-none">{heading}</h1>
          {error && <p role="alert" className="mb-6 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
          {place === '' && (overview ? <Overview o={overview} link={link} /> : !error && <Waiting text="Loading the overview" />)}
          {place === 'report' && (report ? <Report r={report} period={period} setPeriod={p => { setReport(null); setPeriod(p); }} /> : !error && <Waiting text="Loading the report" />)}
          {place === 'users' && !who && (users ? <People list={users} changed={changed} open={u => go('users', u.id)} /> : !error && <Waiting text="Loading users" />)}
          {place === 'users' && who && (person ? <Person p={person} changed={changed} back={link('users')} /> : !error && <Waiting text="Loading this person" />)}
          {place === 'designs' && (designs ? <AllDesigns list={designs} /> : !error && <Waiting text="Loading designs" />)}
          {place === 'subscriptions' && (subs ? <Subscriptions list={subs} changed={changed} /> : !error && <Waiting text="Loading subscriptions" />)}
          {place === 'speed' && (speeds ? <Speed data={speeds} open={u => go('users', u.id)} changed={changed} /> : !error && <Waiting text="Loading the Speed popup answers" />)}
          {place === 'feedback' && (feedback ? <FeedbackList list={feedback} changed={changed} open={u => go('users', u)} /> : !error && <Waiting text="Loading feedback" />)}
          {place === 'payments' && <Sales names={PLAN_NAME} onChange={async () => setOverview(null)} />}
        </main>
      </div>

      <nav aria-label="Admin" className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">
        {SECTIONS.map(([id, name, Icon]) => <a key={id} {...link(id)} aria-current={place === id ? 'page' : undefined} className={cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', place === id ? 'text-green' : 'text-muted')}><Icon className="size-5" aria-hidden="true" />{name}</a>)}
      </nav>
      {toast && <p role="status" className="fixed bottom-20 left-1/2 z-40 -translate-x-1/2 rounded-xl border border-line bg-panel px-4 py-3 text-sm lg:bottom-5">{toast}</p>}
    </div>
  );
}

// ---------- Sign-in ----------
// Anyone who is not an admin sees only this: a Google sign-in that lets in only the admin emails.
const GATE_ERRORS = {
  denied: 'This Google account has no admin access. Choose an admin account.',
  cancelled: 'The Google sign-in was cancelled.', expired: 'The sign-in took too long. Try again.',
  google: 'Google did not confirm the sign-in. Try again.', email: 'This Google account has no confirmed email address.', off: 'Google sign-in is not connected yet.',
};
function Gate({ me }) {
  const why = GATE_ERRORS[new URLSearchParams(location.search).get('error')];
  useEffect(() => { document.title = 'Admin sign-in | RECODE'; }, []);
  return (
    <main className="glow grid min-h-screen place-items-center px-5 py-12">
      <div className={cn(box, 'w-full max-w-sm p-7 sm:p-8')}>
        <div className="flex items-center gap-2"><Brand to="/" /><span className="rounded-md border border-green/40 px-1.5 py-0.5 text-[11px] font-medium text-green">Admin</span></div>
        <span className="mt-8 grid size-11 place-items-center rounded-xl bg-green/12 text-green"><ShieldCheck className="size-5" aria-hidden="true" /></span>
        <h1 className="mt-4 text-2xl font-medium tracking-tight">Admin sign-in</h1>
        <p className="mt-2 text-sm text-muted">Only RECODE admins can open this. Sign in with your admin Google account.</p>
        {why && <p role="alert" className="mt-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{why}</p>}
        {me.user && !why && <p className="mt-5 rounded-xl border border-line bg-white/[0.03] px-4 py-3 text-sm text-muted">{me.user.email ? `You are signed in as ${me.user.email}. ` : ''}{me.plan === 'admin' ? 'Sign in with Google again to open the admin panel.' : 'This account has no admin access.'}</p>}
        <GoogleButton admin className="mt-6" />
        <div className="mt-6 flex items-center justify-between border-t border-line pt-5 text-sm">
          <a href={me.user ? '/account' : '/'} className="text-muted hover:text-green">{me.user ? 'Back to the dashboard' : 'Back to RECODE'}</a>
          {me.user && <button onClick={() => signOut('/admin')} className="inline-flex items-center gap-2 text-muted hover:text-destructive"><LogOut className="size-4" aria-hidden="true" />Sign out</button>}
        </div>
      </div>
    </main>
  );
}

// ---------- Overview ----------
function Stat({ label, value, note, onClick, href }) {
  const body = <><p className="text-sm text-muted">{label}</p><p className="mt-3 text-4xl font-medium tracking-tight tabular-nums">{value}</p><p className="mt-2 text-sm text-muted">{note}</p></>;
  return href ? <a href={href} onClick={onClick} className={cn(card, 'block transition-colors hover:border-white/25')}>{body}</a> : <div className={card}>{body}</div>;
}

function Overview({ o, link }) {
  const free = Math.max(0, o.users - o.active);
  const plans = [['Free', free], ...PLANS.map(([id, name]) => [name, o.plans[id] || 0])], most = Math.max(1, ...plans.map(p => p[1]));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Users" value={o.users} note={`${o.usersWeek} new this week`} {...link('users')} />
        <Stat label="Designs" value={o.designs} note={`${o.designsWeek} made this week, ${o.sites} website${o.sites === 1 ? '' : 's'}`} {...link('designs')} />
        <Stat label="Active plans" value={o.active} note={o.gifted ? `${o.gifted} given by an admin` : 'All of them paid'} {...link('subscriptions')} />
        <Stat label="Income" value={taka(o.income)} note={`${taka(o.incomeMonth)} in the last 30 days`} {...link('payments')} />
        <Stat label="Invited friends" value={o.referrals} note={`${o.referralsWeek} joined this week · ${o.referralsBlocked || 0} blocked`} {...link('users')} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Shared designs" value={o.shared} note="With a public link right now" />
        <Stat label="Share page views" value={o.shareViews} note="People only, no bots" />
        <Stat label="Feedback" value={o.feedbackWeek} note={`this week · ${o.ratingsWeek ? `${Math.round((o.greatWeek / o.ratingsWeek) * 100)}% Great of ${o.ratingsWeek} rating${o.ratingsWeek === 1 ? '' : 's'}` : 'no ratings yet'} · ${o.feedbackOpen} open`} {...link('feedback')} />
        <Stat label="Speed to check" value={o.speedToCheck} note="Claims waiting for you" {...link('speed')} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section aria-labelledby="per-day" className={cn(card, 'lg:col-span-2')}>
          <h2 id="per-day" className="font-medium">Designs per day</h2>
          <p className="mt-1 text-sm text-muted">{`Last ${o.days} days, ${o.designTimes.length} in total. New users in the same time: ${o.userTimes.length}.`}</p>
          <PerDay times={o.designTimes} days={o.days} />
        </section>
        <section aria-labelledby="plans-now" className={card}>
          <h2 id="plans-now" className="font-medium">Plans right now</h2>
          <ul className="mt-5 space-y-4">
            {plans.map(([name, n]) => (
              <li key={name}>
                <p className="flex justify-between text-sm"><span>{name}</span><span className="tabular-nums text-muted">{n}</span></p>
                <span className="mt-2 block h-2 rounded-full bg-white/6"><span className="block h-2 rounded-full bg-green" style={{ width: `${(n / most) * 100}%` }} /></span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section aria-labelledby="building" className={card}>
          <h2 id="building" className="font-medium">Building now</h2>
          {o.building.length ? (
            <ul className="mt-4 space-y-3">
              {o.building.map((b, i) => (
                <li key={i} className="flex items-center gap-3 text-sm">
                  {b.seconds === null ? <span className="size-2 shrink-0 rounded-full bg-white/30" aria-hidden="true" /> : <LoaderCircle className="size-4 shrink-0 animate-spin text-green" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">
                    <span translate="no" className="block truncate">{host(b.url)}</span>
                    <span className="block text-xs text-muted">{b.owner}</span>
                    {b.seconds !== null && (() => { const p = progress(b.log || [], b.off); return (
                      <span className="mt-1.5 block">
                        <span className="block text-xs text-muted">Step {p.place} of {p.count}: {p.name}</span>
                        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-green transition-[width] duration-700" style={{ width: `${Math.max(4, Math.round(p.part * 100))}%` }} /></span>
                      </span>
                    ); })()}
                  </span>
                  <span className="shrink-0 self-start text-xs text-muted tabular-nums">{b.seconds === null ? (b.queue?.ahead ? `#${b.queue.ahead} in line${b.queue.wait ? `, about ${Math.max(1, Math.round(b.queue.wait / 60))} min` : ''}` : 'Waiting') : `${Math.floor(b.seconds / 60)}:${String(b.seconds % 60).padStart(2, '0')}`}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-4 text-sm text-muted">Nothing is building.</p>}
        </section>
        <section aria-labelledby="to-check" className={card}>
          <h2 id="to-check" className="font-medium">Payments to check</h2>
          <p className="mt-3 text-4xl font-medium tabular-nums">{o.toCheck}</p>
          <a {...link('payments')} className={cn(button, 'mt-4')}><Receipt aria-hidden="true" />{o.toCheck ? 'Check them' : 'Open payments'}</a>
        </section>
        <section aria-labelledby="newest" className={card}>
          <h2 id="newest" className="font-medium">New users</h2>
          <ul className="mt-4 space-y-3">
            {o.newest.map(u => <li key={u.id} className="flex items-center gap-3"><Avatar user={u} className="size-8" /><span className="min-w-0 flex-1"><span translate="no" className="block truncate text-sm">{u.name}</span><span translate="no" className="block truncate text-xs text-muted">{u.email}</span></span><span className="text-xs text-muted">{day(u.created)}</span></li>)}
          </ul>
        </section>
      </div>

      {o.latest.length > 0 && (
        <section aria-labelledby="latest" className={card}>
          <div className="flex items-baseline justify-between gap-4"><h2 id="latest" className="font-medium">Latest designs</h2><a {...link('designs')} className="text-sm text-muted hover:text-green">See all</a></div>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{o.latest.map(d => <DesignCard key={d.name} d={d} small />)}</ul>
        </section>
      )}
    </div>
  );
}

// One bar per day. Hovering or focusing a bar shows its date and count.
function PerDay({ times, days }) {
  const [at, setAt] = useState(null);
  // Midnight of the first day shown, read once when the chart opens.
  const [first] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - days + 1); return d.getTime(); });
  const bars = useMemo(() => {
    const start = new Date(first);
    const list = Array.from({ length: days }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return { d, n: 0 }; });
    for (const t of times) { const i = Math.floor((t - start) / 864e5); if (list[i]) list[i].n++; }
    return list;
  }, [times, days, first]);
  const most = Math.max(1, ...bars.map(b => b.n)), label = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return (
    <figure className="mt-6">
      <div className="relative">
        <span className="absolute inset-x-0 top-0 border-t border-dashed border-line" aria-hidden="true" />
        <span className="absolute -top-2.5 right-0 bg-panel pl-2 text-xs text-muted tabular-nums" aria-hidden="true">{most}</span>
        <div className="flex h-44 items-end gap-[2px] border-b border-line" onMouseLeave={() => setAt(null)} aria-hidden="true">
          {bars.map((b, i) => (
            <span key={i} onMouseEnter={() => setAt(i)} className="group relative flex h-full flex-1 items-end">
              <span className={cn('block w-full rounded-t-[4px] transition-colors', b.n ? (at === i ? 'bg-[#8dffc6]' : 'bg-green') : 'bg-white/6')} style={{ height: b.n ? `${(b.n / most) * 100}%` : '2px' }} />
            </span>
          ))}
        </div>
        {at !== null && (
          <p className="pointer-events-none absolute -top-9 rounded-lg border border-line bg-ground px-2.5 py-1 text-xs whitespace-nowrap" style={{ left: `${((at + 0.5) / days) * 100}%`, transform: 'translateX(-50%)' }}>
            {`${label(bars[at].d)}: ${bars[at].n} design${bars[at].n === 1 ? '' : 's'}`}
          </p>
        )}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted" aria-hidden="true"><span>{label(bars[0].d)}</span><span>{label(bars[Math.floor(days / 2)].d)}</span><span>Today</span></div>
      <table className="sr-only"><caption>Designs per day</caption><thead><tr><th>Day</th><th>Designs</th></tr></thead><tbody>{bars.map((b, i) => <tr key={i}><td>{label(b.d)}</td><td>{b.n}</td></tr>)}</tbody></table>
    </figure>
  );
}

// ---------- Report ----------
const PERIODS = [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['all', 'All time']];
const when = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const COLUMNS = [['visitors', 'Visitors'], ['views', 'Page views'], ['signups', 'Sign-ups'], ['signins', 'Sign-ins'], ['built', 'Built'], ['failed', 'Failed'], ['cancelled', 'Cancelled']];
function Report({ r, period, setPeriod }) {
  const tried = r.built + r.failed, rate = tried ? Math.round((r.failed / tried) * 100) : 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Period" className="flex flex-wrap gap-1 rounded-xl border border-line p-1">
          {PERIODS.map(([id, name]) => <button key={id} aria-pressed={period === id} onClick={() => setPeriod(id)} className={cn('h-8 rounded-lg px-3 text-sm', period === id ? 'bg-white/10 text-ink' : 'text-muted hover:text-ink')}>{name}</button>)}
        </div>
        <p className="text-sm text-muted">{r.recordedFrom ? `Visits, sign-ins and failed builds are counted from ${when(r.recordedFrom)}. Sign-ups and finished builds go back to the start.` : 'Visits, sign-ins and failed builds are counted from now on. Sign-ups and finished builds go back to the start.'}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Stat label="Visitors" value={r.visitors} note={`${r.views} page views`} />
        <Stat label="Signed up" value={r.signups} note="New accounts" />
        <Stat label="Signed in" value={r.signedIn} note={`${r.signins} sign-in${r.signins === 1 ? '' : 's'} in total`} />
        <Stat label="Built" value={r.built} note={`By ${r.builders} ${r.builders === 1 ? 'person' : 'people'}`} />
        <Stat label="Failed" value={r.failed} note={tried ? `${rate}% of builds failed` : 'No builds yet'} />
        <Stat label="Cancelled" value={r.cancelled} note="Stopped by the person" />
        <Stat label="Editor" value={r.editOpens} note={`${r.editErrors} save error${r.editErrors === 1 ? '' : 's'}, ${r.editConflicts} conflict${r.editConflicts === 1 ? '' : 's'}`} />
      </div>
      <section aria-labelledby="per-day-table" className={cn(box, 'overflow-hidden')}>
        <h2 id="per-day-table" className="px-5 pt-5 font-medium sm:px-6">Per day</h2>
        {r.days.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm tabular-nums">
              <thead><tr className="border-b border-line text-left text-muted"><th scope="col" className="px-5 py-3 font-normal sm:px-6">Day</th>{COLUMNS.map(([k, name]) => <th key={k} scope="col" className="px-3 py-3 text-right font-normal">{name}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{r.days.map(d => <tr key={d.day}><th scope="row" className="px-5 py-3 text-left font-normal sm:px-6">{new Date(`${d.day}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</th>{COLUMNS.map(([k]) => <td key={k} className={cn('px-3 py-3 text-right', !d[k] && 'text-muted', k === 'failed' && d[k] > 0 && 'text-destructive')}>{d[k]}</td>)}</tr>)}</tbody>
            </table>
          </div>
        ) : <p className="px-5 pt-3 pb-6 text-sm text-muted sm:px-6">Nothing happened in this period.</p>}
      </section>
      {r.tips && <Speeds r={r} />}
      <section aria-labelledby="failures" className={card}>
        <h2 id="failures" className="font-medium">Failed builds</h2>
        {r.failures.length ? (
          <ul className="mt-4 divide-y divide-line">
            {r.failures.map((f, i) => (
              <li key={i} className="py-3 text-sm">
                <p className="flex flex-wrap justify-between gap-x-4"><a href={f.url} target="_blank" rel="noreferrer" translate="no" className="min-w-0 truncate font-medium hover:text-green">{f.url.replace(/^https?:\/\//, '')}</a><span className="text-muted">{when(f.created)}</span></p>
                <p translate="no" className="mt-1 text-muted">{f.name ? `${f.name} (${f.email})` : 'Guest'}</p>
                <p className="mt-1 break-words text-destructive">{f.detail}</p>
                {f.owner && <Retry f={f} />}
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-muted">No failed builds in this period.</p>}
      </section>
    </div>
  );
}

// Starts a failed build again for its owner, when the fault was ours (a busy server, a time limit)
function Retry({ f }) {
  const [state, setState] = useState(f.retried ? 'Started again' : '');
  async function go() {
    setState('Starting...');
    const res = await fetch('/api/admin/retry', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ owner: f.owner, url: f.url }) });
    const b = await res.json().catch(() => ({}));
    setState(res.ok ? 'Started again' : b.error || 'Did not start');
  }
  return state ? <p className="mt-2 text-xs text-muted">{state}</p>
    : <button type="button" onClick={go} className="mt-2 rounded-lg border border-line px-3 py-1 text-xs hover:border-green/60 hover:text-green">Retry for them</button>;
}

// What people chose in the Speed popup after a build, and the transactions they sent
function Speeds({ r }) {
  const t = r.tips, pct = n => (t.shown ? `${Math.round((n / t.shown) * 100)}% of popups` : 'No popups yet');
  return (
    <section aria-labelledby="speeds" className={card}>
      <h2 id="speeds" className="font-medium">Speed popup</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Shown" value={t.shown} note="After a finished design" />
        <Stat label="Clicked “৩০ টাকা পাঠাচ্ছি”" value={t.send} note={pct(t.send)} />
        <Stat label="Clicked “পরে দেব”" value={t.later} note={pct(t.later)} />
        <Stat label="Closed" value={t.close} note={`${t.copy} copied the number`} />
      </div>
      <h3 className="mt-6 text-sm font-medium">Said they sent a Speed <span className="text-muted">({r.speeds.length})</span></h3>
      {r.speeds.length ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead><tr className="border-b border-line text-left text-muted"><th scope="col" className="py-2 pr-4 font-normal">When</th><th scope="col" className="py-2 pr-4 font-normal">Name they gave</th><th scope="col" className="py-2 pr-4 font-normal">Account</th><th scope="col" className="py-2 font-normal">Design</th></tr></thead>
            <tbody className="divide-y divide-line">
              {r.speeds.map((p, i) => (
                <tr key={i}>
                  <td className="py-2.5 pr-4 whitespace-nowrap text-muted">{when(p.created)}</td>
                  <td translate="no" className="py-2.5 pr-4">{p.gave}</td>
                  <td translate="no" className="py-2.5 pr-4 text-muted">{p.name ? `${p.name} (${p.email})` : 'Unknown'}</td>
                  <td translate="no" className="py-2.5 text-muted">{p.design || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="mt-2 text-sm text-muted">Nobody in this period. Check the names against your bKash statement.</p>}
    </section>
  );
}

// ---------- Users ----------
const FILTERS = [['all', 'All'], ['paying', 'With a plan'], ['free', 'Free'], ['owners', 'Admins']];
function Find({ value, onChange, label }) {
  return (
    <label className="relative block w-full sm:max-w-xs">
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
      <input type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={label} className="h-10 w-full rounded-xl border border-line bg-white/5 pr-3 pl-10 text-sm outline-none placeholder:text-muted focus:border-green/60" />
    </label>
  );
}

function PlanTag({ u }) {
  if (u.owner) return <span className="rounded-lg border border-green/40 px-2 py-1 text-xs font-medium text-green">Admin</span>;
  if (!u.plan) return <span className="rounded-lg bg-white/6 px-2 py-1 text-xs text-muted">Free</span>;
  return <span className="rounded-lg bg-green/12 px-2 py-1 text-xs font-medium text-green">{`${PLAN_NAME[u.plan.plan]}${u.plan.given ? ', given' : ''}`}</span>;
}

function People({ list, changed, open }) {
  const [find, setFind] = useState(''), [filter, setFilter] = useState('all'), [giving, setGiving] = useState(null), [ending, setEnding] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const words = find.trim().toLowerCase();
  const shown = list.filter(u => (filter === 'all' || (filter === 'paying' ? u.plan : filter === 'free' ? !u.plan && !u.owner : u.owner)) && (!words || `${u.name} ${u.email}`.toLowerCase().includes(words)));
  async function end() {
    setBusy(true); setError('');
    try { await send(`/api/admin/users/${ending.id}/end`); setEnding(null); await changed(`${ending.name} is back on Free`); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Find value={find} onChange={setFind} label="Find a name or email" />
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1 rounded-xl border border-line p-1">
          {FILTERS.map(([id, name]) => <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)} className={cn('h-8 rounded-lg px-3 text-sm', filter === id ? 'bg-white/10 text-ink' : 'text-muted hover:text-ink')}>{name}</button>)}
        </div>
        <p className="text-sm text-muted sm:ml-auto">{`${shown.length} of ${list.length}`}</p>
      </div>
      {error && <p role="alert" className="mb-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {!shown.length ? <p className="rounded-2xl border border-dashed border-line px-6 py-14 text-center text-muted">Nobody matches.</p> : (
        <div className={cn(box, 'overflow-x-auto')}>
          <table className="w-full min-w-[1080px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-muted">
                {['Person', 'Plan', 'Designs', 'Failed', 'Downloads', 'Paid', 'Joined', 'Last sign-in'].map((h, i) => <th key={h} scope="col" className={cn('py-3 font-normal', i === 0 ? 'pr-3 pl-5' : 'px-3', i > 1 && i < 6 && 'text-right')}>{h}</th>)}
                <th scope="col" className="py-3 pr-5 pl-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map(u => (
                <tr key={u.id} onClick={e => { if (!e.target.closest('a,button')) open(u); }} className="cursor-pointer hover:bg-white/[0.03]">
                  <td className="py-3 pr-3 pl-5"><a href={`/admin/users/${u.id}`} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(u); }} className="group flex items-center gap-3"><Avatar user={u} className="size-9 shrink-0" /><span className="min-w-0"><span translate="no" className="block max-w-56 truncate font-medium group-hover:text-green">{u.name}</span><span translate="no" className="block max-w-56 truncate text-xs text-muted">{u.email}</span></span></a></td>
                  <td className="px-3 py-3"><PlanTag u={u} />{u.plan && !u.owner && <span className="mt-1 block text-xs text-muted">{`until ${day(u.plan.ends)}`}</span>}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{u.designs}</td>
                  <td className={cn('px-3 py-3 text-right tabular-nums', u.failed ? 'text-destructive' : 'text-muted')}>{u.failed}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{u.downloads}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{taka(u.spent)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{day(u.created)}<span className="block text-xs text-muted">{u.google ? 'Google' : u.password ? 'Email' : 'Old account'}</span></td>
                  <td className="px-3 py-3 whitespace-nowrap text-muted">{u.seen ? when(u.seen) : 'Not yet'}</td>
                  <td className="py-3 pr-5 pl-3">
                    {!u.owner && <span className="flex justify-end gap-2">
                      <button onClick={() => setGiving(u)} className="btn-green inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-medium whitespace-nowrap"><Gift className="size-4" aria-hidden="true" />Give a plan</button>
                      {u.plan && <button onClick={() => setEnding(u)} className={cn(button, 'h-9 whitespace-nowrap')}>End plan</button>}
                    </span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Give person={giving} onClose={() => setGiving(null)} changed={changed} />
      <Confirm open={!!ending} title="End this plan?" name={ending && `${ending.name} (${ending.email})`} text="Every plan of this person ends now, also any still to come, and they go back to Free. Their payments stay in the list." action="End plan" busy={busy} onYes={end} onClose={() => setEnding(null)} />
    </>
  );
}

function Give({ person, onClose, changed }) {
  const [plan, setPlan] = useState('pro'), [days, setDays] = useState(30), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (person) { setPlan('pro'); setDays(30); setError(''); } }, [person]);
  const same = person?.plan?.plan === plan;
  async function give(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await send(`/api/admin/users/${person.id}/give`, { plan, days: Number(days) }); onClose(); await changed(`${person.name} has ${PLAN_NAME[plan]} for ${days} more days`); } catch (er) { setError(er.message); }
    setBusy(false);
  }
  return (
    <Dialog open={!!person} onClose={onClose} label="Give a plan" wide>
      {person && (
        <form onSubmit={give}>
          <h2 className="text-lg font-medium">Give a plan</h2>
          <p translate="no" className="mt-1 truncate text-sm text-muted">{`${person.name} (${person.email})`}</p>
          <fieldset className="mt-6">
            <legend className="text-sm font-medium">Plan</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {PLANS.map(([id, name, price]) => (
                <label key={id} className={cn('cursor-pointer rounded-xl border p-3 text-center has-focus-visible:outline-2 has-focus-visible:outline-green', plan === id ? 'border-green bg-green/10' : 'border-line hover:border-white/25')}>
                  <input type="radio" name="plan" value={id} checked={plan === id} onChange={() => setPlan(id)} className="sr-only" />
                  <span className="block font-medium">{name}</span><span className="mt-1 block text-xs text-muted">{`${taka(price)} a month`}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="mt-5">
            <legend className="text-sm font-medium">How long</legend>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {DAY_CHOICES.map(n => <button type="button" key={n} aria-pressed={Number(days) === n} onClick={() => setDays(n)} className={cn('h-10 rounded-xl border px-3.5 text-sm', Number(days) === n ? 'border-green bg-green/10 text-green' : 'border-line text-muted hover:text-ink')}>{n === 365 ? '1 year' : `${n} days`}</button>)}
              <label className="flex items-center gap-2 text-sm text-muted"><span className="sr-only">Number of days</span><input type="number" min="1" max="3650" required value={days} onChange={e => setDays(e.target.value)} className="h-10 w-20 rounded-xl border border-line bg-white/5 px-3 text-ink tabular-nums outline-none focus:border-green/60" />days</label>
            </div>
          </fieldset>
          <p className="mt-5 text-sm text-muted">{same ? `They already have ${PLAN_NAME[plan]}, so these days are added after it ends.` : 'It starts now. It counts as a plan, not as income.'}</p>
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" onClick={onClose} className={button}>Cancel</button>
            <button disabled={busy} className="btn-green inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-medium disabled:opacity-60">{busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{`Give ${PLAN_NAME[plan]}`}</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

// ---------- One person ----------
const KINDS = {
  joined: [UserPlus, 'text-green'], signin: [LogIn, 'text-muted'], built: [Wand2, 'text-green'], site: [Globe, 'text-green'], trash: [Trash2, 'text-muted'],
  download: [Download, 'text-ink'], failed: [CircleX, 'text-destructive'], cancelled: [Ban, 'text-muted'], paid: [CreditCard, 'text-green'], given: [Gift, 'text-green'],
};
function Person({ p, changed, back }) {
  const u = p.user, [giving, setGiving] = useState(null), [ending, setEnding] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const titles = Object.fromEntries(p.designs.map(d => [d.name, d.title || host(d.url) || d.name]));
  // One list of everything this person did, newest first.
  const activity = useMemo(() => {
    const list = [{ kind: 'joined', at: u.created, text: `Joined with ${u.google ? 'Google' : u.password ? 'email and password' : 'the old sign-in'}` }];
    if (!p.events.some(e => e.kind === 'signin') && u.seen) list.push({ kind: 'signin', at: u.seen, text: 'Signed in' });
    for (const e of p.events) list.push(e.kind === 'signin' ? { kind: 'signin', at: e.created, text: 'Signed in' } : { kind: e.kind, at: e.created, text: `${e.kind === 'failed' ? 'Build failed' : 'Cancelled a build'}: ${host(e.url || '')}`, detail: e.detail });
    for (const d of p.designs) {
      list.push({ kind: 'built', at: d.created, text: `Built ${titles[d.name]}`, link: d.base });
      if (d.deleted) list.push({ kind: 'trash', at: d.deleted, text: `Moved ${titles[d.name]} to the trash` });
    }
    for (const s of p.sites) list.push({ kind: 'site', at: s.created, text: `Built the website ${s.title || host(s.url)}` });
    for (const d of p.downloads) list.push({ kind: 'download', at: d.created, text: `Downloaded ${titles[d.name] || d.name}` });
    for (const x of p.payments) list.push(x.given ? { kind: 'given', at: x.created, text: `Got ${PLAN_NAME[x.plan] || x.plan} from ${x.given}` } : { kind: 'paid', at: x.created, text: `Paid ${taka(x.amount)} for ${PLAN_NAME[x.plan] || x.plan}${x.status === 'paid' ? '' : ` (${x.status})`}` });
    return list.sort((a, b) => b.at - a.at);
  }, [p, u, titles]);
  async function end() {
    setBusy(true); setError('');
    try { await send(`/api/admin/users/${u.id}/end`); setEnding(false); await changed(`${u.name} is back on Free`); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  const live = p.designs.filter(d => !d.deleted), trashed = p.designs.length - live.length;
  return (
    <div className="space-y-4">
      <a {...back} className="-mt-4 mb-2 inline-flex items-center gap-2 text-sm text-muted hover:text-green"><ArrowLeft className="size-4" aria-hidden="true" />All users</a>
      {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      <section className={cn(card, 'flex flex-wrap items-center gap-5')}>
        <Avatar user={u} className="size-16 text-xl" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2"><span translate="no" className="text-xl font-medium">{u.name}</span><PlanTag u={u} /></p>
          <p translate="no" className="mt-1 text-muted">{u.email}</p>
          <p className="mt-2 text-sm text-muted">{`Joined ${day(u.created)} with ${u.google ? 'Google' : u.password ? 'email and password' : 'the old sign-in'}. ${u.seen ? `Last signed in ${when(u.seen)}.` : 'Has not signed in since the sign-in changed.'}`}{u.plan && !u.owner && ` ${PLAN_NAME[u.plan.plan]} until ${day(u.plan.ends)}, ${daysLeft(u.plan.ends)} days left.`}</p>
        </div>
        {!u.owner && <div className="flex flex-wrap gap-2">
          <button onClick={() => setGiving(u)} className="btn-green inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium"><Gift className="size-4" aria-hidden="true" />Give a plan</button>
          {u.plan && <button onClick={() => setEnding(true)} className={button}>End plan</button>}
        </div>}
      </section>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Designs" value={live.length} note={trashed ? `${trashed} more in the trash` : 'None in the trash'} />
        <Stat label="Failed builds" value={u.failed} note={u.failed ? 'See the activity below' : 'Nothing failed'} />
        <Stat label="Downloads" value={u.downloads} note={p.downloads[0] ? `Last on ${day(p.downloads[0].created)}` : 'Nothing downloaded yet'} />
        <Stat label="Paid" value={taka(u.spent)} note={`${p.payments.length} payment${p.payments.length === 1 ? '' : 's'} and plans`} />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_400px]">
        <section aria-labelledby="their-designs" className={card}>
          <h2 id="their-designs" className="font-medium">{`Designs (${p.designs.length})`}</h2>
          {p.designs.length ? <ul className="mt-4 grid gap-4 sm:grid-cols-2">{p.designs.map(d => <DesignCard key={d.name} d={d} small />)}</ul> : <p className="mt-3 text-sm text-muted">No designs yet.</p>}
        </section>
        <section aria-labelledby="their-activity" className={card}>
          <h2 id="their-activity" className="font-medium">Activity</h2>
          <ol className="mt-4 space-y-0">
            {activity.map((a, i) => { const [Icon, tone] = KINDS[a.kind]; return (
              <li key={i} className="relative flex gap-3 pb-5 last:pb-0">
                {i < activity.length - 1 && <span className="absolute top-8 bottom-0 left-[15px] w-px bg-line" aria-hidden="true" />}
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-ground"><Icon className={cn('size-4', tone)} aria-hidden="true" /></span>
                <span className="min-w-0 pt-1 text-sm">
                  {a.link ? <a href={a.link} target="_blank" rel="noreferrer" translate="no" className="hover:text-green">{a.text}</a> : <span translate="no">{a.text}</span>}
                  <span className="block text-xs text-muted">{when(a.at)}</span>
                  {a.detail && <span className="mt-1 block break-words text-xs text-destructive">{a.detail}</span>}
                </span>
              </li>
            ); })}
          </ol>
        </section>
      </div>
      <Give person={giving} onClose={() => setGiving(null)} changed={changed} />
      <Confirm open={ending} title="End this plan?" name={`${u.name} (${u.email})`} text="Every plan of this person ends now, also any still to come, and they go back to Free. Their payments stay in the list." action="End plan" busy={busy} onYes={end} onClose={() => setEnding(false)} />
    </div>
  );
}

// ---------- Designs ----------
function DesignCard({ d, small }) {
  const inner = (
    <>
      <span className="block aspect-[16/10] overflow-hidden rounded-t-2xl border-b border-line bg-white/5">
        {d.base ? <img src={`${d.base}report/cover.png?${d.checked}`} alt="" loading="lazy" decoding="async" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} className="size-full object-cover object-top" /> : <span className="grid size-full place-items-center text-sm text-muted">{d.deleted ? 'In the trash' : 'No picture'}</span>}
      </span>
      <span className="block p-4">
        <span className="flex items-start gap-2"><span translate="no" className="min-w-0 flex-1 truncate font-medium">{d.title || host(d.url) || d.name}</span>{d.base && <ExternalLink className="mt-1 size-3.5 shrink-0 text-muted" aria-hidden="true" />}</span>
        <span translate="no" className="mt-0.5 block truncate text-sm text-muted">{host(d.url)}</span>
        {!small && <span className="mt-3 flex items-center justify-between gap-2 text-xs text-muted"><span translate="no" className="min-w-0 truncate">{d.ownerName || 'Guest'}</span><span className="shrink-0">{day(d.created)}</span></span>}
      </span>
    </>
  );
  return <li className={cn(box, 'overflow-hidden transition-colors', d.base && 'hover:border-white/25')}>{d.base ? <a href={d.base} target="_blank" rel="noreferrer" className="block">{inner}</a> : inner}</li>;
}

function AllDesigns({ list }) {
  const [find, setFind] = useState(''), words = find.trim().toLowerCase();
  const shown = list.filter(d => !words || `${d.title} ${d.url} ${d.ownerName} ${d.ownerEmail}`.toLowerCase().includes(words));
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3"><Find value={find} onChange={setFind} label="Find a site, title or person" /><p className="text-sm text-muted sm:ml-auto">{`${shown.length} of ${list.length}`}</p></div>
      {!shown.length ? <p className="rounded-2xl border border-dashed border-line px-6 py-14 text-center text-muted">{list.length ? 'No design matches.' : 'Nobody has made a design yet.'}</p>
        : <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{shown.map(d => <DesignCard key={d.name} d={d} />)}</ul>}
    </>
  );
}

// ---------- Speed ----------
// Who saw the Speed popup and what they did: paid (gave a name), clicked "৩০ টাকা পাঠাচ্ছি", clicked "পরে দেব", closed it, or only saw it.
const SPEED_STATES = [
  ['paid', 'Paid', 'bg-green/15 text-green'],
  ['send', 'Clicked ৩০ টাকা পাঠাচ্ছি', 'bg-[#ffd166]/15 text-[#ffd166]'],
  ['later', 'Clicked পরে দেব', 'bg-white/8 text-ink'],
  ['close', 'Closed it', 'bg-white/8 text-muted'],
  ['shown', 'Only saw it', 'bg-white/5 text-muted'],
];
const speedState = p => (p.paid.length ? 'paid' : p.send ? 'send' : p.later ? 'later' : p.close ? 'close' : 'shown');
function Claims({ claims, changed }) {
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  async function decide(c, what) {
    setBusy(c.id); setError('');
    try { const r = await send(`/api/admin/speed/${c.id}/${what}`); await changed(what === 'reject' ? 'Marked as not received' : r.gift ? 'Approved, 3 builds added' : 'Approved, no builds this time (already had them this month)'); } catch (e) { setError(e.message); }
    setBusy('');
  }
  const waiting = claims.filter(c => c.status === 'review'), checked = claims.filter(c => c.status !== 'review');
  return (
    <section aria-labelledby="claims" className="mb-10">
      <h2 id="claims" className="mb-3 font-medium">{`Waiting for you (${waiting.length})`}</h2>
      {error && <p role="alert" className="mb-3 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {waiting.length ? (
        <ul className={cn(box, 'divide-y divide-line')}>
          {waiting.map(c => (
            <li key={c.id} className="flex flex-wrap items-center gap-4 p-5 sm:px-6">
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-xs text-muted">Sent ৳30 from</p>
                <p translate="no" className="text-2xl font-medium tracking-tight tabular-nums select-all">{c.sender}</p>
                <p className="mt-1 text-sm text-muted"><span translate="no">{c.name || 'Deleted account'}</span>{c.email && <> (<span translate="no">{c.email}</span>)</>}, {when(c.created)}</p>
                {c.gotThisMonth && <p className="mt-1 text-sm text-[#ffd166]">Already got 3 builds this month. Approving adds none.</p>}
              </div>
              <div className="flex gap-2"><button disabled={busy === c.id} onClick={() => decide(c, 'reject')} className={button}>Not received</button><button disabled={busy === c.id} onClick={() => decide(c, 'approve')} className="btn-green h-10 rounded-xl px-5 text-sm font-medium disabled:opacity-60">Approve</button></div>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-2xl border border-dashed border-line px-6 py-10 text-center text-muted">Nothing to check. When someone says they sent a Speed, it shows here and you get an email.</p>}
      {checked.length > 0 && (
        <ul className="mt-4 divide-y divide-line text-sm">
          {checked.slice(0, 30).map(c => <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"><span translate="no" className="font-medium tabular-nums">{c.sender}</span><span translate="no" className="text-muted">{c.name || 'Deleted account'}</span><span className="text-muted">{when(c.decided || c.created)}</span><span className={c.status === 'approved' ? 'ml-auto text-green' : 'ml-auto text-muted'}>{c.status === 'approved' ? (c.gift ? 'Approved, +3 builds' : 'Approved, no builds') : 'Not received'}</span></li>)}
        </ul>
      )}
    </section>
  );
}

function Speed({ data, open, changed }) {
  const list = data.people, [show, setShow] = useState('all'), [find, setFind] = useState('');
  const count = Object.fromEntries(SPEED_STATES.map(([id]) => [id, list.filter(p => speedState(p) === id).length]));
  const q = find.trim().toLowerCase();
  const rows = list.filter(p => (show === 'all' || speedState(p) === show) && (!q || `${p.name} ${p.email} ${p.paid.map(x => x.gave).join(' ')}`.toLowerCase().includes(q)));
  return (
    <>
      <Claims claims={data.claims} changed={changed} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Saw the popup" value={list.length} note="Each person sees it once" />
        <Stat label="Paid (you approved)" value={count.paid} note={list.length ? `${Math.round((count.paid / list.length) * 100)}% of people` : 'Nobody yet'} />
        <Stat label="Clicked ৩০ টাকা পাঠাচ্ছি" value={count.send} note="Did not send their number yet" />
        <Stat label="Clicked পরে দেব" value={count.later} note="Said later" />
        <Stat label="Closed or ignored" value={count.close + count.shown} note={`${count.close} closed, ${count.shown} only saw it`} />
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1 rounded-xl border border-line p-1">
          {[['all', `All (${list.length})`], ...SPEED_STATES.map(([id, name]) => [id, `${name} (${count[id]})`])].map(([id, name]) => (
            <button key={id} aria-pressed={show === id} onClick={() => setShow(id)} className={cn('h-8 rounded-lg px-3 text-sm', show === id ? 'bg-white/10 text-ink' : 'text-muted hover:text-ink')}>{name}</button>
          ))}
        </div>
        <Find value={find} onChange={setFind} label="Find a person or name" />
      </div>
      {rows.length ? (
        <div className={cn(box, 'mt-5 overflow-x-auto')}>
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b border-line text-left text-muted">{['Person', 'What they did', 'Number they sent from', 'Bonus', 'Saw it', 'Last action'].map(h => <th key={h} scope="col" className="px-4 py-3 font-normal first:pl-5">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map(p => {
                const [, label, tone] = SPEED_STATES.find(([id]) => id === speedState(p));
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3 pl-5"><button onClick={() => open(p)} className="flex min-w-0 items-center gap-3 text-left hover:text-green"><Avatar user={{ name: p.name || '?', image: p.image }} className="size-9" /><span className="min-w-0"><span translate="no" className="block truncate font-medium">{p.name || 'Deleted account'}</span><span translate="no" className="block truncate text-xs text-muted">{p.email}</span></span></button></td>
                    <td className="px-4 py-3"><span className={cn('rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap', tone)}>{label}</span>{p.paid.length > 1 && <span className="ml-2 text-xs text-muted">{`${p.paid.length} times`}</span>}</td>
                    <td translate="no" className="px-4 py-3">{p.paid[0]?.gave || <span className="text-muted">None</span>}</td>
                    <td className="px-4 py-3 tabular-nums">{p.gift ? `+${p.gift} designs` : <span className="text-muted">None</span>}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted">{p.shown ? when(p.shown) : ''}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted">{when(p.last)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="mt-5 rounded-2xl border border-dashed border-line px-6 py-14 text-center text-muted">{list.length ? 'Nobody matches.' : 'Nobody has seen the popup yet. It shows after a design is ready, and once on the dashboard to people who made designs before.'}</p>}
      <p className="mt-4 text-sm text-muted">Approve a claim only after you see the ৳30 in your bKash app.</p>
    </>
  );
}

// ---------- Feedback ----------
const FB_FILTERS = [['all', 'All'], ['bad', 'Not good'], ['problem', 'Problems'], ['idea', 'Ideas'], ['praise', 'Praise'], ['open', 'Open']];
const FB_MATCH = { all: () => true, bad: f => f.kind === 'rating' && f.rating === 1, problem: f => f.kind === 'problem', idea: f => f.kind === 'idea', praise: f => f.kind === 'praise', open: f => !f.done };
const FB_TYPE = f => (f.kind === 'rating' ? [{ 3: '😍 Great', 2: '🙂 Okay', 1: '😕 Not good' }[f.rating], f.rating === 1 ? 'bg-destructive/15 text-destructive' : f.rating === 3 ? 'bg-green/15 text-green' : 'bg-white/8 text-ink'] : [{ idea: 'Idea', problem: 'Problem', praise: 'Praise' }[f.kind], f.kind === 'problem' ? 'bg-destructive/15 text-destructive' : f.kind === 'praise' ? 'bg-green/15 text-green' : 'bg-white/8 text-ink']);
function FeedbackRow({ f, changed, open }) {
  const [replying, setReplying] = useState(false), [text, setText] = useState(f.reply || ''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [label, tone] = FB_TYPE(f);
  async function act(path, body, done) { setBusy(true); setError(''); try { await send(`/api/admin/feedback/${f.id}/${path}`, body); await changed(done); } catch (e) { setError(e.message); setBusy(false); } }
  return (
    <li className={cn('p-5 sm:px-6', f.done && 'opacity-60')}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button onClick={() => open(f.owner)} className="flex min-w-0 items-center gap-3 text-left hover:text-green"><Avatar user={{ name: f.name || '?', image: f.image }} className="size-9" /><span className="min-w-0"><span translate="no" className="block truncate font-medium">{f.name || 'Deleted account'}</span><span translate="no" className="block truncate text-xs text-muted">{f.email}</span></span></button>
        <span className="rounded-lg bg-white/6 px-2 py-1 text-xs text-muted">{PLAN_NAME[f.plan] || 'Free'}</span>
        <span className={cn('rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap', tone)}>{label}</span>
        <span className="text-xs text-muted sm:ml-auto">{when(f.created)}</span>
      </div>
      {f.text && <p translate="no" className="mt-3 break-words whitespace-pre-line">{f.text}</p>}
      {(f.detail || f.url) && <div className="mt-3 rounded-xl border border-line bg-white/[0.03] px-4 py-2.5 text-sm text-muted">{f.url && <p translate="no" className="break-all">{f.url}</p>}{f.detail && <p className="mt-0.5 break-words text-destructive">{f.detail}</p>}</div>}
      {f.design && <p className="mt-3 text-sm">{f.base ? <a href={f.base} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-green hover:underline"><ExternalLink className="size-3.5" aria-hidden="true" /><span translate="no">{f.design}</span></a> : <span translate="no" className="text-muted">{f.design}</span>}</p>}
      {f.reply && !replying && <div className="mt-3 rounded-xl border border-green/40 bg-green/8 px-4 py-3 text-sm"><p className="text-xs text-green">Your reply, {when(f.replied)}</p><p translate="no" className="mt-1 break-words whitespace-pre-line">{f.reply}</p></div>}
      {replying && (
        <form onSubmit={e => { e.preventDefault(); act('reply', { text }, 'Reply sent'); }} className="mt-3 flex flex-wrap gap-2">
          <label className="min-w-0 flex-1 basis-64"><span className="sr-only">Reply</span><textarea autoFocus value={text} onChange={e => setText(e.target.value)} rows={2} maxLength={1000} placeholder="A short reply. They see it on their Feedback page." className="block w-full rounded-xl border border-line bg-white/5 px-4 py-2.5 text-sm outline-none placeholder:text-white/35 focus:border-green" /></label>
          <button disabled={busy || !text.trim()} className="btn-green h-10 self-end rounded-xl px-5 text-sm font-medium disabled:opacity-60">Send reply</button>
          <button type="button" onClick={() => setReplying(false)} className={cn(button, 'self-end')}>Cancel</button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {!replying && <div className="mt-3 flex gap-2"><button onClick={() => setReplying(true)} className={button}>{f.reply ? 'Edit reply' : 'Reply'}</button><button disabled={busy} onClick={() => act(f.done ? 'open' : 'done', null, f.done ? 'Opened again' : 'Marked as done')} className={button}>{f.done ? 'Open again' : 'Done'}</button></div>}
    </li>
  );
}
function FeedbackList({ list, changed, open }) {
  const [show, setShow] = useState('all'), rows = list.filter(FB_MATCH[show]);
  return (
    <>
      <div role="group" aria-label="Show" className="mb-5 flex flex-wrap gap-1 self-start rounded-xl border border-line p-1 sm:inline-flex">
        {FB_FILTERS.map(([id, name]) => <button key={id} aria-pressed={show === id} onClick={() => setShow(id)} className={cn('h-8 rounded-lg px-3 text-sm', show === id ? 'bg-white/10 text-ink' : 'text-muted hover:text-ink')}>{`${name} (${list.filter(FB_MATCH[id]).length})`}</button>)}
      </div>
      {rows.length ? <ul className={cn(box, 'divide-y divide-line')}>{rows.map(f => <FeedbackRow key={f.id} f={f} changed={changed} open={open} />)}</ul>
        : <p className="rounded-2xl border border-dashed border-line px-6 py-14 text-center text-muted">{list.length ? 'Nothing in this filter.' : 'No feedback yet. It shows here when someone rates a design or writes to you.'}</p>}
    </>
  );
}

// ---------- Subscriptions ----------
function Subscriptions({ list, changed }) {
  const [ending, setEnding] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [time] = useState(() => Date.now());
  const now = list.filter(p => p.active || p.waiting), past = list.filter(p => !p.active && !p.waiting);
  async function end() {
    setBusy(true); setError('');
    try { await send(`/api/admin/users/${ending.owner}/end`); setEnding(null); await changed(`${ending.name} is back on Free`); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  const who = p => <span className="flex min-w-0 items-center gap-3"><Avatar user={{ name: p.name || '?', image: p.image || '' }} className="size-9" /><span className="min-w-0"><span translate="no" className="block truncate text-sm font-medium">{p.name || 'Deleted account'}</span><span translate="no" className="block truncate text-xs text-muted">{p.email}</span></span></span>;
  const source = p => (p.given ? `Given by ${p.given}` : `${taka(p.amount)} paid${p.trx ? `, ${p.trx}` : ''}`);
  return (
    <>
      {error && <p role="alert" className="mb-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      <h2 className="mb-4 font-medium">{`Running and coming up (${now.length})`}</h2>
      {!now.length ? <p className="rounded-2xl border border-dashed border-line px-6 py-14 text-center text-muted">No plan is running. Give one from Users.</p> : (
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {now.map(p => {
            const total = p.ends - p.starts, used = p.waiting ? 0 : Math.min(1, (time - p.starts) / total);
            return (
              <li key={p.id} className={cn(card, 'flex flex-col')}>
                <div className="flex items-start justify-between gap-3">{who(p)}<span className={cn('shrink-0 rounded-lg px-2 py-1 text-xs font-medium', p.given ? 'border border-green/40 text-green' : 'bg-green/12 text-green')}>{PLAN_NAME[p.plan] || p.plan}</span></div>
                <p className="mt-5 text-2xl font-medium tabular-nums">{p.waiting ? `Starts ${day(p.starts)}` : `${daysLeft(p.ends)} days left`}</p>
                <span className="mt-3 block h-2 rounded-full bg-white/6"><span className="block h-2 rounded-full bg-green" style={{ width: `${used * 100}%` }} /></span>
                <p className="mt-2 flex justify-between text-xs text-muted"><span>{day(p.starts)}</span><span>{day(p.ends)}</span></p>
                <p translate="no" className="mt-4 truncate text-sm text-muted">{source(p)}</p>
                <div className="mt-5 border-t border-line pt-4"><button onClick={() => setEnding(p)} className={button}>End plan</button></div>
              </li>
            );
          })}
        </ul>
      )}
      {past.length > 0 && (
        <section aria-labelledby="ended" className="mt-12">
          <h2 id="ended" className="mb-2 font-medium">{`Ended (${past.length})`}</h2>
          <ul className="divide-y divide-line">
            {past.map(p => <li key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4">{who(p)}<span className="text-sm">{PLAN_NAME[p.plan] || p.plan}</span><span className="text-sm text-muted">{`${day(p.starts)} to ${day(p.ends)}`}</span><span translate="no" className="text-sm text-muted sm:ml-auto">{source(p)}</span></li>)}
          </ul>
        </section>
      )}
      <Confirm open={!!ending} title="End this plan?" name={ending && `${ending.name} (${ending.email})`} text="Every plan of this person ends now, also any still to come, and they go back to Free. Their payments stay in the list." action="End plan" busy={busy} onYes={end} onClose={() => setEnding(null)} />
    </>
  );
}
