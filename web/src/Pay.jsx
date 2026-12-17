import { useEffect, useRef, useState } from 'react';
import { Check, Copy, LoaderCircle, X } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { box, button, day, Waiting } from './ui.jsx';

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });

function CopyRow({ label, value, copy = value }) {
  const [done, setDone] = useState(false);
  async function go() { try { await navigator.clipboard.writeText(copy); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* the value can still be read and typed */ } }
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div><p className="text-sm text-muted">{label}</p><p translate="no" className="text-xl font-medium tracking-tight tabular-nums">{value}</p></div>
      <button type="button" onClick={go} aria-label={`Copy ${label.toLowerCase()}`} className={cn(button, 'shrink-0', done && 'text-green')}>{done ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{done ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

// The customer sends the money in the bKash app and enters the transaction ID here. The owner checks it on the Payments page.
export function PayWindow({ plan, number, onClose, onSent }) {
  const dialog = useRef(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    const f = new FormData(e.target);
    try { await post(`/api/pay/${plan.id}`, { sender: f.get('sender'), trx: f.get('trx') }); await onSent(); } catch (err) { setError(err.message); setBusy(false); }
  }
  const input = 'mt-1.5 block h-12 w-full rounded-xl border border-line bg-white/5 px-4 outline-none placeholder:text-white/35 focus:border-green';
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="pay-title" className="m-auto max-h-[94vh] w-[min(94vw,440px)] rounded-2xl border border-line bg-panel p-0 text-ink backdrop:bg-black/70">
      <div className="p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4"><h2 id="pay-title" className="text-xl font-medium tracking-tight">{`Pay for ${plan.name}`}</h2><button onClick={onClose} aria-label="Close" className="-mt-1.5 -mr-2 grid size-9 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-ink"><X className="size-4" aria-hidden="true" /></button></div>
        <p className="mt-5 font-medium">1. Send the money</p>
        <p className="mt-1 text-sm text-muted">In the bKash app, choose Send Money.</p>
        <div className="mt-2 divide-y divide-line border-y border-line"><CopyRow label="bKash number" value={number} /><CopyRow label="Amount" value={`৳${plan.price}`} copy={String(plan.price)} /></div>
        <form onSubmit={submit} className="mt-6">
          <p className="font-medium">2. Tell us about the payment</p>
          <label className="mt-3 block text-sm text-muted">Number you paid from<input name="sender" type="tel" inputMode="numeric" autoComplete="tel-national" required placeholder="01XXXXXXXXX" className={cn(input, 'text-base text-ink')} /></label>
          <label className="mt-4 block text-sm text-muted">Transaction ID<input name="trx" autoComplete="off" autoCapitalize="characters" spellCheck="false" required placeholder="From the bKash message" className={cn(input, 'text-base text-ink uppercase placeholder:normal-case')} /></label>
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
          <button disabled={busy} className="btn-green mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl font-medium disabled:opacity-60">{busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}Submit payment</button>
        </form>
      </div>
    </dialog>
  );
}

// Only for the owner: payments that customers reported. Compare each one with the bKash app before approving it.
export function Sales({ names, onChange }) {
  const [list, setList] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState('');
  const read = async () => setList(await (await api('/api/sales')).json());
  useEffect(() => { read().catch(e => setError(e.message)); }, []);
  async function decide(p, what) {
    setBusy(p.id); setError('');
    try { await post(`/api/sales/${p.id}/${what}`); await read(); await onChange(); } catch (e) { setError(e.message); }
    setBusy('');
  }
  if (!list) return error ? <p role="alert" className="text-sm text-destructive">{error}</p> : <Waiting text="Loading payments" />;
  const open = list.filter(p => p.status === 'review'), closed = list.filter(p => p.status !== 'review');
  const facts = p => (
    <div className="min-w-0 flex-1 basis-64">
      <p className="font-medium">{`৳${p.amount} for ${names[p.plan]}`}</p>
      <p className="mt-0.5 text-sm break-words text-muted"><span translate="no">{p.buyer}</span>, {day(p.created)}</p>
      <p className="mt-2 text-sm">Transaction <span translate="no" className="font-medium select-all">{p.trx}</span> from <span translate="no" className="font-medium select-all">{p.sender}</span></p>
    </div>
  );
  return (
    <>
      {error && <p role="alert" className="mb-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {open.length ? (
        <>
          <p className="mb-5 text-muted">Find each transaction in your bKash app before you approve it.</p>
          <ul className={cn(box, 'divide-y divide-line')}>
            {open.map(p => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 p-5 sm:px-6">
                {facts(p)}
                <div className="flex gap-2"><button disabled={busy === p.id} onClick={() => decide(p, 'reject')} className={button}>Reject</button><button disabled={busy === p.id} onClick={() => decide(p, 'approve')} className="btn-green h-10 rounded-xl px-5 text-sm font-medium disabled:opacity-60">Approve</button></div>
              </li>
            ))}
          </ul>
        </>
      ) : <p className="rounded-2xl border border-dashed border-line px-6 py-14 text-center text-muted">No payments to check.</p>}
      {closed.length > 0 && (
        <section aria-labelledby="closed" className="mt-12">
          <h2 id="closed" className="mb-2 font-medium">Checked</h2>
          <ul className="divide-y divide-line">{closed.map(p => <li key={p.id} className="flex flex-wrap items-center gap-4 py-5">{facts(p)}{p.status === 'paid' ? <span className="text-sm text-green">Approved</span> : <span className="flex items-center gap-3 text-sm text-muted">Rejected{!list.some(x => x !== p && x.trx === p.trx && x.status !== 'rejected') && <button disabled={busy === p.id} onClick={() => decide(p, 'approve')} className={button}>Approve</button>}</span>}</li>)}</ul>
        </section>
      )}
    </>
  );
}
