import { useEffect, useState } from 'react';
import { Check, CircleAlert, LoaderCircle, Minus, SkipForward } from 'lucide-react';
import { host, skipSteps } from '@/lib/api';
import { cn } from '@/lib/utils';
import { asIs, button, Ring, shortPath } from './ui.jsx';

// What the server reports, grouped into the steps a visitor cares about. The ones with a name at the end can be skipped.
const STEPS = [
  ['Open the page', /^(Starting|Opening|Scrolling to load)/],
  ['Read the desktop design', /^(Reading layout|Taking)/],
  ['Watch it scroll', /^(Recording|Scrolling the|Scroll behaviour)/, 'effects'],
  ['Read the other screen sizes', /^Reading (the page|done)/, 'sizes'],
  ['Write clean code', /^(Cleaning|Saving|Writing|Removing|Removed)/],
  ['Compare with the original', /^(Comparing|Match|Repair|No further)/, 'check'],
];
const SCREENS = { 1920: 'Wide', 1440: 'Desktop', 768: 'Tablet', 390: 'Phone' };
const STATUS = { waiting: 'Waiting', building: 'Building', stopped: 'Stopped', failed: 'Failed' };

const stepOf = log => log.reduce((step, line) => Math.max(step, STEPS.findIndex(([, test]) => test.test(line))), 0);
// How far a build is, counting only the steps that are not left out
export function progress(log, off = []) {
  const step = stepOf(log), on = STEPS.map((s, i) => i).filter(i => !off.includes(STEPS[i][2])), place = Math.max(1, on.filter(i => i <= step).length);
  return { step, place, count: on.length, name: STEPS[step][0], part: (place - 1) / on.length };
}
export const partDone = (log, off) => progress(log, off).part;
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export const widthsOf = page => [1920, 1440, 768, 390].filter(w => page.match?.[w] !== undefined).map(w => [w, page.match[w]]);

// Match for each screen size: [['Desktop', 99.8], ...]
export function Scores({ list, className }) {
  return <dl className={cn('grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4', className)}>{list.map(([w, score]) => <div key={w}><dt className="text-xs text-muted">{SCREENS[w] || `${w}px`}</dt><dd className="mt-0.5 text-sm font-medium text-green tabular-nums">{`${score}%`}</dd></div>)}</dl>;
}

