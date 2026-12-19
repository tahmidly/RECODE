// A small thank-you note: if the design is good, the little brother who made RECODE would like a Speed.
// It opens only when something asks for it (a Great rating, a download, the 2nd design, or the quiet "Buy us a Speed" link), once per person ever,
// and never on the same screen as the rating row. "I paid" only sends a claim: the builds come when the owner has seen the money.
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import '@fontsource-variable/noto-serif-bengali';
import { getConfig, getMe } from '@/lib/account';
import { cn } from '@/lib/utils';


// The little brother with his can. Drawn here, so it stays light and on theme.
function Brother({ happy }) {
  return (
    <svg viewBox="0 0 200 170" className={cn('tip-brother h-40 w-auto', happy && 'happy')} aria-hidden="true">
      <defs>
        <linearGradient id="tip-can" x1="0" x2="1"><stop offset="0" stopColor="#c95a0c" /><stop offset="0.35" stopColor="#f59a2e" /><stop offset="0.7" stopColor="#e57816" /><stop offset="1" stopColor="#a84808" /></linearGradient>
        <radialGradient id="tip-glow"><stop offset="0" stopColor="#2ef58e" stopOpacity="0.35" /><stop offset="1" stopColor="#2ef58e" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="96" cy="160" rx="46" ry="6" fill="#1f6d12" opacity="0.45" />
      {/* body and hoodie */}
      <path d="M58 158c0-30 17-48 38-48s38 18 38 48z" fill="#ff7a3d" stroke="#c44d16" strokeWidth="2" />
      <path d="M84 116l12 14 12-14" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* head */}
      <g className="tip-head">
        <circle cx="96" cy="72" r="38" fill="#f1c9a5" />
        <path d="M58 70c0-26 18-40 40-40 20 0 36 12 37 34-8-10-20-14-32-12-6-8-18-10-28-4-6 4-12 12-17 22z" fill="#1a1a1a" />
        <path d="M98 34c4-8 12-10 18-8-6 2-9 6-10 10z" fill="#1a1a1a" />
        {/* eyes: big and hopeful */}
        {happy ? (
          <>
            {/* eyes squeezed shut with joy, eyebrows up, a big open smile */}
            <path d="M74 79q8-10 16 0M104 79q8-10 16 0" fill="none" stroke="#1a1a1a" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M74 62q7-6 14-3M120 62q-7-6-14-3" fill="none" stroke="#1a1a1a" strokeWidth="3" strokeLinecap="round" />
            <ellipse cx="70" cy="89" rx="8" ry="5" fill="#ff7b7b" opacity="0.6" /><ellipse cx="124" cy="89" rx="8" ry="5" fill="#ff7b7b" opacity="0.6" />
            <path d="M82 88q15 2 30 0q-2 18-15 18t-15-18z" fill="#6b2a1f" stroke="#6b2a1f" strokeWidth="2" strokeLinejoin="round" />
            <path d="M84 89q13 2 26 0v4q-13 2-26 0z" fill="#fff" />
            <path d="M90 101q7-6 14 0q-3 4-7 4t-7-4z" fill="#ff7b8a" />
          </>
        ) : (
          <>
            <g className="tip-eyes">
              <ellipse cx="82" cy="76" rx="7.5" ry="9" fill="#fff" /><ellipse cx="112" cy="76" rx="7.5" ry="9" fill="#fff" />
              <circle cx="84" cy="78" r="4.5" fill="#111" /><circle cx="114" cy="78" r="4.5" fill="#111" />
              <circle cx="85.5" cy="76" r="1.6" fill="#fff" /><circle cx="115.5" cy="76" r="1.6" fill="#fff" />
            </g>
            <path d="M75 67l13-5M119 67l-13-5" stroke="#1a1a1a" strokeWidth="3" strokeLinecap="round" />
            <ellipse cx="72" cy="90" rx="6" ry="3.5" fill="#ff8f8f" opacity="0.45" /><ellipse cx="124" cy="90" rx="6" ry="3.5" fill="#ff8f8f" opacity="0.45" />
            <path d="M90 94c4 5 12 5 16 0" fill="none" stroke="#7a3b2e" strokeWidth="3" strokeLinecap="round" />
          </>
        )}
      </g>
      {/* arm holding the bottle up */}
      <path d="M128 132c10-6 16-16 18-30" fill="none" stroke="#ff7a3d" strokeWidth="13" strokeLinecap="round" />
      <path d="M128 132c10-6 16-16 18-30" fill="none" stroke="#c44d16" strokeOpacity="0.6" strokeWidth="2" strokeLinecap="round" />
      {/* his Speed: amber bottle, red cap, black label with a heartbeat line */}
      <g className="tip-can">
        <rect x="142" y="27" width="14" height="8" rx="2" fill="#e2231a" />
        <path d="M144 28v6M147.5 28v6M151 28v6M154.5 28v6" stroke="#a8160f" strokeWidth="1" />
        <path d="M143 35h12v3c0 4 7 6 7 12v42c0 4-2 6-4 7 2 1 4 3 4 6v5q0 4-4 4h-18q-4 0-4-4v-5c0-3 2-5 4-6-2-1-4-3-4-7V50c0-6 7-8 7-12z" fill="url(#tip-can)" stroke="#8a3c06" strokeWidth="1" />
        <path d="M139 52v38" stroke="#fff" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="136" y="58" width="26" height="32" fill="#141414" />
        <path d="M151 60l-6 28" stroke="#8be36a" strokeOpacity="0.7" strokeWidth="1.2" />
        <path d="M136 80h5l2-4 2.5 8 3-13 2.5 9h11" fill="none" stroke="#ff2d2d" strokeWidth="1.3" strokeLinejoin="round" />
        <text translate="no" x="149" y="74" transform="rotate(-78 149 74)" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="900" fontStyle="italic" fontFamily="Arial Black, Impact, sans-serif" letterSpacing="0.5">SPEED</text>
        <circle cx="158" cy="96" r="1.2" fill="#fff" opacity="0.7" /><circle cx="140" cy="100" r="1" fill="#fff" opacity="0.6" /><circle cx="157" cy="54" r="1" fill="#fff" opacity="0.6" />
        <circle cx="146" cy="104" r="7" fill="#f1c9a5" />
      </g>
      {/* little sparks around the can */}
      {happy && (
        <g className="tip-hearts" fill="#ff4f7b">
          <path d="M30 70c-6-6-14 2-8 8l8 8 8-8c6-6-2-14-8-8z" /><path d="M172 112c-4-4-10 1-5 6l5 5 5-5c5-5-1-10-5-6z" fill="#ff7aa2" /><path d="M44 30c-4-4-10 1-5 6l5 5 5-5c5-5-1-10-5-6z" fill="#ff7aa2" />
        </g>
      )}
      <g className="tip-sparks" stroke="#fff" strokeWidth="2.5" strokeLinecap="round">
        <path d="M168 54l6-6M172 70h8M164 42l2-8" />
      </g>
    </svg>
  );
}

