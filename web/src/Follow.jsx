// RECODE's Facebook page: a quiet card in the dashboard, so people can follow news and new features.
import { cn } from '@/lib/utils';

export const FACEBOOK = 'https://www.facebook.com/profile.php?id=61597545638834';

// The Facebook "f", drawn here so no script or tracker from Facebook loads
export const Mark = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
    <path d="M13.5 21v-7.2h2.4l.4-2.9h-2.8V9.1c0-.8.2-1.4 1.4-1.4h1.5V5.1c-.3 0-1.1-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.1H8.1v2.9h2.4V21z" />
  </svg>
);

// wide: the sidebar card. Otherwise one compact row (phones, where there is no sidebar).
export default function Follow({ wide, className }) {
  if (!wide) return (
    <a href={FACEBOOK} target="_blank" rel="noopener noreferrer" className={cn('group flex items-center gap-3 rounded-2xl border border-line bg-white/[0.03] p-3 pr-4 transition-colors hover:border-green/40', className)}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#1877f2] text-white"><Mark className="size-5" /></span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium">RECODE on Facebook</span><span className="block text-xs text-muted">News, tips and new features</span></span>
      <span className="text-sm font-medium text-green">Follow</span>
    </a>
  );
  return (
    <div className={cn('relative overflow-hidden rounded-2xl border border-line bg-[linear-gradient(160deg,rgb(24_119_242/0.16),transparent_55%),rgb(255_255_255/0.02)] p-4', className)}>
      <span className="grid size-10 place-items-center rounded-xl bg-[#1877f2] text-white shadow-[0_6px_20px_rgb(24_119_242/0.35)]"><Mark className="size-5" /></span>
      <p className="mt-3 text-sm font-medium">RECODE on Facebook</p>
      <p className="mt-1 text-xs leading-relaxed text-muted">News, tips and new features. Follow the page to see them first.</p>
      <a href={FACEBOOK} target="_blank" rel="noopener noreferrer" className="mt-3 flex h-9 items-center justify-center gap-2 rounded-lg border border-line bg-white/5 text-sm font-medium transition-colors hover:border-green/50 hover:text-green">
        <Mark className="size-4" />Follow page
      </a>
    </div>
  );
}
