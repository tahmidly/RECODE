// The Share dialog of one design: turn the public before and after page on or off, copy its link, post it.
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { api, host } from '@/lib/api';
import { cn } from '@/lib/utils';
import { button, Dialog } from './ui.jsx';
import { ShareButtons, useCopied } from './Invite.jsx';
import { designPost, startLang } from '@/lib/invite';

function Body({ page, onChange, onClose }) {
  const [share, setShare] = useState(page.share || null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [lang, setLang] = useState(startLang), [linkCopied, copyLink] = useCopied(), [postCopied, copyPost] = useCopied();
  const url = `/api/designs/${page.name}/share`, post = share && designPost(lang, host(page.url), share.link);
  async function change(method) {
    setBusy(true); setError('');
    try { const res = await api(url, { method }); setShare(method === 'POST' ? await res.json() : null); await onChange?.(); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  const tab = (id, name) => <button type="button" lang={id} aria-pressed={lang === id} onClick={() => setLang(id)} translate="no" className={cn('h-8 rounded-lg px-3 text-sm font-medium', lang === id ? 'bg-white/12 text-ink' : 'text-muted hover:text-ink')}>{name}</button>;
  return (
    <>
      <h2 className="text-lg font-medium">Share this design</h2>
      {!share ? (
        <>
          <p className="mt-2 text-muted">Anyone with the link sees a before and after picture. Your code stays private.</p>
          {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
          <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={onClose} className={button}>Close</button><button disabled={busy} onClick={() => change('POST')} className="btn-green h-10 rounded-xl px-5 text-sm font-medium disabled:opacity-50">Create link</button></div>
        </>
      ) : (
        <>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <p translate="no" className="flex h-12 min-w-0 flex-1 items-center rounded-xl border border-line bg-white/[0.03] px-4 font-mono text-sm"><span className="truncate">{share.link}</span></p>
            <button onClick={() => copyLink(share.link)} className="btn-green inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 font-medium">{linkCopied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}{linkCopied ? 'Copied' : 'Copy link'}</button>
          </div>
          <ShareButtons link={share.link} post={post} />
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-medium">Ready-made Facebook post</h3>
            <div className="flex rounded-xl bg-white/5 p-1">{tab('bn', 'বাংলা')}{tab('en', 'English')}</div>
          </div>
          <p translate="no" lang={lang} className="mt-3 rounded-xl border border-line bg-white/[0.03] p-4 text-sm leading-relaxed break-words whitespace-pre-line">{post}</p>
          <button onClick={() => copyPost(post)} className={cn(button, 'mt-3')}>{postCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{postCopied ? 'Copied' : 'Copy post'}</button>
          {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
          <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4 text-sm">
            <span className="text-muted">{`${share.views} ${share.views === 1 ? 'view' : 'views'}`}</span>
            <button disabled={busy} onClick={() => change('DELETE')} className="text-muted hover:text-ink disabled:opacity-50">Stop sharing</button>
          </div>
        </>
      )}
    </>
  );
}

// page: a design from the list (with its share), or null to keep the dialog closed. onChange: reload the list after the link was turned on or off.
export default function ShareDialog({ page, onChange, onClose }) {
  return <Dialog open={!!page} onClose={onClose} label="Share this design" wide>{page && <Body key={page.name} page={page} onChange={onChange} onClose={onClose} />}</Dialog>;
}
