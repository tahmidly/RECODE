import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Code, Eye, EyeOff, Gift, Link2, LoaderCircle, MailCheck } from 'lucide-react';
import { confirmCode, resendCode, safeNext, withPassword, getConfig } from '@/lib/account';
import { GoogleButton, LangSwitch } from './ui.jsx';

// What went wrong, as Google or this server sent it back
const PROBLEMS = {
  cancelled: 'Sign-in was cancelled. Try again when you are ready.',
  expired: 'The sign-in took too long. Try again.',
  google: 'Google did not confirm the sign-in. Try again.',
  email: 'This Google account has no confirmed email address.',
  off: 'Google sign-in is not connected yet.',
};

// The left side of the card: a quiet picture with the name and one line.
// The picture is drawn in web/art/sign-in-dunes.html and saved as public/brand/sign-in.jpg.
function Picture() {
  return (
    <div className="relative hidden overflow-hidden rounded-2xl bg-[#03120b] bg-[url(/brand/sign-in.jpg)] bg-cover bg-center p-7 md:flex md:flex-col">
      <div className="relative flex items-center justify-between">
        <a href="/" translate="no" className="flex items-center gap-2.5 text-lg font-bold"><img src="/brand/recode-mark.svg" alt="" className="size-8" />RECODE</a>
        <a href="/" className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/25 px-3.5 py-1.5 text-sm text-ink/90 backdrop-blur hover:bg-black/40"><ArrowLeft className="size-3.5" aria-hidden="true" />Back to website</a>
      </div>
      <div className="relative mt-auto">
        <p className="max-w-[15ch] text-3xl leading-tight font-medium tracking-tight">Any website, as code you can read.</p>
        <p className="mt-3 max-w-[34ch] text-ink/70">Paste a link. Get tidy HTML and CSS, or Next.js with Tailwind.</p>
      </div>
    </div>
  );
}

const field = 'h-12 w-full rounded-xl border border-line bg-white/[0.03] px-4 text-ink placeholder:text-muted/70 focus:border-green/70 focus:outline-none';

// After registering, or signing in before the email was confirmed: the 6-digit code from the email.
// One real input lies over six boxes, so typing, pasting and the phone's code suggestion all work.
// given: the code from the email's button, checked at once.
function CodeStep({ email, wait: firstWait, next, back, given = '' }) {
  const [code, setCode] = useState(given), [focused, setFocused] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [note, setNote] = useState(''), [wait, setWait] = useState(firstWait ?? 60), [sending, setSending] = useState(false);
  const input = useRef(null);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(w => w - 1), 1000); return () => clearTimeout(t); }, [wait]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (/^\d{6}$/.test(given)) check(given); }, []);

  async function check(value = code) {
    if (busy) return;
    if (!/^\d{6}$/.test(value)) { setError('Enter the 6 digits from the email.'); input.current?.focus(); return; }
    setBusy(true); setError(''); setNote('');
    try { await confirmCode(email, value); location.href = next; }
    catch (err) { setError(err.message); setBusy(false); setCode(''); input.current?.focus(); }
  }
  function type(e) {
    const value = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCode(value); setError('');
    if (value.length === 6) check(value);
  }
  async function again() {
    setSending(true); setError(''); setNote('');
    try { const r = await resendCode(email); setWait(r.wait ?? 60); setNote('A new code is on its way.'); setCode(''); input.current?.focus(); }
    catch (err) { setError(err.message); if (err.wait) setWait(err.wait); }
    setSending(false);
  }

  return (
    <div>
      <button type="button" onClick={back} className="mb-8 flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft className="size-3.5" aria-hidden="true" />Use another email</button>
      <span className="mb-5 grid size-12 place-items-center rounded-2xl border border-green/25 bg-green/10 text-green"><MailCheck className="size-6" aria-hidden="true" /></span>
      <h1 className="text-[2rem] leading-tight font-medium tracking-tight">Check your email</h1>
      <p className="mt-2 text-sm text-muted">We sent a 6-digit code to</p>
      <p translate="no" className="mt-0.5 text-sm font-medium break-all text-ink">{email}</p>

      <form onSubmit={e => { e.preventDefault(); check(); }} className="mt-8 space-y-3.5" noValidate>
        <label className="relative block">
          <span className="sr-only">6-digit code</span>
          <input ref={input} value={code} onChange={type} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} disabled={busy} aria-invalid={!!error} className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0" />
          <span aria-hidden="true" translate="no" className="grid grid-cols-6 gap-2">
            {[0, 1, 2, 3, 4, 5].map(i => {
              const here = focused && !busy && i === Math.min(code.length, 5);
              return <span key={i} className={`grid h-14 place-items-center rounded-xl border bg-white/[0.03] font-mono text-2xl font-medium transition-colors ${error ? 'border-destructive/60' : here ? 'border-green/70' : code[i] ? 'border-white/25' : 'border-line'}`}>{code[i] || (here ? <span className="h-6 w-px animate-pulse bg-green" /> : '')}</span>;
            })}
          </span>
        </label>
        <p className="text-sm text-muted">It works for 15 minutes. No email? Look in the spam folder.</p>
        {error && <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">{error}</p>}
        {note && !error && <p role="status" className="rounded-xl border border-green/30 bg-green/10 px-4 py-3 text-sm">{note}</p>}
        <button disabled={busy} className="btn-green flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-green font-medium text-ground disabled:opacity-60">
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}Confirm email
        </button>
        <button type="button" onClick={again} disabled={wait > 0 || sending} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-line text-sm text-muted enabled:hover:bg-white/[0.04] enabled:hover:text-ink disabled:opacity-60">
          {sending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
        </button>
      </form>
    </div>
  );
}

