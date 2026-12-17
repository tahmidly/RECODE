import { useEffect, useRef, useState } from 'react';
import { Check, LoaderCircle } from 'lucide-react';
import { finishSignIn, getMe, safeNext } from '@/lib/account';
import Brand from './Brand.jsx';
import { GoogleButton } from './ui.jsx';

function Frame({ children }) {
  return (
    <div className="glow flex min-h-screen flex-col">
      <header className="flex h-20 items-center px-5"><Brand /></header>
      <main className="grid flex-1 place-items-center px-5 pb-28"><div className="w-full max-w-[380px]">{children}</div></main>
    </div>
  );
}

export function SignIn() {
  const next = safeNext(new URLSearchParams(location.search).get('next'));
  useEffect(() => { getMe().then(me => { if (me.user) location.replace(next); }).catch(() => {}); }, [next]);
  return (
    <Frame>
      <h1 className="text-3xl font-medium tracking-tight">Sign in to RECODE</h1>
      <ul className="my-7 divide-y divide-line border-y border-line">
        {['3 designs', 'HTML and CSS you can edit', '1 ZIP download'].map(t => <li key={t} className="flex items-center gap-3 py-3.5"><Check className="size-4 text-green" aria-hidden="true" />{t}</li>)}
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
        ? <><h1 className="text-2xl font-semibold tracking-tight">Sign-in did not work</h1><p role="alert" className="mt-2 mb-6 text-sm text-muted">{error}</p><GoogleButton next="/account" /></>
        : <p role="status" className="flex items-center gap-3"><LoaderCircle className="size-5 animate-spin text-green" aria-hidden="true" />Signing you in</p>}
    </Frame>
  );
}
