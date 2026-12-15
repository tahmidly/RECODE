import { useEffect, useState } from 'react';
import { Check, Download, LoaderCircle, LogOut } from 'lucide-react';
import { api, getProjects, host } from '@/lib/api';
import { getConfig, getMe, signOut } from '@/lib/account';
import { cn } from '@/lib/utils';
import Brand from './Brand.jsx';
import { AccountMenu, Avatar, button, Gate } from './ui.jsx';

const PLANS = [['starter', 'Starter', 99, 5], ['plus', 'Plus', 299, 10], ['pro', 'Pro', 1000, 30]];
const PLAN_NAME = Object.fromEntries(PLANS.map(([id, name]) => [id, name]));
const PAYMENT = {
  paid: 'Payment received. Your plan is ready.',
  checking: 'bKash is still confirming your payment. Reload this page in a minute. Do not pay again.',
  cancelled: 'You cancelled the payment. Nothing was charged.',
  failed: 'The payment did not go through. You can try again.',
};
const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const card = 'rounded-3xl border border-line bg-panel p-6 sm:p-7';

function Meter({ label, used, limit }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm"><span className="text-muted">{label}</span><span className="font-medium tabular-nums">{limit === null ? `${used} used, no limit` : `${used} of ${limit}`}</span></div>
      {limit !== null && <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-green" style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></div>}
    </div>
  );
}

