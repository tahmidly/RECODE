import { useEffect, useRef, useState } from 'react';
import { Bookmark, Monitor } from 'lucide-react';
import { box, button, Dialog } from './ui.jsx';

// "Copy it from your own browser": for a page RECODE's server cannot open (it blocks us, needs a sign-in, or a pop-up covers it).
// The bookmark is RECODE's own small script (public/brand/recode-copy.js) made into a javascript: link. React does not allow such a link
// in href, so it is put on the link after it is drawn.
const STEPS = ['Drag RECODE Copy to your bookmarks bar.', 'Open the page you want. Close pop-ups or sign in.', 'Click RECODE Copy in your bookmarks bar.'];
const t = text => window.recodeLang?.t(text) ?? text;
const lit = text => text.replace(/[\\']/g, '\\$&');
let source = null;
const code = () => (source ||= fetch('/brand/recode-copy.js').then(r => (r.ok ? r.text() : Promise.reject())));
const bookmark = text => 'javascript:' + encodeURIComponent(text
  .replace('__ORIGIN__', location.origin)
  .replace('__BUDGET__', '12000000')
  .replace('__COLLECTING__', lit(t('Collecting pictures')))
  .replace('__READING__', lit(t('RECODE is reading this page...')))
  .replace('__BLOCKED__', lit(t('Your browser blocked the RECODE window. Allow pop-ups for this site, then click RECODE Copy again.')))
  .replace('__SENT__', lit(t('Sent to RECODE. Go to the RECODE tab.'))));

export default function BrowserCopy({ plain }) {
  const link = useRef(null), [loose, setLoose] = useState(false), [broken, setBroken] = useState(false);
  const keys = /Mac|iPhone|iPad/.test(navigator.platform || '');
  useEffect(() => {
    let text, stop = false;
    const put = () => { if (text && link.current) link.current.setAttribute('href', bookmark(text)); };
    code().then(c => { if (!stop) { text = c; put(); } }, () => setBroken(true));
    addEventListener('recode-lang', put); // the words inside the bookmark follow the language
    return () => { stop = true; removeEventListener('recode-lang', put); };
  }, []);
  return (
    <section aria-labelledby="own-browser" className={plain ? undefined : `${box} mb-5 p-5 sm:p-6`}>
      <h2 id="own-browser" className="font-medium">Copy it from your own browser</h2>
      <p className="mt-1 text-sm text-muted">Open the page yourself, close any pop-ups or sign in, then copy it from there.</p>
      {/* A phone has no bookmarks bar */}
      <p className="mt-4 flex items-center gap-2.5 text-sm sm:hidden"><Monitor className="size-4 shrink-0 text-green" aria-hidden="true" />Open RECODE on a computer to use this.</p>
      <div className="max-sm:hidden">
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          {/* eslint-disable-next-line jsx-a11y/anchor-is-valid */}
          <a ref={link} draggable="true" onClick={e => { e.preventDefault(); setLoose(true); }} className={`${button} cursor-grab`}><Bookmark aria-hidden="true" />RECODE Copy</a>
          <p className="min-w-0 flex-1 text-sm text-muted">{keys ? 'Drag this to your bookmarks bar (Cmd+Shift+B shows it)' : 'Drag this to your bookmarks bar (Ctrl+Shift+B shows it)'}</p>
        </div>
        {loose && <p role="status" className="mt-2 text-sm text-green">Do not click it. Drag it up to your bookmarks bar.</p>}
        {broken && <p role="alert" className="mt-2 text-sm text-destructive">The bookmark could not be loaded. Reload this page.</p>}
        <ol className="mt-5 space-y-3 text-sm">
          {STEPS.map((step, i) => (
            <li key={step} className="flex items-center gap-3"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-medium" aria-hidden="true">{i + 1}</span>{step}</li>
          ))}
        </ol>
      </div>
      <p className="mt-5 border-t border-line pt-4 text-xs text-muted">RECODE gets only what you see on the page. Your passwords and sign-ins stay in your browser.</p>
    </section>
  );
}

// The same guide, opened from a finished design: "Not right? Copy it from your own browser"
export function BrowserCopyDialog({ open, onClose }) {
  return <Dialog open={open} onClose={onClose} label="Copy it from your own browser" wide>{open && <BrowserCopy plain />}</Dialog>;
}
export const NOT_RIGHT = 'Not right? Copy it from your own browser';
