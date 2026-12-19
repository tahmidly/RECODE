// The Invite page: a link to share, a ready post, and how far the rewards have come.
import { useEffect, useState } from 'react';
import { Check, Copy, Gift, MessageCircle, Send, Share2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { button } from './ui.jsx';
import { Mark } from './Follow.jsx';
import { copy, facebookUrl, messengerUrl, nudgeClosed, nudgeOpen, nudgeShown, onPhone, postText, startLang, whatsappUrl } from '@/lib/invite';

// Shows "Copied" for two seconds after the thing is copied
export function useCopied() {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 2000); return () => clearTimeout(t); }, [done]);
  return [done, async text => setDone(await copy(text))];
}

// Native share where the phone has it, then Facebook, Messenger on a phone, and WhatsApp. Extra buttons (children) come last.
export function ShareButtons({ link, post, item = button, className = 'mt-3 flex flex-wrap gap-2', disabled, children }) {
  const phone = onPhone(), canShare = typeof navigator.share === 'function';
  const share = () => navigator.share({ text: post.slice(0, post.lastIndexOf(link)).trim(), url: link }).catch(() => {});
  const off = disabled ? { 'aria-disabled': true, tabIndex: -1, onClick: e => e.preventDefault() } : {};
  const cls = cn(item, disabled && 'pointer-events-none opacity-45');
  return (
    <div className={className}>
      {canShare && <button onClick={share} disabled={disabled} className={cls}><Share2 aria-hidden="true" />Share</button>}
      <a href={facebookUrl(link)} target="_blank" rel="noopener noreferrer" {...off} className={cls}><Mark className="size-4" /><span translate="no">Facebook</span></a>
      {phone && <a href={messengerUrl(link)} target="_blank" rel="noopener noreferrer" {...off} className={cls}><MessageCircle aria-hidden="true" /><span translate="no">Messenger</span></a>}
      <a href={whatsappUrl(post)} target="_blank" rel="noopener noreferrer" {...off} className={cls}><Send aria-hidden="true" /><span translate="no">WhatsApp</span></a>
      {children}
    </div>
  );
}

// Same look as the choices under the address on the Build page
const choice = 'inline-flex h-12 cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-white/5 px-4 text-sm font-medium whitespace-nowrap hover:border-white/30 disabled:cursor-default disabled:opacity-45 disabled:hover:border-line [&>svg]:size-4';

export default function Invite({ me }) {
  const invite = me.invite, gift = invite?.gift ?? 3, reward = invite?.reward ?? 3, ready = !!invite?.link;
  // Without an account link (local mode) the page keeps its shape with a sample link
  const link = invite?.link || `${location.origin}/r/yourcode`;
  const [linkCopied, copyLink] = useCopied(), [postCopied, copyPost] = useCopied();
  const post = postText(startLang(), link, gift);
  const joined = invite?.friends ?? 0, active = invite?.active ?? 0, next = invite ? invite.next : { at: 5, planName: 'Plus' };
  return (
    <div>
      <div className="rounded-2xl border border-white/15 bg-panel">
        <p className="px-5 pt-5 text-sm text-muted sm:px-7 sm:pt-6">{`Friends get ${gift} free builds. You get ${reward} when they make their first design.`}</p>
        <div className="flex items-center gap-3 px-5 pt-3 sm:px-7 max-sm:flex-col max-sm:items-stretch max-sm:gap-3">
          <p translate="no" className="flex h-16 min-w-0 flex-1 items-center font-mono text-lg tracking-tight sm:h-20 sm:text-xl"><span className="truncate">{link}</span></p>
          <button onClick={() => copyLink(link)} disabled={!ready} className="btn-green inline-flex h-12 items-center justify-center gap-2 rounded-xl px-7 font-medium disabled:opacity-45 sm:min-w-40">{linkCopied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}{linkCopied ? 'Copied' : 'Copy link'}</button>
        </div>
        <ShareButtons link={link} post={post} item={choice} disabled={!ready} className="flex flex-wrap items-center gap-2 p-3 sm:px-4 sm:pb-4">
          <button onClick={() => copyPost(post)} disabled={!ready} className={choice}>{postCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{postCopied ? 'Copied' : 'Copy post'}</button>
        </ShareButtons>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-1 text-sm text-muted">
        <p className="tabular-nums">{`${joined} friends joined`} · {`${active} made a design`} · {`${invite?.earned ?? 0} builds earned`}</p>
        {next && (
          <div className="flex items-center gap-3">
            <div role="progressbar" aria-label="Progress to the next reward" aria-valuemin={0} aria-valuemax={next.at} aria-valuenow={active} className="h-1 w-24 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-green transition-[width] duration-700" style={{ width: `${Math.min(100, (active / next.at) * 100)}%` }} /></div>
            <span className="tabular-nums">{`${Math.max(0, next.at - active)} more for ${next.planName} free`}</span>
          </div>
        )}
      </div>
      <p className="mt-2 px-1 text-xs text-muted">Only new Google accounts count.{invite?.from && <> {`You joined with ${invite.from}'s invite and got ${gift} builds.`}</>}</p>
    </div>
  );
}

// A quiet strip after a design is ready. Shown once per visit, and a week of quiet after it is closed.
export function InviteNudge({ go, reward = 3, onShare }) {
  const [open, setOpen] = useState(nudgeOpen);
  useEffect(() => { if (open) nudgeShown(); }, [open]);
  if (!open) return null;
  return (
    <div role="status" className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-white/[0.03] py-2 pr-2 pl-4 text-sm">
      <Gift className="size-4 shrink-0 text-green" aria-hidden="true" />
      <p className="min-w-0 flex-1">{`Like it? Share RECODE and get ${reward} free builds`}</p>
      {onShare && <button onClick={onShare} className="btn-green inline-flex h-9 shrink-0 items-center rounded-xl px-4 font-medium">Share this design</button>}
      <a href="/account/invite" onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); go('invite'); }} className={onShare ? 'shrink-0 text-muted hover:text-ink' : 'shrink-0 font-medium text-green hover:underline'}>Invite a friend</a>
      <button onClick={() => { nudgeClosed(); setOpen(false); }} aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-ink"><X className="size-4" aria-hidden="true" /></button>
    </div>
  );
}