// Only Google for now: email and password sign-in is off on the server (PASSWORD_SIGNIN).
// An account made with a password opens with Google when the email is the same.
// One button alone looks empty, so the side also says what the account gives.
const GIVES = [
  [Link2, 'Paste any link', 'A page from any public website.'],
  [Code, 'Get code you can edit', 'HTML and CSS, or Next.js with Tailwind.'],
  [Gift, '5 free designs every month', 'No card needed. Invite a friend for more.'],
];

function GoogleOnly({ next, error, pending, back }) {
  return (
    <div className="glow flex min-h-screen flex-col">
      <header className="flex h-16 items-center justify-end px-5"><LangSwitch /></header>
      <main className="grid flex-1 place-items-center px-4 pb-16">
        <div className="grid w-full max-w-[1040px] gap-3 rounded-[28px] border border-line bg-panel/80 p-3 shadow-[0_40px_120px_-40px_#000] md:min-h-[640px] md:grid-cols-2">
          <Picture />
          <div className="flex flex-col justify-center px-4 py-8 sm:px-10 md:py-10">
            <a href="/" translate="no" className="mb-8 flex items-center gap-2.5 text-lg font-bold md:hidden"><img src="/brand/recode-mark.svg" alt="" className="size-8" />RECODE</a>
            {pending ? <CodeStep email={pending.email} wait={pending.wait} given={pending.code} next={next} back={back} /> : <>
            <h1 className="text-[2rem] leading-tight font-medium tracking-tight">Welcome to RECODE</h1>
            <p className="mt-2 text-muted">Sign in or create your account in one step.</p>

            <ul className="mt-8 space-y-2.5">
              {GIVES.map(([Icon, title, line]) => (
                <li key={title} className="flex items-center gap-4 rounded-2xl border border-line bg-white/[0.025] px-4 py-3.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-green/25 bg-green/10 text-green"><Icon className="size-5" aria-hidden="true" /></span>
                  <span><span className="block text-[15px] text-ink">{title}</span><span className="block text-sm text-muted">{line}</span></span>
                </li>
              ))}
            </ul>

            {error && <p role="alert" className="mt-6 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">{error}</p>}
            <GoogleButton next={next} className="mt-8" />
            <p className="mt-4 text-xs leading-relaxed text-muted">Made your account with an email and a password? Continue with Google using the same email. Your designs stay.</p>
            </>}
            <p className="mt-8 flex gap-5 text-xs text-muted"><a href="/terms" className="hover:text-ink">Terms of use</a><a href="/privacy" className="hover:text-ink">Privacy policy</a></p>
          </div>
        </div>
      </main>
    </div>
  );
}

