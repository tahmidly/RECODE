import { useEffect, useState } from 'react';
import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { host } from '@/lib/api';
import { cn } from '@/lib/utils';
import { shortPath } from './ui.jsx';

// What the server reports, grouped into the steps a visitor cares about.
const STEPS = [
  ['Open the page', /^(Starting|Opening|Scrolling to load)/],
  ['Read the desktop design', /^(Reading layout|Taking)/],
  ['Watch it scroll', /^(Recording|Scrolling the|Scroll behaviour)/],
  ['Read the other screen sizes', /^Reading (the page|done)/],
  ['Write clean code', /^(Cleaning|Saving images|Writing|Removing|Removed)/],
  ['Compare with the original', /^(Comparing|Match|Repair|No further|Saving files)/],
];
const SCREENS = { 1920: 'Wide', 1440: 'Desktop', 768: 'Tablet', 390: 'Phone' };
const STATUS = { waiting: 'Waiting', building: 'Building', stopped: 'Stopped', failed: 'Failed' };

const stepOf = log => log.reduce((step, line) => Math.max(step, STEPS.findIndex(([, test]) => test.test(line))), 0);
export const partDone = log => stepOf(log) / STEPS.length;
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export const widthsOf = page => [1920, 1440, 768, 390].filter(w => page.match?.[w] !== undefined).map(w => [w, page.match[w]]);

// Match for each screen size: [['Desktop', 99.8], ...]
export function Scores({ list, className }) {
  return <dl className={cn('grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4', className)}>{list.map(([w, score]) => <div key={w}><dt className="text-xs text-muted">{SCREENS[w] || `${w}px`}</dt><dd className="mt-0.5 text-sm font-medium text-green tabular-nums">{score}%</dd></div>)}</dl>;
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
          <span className="min-w-0 flex-1 truncate text-xs text-muted">{url.replace(/^https?:\/\//, '')}</span>
        </div>
        <div className="live-screen relative aspect-[16/10] overflow-hidden">
          {shown
            ? <img key={shown.src} src={shown.src} alt={`${shown.label}, ${host(url)}`} className="live-picture mx-auto block" style={{ width: shown.width >= 1440 ? '100%' : shown.width >= 768 ? '62%' : '32%' }} />
            : <div className="grid size-full place-items-center"><LoaderCircle className="size-6 animate-spin text-muted" aria-hidden="true" /></div>}
          {shown && <span className="live-scan" aria-hidden="true" />}
        </div>
      </div>
      <figcaption className="mt-2.5 text-xs text-muted">{shown ? shown.label : 'The page appears here when it has opened'}</figcaption>
    </figure>
  );
}

// One page being built. Give it a key per page, so the clock starts again.
export function LiveBuild({ url, log, picture, seconds = 0 }) {
  const [start] = useState(() => Date.now() - seconds * 1000), [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const step = stepOf(log), match = log.findLast(l => l.startsWith('Match:'));
  const scores = match ? [...match.matchAll(/(\d+)px ([\d.]+)%/g)].map(m => [m[1], m[2]]).sort((a, b) => b[0] - a[0]) : [];
  return (
    <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-8">
      <Screen url={url} picture={picture} />
      <div className="min-w-0">
        <div className="mb-5 flex items-baseline justify-between gap-3 text-sm"><span className="font-medium">Step {step + 1} of {STEPS.length}</span><span className="text-muted tabular-nums">{clock(Math.max(0, Math.floor((now - start) / 1000)))}</span></div>
        <ol>
          {STEPS.map(([name], i) => (
            <li key={name} className="relative flex gap-3 pb-4 last:pb-0" aria-current={i === step ? 'step' : undefined}>
              {i < STEPS.length - 1 && <span className={cn('absolute top-6 bottom-0 left-3 w-px -translate-x-1/2', i < step ? 'bg-green/60' : 'bg-line')} aria-hidden="true" />}
              <span className={cn('relative grid size-6 shrink-0 place-items-center rounded-full border', i < step ? 'border-green bg-green text-night' : i === step ? 'border-green text-green' : 'border-line')}>
                {i < step ? <Check className="size-3.5" aria-hidden="true" /> : i === step ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : null}
              </span>
              <span className={cn('min-w-0 pt-0.5 text-sm', i > step && 'text-muted', i === step && 'font-medium')}>{name}{i === step && <span role="status" className="mt-1 block font-normal break-words text-muted">{log.at(-1) || 'Waiting for its turn'}</span>}</span>
            </li>
          ))}
        </ol>
        {scores.length > 0 && <Scores list={scores} className="mt-5 border-t border-line pt-5 lg:grid-cols-2 xl:grid-cols-4" />}
      </div>
    </div>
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
        const name = <span className="block truncate">{shortPath(p.url)}</span>;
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
