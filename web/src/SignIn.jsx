import { Check } from 'lucide-react';
import { safeNext } from '@/lib/account';
import Brand from './Brand.jsx';
import { GoogleButton, LangSwitch } from './ui.jsx';

// What went wrong, as Google or this server sent it back
const PROBLEMS = {
  cancelled: 'Sign-in was cancelled. Try again when you are ready.',
  expired: 'The sign-in took too long. Try again.',
  google: 'Google did not confirm the sign-in. Try again.',
  email: 'This Google account has no confirmed email address.',
  off: 'Google sign-in is not connected yet.',
};

export function SignIn() {
  const query = new URLSearchParams(location.search), next = safeNext(query.get('next')), problem = PROBLEMS[query.get('error')];
  return (
    <div className="glow flex min-h-screen flex-col">
      <header className="flex h-20 items-center justify-between px-5"><Brand /><LangSwitch /></header>
      <main className="grid flex-1 place-items-center px-5 pb-28">
        <div className="w-full max-w-[400px] rounded-3xl border border-line bg-panel/70 p-7 sm:p-9">
          <img src="/brand/recode-mark.svg" alt="" className="size-11" />
          <h1 className="mt-6 text-3xl font-medium tracking-tight">Sign in to RECODE</h1>
          <p className="mt-2 text-muted">Use your Google account. There is no password to remember.</p>
          {problem && <p role="alert" className="mt-5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">{problem}</p>}
          <GoogleButton next={next} className="mt-7" />
          <ul className="mt-7 space-y-3 border-t border-line pt-6 text-sm text-muted">
            {['1 free design', 'HTML and CSS you can edit', 'Your designs stay in your account'].map(t => <li key={t} className="flex items-center gap-3"><Check className="size-4 shrink-0 text-green" aria-hidden="true" />{t}</li>)}
          </ul>
        </div>
      </main>
    </div>
  );
}