export function SignIn() {
  const query = new URLSearchParams(location.search), next = safeNext(query.get('next'));
  const [mode, setMode] = useState(['register', 'sign-up'].includes(query.get('mode')) ? 'sign-up' : 'sign-in'), creating = mode === 'sign-up';
  const [form, setForm] = useState({ name: '', email: '', password: '', again: '' }), [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(PROBLEMS[query.get('error')] || ''), [forgot, setForgot] = useState(false);
  // { email, wait, code }: the email still has to be confirmed with a code. The email's button brings both in the address.
  const [pending, setPending] = useState(() => (query.get('code') && query.get('email') ? { email: query.get('email'), wait: 0, code: query.get('code') } : null));
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));
  // Google only until the server says email and password sign-in is open, so the form never flashes
  const [passwords, setPasswords] = useState(false);
  useEffect(() => { getConfig().then(c => setPasswords(!!c.passwords)).catch(() => {}); }, []);

  function switchTo(to) {
    setMode(to); setError(''); setForgot(false);
    const u = new URL(location.href); u.searchParams.set('mode', to === 'sign-up' ? 'register' : 'sign-in'); u.searchParams.delete('error'); history.replaceState(null, '', u);
  }
  async function submit(e) {
    e.preventDefault(); setError('');
    if (creating && form.password !== form.again) { setError('The two passwords are not the same.'); return; }
    setBusy(true);
    try {
      const r = await withPassword(mode, creating ? { name: form.name, email: form.email, password: form.password } : { email: form.email, password: form.password });
      if (r.verify) { setPending({ email: form.email.trim(), wait: r.wait }); setBusy(false); return; }
      location.href = next;
    }
    catch (err) { setError(err.message); setBusy(false); }
  }

  if (!passwords) return <GoogleOnly next={next} error={error} pending={pending} back={() => { setPending(null); setError(''); }} />;
  return (
    <div className="glow flex min-h-screen flex-col">
      <header className="flex h-16 items-center justify-end px-5"><LangSwitch /></header>
      <main className="grid flex-1 place-items-center px-4 pb-16">
        <div className="grid w-full max-w-[1040px] gap-3 rounded-[28px] border border-line bg-panel/80 p-3 shadow-[0_40px_120px_-40px_#000] md:min-h-[640px] md:grid-cols-2">
          <Picture />
          <div className="flex flex-col justify-center px-4 py-8 sm:px-10 md:py-10">
            <a href="/" translate="no" className="mb-8 flex items-center gap-2.5 text-lg font-bold md:hidden"><img src="/brand/recode-mark.svg" alt="" className="size-8" />RECODE</a>
            {pending ? <CodeStep email={pending.email} wait={pending.wait} given={pending.code} next={next} back={() => { setPending(null); setError(''); }} /> : <>
            <div role="group" aria-label="Sign in or register" className="mb-8 grid grid-cols-2 rounded-xl border border-line bg-white/[0.03] p-1 text-sm font-medium">
              {[['sign-in', 'Sign in'], ['sign-up', 'Register']].map(([id, label]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => switchTo(id)} className={`h-10 rounded-lg transition-colors ${mode === id ? 'bg-green text-ground' : 'text-muted hover:text-ink'}`}>{label}</button>)}
            </div>
            <h1 className="text-[2rem] leading-tight font-medium tracking-tight">{creating ? 'Create your account' : 'Welcome back'}</h1>
            <p className="mt-2 text-sm text-muted">{creating ? '5 free designs every month. No card needed.' : 'Sign in to see your designs.'}</p>

            <form onSubmit={submit} className="mt-8 space-y-3.5" noValidate>
              {creating && <label className="block"><span className="sr-only">Your name</span><input value={form.name} onChange={set('name')} placeholder="Your name" autoComplete="name" required maxLength={80} className={field} /></label>}
              <label className="block"><span className="sr-only">Email</span><input type="email" value={form.email} onChange={set('email')} placeholder="Email" autoComplete="email" required className={field} /></label>
              <div className="relative">
                <label className="block"><span className="sr-only">Password</span><input type={show ? 'text' : 'password'} value={form.password} onChange={set('password')} placeholder={creating ? 'Password, at least 8 characters' : 'Password'} autoComplete={creating ? 'new-password' : 'current-password'} required minLength={8} className={`${field} pr-12`} /></label>
                <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide the password' : 'Show the password'} className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-muted hover:text-ink">{show ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}</button>
              </div>
              {creating && <label className="block"><span className="sr-only">Confirm password</span><input type={show ? 'text' : 'password'} value={form.again} onChange={set('again')} placeholder="Confirm password" autoComplete="new-password" required minLength={8} className={field} /></label>}
              {!creating && <div className="text-right"><button type="button" onClick={() => setForgot(f => !f)} className="text-sm text-muted hover:text-ink">Forgot your password?</button></div>}
              {forgot && <p className="rounded-xl border border-line bg-white/[0.03] px-4 py-3 text-sm text-muted">Continue with Google using the same email. Then set a new password under Account.</p>}
              {error && <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">{error}</p>}
              <button disabled={busy} className="btn-green flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-green font-medium text-ground disabled:opacity-60">
                {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{creating ? 'Register' : 'Sign in'}
              </button>
            </form>
            </>}

            <div className="my-6 flex items-center gap-4 text-xs text-muted"><span className="h-px flex-1 bg-line" />Or continue with<span className="h-px flex-1 bg-line" /></div>
            <GoogleButton next={next} />
            <p className="mt-6 flex gap-5 text-xs text-muted"><a href="/terms" className="hover:text-ink">Terms of use</a><a href="/privacy" className="hover:text-ink">Privacy policy</a></p>
          </div>
        </div>
      </main>
    </div>
  );
}
