// How many designs are left this month, as a ring: full when none are used, empty when all are.
// It opens the plans, where more designs can be bought.
import { cn } from '@/lib/utils';
import { day } from './ui.jsx';

const R = 20, ROUND = 2 * Math.PI * R;

export default function Gauge({ me, onClick, className }) {
  const unlimited = me.left === null, total = me.designs || 0, left = unlimited ? 0 : Math.max(0, me.left);
  const part = unlimited ? 1 : total ? left / total : 0;
  const tone = unlimited || part > 0.4 ? 'text-green' : left > 0 ? 'text-[#ffd166]' : 'text-destructive';
  return (
    <button type="button" onClick={onClick} className={cn('group flex items-center gap-3 rounded-2xl border border-line bg-white/[0.03] py-2 pr-4 pl-2 text-left transition-colors hover:border-green/40', className)}>
      <span className="relative grid size-12 shrink-0 place-items-center">
        <svg viewBox="0 0 48 48" className={cn('absolute inset-0 -rotate-90', tone)} aria-hidden="true">
          <circle cx="24" cy="24" r={R} fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth="4" />
          <circle cx="24" cy="24" r={R} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeDasharray={ROUND} strokeDashoffset={ROUND * (1 - part)} className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none" />
        </svg>
        <span className="text-sm font-semibold tabular-nums">{unlimited ? '∞' : left}</span>
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-medium">{unlimited ? 'No limits' : 'Designs left'}</span>
        <span className="mt-0.5 block text-xs text-muted tabular-nums group-hover:text-green">{unlimited ? `${me.planName} plan` : me.renews ? `${left} of ${total}, new on ${day(me.renews)}` : `${left} of ${total}`}</span>
      </span>
    </button>
  );
}
