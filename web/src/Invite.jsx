// The Invite page: a link to share, a ready post, and how far the rewards have come.
import { useEffect, useState } from 'react';
import { Check, Copy, Gift, MessageCircle, Send, Share2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { button } from './ui.jsx';
import { Mark } from './Follow.jsx';
import { copy, facebookUrl, messengerUrl, nudgeClosed, nudgeOpen, nudgeShown, onPhone, postText, startLang, whatsappUrl } from '@/lib/invite';

const MILESTONES = [[5, 'Plus free for 30 days'], [20, 'Premium free for 30 days']];

// Shows "Copied" for two seconds after the thing is copied
export function useCopied() {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 2000); return () => clearTimeout(t); }, [done]);
  return [done, async text => setDone(await copy(text))];
}

// Native share where the phone has it, then Facebook, Messenger on a phone, and WhatsApp
export function ShareButtons({ link, post }) {
  const phone = onPhone(), canShare = typeof navigator.share === 'function';
  const share = () => navigator.share({ text: post.slice(0, post.lastIndexOf(link)).trim(), url: link }).catch(() => {});
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {canShare && <button onClick={share} className={button}><Share2 aria-hidden="true" />Share</button>}
      <a href={facebookUrl(link)} target="_blank" rel="noopener noreferrer" className={button}><Mark className="size-4" /><span translate="no">Facebook</span></a>
      {phone && <a href={messengerUrl(link)} target="_blank" rel="noopener noreferrer" className={button}><MessageCircle aria-hidden="true" /><span translate="no">Messenger</span></a>}
      <a href={whatsappUrl(post)} target="_blank" rel="noopener noreferrer" className={button}><Send aria-hidden="true" /><span translate="no">WhatsApp</span></a>
    </div>
  );
}

const Tile = ({ n, label }) => <div className="rounded-[22px] border border-line bg-[#080b0a] px-5 py-4"><p className="text-[42px] leading-none font-medium tracking-tight tabular-nums">{n}</p><p className="mt-2 text-sm text-muted">{label}</p></div>;

export default function Invite({ me }) {
  const invite = me.invite, gift = invite?.gift ?? 3, reward = invite?.reward ?? 3;
  // Without an account link (local mode) the page still shows how it works
  const link = invite?.link || `${location.origin}/r/yourcode`;
  const [lang, setLang] = useState(startLang), [linkCopied, copyLink] = useCopied(), [postCopied, copyPost] = useCopied();
  const post = postText(lang, link, gift);
  const active = invite?.active ?? 0, next = invite ? invite.next : { at: 5, planName: 'Plus' };
  const tab = (id, name) => <button type="button" lang={id} aria-pressed={lang === id} onClick={() => setLang(id)} translate="no" className={cn('h-8 rounded-lg px-3 text-sm font-medium', lang === id ? 'bg-white/12 text-ink' : 'text-muted hover:text-ink')}>{name}</button>;
  return (
    <div className="max-w-3xl">
      <section className="rounded-[22px] border border-green bg-[#080b0a] p-7">
        <span className="grid size-12 place-items-center rounded-2xl bg-green/15 text-green"><Gift className="size-6" aria-hidden="true" /></span>
        <h2 className="mt-5 text-3xl font-medium tracking-[-0.04em] sm:text-[42px] sm:leading-none">{`Give ${gift} builds, get ${reward} builds`}</h2>
        <p className="mt-3 max-w-xl text-muted">{`Friends get ${gift} free builds when they join with your link. You get ${reward} more when they finish their first design.`}</p>
        <div className="mt-7 flex flex-col gap-2 sm:flex-row">
          <p translate="no" className="flex h-12 min-w-0 flex-1 items-center rounded-xl border border-line bg-white/[0.03] px-4 font-mono text-sm"><span className="truncate">{link}</span></p>
          <button onClick={() => copyLink(link)} className="btn-green inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 font-medium">{linkCopied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}{linkCopied ? 'Copied' : 'Copy link'}</button>
        </div>
        {!invite && <p className="mt-3 text-sm text-muted">Sign in with Google to get your own link.</p>}
        <ShareButtons link={link} post={post} />
      </section>

      <section aria-labelledby="post" className="mt-6 rounded-[22px] border border-line bg-[#080b0a] p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 id="post" className="font-medium">Ready-made Facebook post</h2><p className="mt-0.5 text-sm text-muted">Copy it, paste it in a group or on your timeline.</p></div>
          <div className="flex rounded-xl bg-white/5 p-1">{tab('bn', 'বাংলা')}{tab('en', 'English')}</div>
        </div>
        <p translate="no" lang={lang} className="mt-4 rounded-xl border border-line bg-white/[0.03] p-4 text-sm leading-relaxed break-words whitespace-pre-line">{post}</p>
        <button onClick={() => copyPost(post)} className={cn(button, 'mt-4')}>{postCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{postCopied ? 'Copied' : 'Copy post'}</button>
      </section>

      <div className="mt-6 grid grid-cols-3 gap-3">
        <Tile n={invite?.friends ?? 0} label="Friends joined" /><Tile n={active} label="Finished a design" /><Tile n={invite?.earned ?? 0} label="Builds earned" />
      </div>

      <section aria-labelledby="steps" className="mt-6 rounded-[22px] border border-line bg-[#080b0a] p-7">
        <h2 id="steps" className="font-medium">{next ? `${active} of ${next.at} friends` : 'Every reward is yours'}</h2>
        <p className="mt-0.5 text-sm text-muted">{next ? `${next.planName} free for 30 days at ${next.at}` : 'Thank you for sharing RECODE.'}</p>
        <div role="progressbar" aria-label="Progress to the next reward" aria-valuemin={0} aria-valuemax={next?.at ?? 1} aria-valuenow={next ? active : 1} className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-green transition-[width] duration-700" style={{ width: `${next ? Math.min(100, (active / next.at) * 100) : 100}%` }} /></div>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {MILESTONES.map(([at, name]) => {
            const reached = active >= at;
            return (
              <li key={at} className={cn('flex items-center gap-3 rounded-xl border px-4 py-3 text-sm', reached ? 'border-green/40 bg-green/8' : 'border-line')}>
                <span className={cn('grid size-6 shrink-0 place-items-center rounded-full', reached ? 'bg-green text-night' : 'border border-line text-muted')}>{reached ? <Check className="size-3.5" aria-hidden="true" /> : <span className="text-xs tabular-nums">{at}</span>}</span>
                <span><span className="font-medium">{`${at} friends`}</span><span className="block text-muted">{name}</span></span>
              </li>
            );
          })}
        </ul>
      </section>

      {invite?.from && <p className="mt-6 text-sm text-muted">{`You joined with ${invite.from}'s invite and got ${gift} builds.`}</p>}
      <p className="mt-4 text-xs text-muted">Only new accounts count. Bonus builds never expire and are used after your plan's builds.</p>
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
