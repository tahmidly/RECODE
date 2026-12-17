import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Lock, X } from 'lucide-react';
import { initials, leftText, signInWithGoogle, signOut } from '@/lib/account';
import { cn } from '@/lib/utils';

export const button = 'btn-line inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white/5 px-3.5 text-sm font-medium hover:border-white/30 disabled:opacity-45 disabled:hover:border-line [&_svg]:size-4';

export const box = 'rounded-2xl border border-line bg-panel';
export const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const Waiting = ({ text }) => <p role="status" className="flex items-center gap-3 text-sm text-muted"><LoaderCircle className="size-5 animate-spin" aria-hidden="true" />{text}</p>;

export const shortPath = url => { const { pathname } = new URL(url); try { return pathname === '/' ? 'Home page' : decodeURI(pathname); } catch { return pathname; } };

export function GoogleLogo({ className = 'size-5' }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function GoogleButton({ next, className }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function go() {
    setBusy(true); setError('');
    try { await signInWithGoogle(next); } catch (e) { setError(e.errors?.[0]?.longMessage || e.message); setBusy(false); }
  }
  return (
    <div className={className}>
      <button onClick={go} disabled={busy} className="btn-line flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-line bg-white/5 px-5 font-medium disabled:opacity-60">
        {busy ? <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> : <GoogleLogo />}Continue with Google
      </button>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </div>
  );
}

export function Avatar({ user, className = 'size-10' }) {
  const [broken, setBroken] = useState(false);
  return user.image && !broken
    ? <img src={user.image} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={cn('rounded-full object-cover', className)} />
    : <span className={cn('grid place-items-center rounded-full bg-green/15 text-sm font-semibold text-green', className)}>{initials(user.name)}</span>;
}

export function AccountMenu({ me, local }) {
  const [open, setOpen] = useState(false), box = useRef(null), badge = useRef(null);
  useEffect(() => {
    if (!open) return;
    const away = e => { if (!box.current.contains(e.target)) setOpen(false); }, key = e => { if (e.key === 'Escape') { setOpen(false); badge.current.focus(); } };
    document.addEventListener('click', away); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('click', away); document.removeEventListener('keydown', key); };
  }, [open]);
  if (!me) return null;
  if (!me.user) return <a href={`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`} className={button}>Sign in</a>;
  const row = 'block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-white/5 hover:text-green';
  return (
    <div ref={box} className="relative">
      <button ref={badge} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Account of ${me.user.name}`} className="block rounded-full ring-1 ring-line transition-shadow hover:ring-2 hover:ring-green"><Avatar user={me.user} /></button>
      {open && (
        <div className="absolute top-[calc(100%+10px)] right-0 z-30 w-64 rounded-2xl border border-line bg-panel p-2 shadow-[0_24px_60px_-20px_#000]">
          <div className="px-3 py-2"><p className="truncate text-sm font-medium">{me.user.name}</p><p className="truncate text-xs text-muted">{me.user.email}</p></div>
          <div className="my-1 flex justify-between gap-3 rounded-lg bg-white/5 px-3 py-2.5 text-xs"><span className="text-green">{me.planName} plan</span><span className="text-muted">{leftText(me)}</span></div>
          <a href="/account" className={row}>New build</a>
          <a href="/account/designs" className={row}>Designs</a>
          <a href="/account/profile" className={row}>Account</a>
          {!local && <button onClick={() => signOut()} className={row}>Sign out</button>}
        </div>
      )}
    </div>
  );
}

// What a visitor sees when something needs an account or a plan.
export function GateText({ reason, text, next, premium }) {
  return (
    <>
      <span className="mx-auto mb-5 grid size-12 place-items-center rounded-2xl border border-line bg-white/5 text-green"><Lock className="size-5" aria-hidden="true" /></span>
      <h2 className="text-xl font-semibold tracking-tight">{reason === 'upgrade' ? premium ? 'Get Premium' : 'Choose a plan' : 'Sign in to unlock'}</h2>
      <p className="mx-auto mt-2 mb-6 max-w-xs text-sm text-muted">{text}</p>
      {reason === 'upgrade'
        ? <a href={premium ? '/account?plan=pro' : '/account/plans'} className="btn-green flex h-12 items-center justify-center rounded-xl px-5 font-medium">{premium ? 'See Premium' : 'See plans from ৳99'}</a>
        : <GoogleButton next={next} />}
    </>
  );
}

export function Gate({ gate, next, onClose }) {
  const dialog = useRef(null);
  useEffect(() => { if (gate && !dialog.current.open) dialog.current.showModal(); if (!gate) dialog.current.close(); }, [gate]);
  return (
    <dialog ref={dialog} onClose={onClose} onClick={e => { if (e.target === dialog.current) onClose(); }} aria-label="Unlock" className="m-auto w-[min(92vw,400px)] rounded-3xl border border-line bg-panel p-0 text-ink backdrop:bg-black/70">
      {gate && (
        <div className="relative p-8 text-center">
          <button onClick={onClose} aria-label="Close" className="absolute top-4 right-4 grid size-9 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-ink"><X className="size-4" aria-hidden="true" /></button>
          <GateText {...gate} next={next} />
        </div>
      )}
    </dialog>
  );
}
