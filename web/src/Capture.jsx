import { useEffect, useRef, useState } from 'react';
import { Check, LoaderCircle, TriangleAlert } from 'lucide-react';
import { api, host } from '@/lib/api';
import { getMe } from '@/lib/account';
import { box, button, LangSwitch, Waiting } from './ui.jsx';

// The page that the RECODE Copy bookmark opens. The bookmark sends the copy of the page here (postMessage), the person checks it, and presses Build.
// Nothing is built until they press the button, so another site cannot start builds in their name.
const size = n => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const STUCK = 'We did not get a page. Open the page you want to copy in your browser, then click RECODE Copy.';

export default function Capture() {
  const [me, setMe] = useState(null), [snap, setSnap] = useState(null), [late, setLate] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const snapRef = useRef(null);
  useEffect(() => { getMe().then(setMe, () => setMe(false)); }, []);
  useEffect(() => {
    if (!opener) return;
    // Only the page that opened this one may send it a copy.
    const onMessage = e => { if (e.source === opener && e.data?.type === 'recode-snapshot' && typeof e.data.html === 'string') { snapRef.current = e.data; setSnap(e.data); clearInterval(ask); } };
    addEventListener('message', onMessage);
    // Says "ready" until the copy arrives: the page may still be reading itself when this one has opened.
    const ask = setInterval(() => opener.postMessage({ type: 'recode-ready' }, '*'), 400);
    opener.postMessage({ type: 'recode-ready' }, '*');
    const give = setTimeout(() => setLate(true), 45000);
    return () => { removeEventListener('message', onMessage); clearInterval(ask); clearTimeout(give); };
  }, []);

  async function build() {
    setBusy(true); setError('');
    try {
      const { html, url, title, width } = snapRef.current;
      const { job } = await (await api('/api/capture', { method: 'POST', body: JSON.stringify({ type: 'recode-snapshot', v: 1, html, url, title, width }) })).json();
      if (job) { try { opener?.postMessage({ type: 'recode-started' }, '*'); } catch { /* the page was closed */ } location.replace('/account'); }
    } catch (e) { setError(e.message); setBusy(false); }
  }

  const tooBig = snap?.tooBig, body = (() => {
    if (me === null) return <Waiting text="" />;
    if (!me?.user) return (
      <>
        <h1 className="text-xl font-medium">Sign in to RECODE first</h1>
        <p className="mt-2 text-sm text-muted">Sign in, then go back to your page and click RECODE Copy again.</p>
        <a href="/sign-in?next=/account" target="_blank" rel="noreferrer" className="btn-green mt-6 inline-flex h-11 items-center rounded-xl px-6 font-medium">Sign in</a>
      </>
    );
    if (!opener) return <p className="text-sm text-muted">Open the page you want to copy in your browser, then click RECODE Copy in your bookmarks bar.</p>;
    if (tooBig) return (
      <>
        <h1 className="flex items-center gap-2 text-xl font-medium"><TriangleAlert className="size-5 text-destructive" aria-hidden="true" />This page is too big</h1>
        <p className="mt-2 text-sm text-muted">This page is too big to copy this way. Try a smaller page.</p>
      </>
    );
    if (!snap) return late ? <p role="alert" className="text-sm text-muted">{STUCK}</p> : <Waiting text="Reading your page..." />;
    return (
      <>
        <h1 className="flex items-center gap-2 text-xl font-medium"><Check className="size-5 text-green" aria-hidden="true" />Your page is ready to copy</h1>
        <p translate="no" className="mt-3 truncate font-medium">{snap.title || host(snap.url)}</p>
        <p translate="no" className="truncate text-sm text-muted">{`${host(snap.url)} · ${size(snap.html.length)}`}</p>
        <p className="mt-3 text-sm text-muted">This counts as one design. It cannot be shared as a public link.</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
        <div className="mt-6 flex flex-wrap gap-2">
          <button disabled={busy} onClick={build} className="btn-green inline-flex h-11 items-center gap-2 rounded-xl px-6 font-medium disabled:opacity-60">{busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}Build this page</button>
          <button disabled={busy} onClick={() => close()} className={button}>Cancel</button>
        </div>
      </>
    );
  })();
  return (
    <div className="glow flex min-h-screen flex-col">
      <header className="flex h-16 items-center justify-between px-5"><a href="/" translate="no" className="flex items-center gap-2.5 text-lg font-bold"><img src="/brand/recode-mark.svg" alt="" className="size-8" />RECODE</a><LangSwitch /></header>
      <main className="grid flex-1 place-items-center px-4 pb-16"><div className={`${box} w-full max-w-md p-6 sm:p-8`}>{body}</div></main>
    </div>
  );
}
