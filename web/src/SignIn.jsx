import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { safeNext, withPassword } from '@/lib/account';
import { GoogleButton, LangSwitch } from './ui.jsx';

// What went wrong, as Google or this server sent it back
const PROBLEMS = {
  cancelled: 'Sign-in was cancelled. Try again when you are ready.',
  expired: 'The sign-in took too long. Try again.',
  google: 'Google did not confirm the sign-in. Try again.',
  email: 'This Google account has no confirmed email address.',
  off: 'Google sign-in is not connected yet.',
};

// A page turning into its code: the left side of the card
function Picture() {
  const lines = [
    ['<section', ' class="hero">'], ['  <h1>', 'Fresh bread, every morning', '</h1>'], ['  <a', ' class="button"', ' href="#order">'],
    ['.hero', ' {'], ['  display:', ' grid;'], ['  gap:', ' 24px;'], ['}'],
  ];
  return (
    <div className="relative hidden overflow-hidden rounded-2xl border border-white/5 bg-[radial-gradient(120%_80%_at_20%_0%,#0f5a35_0%,#06241a_45%,#030d09_100%)] p-7 md:flex md:flex-col">
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(#ffffff08_1px,transparent_1px),linear-gradient(90deg,#ffffff08_1px,transparent_1px)] bg-[size:32px_32px] [mask-image:radial-gradient(circle_at_30%_30%,black,transparent_75%)]" />
      <div className="relative flex items-center justify-between">
        <a href="/" translate="no" className="flex items-center gap-2.5 text-lg font-bold"><img src="/brand/recode-mark.svg" alt="" className="size-8" />RECODE</a>
        <a href="/" className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-sm text-ink/90 hover:bg-white/10"><ArrowLeft className="size-3.5" aria-hidden="true" />Back to website</a>
      </div>
      <div aria-hidden="true" translate="no" className="relative mt-auto mb-10 rounded-xl border border-white/10 bg-black/40 p-5 font-mono text-[13px] leading-7 shadow-[0_30px_80px_-30px_#000] backdrop-blur">
        <div className="mb-3 flex gap-1.5"><span className="size-2.5 rounded-full bg-white/15" /><span className="size-2.5 rounded-full bg-white/15" /><span className="size-2.5 rounded-full bg-green/70" /></div>
        {lines.map((l, i) => <div key={i} className="whitespace-pre"><span className="text-green">{l[0]}</span><span className="text-[#9fd8bd]">{l[1]}</span>{l[2] && <span className="text-ink/80">{l[2]}</span>}</div>)}
      </div>
      <p className="relative max-w-[15ch] text-3xl leading-tight font-medium tracking-tight">Any website, as code you can read.</p>
    </div>
  );
}

const field = 'h-12 w-full rounded-xl border border-line bg-white/[0.03] px-4 text-ink placeholder:text-muted/70 focus:border-green/70 focus:outline-none';

export function SignIn() {
  const query = new URLSearchParams(location.search), next = safeNext(query.get('next'));
  const [mode, setMode] = useState(query.get('mode') === 'sign-in' ? 'sign-in' : 'sign-up'), creating = mode === 'sign-up';
  const [form, setForm] = useState({ name: '', email: '', password: '' }), [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(PROBLEMS[query.get('error')] || ''), [forgot, setForgot] = useState(false);
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));

  function switchTo(to) {
    setMode(to); setError(''); setForgot(false);
    const u = new URL(location.href); u.searchParams.set('mode', to); u.searchParams.delete('error'); history.replaceState(null, '', u);
  }
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await withPassword(mode, creating ? form : { email: form.email, password: form.password }); location.href = next; }
    catch (err) { setError(err.message); setBusy(false); }
  }

  return (
    <div className="glow flex min-h-screen flex-col">
      <header className="flex h-16 items-center justify-end px-5"><LangSwitch /></header>
      <main className="grid flex-1 place-items-center px-4 pb-16">
        <div className="grid w-full max-w-[1040px] gap-3 rounded-[28px] border border-line bg-panel/80 p-3 shadow-[0_40px_120px_-40px_#000] md:min-h-[640px] md:grid-cols-2">
          <Picture />
          <div className="flex flex-col justify-center px-4 py-8 sm:px-10 md:py-10">
            <a href="/" translate="no" className="mb-8 flex items-center gap-2.5 text-lg font-bold md:hidden"><img src="/brand/recode-mark.svg" alt="" className="size-8" />RECODE</a>
            <h1 className="text-[2rem] leading-tight font-medium tracking-tight">{creating ? 'Create an account' : 'Welcome back'}</h1>
            <p className="mt-2 text-sm text-muted">
              {creating ? 'Already have an account?' : 'New to RECODE?'}{' '}
              <button type="button" onClick={() => switchTo(creating ? 'sign-in' : 'sign-up')} className="font-medium text-green underline-offset-4 hover:underline">{creating ? 'Sign in' : 'Create an account'}</button>
            </p>

            <form onSubmit={submit} className="mt-8 space-y-3.5" noValidate>
              {creating && <label className="block"><span className="sr-only">Your name</span><input value={form.name} onChange={set('name')} placeholder="Your name" autoComplete="name" required maxLength={80} className={field} /></label>}
              <label className="block"><span className="sr-only">Email</span><input type="email" value={form.email} onChange={set('email')} placeholder="Email" autoComplete="email" required className={field} /></label>
              <div className="relative">
                <label className="block"><span className="sr-only">Password</span><input type={show ? 'text' : 'password'} value={form.password} onChange={set('password')} placeholder={creating ? 'Password, at least 8 characters' : 'Password'} autoComplete={creating ? 'new-password' : 'current-password'} required minLength={8} className={`${field} pr-12`} /></label>
                <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide the password' : 'Show the password'} className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-muted hover:text-ink">{show ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}</button>
              </div>
              {!creating && <div className="text-right"><button type="button" onClick={() => setForgot(f => !f)} className="text-sm text-muted hover:text-ink">Forgot your password?</button></div>}
              {forgot && <p className="rounded-xl border border-line bg-white/[0.03] px-4 py-3 text-sm text-muted">Continue with Google using the same email. Then set a new password under Account.</p>}
              {error && <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">{error}</p>}
              <button disabled={busy} className="btn-green flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-green font-medium text-ground disabled:opacity-60">
                {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}{creating ? 'Create account' : 'Sign in'}
              </button>
            </form>

            <div className="my-6 flex items-center gap-4 text-xs text-muted"><span className="h-px flex-1 bg-line" />Or continue with<span className="h-px flex-1 bg-line" /></div>
            <GoogleButton next={next} />
            {creating && <p className="mt-6 text-xs text-muted">Your first design is free. No card needed.</p>}
          </div>
        </div>
      </main>
    </div>
  );
}