function Plans({ me, chosen }) {
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  async function buy(id) {
    setBusy(id); setError('');
    try { location.href = (await (await api(`/api/pay/${id}`, { method: 'POST' })).json()).url; } catch (e) { setError(e.message); setBusy(''); }
  }
  return (
    <section id="plans" aria-labelledby="plans-title" className="scroll-mt-6">
      <h2 id="plans-title" className="text-xl font-semibold tracking-tight">Plans</h2>
      <p className="mt-1.5 text-sm text-muted">Each payment covers 30 days. Nothing renews by itself.</p>
      {error && <p role="alert" className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      <div className="mt-5 grid gap-4 md:grid-cols-3">
        {PLANS.map(([id, name, price, designs]) => {
          const current = me.plan === id, picked = chosen ? chosen === id : id === 'plus';
          return (
            <div key={id} className={cn(card, 'flex flex-col', picked && 'border-green/60')}>
              <div className="flex h-6 items-center justify-between"><h3 className="font-medium">{name}</h3>{current && <span className="rounded-full bg-green/15 px-2.5 py-1 text-xs text-green">Your plan</span>}</div>
              <p className="mt-4 flex items-end gap-1.5"><span className="text-4xl font-medium tracking-tight">৳{price}</span><span className="pb-1 text-sm text-muted">/ 30 days</span></p>
              <ul className="mt-5 mb-7 space-y-2.5 text-sm">
                {[`${designs} designs`, 'Download every design', 'HTML and CSS unlocked'].map(t => <li key={t} className="flex items-center gap-2.5"><Check className="size-4 text-green" aria-hidden="true" />{t}</li>)}
              </ul>
              <button onClick={() => buy(id)} disabled={!!busy} className={cn('mt-auto flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-medium disabled:opacity-60', picked ? 'btn-green' : 'btn-line border border-line bg-white/5')}>
                {busy === id && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{current ? 'Add 30 more days' : 'Pay with bKash'}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function Account() {
  const query = new URLSearchParams(location.search), chosen = query.get('plan'), payment = PAYMENT[query.get('payment')];
  const [me, setMe] = useState(null), [projects, setProjects] = useState(null), [local, setLocal] = useState(false), [error, setError] = useState(''), [gate, setGate] = useState(null);
  useEffect(() => {
    (async () => {
      const m = await getMe(true);
      if (!m.user) { location.replace(`/sign-in?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`); return; }
      setMe(m); setLocal((await getConfig()).local); setProjects(await getProjects());
    })().catch(e => setError(e.message));
  }, []);
  const loaded = !!me;
  useEffect(() => { if (loaded && (chosen || location.hash === '#plans')) document.getElementById('plans')?.scrollIntoView({ block: 'start' }); }, [loaded, chosen]);

  function download(p) {
    if (me.downloadsLeft === 0 && !me.downloaded.includes(p.name)) return setGate({ reason: 'upgrade', text: 'You have used your free download. Pick a plan to download every design.' });
    location.href = `/api/zip/${p.name}`; setTimeout(() => getMe(true).then(setMe).catch(() => {}), 1500);
  }

  return (
    <div className="glow min-h-screen">
      <header className="flex h-20 items-center justify-between gap-4 border-b border-line px-5">
        <Brand /><div className="flex items-center gap-3"><a href="/studio" className={button}>Open studio</a><AccountMenu me={me} local={local} /></div>
      </header>
      <main className="mx-auto max-w-5xl space-y-12 px-5 py-10 sm:py-14">
        {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
        {!me && !error && <p role="status" className="flex items-center gap-3 text-muted"><LoaderCircle className="size-5 animate-spin" aria-hidden="true" />Loading your account</p>}
        {me?.user && (
          <>
            {payment && <p role="status" className={cn('rounded-xl border px-4 py-3 text-sm', query.get('payment') === 'paid' ? 'border-green/40 bg-green/10' : 'border-line bg-white/5')}>{payment}</p>}
            <section aria-label="Profile" className="grid gap-4 md:grid-cols-[1fr_1.2fr]">
              <div className={cn(card, 'flex flex-wrap items-center gap-5')}>
                <Avatar user={me.user} className="size-18 text-xl" />
                <div className="min-w-0 flex-1"><h1 className="truncate text-2xl font-semibold tracking-tight">{me.user.name}</h1><p className="truncate text-sm text-muted">{me.user.email}</p></div>
                {!local && <button onClick={() => signOut()} className={cn(button, 'w-full justify-center')}><LogOut aria-hidden="true" />Sign out</button>}
              </div>
              <div className={card}>
                <div className="flex items-center justify-between gap-3"><h2 className="font-medium">{me.planName} plan</h2>{me.ends && <span className="text-sm text-muted">Until {day(me.ends)}</span>}</div>
                <div className="mt-6 space-y-6">
                  <Meter label={me.ends ? 'Designs in this period' : 'Designs'} used={me.used} limit={me.designs} />
                  <Meter label="Designs downloaded" used={me.downloaded.length} limit={me.downloads} />
                </div>
              </div>
            </section>

            <Plans me={me} chosen={PLAN_NAME[chosen] ? chosen : null} />

            <section aria-labelledby="designs-title">
              <h2 id="designs-title" className="text-xl font-semibold tracking-tight">My designs</h2>
              {projects?.length === 0 && <p className="mt-3 text-sm text-muted">Nothing here yet. <a href="/studio" className="text-green underline underline-offset-4">Convert your first page</a></p>}
              {projects?.length > 0 && (
                <ul className="mt-5 divide-y divide-line rounded-3xl border border-line bg-panel">
                  {projects.map(p => (
                    <li key={p.name} className="flex items-center gap-4 px-5 py-4">
                      <div className="min-w-0 flex-1"><p className="truncate font-medium">{p.title || p.name}</p><p className="truncate text-sm text-muted">{host(p.url)} · {day(p.checked)}</p></div>
                      <a href={`/studio#${p.name}`} className={button}>Open</a>
                      <button onClick={() => download(p)} aria-label={`Download ${p.name}`} title="Download ZIP" className={cn(button, 'w-10 justify-center px-0')}><Download aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {me.payments?.length > 0 && (
              <section aria-labelledby="payments-title">
                <h2 id="payments-title" className="text-xl font-semibold tracking-tight">Payments</h2>
                <ul className="mt-5 divide-y divide-line rounded-3xl border border-line bg-panel">
                  {me.payments.map(p => (
                    <li key={p.created} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-4 text-sm">
                      <span className="font-medium">{PLAN_NAME[p.plan]} · ৳{p.amount}</span>
                      <span className="text-muted">{p.status === 'paid' ? `${day(p.starts)} to ${day(p.ends)} · bKash ${p.trx}` : 'Being confirmed by bKash'}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
      <Gate gate={gate} next="/account" onClose={() => setGate(null)} />
    </div>
  );
}