// A party-popper burst from both bottom corners, then a light drizzle. Pieces are worked out once, so they never jump.
// The card's whole background: a sunny cartoon meadow. Clouds drift, the sun turns, the tree sways, birds fly, the pond shimmers.
function Scene() {
  return (
    <svg className="tip-scene" viewBox="0 0 520 720" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <defs>
        <linearGradient id="tip-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1fa9ef" /><stop offset="0.32" stopColor="#62cdfa" /><stop offset="0.45" stopColor="#b5ecff" /></linearGradient>
        <radialGradient id="tip-sunglow"><stop offset="0" stopColor="#fffde4" /><stop offset="0.35" stopColor="#fff59d" stopOpacity="0.9" /><stop offset="1" stopColor="#fff59d" stopOpacity="0" /></radialGradient>
        <linearGradient id="tip-hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7fdc4f" /><stop offset="1" stopColor="#56c232" /></linearGradient>
        <linearGradient id="tip-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5fcb36" /><stop offset="1" stopColor="#3fa622" /></linearGradient>
      </defs>
      <rect width="520" height="720" fill="url(#tip-sky)" />
      <g transform="translate(400 92)">
        <circle r="120" fill="url(#tip-sunglow)" className="tip-sunglow" />
        <g className="tip-sunrays" fill="#fff8b0" opacity="0.55">
          {Array.from({ length: 14 }, (_, i) => <path key={i} d="M-7 -46L0 -150L7 -46z" transform={`rotate(${i * (360 / 14)})`} />)}
        </g>
        <circle r="34" fill="#fff6a8" /><circle r="26" fill="#fffef0" />
      </g>
      <g className="tip-cloud one" fill="#fff"><ellipse cx="90" cy="70" rx="46" ry="20" /><circle cx="70" cy="60" r="20" /><circle cx="100" cy="50" r="26" /><circle cx="125" cy="64" r="18" /></g>
      <g className="tip-cloud two" fill="#fff" opacity="0.95"><ellipse cx="300" cy="150" rx="40" ry="15" /><circle cx="285" cy="142" r="16" /><circle cx="310" cy="134" r="20" /></g>
      <g className="tip-cloud three" fill="#fff" opacity="0.9"><ellipse cx="470" cy="190" rx="34" ry="13" /><circle cx="460" cy="182" r="14" /><circle cx="482" cy="177" r="16" /></g>
      <g className="tip-birds" fill="none" stroke="#1d4357" strokeWidth="2.2" strokeLinecap="round"><path d="M0 110q6-7 12 0q6-7 12 0" /><path d="M30 96q5-6 10 0q5-6 10 0" /><path d="M22 126q4-5 8 0q4-5 8 0" /></g>
      <path d="M0 232Q70 196 150 218T300 212T430 206T520 220V720H0z" fill="#9ae66e" />
      <g fill="#58c235"><circle cx="455" cy="214" r="22" /><circle cx="482" cy="206" r="26" /><circle cx="510" cy="214" r="20" /><circle cx="430" cy="220" r="14" /></g>
      <path d="M0 262Q120 226 250 254T520 246V720H0z" fill="url(#tip-hill)" />
      <g stroke="#48ad2a" strokeWidth="2" strokeLinecap="round" opacity="0.7"><path d="M210 272h6M224 276h5M330 262h6M344 266h5M420 270h6M120 286h5M134 290h6" /></g>
      <g className="tip-tree">
        <path d="M58 318c6-30 8-60 4-92l-16-24 6-2 16 18c2-14 8-26 16-34l6 4c-8 10-12 24-11 40 0 30 2 60 8 90z" fill="#8a5527" />
        <path d="M66 236c-2 30 0 56 6 82" stroke="#6b3f1a" strokeWidth="3" fill="none" />
        <circle cx="30" cy="186" r="46" fill="#3fae22" /><circle cx="86" cy="150" r="56" fill="#4cbc2a" /><circle cx="138" cy="190" r="42" fill="#3fae22" />
        <circle cx="54" cy="150" r="44" fill="#6ad43a" /><circle cx="108" cy="128" r="40" fill="#7fe04a" /><circle cx="122" cy="176" r="34" fill="#62cc36" /><circle cx="70" cy="196" r="34" fill="#58c632" />
        <circle cx="96" cy="118" r="16" fill="#a6ef72" opacity="0.7" /><circle cx="48" cy="140" r="12" fill="#a6ef72" opacity="0.6" />
      </g>
      <g fill="#46b52a"><circle cx="20" cy="318" r="24" /><circle cx="52" cy="310" r="20" fill="#5cc93a" /><circle cx="110" cy="320" r="16" /></g>
      <path d="M0 330Q260 296 520 334V720H0z" fill="url(#tip-ground)" />
      <g className="tip-water"><ellipse cx="350" cy="362" rx="130" ry="17" fill="#86d6f2" stroke="#5cbde3" strokeWidth="3" /><path d="M270 360h40M330 366h50M400 358h30" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" /></g>
      <g fill="#8d979e"><ellipse cx="226" cy="358" rx="16" ry="11" /><ellipse cx="244" cy="362" rx="12" ry="9" fill="#a3adb3" /><ellipse cx="492" cy="350" rx="20" ry="14" /></g>
      <g className="tip-tufts" fill="none" stroke="#2f8f18" strokeWidth="2.5" strokeLinecap="round"><path d="M200 352q-4-14-10-20M206 352q0-16 4-24M212 352q4-12 12-16" /><path d="M470 342q-4-14-10-20M476 342q0-16 4-24M482 342q4-12 12-16" /><path d="M30 352q-3-12-9-18M36 352q1-14 5-20" /></g>
    </svg>
  );
}

