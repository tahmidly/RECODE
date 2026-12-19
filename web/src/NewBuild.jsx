import { useState } from 'react';
import { MousePointerClick, ScanSearch, SlidersHorizontal, Smartphone, Sparkles, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { readAddress } from '@/lib/api';
import { fill, savedOptions, saveOptions } from '@/lib/options';
import { knownPerson } from '@/lib/account';
import { button, day, Dialog } from './ui.jsx';

const KINDS = [['page', 'Only this link'], ['site', 'Whole website']];
const OPTIONS = [
  ['motion', 'Animations', 'Parts that move or fade in', Sparkles],
  ['effects', 'Interactivity', 'Hover effects and header on scroll', MousePointerClick],
  ['sizes', 'Phone and tablet', 'Checks every screen size', Smartphone],
  ['check', 'Compare with the original', 'Fixes differences, gives a score', ScanSearch],
];

// Sites to try, shown under the address box for people with no designs yet. Edit this list to change them: [label, address].
const EXAMPLES = [
  ['kommercly.com', 'https://kommercly.com/'],
  ['procureindex.com', 'https://procureindex.com/'],
  ['linear.app', 'https://linear.app/'],
  ['towebp.io', 'https://towebp.io/'],
  ['learnwithsumit.com', 'https://learnwithsumit.com/'],
];

const choice = 'inline-flex h-12 cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-white/5 px-4 text-sm font-medium whitespace-nowrap [&>svg]:size-4';
const Switch = ({ on }) => <span aria-hidden="true" className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', on ? 'bg-green' : 'bg-white/15')}><span className={cn('absolute top-0.5 left-0.5 size-4 rounded-full transition-transform', on ? 'translate-x-4 bg-night' : 'bg-white/80')} /></span>;

// What to keep. Everything that is off makes the build shorter.
// Shown once after each sign-in while fast mode is on, so nobody wonders why parts are left out.
const TOLD = 'recode-fast-told';
function FastNotice({ open, onOff, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} label="Fast mode is on">
      <span className="grid size-11 place-items-center rounded-xl bg-green/15 text-green"><Zap className="size-5" aria-hidden="true" /></span>
      <h2 className="mt-5 text-xl font-medium tracking-tight">Fast mode is on</h2>
      <p className="mt-1.5 text-sm text-muted">Your builds skip these parts and finish about 5 times faster.</p>
      <ul className="mt-5 space-y-3 border-y border-line py-4">
        {OPTIONS.map(([id, name, hint, Icon]) => <li key={id} className="flex gap-3 text-sm"><Icon className="mt-0.5 size-4 shrink-0 text-green" aria-hidden="true" /><span><span className="block font-medium">{name}</span><span className="block text-muted">{hint}</span></span></li>)}
      </ul>
      <p className="mt-4 text-xs text-muted">Change it any time with the switch, or pick parts under Customize.</p>
      {/* Got it comes first, so the window starts on it; it still shows on the right. */}
      <div className="mt-6 flex flex-row-reverse justify-start gap-2">
        <button type="button" onClick={onClose} className="btn-green inline-flex h-10 items-center rounded-xl px-5 text-sm font-medium">Got it</button>
        <button type="button" onClick={onOff} className={button}>Turn it off</button>
      </div>
    </Dialog>
  );
}

function Options({ open, value, onChange, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} label="Customize" wide>
      <h2 className="text-lg font-medium">Customize</h2>
      <p className="mt-1.5 text-sm text-muted">Turned off parts make it faster</p>
      <div className="mt-5 divide-y divide-line border-y border-line">
        {OPTIONS.map(([id, name, hint, Icon]) => {
          const on = value[id];
          return (
            <label key={id} className="flex cursor-pointer items-center gap-4 py-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-green">
              <Icon className={cn('size-5 shrink-0 transition-colors', on ? 'text-green' : 'text-muted')} aria-hidden="true" />
              <span className="min-w-0 flex-1"><span className="block font-medium">{name}</span><span className="mt-0.5 block text-sm text-muted">{hint}</span></span>
              <input type="checkbox" role="switch" checked={on} onChange={() => onChange({ ...value, [id]: !on })} className="sr-only" />
              <Switch on={on} />
            </label>
          );
        })}
      </div>
      <button type="button" onClick={onClose} className="btn-green mt-6 h-11 w-full rounded-xl text-sm font-medium">Done</button>
    </Dialog>
  );
}

