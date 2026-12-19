// Feedback in three places: the "How did it turn out?" row after a design, the Feedback page, and "Tell us about it" on a failed build.
// All of it reuses the look of the Build card, the Invite page and the dialogs. A person can always skip, and nothing blocks the build.
import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, MessageSquare, X } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { button, day, Dialog, Waiting } from './ui.jsx';
import { InviteNudge } from './Invite.jsx';

const post = body => api('/api/feedback', { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
const input = 'block w-full rounded-xl border border-line bg-white/5 px-4 text-base outline-none placeholder:text-white/35 focus:border-green';
export const THANKS = 'Thanks! We read every message and work on it.';
const KINDS = [['idea', 'Idea'], ['problem', 'Problem'], ['praise', 'Praise']];
const HINT = { idea: 'What would you like us to add?', problem: "What went wrong? We'll fix it.", praise: 'What do you like?' };
const RATINGS = [[3, '😍', 'Great'], [2, '🙂', 'Okay'], [1, '😕', 'Not good']];
const DAY = 864e5, RATED = 'recode-rated-at';

// The same choice row as "Only this link / Whole website" on the Build page
function Kinds({ value, onChange }) {
  return (
    <fieldset className="inline-flex rounded-xl bg-white/5 p-1">
      <legend className="sr-only">What do you want to tell us?</legend>
      {KINDS.map(([k, name]) => (
        <label key={k} className={cn('flex h-10 cursor-pointer items-center justify-center rounded-lg px-4 text-sm font-medium whitespace-nowrap transition-colors has-focus-visible:outline-2 has-focus-visible:outline-green', value === k ? 'bg-white/12 text-ink' : 'text-muted hover:text-ink')}>
          <input type="radio" name="kind" value={k} checked={value === k} onChange={() => onChange(k)} className="sr-only" />{name}
        </label>
      ))}
    </fieldset>
  );
}

// The form. prefill: { kind, url, detail } from a failed build, where the kind is fixed and the address and message go along unseen-typed.
function Form({ prefill, onSent }) {
  const [kind, setKind] = useState(prefill?.kind || 'idea'), [text, setText] = useState(''), [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await post({ kind, text, url: prefill?.url || url, detail: prefill?.detail }); setSent(true); setText(''); setUrl(''); if (!prefill) setTimeout(() => setSent(false), 4000); await onSent?.(); } catch (err) { setError(err.message); }
    setBusy(false);
  }
  if (sent) return <div><p role="status" className="py-2 text-green">{THANKS}</p>{prefill?.onClose && <div className="mt-4 flex justify-end"><button type="button" onClick={prefill.onClose} className={button}>Close</button></div>}</div>;
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {prefill ? (
        <>
          <p className="text-sm text-muted">Something not right? Tell us and we'll fix it.</p>
          <div className="rounded-xl border border-line bg-white/[0.03] px-4 py-3 text-sm">
            <p className="text-xs text-muted">Sent with your message</p>
            <p translate="no" className="mt-1 break-words">{prefill.url}</p>
            {prefill.detail && <p className="mt-1 break-words text-muted">{prefill.detail}</p>}
          </div>
        </>
      ) : <Kinds value={kind} onChange={setKind} />}
      <label className="block"><span className="sr-only">Your message</span>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={prefill ? 3 : 5} maxLength={2000} placeholder={prefill ? 'Add a sentence if you like (optional)' : HINT[kind]} className={cn(input, 'py-3')} />
      </label>
      {!prefill && <label className="block text-sm text-muted">Which page or link? (optional)<input value={url} onChange={e => setUrl(e.target.value)} maxLength={500} autoComplete="off" spellCheck="false" className={cn(input, 'mt-1.5 h-12 text-ink')} /></label>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className={cn('flex gap-2', prefill && 'justify-end')}>
        {prefill?.onClose && <button type="button" onClick={prefill.onClose} className={button}>Close</button>}
        <button disabled={busy} className="btn-green inline-flex h-12 items-center justify-center gap-2 rounded-xl px-7 font-medium disabled:opacity-60 max-sm:flex-1">{busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}Send</button>
      </div>
    </form>
  );
}

// "Tell us about it" on a failed build: the same form in a dialog, with the address and the failure message filled in.
export function FeedbackDialog({ failure, onClose }) {
  return (
    <Dialog open={!!failure} onClose={onClose} label="Feedback" wide>
      {failure && <Form prefill={{ kind: 'problem', url: failure.url, detail: failure.text, onClose }} />}
    </Dialog>
  );
}

// What happened to a person's own Speed: waiting, thanked, or not found.
export function SpeedNote({ speed, className }) {
  if (!speed) return null;
  const { open, last } = speed;
  const text = open ? `We are checking your Speed from ${open.sender}. We'll add 3 builds as soon as we see it.`
    : last?.status === 'approved' ? (last.gift ? 'We got your Speed, 3 builds added. Thank you!' : "We got your Speed. Thank you! This month's 3 builds were already added.")
    : last?.status === 'rejected' ? `We couldn't find a ৳30 from ${last.sender}. If you sent it, reply on the Feedback page.` : '';
  return text ? <p role="status" className={cn('rounded-xl border border-green/40 bg-green/8 px-5 py-4', className)}>{text}</p> : null;
}

const KIND_NAME = { idea: 'Idea', problem: 'Problem', praise: 'Praise' }, RATING_NAME = { 3: 'Great', 2: 'Okay', 1: 'Not good' };
const EMOJI = { 3: '😍', 2: '🙂', 1: '😕' };

// The Feedback page of the dashboard
export default function Feedback({ me }) {
  const [list, setList] = useState(null), [error, setError] = useState('');
  const read = async () => setList(await (await api('/api/feedback')).json());
  useEffect(() => { read().catch(e => setError(e.message)); }, []);
  return (
    <div className="max-w-2xl">
      <SpeedNote speed={me.speed} className="mb-6" />
      <div className="rounded-2xl border border-white/15 bg-panel p-5 sm:p-7">
        <p className="mb-5 text-sm text-muted">Tell us what you like, what's missing, or what went wrong. We read every message.</p>
        <Form onSent={read} />
      </div>
      <section aria-labelledby="mine" className="mt-10">
        <h2 id="mine" className="mb-2 font-medium">Your messages</h2>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!list && !error && <Waiting text="" />}
        {list && !list.length && <p className="rounded-2xl border border-dashed border-line px-6 py-10 text-center text-muted">Nothing yet. Your messages and our replies will show here.</p>}
        {list?.length > 0 && (
          <ul className="divide-y divide-line">
            {list.map(f => (
              <li key={f.id} className="py-4 text-sm">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted"><span className="font-medium text-ink">{f.kind === 'rating' ? <><span aria-hidden="true">{EMOJI[f.rating]} </span>{RATING_NAME[f.rating]}</> : KIND_NAME[f.kind]}</span><span>{day(f.created)}</span></p>
                {f.text && <p translate="no" className="mt-1.5 break-words whitespace-pre-line">{f.text}</p>}
                {f.reply && <div className="mt-3 rounded-xl border border-green/40 bg-green/8 px-4 py-3"><p className="text-xs text-green">Our reply</p><p translate="no" className="mt-1 break-words whitespace-pre-line">{f.reply}</p></div>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// After a design is ready, one quiet ask at a time: the rating row first, the Speed popup if it is due (it opens on top, so the row steps aside),
// and the share strip only when neither was shown. The eligibility is read once, so reloading the account in the middle does not close the row.
export function AfterBuild({ me, design, go, reward, onShare, onSpeed, speedOpen, speedSeen }) {
  const [stage, setStage] = useState(() => (me.rateDue && Date.now() - Number(localStorage.getItem(RATED) || 0) > DAY ? 'ask' : 'none'));
  const [rating, setRating] = useState(0), [text, setText] = useState(''), [busy, setBusy] = useState(false), fired = useRef(false);
  const [wantSpeed] = useState(() => !!me.tip && me.made >= 2);
  const fire = why => { if (fired.current) return; fired.current = true; onSpeed(why, design); };
  const settled = stage === 'none' || stage === 'done';
  const stamp = () => { try { localStorage.setItem(RATED, String(Date.now())); } catch { /* private window */ } };
  // The 2nd design brings the Speed popup when no rating row is on the screen, or after the row was answered, unless the answer was Not good.
  useEffect(() => {
    if (!settled || !wantSpeed || rating === 1) return;
    const t = setTimeout(() => fire('second'), stage === 'none' ? 1200 : 300);
    return () => clearTimeout(t);
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (stage !== 'thanks') return; const t = setTimeout(() => setStage('done'), 3000); return () => clearTimeout(t); }, [stage]);

  async function rate(n) {
    stamp(); setRating(n); setStage('text');
    if (n === 3) fire('great'); // the Speed popup opens right after a Great
    try { await post({ kind: 'rating', rating: n, design }); } catch { /* the words can still be sent */ }
  }
  async function send(e) {
    e.preventDefault(); setBusy(true);
    try { if (text.trim()) await post({ kind: 'rating', rating, design, text }); } catch { /* it is only words, never in the way */ }
    setBusy(false); setStage('thanks');
  }
  function close() { stamp(); setStage('done'); }

  if (settled) return wantSpeed && rating !== 1 || speedSeen ? null : <InviteNudge go={go} reward={reward} onShare={onShare} />;
  if (speedOpen) return null;
  return (
    <div role="status" className="mt-5 rounded-xl border border-line bg-white/[0.03] py-2 pr-2 pl-4 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <MessageSquare className="size-4 shrink-0 text-green" aria-hidden="true" />
        {stage === 'ask' && (
          <>
            <p className="min-w-0 flex-1 basis-60">How did it turn out? Tell us, we're here to fix what's wrong.</p>
            <div className="flex gap-2">{RATINGS.map(([n, emoji, name]) => <button key={n} onClick={() => rate(n)} className={cn(button, 'h-9')}><span aria-hidden="true">{emoji}</span>{name}</button>)}</div>
          </>
        )}
        {stage === 'text' && (
          <form onSubmit={send} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <label className="min-w-0 flex-1 basis-64"><span className="sr-only">{rating === 3 ? 'What do you like? (optional)' : 'What should be better? (optional)'}</span>
              <input autoFocus value={text} onChange={e => setText(e.target.value)} maxLength={2000} placeholder={rating === 3 ? 'What do you like? (optional)' : 'What should be better? (optional)'} className={cn(input, 'h-9 text-sm')} /></label>
            <button disabled={busy} className="btn-green inline-flex h-9 items-center rounded-xl px-4 font-medium disabled:opacity-60">Send</button>
            <button type="button" onClick={() => setStage('thanks')} className="h-9 px-2 text-muted hover:text-ink">Skip</button>
          </form>
        )}
        {stage === 'thanks' && <p className="min-w-0 flex-1 py-1.5 text-green">{THANKS}</p>}
        {stage !== 'thanks' && <button onClick={close} aria-label="Close" className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-ink"><X className="size-4" aria-hidden="true" /></button>}
      </div>
    </div>
  );
}