const COLOURS = ['#ff3d8b', '#ffc400', '#7c4dff', '#ff6d00', '#00b8d4', '#e91e63', '#2979ff'];
const PIECES = Array.from({ length: 64 }, (_, i) => {
  const rnd = n => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
  const left = i % 2 === 0, drizzle = i >= 48;
  return {
    kind: ['squiggle', 'dot', 'bar'][i % 3], colour: COLOURS[i % COLOURS.length], drizzle,
    style: drizzle
      ? { '--sx': `${rnd(1) * 100}%`, '--x': `${(rnd(2) - 0.5) * 60}px`, '--r': `${rnd(3) * 720 - 360}deg`, '--d': `${1.6 + rnd(4) * 2.4}s`, '--t': `${3.8 + rnd(5) * 3}s` }
      : { '--sx': left ? '6%' : '94%', '--x': `${(left ? 1 : -1) * (40 + rnd(1) * 240)}px`, '--y': `${-(180 + rnd(2) * 260)}px`, '--r': `${rnd(3) * 900 - 450}deg`, '--d': `${rnd(4) * 0.25}s`, '--t': `${2.2 + rnd(5) * 1.2}s` },
  };
});
function Confetti() {
  return (
    <div className="tip-confetti" aria-hidden="true">
      {PIECES.map((p, i) => (
        <i key={i} className={cn(p.kind, p.drizzle && 'drizzle')} style={{ ...p.style, color: p.colour }}>
          {p.kind === 'squiggle' && <svg viewBox="0 0 24 10" width="18" height="8"><path d="M1 5q2.75-5 5.5 0t5.5 0 5.5 0 5.5 0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>}
        </i>
      ))}
    </div>
  );
}

// Tells the server what the person chose, for the admin report. It never gets in the way.
const tell = (choice, design) => fetch('/api/tip', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ choice, design }), keepalive: true }).catch(() => {});

