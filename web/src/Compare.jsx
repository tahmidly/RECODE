import { useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { host } from '@/lib/api';
import { cn } from '@/lib/utils';

// The original and the rebuilt page on top of each other. Drag the line, or use the arrow keys.
export default function Compare({ page, className }) {
  const [at, setAt] = useState(50);
  const picture = kind => ({ src: `${page.base}report/${kind}-1440.png?${page.checked}`, draggable: false, decoding: 'async', className: 'absolute inset-0 size-full object-cover object-top' });
  const tag = 'pointer-events-none absolute bottom-3 rounded-md bg-night/85 px-2.5 py-1 text-xs font-medium';
  return (
    <div className={cn('relative isolate overflow-hidden rounded-lg bg-white/5 select-none has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-green', className)}>
      <img {...picture('original')} alt={`Original ${host(page.url)}`} />
      <img {...picture('rebuilt')} alt={`Rebuilt ${host(page.url)}`} style={{ clipPath: `inset(0 0 0 ${at}%)` }} />
      <span className={cn(tag, 'left-3')} style={{ opacity: at > 18 ? 1 : 0 }}>Original</span>
      <span className={cn(tag, 'right-3 text-green')} style={{ opacity: at < 82 ? 1 : 0 }}>Rebuilt</span>
      <span className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-green" style={{ left: `${at}%` }} aria-hidden="true"><span className="absolute top-1/2 left-1/2 grid size-9 -translate-1/2 place-items-center rounded-full bg-green text-night"><MoveHorizontal className="size-4" /></span></span>
      <input type="range" min="0" max="100" value={at} onChange={e => setAt(Number(e.target.value))} aria-label="Compare the original with the rebuilt page" className="absolute inset-0 size-full cursor-ew-resize touch-pan-y opacity-0" />
    </div>
  );
}
