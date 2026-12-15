import { useEffect, useRef, useState } from 'react';
import { Check, LoaderCircle } from 'lucide-react';
import { finishSignIn, getMe, safeNext } from '@/lib/account';
import Brand from './Brand.jsx';
import { GoogleButton } from './ui.jsx';

function Frame({ children }) {
  return (
    <div className="glow flex min-h-screen flex-col">
      <header className="flex h-20 items-center px-5"><Brand /></header>
      <main className="grid flex-1 place-items-center px-5 pb-28"><div className="w-full max-w-[400px] rounded-3xl border border-line bg-panel p-8 text-center">{children}</div></main>
    </div>
  );
}

export function SignIn() {
  const next = safeNext(new URLSearchParams(location.search).get('next'));
  useEffect(() => { getMe().then(me => { if (me.user) location.replace(next); }).catch(() => {}); }, [next]);
  return (
    <Frame>
      <img src="/brand/recode-icon.svg" alt="" className="mx-auto size-16" />
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">Sign in to RECODE</h1>
      <p className="mt-2 text-sm text-muted">A free account opens the CSS and gives you:</p>
      <ul className="mx-auto my-6 w-fit space-y-2.5 text-left text-sm">
        {['3 designs', 'HTML and CSS you can edit', '1 ZIP download'].map(t => <li key={t} className="flex items-center gap-2.5"><Check className="size-4 text-green" aria-hidden="true" />{t}</li>)}
      </ul>
      <GoogleButton next={next} />
    </Frame>
  );
}

// Google sends people back here. Clerk finishes the sign-in and moves on.
export function SignInCallback() {
  const [error, setError] = useState(''), started = useRef(false);
  useEffect(() => { if (started.current) return; started.current = true; finishSignIn().catch(e => setError(e.errors?.[0]?.longMessage || e.message)); }, []);
  return (
    <Frame>
      {error
        ? <><h1 className="text-2xl font-semibold tracking-tight">Sign-in did not work</h1><p role="alert" className="mt-2 mb-6 text-sm text-muted">{error}</p><GoogleButton next="/studio" /></>
        : <p role="status" className="flex items-center justify-center gap-3"><LoaderCircle className="size-5 animate-spin text-green" aria-hidden="true" />Signing you in</p>}
    </Frame>
  );
}
