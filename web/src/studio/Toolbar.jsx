import { useEffect, useRef, useState } from 'react';
import { Bold, Italic, Link2, Unlink } from 'lucide-react';
import { safeHref } from '../../../src/edit/clean.js';
import { cn } from '@/lib/utils';

// The buttons never take the focus from the page, so the selected words stay selected.
const keep = e => e.preventDefault();
const tool = on => cn('grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-white/10 hover:text-ink disabled:opacity-40 [&_svg]:size-4', on && 'bg-green/15 text-green hover:bg-green/20 hover:text-green');

// Bold, italic and a link for the words that are selected. at: where it floats, in the studio's pixels.
export default function Toolbar({ at, fmt, send }) {
  const [asking, setAsking] = useState(false), [href, setHref] = useState(''), [bad, setBad] = useState(false), input = useRef(null);
  useEffect(() => { if (asking) input.current?.focus(); }, [asking]);
  useEffect(() => { if (!fmt.range && !fmt.link) setAsking(false); }, [fmt.range, fmt.link]);
  const apply = () => {
    const ok = safeHref(href.trim());
    if (!ok) return setBad(true);
    send({ t: 'cmd', c: 'link', href: ok }); setAsking(false); setBad(false);
  };
  return (
    <div role="toolbar" aria-label="Format the text" style={{ left: at.left, top: at.top }} onPointerDown={e => { if (e.target.tagName !== 'INPUT') keep(e); }}
      className="absolute z-10 flex items-center gap-0.5 rounded-xl border border-line bg-panel p-1 shadow-[0_12px_32px_-12px_#000]">
      <button className={tool(fmt.b)} aria-label="Bold" aria-pressed={!!fmt.b} title="Bold" onClick={() => send({ t: 'cmd', c: 'bold' })}><Bold aria-hidden="true" /></button>
      <button className={tool(fmt.i)} aria-label="Italic" aria-pressed={!!fmt.i} title="Italic" onClick={() => send({ t: 'cmd', c: 'italic' })}><Italic aria-hidden="true" /></button>
      {fmt.link != null
        ? <button className={tool(true)} aria-label="Remove link" title="Remove link" onClick={() => send({ t: 'cmd', c: 'unlink' })}><Unlink aria-hidden="true" /></button>
        : <button className={tool(asking)} aria-label="Link" title="Link" disabled={!fmt.range} onClick={() => { setHref('https://'); setBad(false); setAsking(a => !a); }}><Link2 aria-hidden="true" /></button>}
      {asking && (
        <form className="flex items-center gap-1 pl-1" onSubmit={e => { e.preventDefault(); apply(); }}>
          <input ref={input} value={href} onChange={e => { setHref(e.target.value); setBad(false); }} aria-label="Link address" aria-invalid={bad} placeholder="https://" autoComplete="off" spellCheck="false"
            className={cn('h-9 w-48 rounded-lg border bg-white/5 px-3 text-sm outline-none placeholder:text-white/35 focus:border-green', bad ? 'border-destructive' : 'border-line')} />
          <button type="submit" className="btn-green h-9 rounded-lg px-3 text-sm font-medium">Apply</button>
        </form>
      )}
    </div>
  );
}