// ask: { id, name, why, force } from the page. A new id asks again. The server says whether it may show (once per person ever); force is the quiet link.
// onOpen / onClose tell the page, so the rating row steps aside while this is open. onPaid: a claim was sent.
export default function Tip({ ask, onOpen, onClose, onPaid }) {
  const dialog = useRef(null), [number, setNumber] = useState(null), [open, setOpen] = useState(false), [copied, setCopied] = useState(false), [step, setStep] = useState('ask');
  const [from, setFrom] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), [already, setAlready] = useState(false), name = ask?.name || '';
  const busyAsking = useRef(false);

  useEffect(() => {
    if (!ask || busyAsking.current || open) return;
    busyAsking.current = true;
    Promise.all([getConfig(), getMe()]).then(([c, m]) => {
      if (!c.tipTo || !m.user || (!ask.force && !m.tip)) return;
      setNumber(c.tipTo); setStep('ask'); setProblem(''); setOpen(true); onOpen?.(); tell('shown', ask.name || 'design');
    }).catch(() => {}).finally(() => { busyAsking.current = false; });
  }, [ask?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);
  if (!number) return null;
  const close = choice => { if (choice) tell(choice, name); dialog.current?.close(); setOpen(false); onClose?.(); };
  async function copy() { try { await navigator.clipboard.writeText(number); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* it can still be typed */ } }
  const send = () => { copy(); tell('send', name); setStep('thanks'); };
  const thanks = step === 'thanks';
  async function paid(e) {
    e.preventDefault();
    if (!/^(\+?88)?01[3-9]\d{8}$/.test(from.replace(/[\s-]/g, ''))) return setProblem('১১ সংখ্যার বিকাশ নম্বর দিন, যেমন 01XXXXXXXXX।');
    setBusy(true); setProblem('');
    try {
      const r = await fetch('/api/tip', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ choice: 'paid', design: name || null, sender: from }) });
      if (r.ok) { const d = await r.json().catch(() => ({})); setAlready(!!d.already); setStep('done'); onPaid?.(); }
      else setProblem(r.status === 400 ? '১১ সংখ্যার বিকাশ নম্বর দিন, যেমন 01XXXXXXXXX।' : r.status === 429 ? 'একটু পরে আবার চেষ্টা করুন।' : 'জমা হয়নি। একটু পরে আবার চেষ্টা করুন।');
    } catch { setProblem('জমা হয়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।'); }
    setBusy(false);
  }

  return (
    <dialog ref={dialog} onClose={() => { setOpen(false); onClose?.(); }} onCancel={() => tell('close', name)} onClick={e => { if (e.target === dialog.current) close('close'); }} aria-labelledby="tip-title" lang="bn" className="tip m-auto max-h-[96dvh] w-[min(94vw,640px)] overflow-visible rounded-[30px] bg-transparent p-0 backdrop:bg-black/75 backdrop:backdrop-blur-sm">
      {open && (
        <div lang="bn" translate="no" className="tip-card relative isolate overflow-hidden rounded-[30px] border-4 border-white">
          <Scene />
          <Confetti key={step} />
          <button onClick={() => close('close')} aria-label="বন্ধ করুন" className="absolute top-3.5 right-3.5 z-20 grid size-10 place-items-center rounded-full bg-white text-[#12301d] shadow-md hover:scale-105"><X className="size-5" aria-hidden="true" /></button>
          <div className="relative z-10 grid place-items-center pt-9"><Brother happy={step === 'done'} /></div>
          <div className={`tip-panel tip-bn relative z-10 mx-3.5 mb-3.5 rounded-[24px] bg-white px-5 pt-6 pb-6 text-center text-[#12301d] sm:mx-5 sm:mb-5 sm:px-8`}>
          {step === 'done' ? (
            <>
              <h2 id="tip-title" className="text-[1.35rem] leading-snug text-[#0f6b34]">ধন্যবাদ ভাই!</h2>
              <p className="mx-auto mt-2 max-w-[30ch] text-[1.85rem] leading-[1.35] text-balance">{already ? 'আপনার আগের স্পিড আমরা দেখছি। পেলেই বিল্ড যোগ করে দেব।' : 'আমরা দেখে নিচ্ছি। টাকা পেলেই ৩টি বিল্ড যোগ করে দেব।'}</p>
              <button onClick={() => close()} className="tip-go h-13 rounded-2xl text-lg font-bold mt-6 w-full">ঠিক আছে</button>
            </>
          ) : thanks ? (
            <form onSubmit={paid} noValidate>
              <h2 id="tip-title" className="text-[1.75rem] leading-tight font-bold text-[#0f6b34]">বিকাশে ৩০ টাকা পাঠান</h2>
              <ol className="mt-5 space-y-3 rounded-2xl bg-[#effaf2] p-4 text-left text-base sm:p-5">
                <li className="flex items-center gap-3"><b className="grid size-7 shrink-0 place-items-center rounded-full bg-[#22b45a] text-sm text-white">১</b><span>বিকাশ অ্যাপ খুলে <b>সেন্ড মানি</b> চাপুন</span></li>
                <li className="flex flex-wrap items-center gap-x-3 gap-y-2"><b className="grid size-7 shrink-0 place-items-center rounded-full bg-[#22b45a] text-sm text-white">২</b><span>নম্বর:</span><span translate="no" className="text-xl font-bold tabular-nums">{number}</span><button type="button" onClick={copy} className={cn('inline-flex h-9 px-3 text-sm shrink-0 items-center gap-2 rounded-xl border-2 border-[#cfe3d5] bg-white font-semibold text-[#12301d] transition-colors hover:border-[#22b45a]', copied && 'border-[#22b45a] text-[#15803d]')}>{copied ? <Check className="size-5" aria-hidden="true" /> : <Copy className="size-5" aria-hidden="true" />}{copied ? 'কপি হয়েছে' : 'কপি'}</button></li>
                <li className="flex items-center gap-3"><b className="grid size-7 shrink-0 place-items-center rounded-full bg-[#22b45a] text-sm text-white">৩</b><span>৩০ টাকা পাঠিয়ে নিচে সেই নম্বরটা দিন</span></li>
              </ol>
              <div className="mt-5 space-y-4 text-left">
                <label className="block text-base font-semibold">কোন বিকাশ নম্বর থেকে পাঠিয়েছেন?
                  <input value={from} onChange={e => setFrom(e.target.value)} required type="tel" inputMode="numeric" maxLength={20} autoComplete="tel-national" placeholder="01XXXXXXXXX" className="mt-1.5 h-12 w-full rounded-xl border-2 border-[#cfe3d5] bg-white px-4 text-lg text-[#12301d] outline-none placeholder:text-[#93a99b] focus:border-[#22b45a]" />
                </label>
              </div>
              {problem && <p role="alert" className="mt-3 text-left text-[15px] font-semibold text-[#c62828]">{problem}</p>}
              <div className="mt-5 grid grid-cols-[auto_1fr] gap-3">
                <button type="button" onClick={() => { setStep('ask'); setProblem(''); }} className="h-13 rounded-2xl border-2 border-[#cfe3d5] bg-white text-base font-semibold text-[#3b5546] hover:border-[#9fc9ad] hover:text-[#12301d] px-5">পেছনে</button>
                <button disabled={busy} className="tip-go h-13 rounded-2xl text-lg font-bold disabled:opacity-60">{busy ? 'জমা হচ্ছে…' : 'জমা দিন'}</button>
              </div>
            </form>
          ) : (
            <>
              <h2 id="tip-title" className="text-[1.35rem] leading-snug text-[#0f6b34]">{ask?.why === 'link' ? 'RECODE-এর পাশে থাকার জন্য ধন্যবাদ!' : 'RECODE দিয়ে ডিজাইন বানানোর জন্য ধন্যবাদ!'}</h2>
              <p className="mx-auto mt-2 max-w-[34ch] text-[1.85rem] text-balance leading-[1.35] font-bold">ডিজাইনটি পছন্দ হলে ছোট ভাইকে স্পিড খাওয়ার জন্য <span className="whitespace-nowrap">৩০ টাকা</span> দিন।</p>
              <p className="mt-3 text-base text-[#3b5546]">স্পিড না খেলে ছোট ভাইয়ের বিল্ডের স্পিডও কমে যায়।</p>
              <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl bg-[#effaf2] py-3 pr-3 pl-5 text-left">
                <div><p className="text-sm font-medium text-[#3b5546]">বিকাশ, সেন্ড মানি, ৩০ টাকা</p><p translate="no" className="text-[1.65rem] leading-tight font-bold tabular-nums">{number}</p></div>
                <button type="button" onClick={() => { copy(); tell('copy', name); }} className={cn('inline-flex h-12 px-4 text-base shrink-0 items-center gap-2 rounded-xl border-2 border-[#cfe3d5] bg-white font-semibold text-[#12301d] transition-colors hover:border-[#22b45a]', copied && 'border-[#22b45a] text-[#15803d]')}>{copied ? <Check className="size-5" aria-hidden="true" /> : <Copy className="size-5" aria-hidden="true" />}{copied ? 'কপি হয়েছে' : 'কপি'}</button>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button onClick={() => close('later')} className="h-13 rounded-2xl border-2 border-[#cfe3d5] bg-white text-base font-semibold text-[#3b5546] hover:border-[#9fc9ad] hover:text-[#12301d]">পরে দেব</button>
                <button onClick={send} className="tip-go h-13 rounded-2xl text-lg font-bold">৩০ টাকা পাঠাচ্ছি</button>
              </div>
            </>
          )}
          </div>
        </div>
      )}
    </dialog>
  );
}