// The page as Chrome sees it right now. A new picture replaces the old one only when it has loaded.
function Screen({ url, picture }) {
  const [shown, setShown] = useState(null), src = picture?.src;
  useEffect(() => {
    if (!src) return;
    let on = true; const img = new Image(); img.src = src;
    img.decode().then(() => on && setShown(picture), () => {});
    return () => { on = false; };
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <figure className="min-w-0">
      <div className="overflow-hidden rounded-xl border border-line bg-black/40">
        <div className="flex h-9 items-center gap-3 border-b border-line px-3.5">
          <span className="flex gap-1.5" aria-hidden="true">{[0, 1, 2].map(i => <span key={i} className="size-2 rounded-full bg-white/15" />)}</span>
          <span translate="no" className="min-w-0 flex-1 truncate text-xs text-muted">{url.replace(/^https?:\/\//, '')}</span>
        </div>
        <div className="live-screen relative aspect-[16/10] overflow-hidden">
          {shown
            ? <img key={shown.src} src={shown.src} alt={`${shown.label}, ${host(url)}`} className="live-picture mx-auto block" style={{ width: shown.width >= 1440 ? '100%' : shown.width >= 768 ? '62%' : '32%' }} />
            : <div className="grid size-full place-items-center"><Ring className="size-14" /></div>}
          {shown && <span className="live-scan" aria-hidden="true" />}
        </div>
      </div>
      <figcaption className="mt-2.5 text-xs text-muted">{shown ? shown.label : 'The page appears here when it has opened'}</figcaption>
    </figure>
  );
}

// Other builds go first. The place and the time are from the server.
function InLine({ ahead, wait }) {
  const minutes = Math.max(1, Math.round(wait / 60));
  return (
    <div role="status" className="px-5 py-14 text-center sm:px-6 sm:py-20">
      <p className="text-2xl font-medium tracking-tight">{ahead === 1 ? 'You are next' : `${ahead} builds ahead of you`}</p>
      <p className="mt-2 text-muted">{`Starts in about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}. You can close this tab.`}</p>
    </div>
  );
}

// One page being built. Give it a key per page, so the clock starts again.
export const LiveBuild = ({ queue, ...build }) => (queue?.ahead ? <InLine {...queue} /> : <Running {...build} />);
function Running({ url, log, picture, seconds = 0, off = [], address, onSkip }) {
  const [start] = useState(() => Date.now() - seconds * 1000), [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const { step, place, count } = progress(log, off), can = STEPS.filter(([, , id], i) => id && i >= step && !off.includes(id)).map(s => s[2]), [asked, setAsked] = useState(false);
  const skip = steps => { setAsked(true); skipSteps(address, steps).then(r => onSkip?.(r.off), () => {}).finally(() => setAsked(false)); };
  const match = log.findLast(l => l.startsWith('Match:'));
  const scores = match ? [...match.matchAll(/(\d+)px ([\d.]+)%/g)].map(m => [m[1], m[2]]).sort((a, b) => b[0] - a[0]) : [];
  return (
    <>
    <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-8">
      <Screen url={url} picture={picture} />
      <div className="min-w-0">
        <div className="mb-5 flex items-baseline justify-between gap-3 text-sm"><span className="font-medium">{`Step ${place} of ${count}`}</span><span className="text-muted tabular-nums">{clock(Math.max(0, Math.floor((now - start) / 1000)))}</span></div>
        <ol>
          {STEPS.map(([name, , id], i) => { const out = off.includes(id) && i !== step; return (
            <li key={name} className="relative flex gap-3 pb-4 last:pb-0" aria-current={i === step ? 'step' : undefined}>
              {i < STEPS.length - 1 && <span className={cn('absolute top-6 bottom-0 left-3 w-px -translate-x-1/2', i < step ? 'bg-green/60' : 'bg-line')} aria-hidden="true" />}
              <span className={cn('relative grid size-6 shrink-0 place-items-center rounded-full border', out ? 'border-line text-muted' : i < step ? 'border-green bg-green text-night' : i === step ? 'border-green text-green' : 'border-line')}>
                {out ? <Minus className="size-3.5" aria-hidden="true" /> : i < step ? <Check className="size-3.5" aria-hidden="true" /> : i === step ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : null}
              </span>
              <span className={cn('min-w-0 flex-1 pt-0.5 text-sm', (i > step || out) && 'text-muted', i === step && 'font-medium')}>{name}{i === step && <span role="status" className="mt-1 block font-normal break-words text-muted">{log.at(-1) || 'Waiting for its turn'}</span>}</span>
              {out && <span className="pt-0.5 text-sm text-muted">Skipped</span>}
              {address && can.includes(id) && <button disabled={asked} onClick={() => skip([id])} className="h-6 shrink-0 text-sm text-muted hover:text-green disabled:opacity-50">Skip</button>}
            </li>
          ); })}
        </ol>
        {scores.length > 0 && <Scores list={scores} className="mt-5 border-t border-line pt-5 lg:grid-cols-2 xl:grid-cols-4" />}
      </div>
    </div>
    {/* There is a design to skip to only once the page has been read. */}
    {address && step >= 2 && (
      <div className="flex min-h-18 items-center justify-end border-t border-line px-5 py-3.5 sm:px-6">
        {can.length > 0
          ? <button disabled={asked} onClick={() => skip()} className={cn(button, 'h-11 max-sm:w-full max-sm:justify-center')}><SkipForward aria-hidden="true" />Skip to the design</button>
          : <p role="status" className="flex items-center gap-2.5 text-sm text-muted"><LoaderCircle className="size-4 animate-spin text-green" aria-hidden="true" />Almost ready</p>}
      </div>
    )}
    </>
  );
}

function PageIcon({ status }) {
  if (status === 'done') return <Check className="size-4 text-green" aria-hidden="true" />;
  if (status === 'building') return <LoaderCircle className="size-4 animate-spin text-green" aria-hidden="true" />;
  if (status === 'failed') return <CircleAlert className="size-4 text-destructive" aria-hidden="true" />;
  return <span className="size-1.5 rounded-full bg-white/30" />;
}

// The pages of one website and how far each of them is. With onPick, a finished page can be chosen to see its details.
export function PageList({ site, picked, onPick, className }) {
  return (
    <ul className={cn('max-h-80 divide-y divide-line overflow-y-auto text-sm', className)}>
      {site.pages.map(p => {
        const name = <span translate={asIs(p.url)} className="block truncate">{shortPath(p.url)}</span>;
        return (
          <li key={p.url} className={cn('flex items-center gap-3 px-5 py-2.5 sm:px-6', picked && picked === p.name && 'bg-green/8')}>
            <span className="grid size-5 shrink-0 place-items-center"><PageIcon status={p.status} /></span>
            <span className="min-w-0 flex-1">{onPick && p.name ? <button onClick={() => onPick(p.name)} aria-pressed={picked === p.name} className="block w-full text-left hover:text-green">{name}</button> : name}{p.error && <span className="block truncate text-xs text-destructive" title={p.error}>{p.error}</span>}</span>
            {p.name ? <a href={`/studio#${p.name}`} className="text-green hover:underline">Open</a> : <span className="shrink-0 text-muted">{STATUS[p.status]}</span>}
          </li>
        );
      })}
    </ul>
  );
}