// The one form that starts every build: an address, what to build, go.
export default function NewBuild({ me, onSite, onPage, plans, invite, first }) {
  // "Build again" in the list of designs fills in the address.
  const [again] = useState(() => { try { const a = JSON.parse(sessionStorage.getItem('recode-again')); sessionStorage.removeItem('recode-again'); return a; } catch { return null; } });
  const [kind, setKind] = useState(again?.kind || 'page'), [error, setError] = useState(''), [options, setOptions] = useState(savedOptions);
  const [typed, setTyped] = useState(!!again?.url), [choosing, setChoosing] = useState(false), off = Object.values(options).filter(on => !on).length, fast = off === OPTIONS.length;
  const full = kind === 'page' && me.left === 0;
  const choose = next => { setOptions(next); saveOptions(next); };
  // Each sign-in writes a new time into the small name cookie, so the notice comes back once per sign-in.
  const [signedIn] = useState(() => String(knownPerson()?.at || '')), [notice, setNotice] = useState(() => fast && !!signedIn && localStorage.getItem(TOLD) !== signedIn);
  const closeNotice = () => { setNotice(false); try { localStorage.setItem(TOLD, signedIn); } catch { /* private window */ } };
  function submit(e) {
    e.preventDefault();
    const url = readAddress(new FormData(e.target).get('url'));
    if (!url) return setError('Enter a full address, for example example.com');
    if (kind === 'site') onSite(url); else onPage(url);
  }
  return (
    <form onSubmit={submit} noValidate aria-label="New build">
      <div className={cn('rounded-2xl border bg-panel transition-colors', error ? 'border-destructive' : 'border-white/15 focus-within:border-green')}>
        <label htmlFor="site-url" className="sr-only">Website address</label>
        <input id="site-url" name="url" type="text" inputMode="url" autoComplete="off" spellCheck="false" defaultValue={again?.url} placeholder="Paste a website address" onInput={e => { setError(''); setTyped(!!e.target.value); }} aria-invalid={!!error} aria-describedby={error ? 'site-url-error' : undefined}
          className="block h-20 w-full min-w-0 bg-transparent px-5 text-xl tracking-tight outline-none placeholder:text-white/40 sm:h-24 sm:px-7 sm:text-2xl" />
        <div className="flex flex-wrap items-center gap-3 p-3 max-sm:flex-col max-sm:items-stretch sm:px-4 sm:pb-4">
          <fieldset className="flex rounded-xl bg-white/5 p-1">
            <legend className="sr-only">What to build</legend>
            {KINDS.map(([k, name]) => (
              <label key={k} className={cn('flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium whitespace-nowrap transition-colors has-focus-visible:outline-2 has-focus-visible:outline-green max-sm:flex-1 max-sm:px-2', kind === k ? 'bg-white/12 text-ink' : 'text-muted hover:text-ink')}>
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />{name}
                {k === 'site' && !me.sites && <span className="text-xs font-normal text-green">Premium</span>}
              </label>
            ))}
          </fieldset>
          <div className="flex gap-2 max-sm:[&>*]:flex-1 max-sm:[&>*]:justify-center sm:mr-auto">
            <button type="button" onClick={() => setChoosing(true)} className={choice}><SlidersHorizontal aria-hidden="true" />Customize{off > 0 && !fast && <span className="text-green">{`${off} off`}</span>}</button>
            {/* Pointing at the switch, or reaching it with the keyboard, shows what fast mode leaves out. */}
            <div className="group relative">
              <label className={cn(choice, 'has-focus-visible:outline-2 has-focus-visible:outline-green')}><Zap className={fast ? 'text-green' : undefined} aria-hidden="true" />Fast mode<input type="checkbox" role="switch" aria-describedby="fast-tip" checked={fast} onChange={() => choose(fill(fast))} className="sr-only" /><Switch on={fast} /></label>
              <div id="fast-tip" role="tooltip" className="pointer-events-none invisible absolute max-sm:hidden top-full left-0 z-30 mt-2 w-72 rounded-xl border border-line bg-panel p-4 text-sm opacity-0 shadow-[0_20px_50px_-20px_#000] transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                <p className="font-medium">Fast mode skips</p>
                <ul className="mt-2.5 space-y-2">
                  {OPTIONS.map(([id, name, hint, Icon]) => <li key={id} className="flex gap-2.5"><Icon className="mt-0.5 size-4 shrink-0 text-green" aria-hidden="true" /><span><span className="block">{name}</span><span className="block text-xs text-muted">{hint}</span></span></li>)}
                </ul>
                <p className="mt-3 border-t border-line pt-3 text-xs text-muted">About 5 times faster. The page itself is still built.</p>
              </div>
            </div>
          </div>
          {full
            ? <button type="button" onClick={plans} className="btn-green h-12 rounded-xl px-7 font-medium">See plans</button>
            : <button className="btn-green h-12 rounded-xl px-7 font-medium sm:min-w-40">{kind === 'site' ? 'Find pages' : 'Build page'}</button>}
        </div>
      </div>
      <Options open={choosing} value={options} onChange={choose} onClose={() => setChoosing(false)} />
      <FastNotice open={notice} onClose={closeNotice} onOff={() => { choose(fill(true)); closeNotice(); }} />
      {/* A click only fills the box. The person still presses Build. */}
      {first && !typed && !full && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted">Try one:</span>
          {EXAMPLES.map(([name, address]) => <button key={name} type="button" onClick={() => { const box = document.getElementById('site-url'); box.value = address; setTyped(true); setError(''); box.focus(); }} className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-line bg-white/5 px-3 text-sm font-medium hover:border-white/30">{name}</button>)}
        </div>
      )}
      {error && <p id="site-url-error" role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {full && <p className="mt-3 text-sm text-muted">{me.renews ? `You have used your free designs for this month. You get ${me.designs} new ones on ${day(me.renews)}.` : `You have used every design in your ${me.planName} plan.`}{' '}<a href="/account/invite" onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); invite(); }} className="whitespace-nowrap text-green hover:underline">{`Or invite a friend and get ${me.invite?.reward ?? 3} builds free`}</a></p>}
    </form>
  );
}
