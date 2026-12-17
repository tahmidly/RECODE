import { useState } from 'react';
import { cn } from '@/lib/utils';
import { readAddress } from './UrlForm.jsx';

const KINDS = [['site', 'Whole website'], ['page', 'Only this link']];

// The one form that starts every build: an address, what to build, go.
export default function NewBuild({ me, onSite, onPage, plans }) {
  const [kind, setKind] = useState(me.sites ? 'site' : 'page'), [error, setError] = useState('');
  const full = kind === 'page' && me.left === 0;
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
        <input id="site-url" name="url" type="text" inputMode="url" autoComplete="off" spellCheck="false" placeholder="Paste a website address" onInput={() => setError('')} aria-invalid={!!error} aria-describedby={error ? 'site-url-error' : undefined}
          className="block h-20 w-full min-w-0 bg-transparent px-5 text-xl tracking-tight outline-none placeholder:text-white/40 sm:h-24 sm:px-7 sm:text-2xl" />
        <div className="flex items-center justify-between gap-3 p-3 max-sm:flex-col max-sm:items-stretch sm:px-4 sm:pb-4">
          <fieldset className="flex rounded-xl bg-white/5 p-1">
            <legend className="sr-only">What to build</legend>
            {KINDS.map(([k, name]) => (
              <label key={k} className={cn('flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium whitespace-nowrap transition-colors has-focus-visible:outline-2 has-focus-visible:outline-green max-sm:flex-1 max-sm:px-2', kind === k ? 'bg-white/12 text-ink' : 'text-muted hover:text-ink')}>
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />{name}
                {k === 'site' && !me.sites && <span className="text-xs font-normal text-green">Premium</span>}
              </label>
            ))}
          </fieldset>
          {full
            ? <button type="button" onClick={plans} className="btn-green h-12 rounded-xl px-7 font-medium">See plans</button>
            : <button className="btn-green h-12 rounded-xl px-7 font-medium sm:min-w-40">{kind === 'site' ? 'Find pages' : 'Build page'}</button>}
        </div>
      </div>
      {error && <p id="site-url-error" role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {full && <p className="mt-3 text-sm text-muted">You have used every design in your {me.planName} plan.</p>}
    </form>
  );
}
