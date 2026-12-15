import { useEffect, useRef, useState } from 'react';
import { ArrowDownUp, Braces, CodeXml, FolderDown, Globe, Image, Laptop, Monitor, MousePointer2, Palette, Pause, Play, Smartphone, Sparkles, Tablet, Type, Wand2 } from 'lucide-react';
import { AnimatedBeam } from '@/components/ui/animated-beam';
import { AnimatedCircularProgressBar } from '@/components/ui/animated-circular-progress-bar';
import { AnimatedList } from '@/components/ui/animated-list';
import { AuroraText } from '@/components/ui/aurora-text';
import { BorderBeam } from '@/components/ui/border-beam';
import { Marquee } from '@/components/ui/marquee';
import { OrbitingCircles } from '@/components/ui/orbiting-circles';
import { Particles } from '@/components/ui/particles';
import { AnimatedSpan, Terminal, TypingAnimation } from '@/components/ui/terminal';
import { cn } from '@/lib/utils';
import { useMotionChoice } from '@/lib/motion';
import Logo from './Logo.jsx';
import UrlForm from './UrlForm.jsx';

export function Brand({ light }) {
  return (
    <a href="/" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
      <span className={cn('grid size-7 place-items-center rounded-lg bg-linear-to-br from-[#2f7bff] via-[#8b4dff] to-[#ff5d8f] text-white', light && 'ring-1 ring-white/30')}><CodeXml className="size-4" aria-hidden="true" /></span>RECODE
    </a>
  );
}

const Mesh = ({ className }) => <div aria-hidden="true" className={cn('mesh', className)}><i /><i /><i /><i /><i /></div>;

function Heading({ title, children, center, light }) {
  return (
    <div className={cn('max-w-2xl', center && 'mx-auto text-center')}>
      <h2 className="text-4xl font-semibold tracking-[-0.03em] text-balance sm:text-5xl sm:leading-[1.06]">{title}</h2>
      <p className={cn('mt-5 text-lg leading-relaxed text-pretty', light ? 'text-white/75' : 'text-muted')}>{children}</p>
    </div>
  );
}

// ---------- the product, drawn small ----------
function StudioMock({ moving }) {
  const line = (k, v) => <><span className="text-[#7fb4ff]">{k}</span>: <span className="text-[#ffb27a]">{v}</span>;{'\n'}</>;
  return (
    <div aria-hidden="true" className="relative mx-auto max-w-5xl overflow-hidden rounded-2xl border border-white/60 bg-white text-left shadow-[0_50px_120px_-40px_rgba(64,32,160,0.45)]">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" /><span className="size-2.5 rounded-full bg-[#febc2e]" /><span className="size-2.5 rounded-full bg-[#28c840]" />
        <span className="mx-auto rounded-md bg-ground px-10 py-1 text-xs text-muted sm:px-24">localhost:4600/studio</span>
      </div>
      <div className="grid md:grid-cols-[3fr_2fr]">
        <div className="p-4 sm:p-6">
          <div className="overflow-hidden rounded-xl border border-line">
            <div className="flex items-center justify-between px-5 py-3 text-xs font-medium"><span className="text-sm font-semibold">Fernway</span><span className="flex gap-4 text-muted"><span>Plants</span><span>Care</span><span>Visit</span></span></div>
            <div className="bg-linear-to-br from-[#0f7a4f] via-[#1fa36a] to-[#b9e769] px-6 py-9 text-white sm:px-9 sm:py-12">
              <p className="max-w-[12ch] text-3xl leading-[1.05] font-semibold tracking-tight sm:text-4xl">Plants that like your flat</p>
              <span className="mt-5 inline-block rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#0f7a4f]">Find your plant</span>
            </div>
            <div className="grid grid-cols-3 gap-3 p-4">{['from-[#ffd6a5] to-[#ff9b71]', 'from-[#bde0fe] to-[#6fa8ff]', 'from-[#e2c6ff] to-[#a06bff]'].map(c => <div key={c} className={`h-16 rounded-lg bg-linear-to-br ${c} sm:h-20`} />)}</div>
          </div>
        </div>
        <div className="hidden bg-[#0d0b1f] p-6 font-mono text-[12.5px] leading-6 whitespace-pre text-white/85 md:block">
          <span className="text-white/40">{'/* ---------- Hero ---------- */\n\n'}</span>
          <span className="text-[#d9a5ff]">.hero</span>{' {\n  '}{line('padding', '48px 36px')}{'  '}{line('color', 'var(--white)')}{'  '}{line('background', 'var(--leaf)')}{'}\n\n'}
          <span className="text-[#d9a5ff]">.hero-title</span>{' {\n  '}{line('max-width', '12ch')}{'  '}{line('font-size', '36px')}{'}\n\n'}
          <span className="text-[#d9a5ff]">.hero-button:hover</span>{' {\n  '}{line('opacity', '0.9')}{'}'}
        </div>
      </div>
      {moving && <BorderBeam size={260} duration={9} borderWidth={2} colorFrom="#2f7bff" colorTo="#ff5d8f" />}
    </div>
  );
}

// ---------- what it can do ----------
const CAN = [
  [Type, 'Readable names', 'index.html', 'Classes are named after what they hold, like hero-title and hero-button.', 'violet'],
  [Monitor, 'Four screen sizes', '390 to 1920px', 'Wide, desktop, tablet and phone layouts in one stylesheet.', 'blue'],
  [ArrowDownUp, 'Scroll behaviour', 'main.js', 'Headers that stick, shrink or hide keep doing it.', 'pink'],
  [MousePointer2, 'Hover and focus', 'style.css', 'Buttons and links still react to the pointer and the keyboard.', 'amber'],
  [FolderDown, 'Files saved locally', 'assets/', 'Images and fonts are downloaded into the project folder.', 'green'],
  [Palette, 'Colour variables', ':root', 'Change a brand colour once and it updates across the page.', 'coral'],
  [Sparkles, 'CSS animations', '@keyframes', 'Fades, spins and slides are written out as normal CSS.', 'violet'],
  [CodeXml, 'Live editor', 'Studio', 'Edit the HTML or CSS and watch the page change beside it.', 'blue'],
  [Image, 'Difference view', 'Report', 'See exactly which pixels differ from the original.', 'coral'],
  [Braces, 'ZIP download', 'One click', 'Take the whole folder with you. It opens without a build step.', 'green'],
];
function CanCard({ item: [Icon, title, where, text, tint] }) {
  return (
    <article className="w-72 rounded-2xl border border-line bg-white p-5 text-left shadow-sm transition-shadow hover:shadow-[0_18px_40px_-18px_rgba(90,50,200,0.4)]">
      <div className="flex items-center gap-3"><Tile tint={tint} className="size-11 rounded-full shadow-none"><Icon className="size-5" aria-hidden="true" /></Tile><div><h3 className="font-semibold">{title}</h3><p className="font-mono text-xs text-muted">{where}</p></div></div>
      <p className="mt-4 text-[15px] leading-relaxed text-ink/75">{text}</p>
    </article>
  );
}

// ---------- beams ----------
const TINT = { blue: 'from-[#2f7bff] to-[#58c4ff]', violet: 'from-[#7a3cff] to-[#c07bff]', coral: 'from-[#ff5d5d] to-[#ff9d6c]', amber: 'from-[#ff9f1c] to-[#ffd166]', green: 'from-[#0fa36b] to-[#8be36b]', pink: 'from-[#ff3d81] to-[#ff93c0]' };
const Tile = ({ tint, children, className }) => <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl bg-linear-to-br text-white shadow-lg', TINT[tint], className)}>{children}</span>;

function Flow({ moving }) {
  const box = useRef(null), core = useRef(null), r = [useRef(null), useRef(null), useRef(null), useRef(null), useRef(null), useRef(null), useRef(null), useRef(null)];
  const ins = [[Globe, 'Page structure', 'blue'], [Palette, 'Style rules', 'violet'], [Image, 'Images', 'coral'], [Type, 'Fonts', 'amber'], [ArrowDownUp, 'Scroll effects', 'green']];
  const outs = [['html', 'index.html'], ['css', 'style.css'], ['js', 'main.js']];
  const colors = ['#2f7bff', '#8b4dff', '#ff5d5d', '#ff9f1c', '#0fa36b', '#e44d26', '#1572b6', '#e8b500'];
  const beam = (from, to, curvature, i) => <AnimatedBeam key={`${moving}${i}`} containerRef={box} fromRef={from} toRef={to} curvature={curvature} duration={3.5} delay={i * 0.3} pathWidth={3} pathColor={colors[i]} pathOpacity={0.18} gradientStartColor={moving ? colors[i] : 'transparent'} gradientStopColor={moving ? '#b14cff' : 'transparent'} />;
  return (
    <div ref={box} className="relative mx-auto flex h-[27rem] w-full max-w-4xl items-center justify-between">
      <div className="z-10 flex flex-col gap-7">{ins.map(([Icon, label, tint], i) => <div key={label} className="flex flex-row-reverse items-center gap-3"><div ref={r[i]}><Tile tint={tint}><Icon className="size-5" aria-hidden="true" /></Tile></div><span className="hidden w-28 text-right text-sm font-medium lg:block">{label}</span></div>)}</div>
      <div ref={core} className="z-10 grid size-24 place-items-center rounded-3xl bg-linear-to-br from-[#2f7bff] via-[#8b4dff] to-[#ff5d8f] text-white shadow-[0_24px_60px_-16px_rgba(139,77,255,0.7)]"><CodeXml className="size-10" aria-hidden="true" /></div>
      <div className="z-10 flex flex-col gap-14">{outs.map(([logo, label], i) => <div key={label} className="flex items-center gap-3"><div ref={r[i + 5]} className="grid size-16 place-items-center rounded-2xl bg-white shadow-lg ring-1 ring-line"><Logo name={logo} className="size-9" /></div><span className="hidden w-20 text-sm font-medium lg:block">{label}</span></div>)}</div>
      {ins.map((_, i) => beam(r[i], core, (i - 2) * -38, i))}
      {outs.map((_, i) => beam(core, r[i + 5], (i - 1) * -50, i + 5))}
    </div>
  );
}

// ---------- feature tiles ----------
function Feature({ className, title, text, children }) {
  return (
    <article className={cn('relative flex flex-col overflow-hidden rounded-3xl p-7', className)}>
      <h3 className="text-2xl font-semibold tracking-tight">{title}</h3>
      <p className="mt-2 max-w-md leading-relaxed opacity-80">{text}</p>
      <div className="mt-7 flex min-h-56 flex-1 items-center justify-center">{children}</div>
    </article>
  );
}
const LOG = [['Opening the page in Chrome', 'text-white/70'], ['Reading layout and styles', 'text-white/70'], ['Recording what the header does while scrolling', 'text-white/70'], ['Writing HTML and CSS', 'text-white/70'], ['Match: 1440px 100%, 768px 100%, 390px 100%', 'text-[#8ef0b5]']];

function ScrollDemo() {
  return (
    <div aria-hidden="true" className="scroll-demo relative h-60 w-44 overflow-hidden rounded-[1.6rem] border-[6px] border-[#1b1035] bg-white">
      <div className="bar absolute inset-x-0 top-0 z-10 flex h-9 items-center justify-between bg-linear-to-r from-[#ff3d81] to-[#ff9f1c] px-3"><span className="h-2 w-10 rounded-full bg-white" /><span className="size-3 rounded-full bg-white/80" /></div>
      <div className="page space-y-3 p-3 pt-12">{['from-[#ffd0e1] to-[#ffb27a]', 'from-[#cfe2ff] to-[#b79bff]', 'from-[#c9f5d9] to-[#8fdcff]', 'from-[#ffe7a8] to-[#ffb27a]', 'from-[#e7d3ff] to-[#ff9fc4]'].map(c => <div key={c} className={`h-20 rounded-xl bg-linear-to-br ${c}`} />)}</div>
    </div>
  );
}

function Gauges() {
  const [on, setOn] = useState(false), ref = useRef(null);
  useEffect(() => { const o = new IntersectionObserver(([e]) => e.isIntersecting && setOn(true), { threshold: 0.4 }); o.observe(ref.current); return () => o.disconnect(); }, []);
  return (
    <div ref={ref} className="grid grid-cols-2 gap-x-8 gap-y-5">
      {[[Monitor, 'Wide', '#2f7bff'], [Laptop, 'Desktop', '#8b4dff'], [Tablet, 'Tablet', '#ff5d8f'], [Smartphone, 'Phone', '#ff9f1c']].map(([Icon, label, color]) => (
        <div key={label} className="flex flex-col items-center gap-2 text-sm font-medium">
          <AnimatedCircularProgressBar value={on ? 100 : 0} gaugePrimaryColor={color} gaugeSecondaryColor="#ffffff" className="size-20 text-base" />
          <span className="flex items-center gap-1.5"><Icon className="size-4" style={{ color }} aria-hidden="true" />{label}</span>
        </div>
      ))}
    </div>
  );
}

const KEPT = [['Hover states', MousePointer2, 'pink'], ['Media queries', Tablet, 'blue'], ['Colour variables', Palette, 'violet'], ['Web fonts', Type, 'amber'], ['Animations', Sparkles, 'coral'], ['Local images', FolderDown, 'green']];
const Kept = ({ label, icon: Icon, tint }) => <div className="flex items-center gap-3 rounded-2xl bg-white p-3 pr-6 shadow-sm"><Tile tint={tint} className="size-10 rounded-xl shadow-none"><Icon className="size-4.5" aria-hidden="true" /></Tile><span className="font-medium">{label}</span></div>;

// ---------- before and after ----------
const BEFORE = `<div class="css-x81kq2 sc-9fj2k">
  <div class="css-1v0aj7">
    <h1 class="css-9d2kf1">Build faster</h1>
    <div class="css-77xk1"><a
      class="bt-77xk1 css-0" href="/start"
      >Get started</a></div>
  </div>
</div>`;
const T = ({ c, children }) => <span style={{ color: c }}>{children}</span>;
function After() {
  const tag = '#ff8fb8', attr = '#ffc37a', str = '#8ef0b5', dim = '#8f88b8';
  const open = (t, cls) => <><T c={tag}>&lt;{t}</T> <T c={attr}>class</T>=<T c={str}>"{cls}"</T></>;
  return <>
    <T c={dim}>{'<!-- Hero -->\n'}</T>{open('section', 'hero')}<T c={tag}>{'>\n'}</T>
    {'  '}{open('h1', 'hero-title')}<T c={tag}>&gt;</T>Build faster<T c={tag}>{'</h1>\n'}</T>
    {'  '}{open('a', 'hero-button')} <T c={attr}>href</T>=<T c={str}>"/start"</T><T c={tag}>&gt;</T>Get started<T c={tag}>{'</a>\n</section>\n\n'}</T>
    <T c="#c9a2ff">.hero-button:hover</T>{' {\n  '}<T c="#7fb4ff">background</T>: <T c={attr}>var(--brand)</T>{';\n}'}
  </>;
}
function Code({ title, icon: Icon, children, glow }) {
  return (
    <figure className={cn('relative overflow-hidden rounded-2xl border', glow ? 'border-white/20 bg-white/10 shadow-[0_30px_90px_-30px_rgba(177,76,255,0.8)] backdrop-blur' : 'border-white/10 bg-black/25 text-white/45')}>
      <figcaption className="flex items-center gap-2 border-b border-white/10 px-5 py-3.5 text-sm font-medium"><Icon className="size-4" aria-hidden="true" />{title}</figcaption>
      <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-6"><code>{children}</code></pre>
      {glow && <BorderBeam size={200} duration={8} borderWidth={2} colorFrom="#58c4ff" colorTo="#ff5d8f" />}
    </figure>
  );
}

const Orb = ({ name }) => <span className="grid size-full place-items-center rounded-2xl bg-white shadow-[0_8px_24px_-8px_rgba(64,32,160,0.35)] ring-1 ring-black/5"><Logo name={name} className="size-[58%]" /></span>;

export default function Landing() {
  const { moving, toggle } = useMotionChoice();
  return (
    <div className="overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-black/5 bg-white/70 backdrop-blur-xl">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5" aria-label="Main">
          <Brand />
          <div className="flex items-center gap-5 text-sm">
            <a href="#how" className="hidden text-ink/70 hover:text-ink sm:block">How it works</a>
            <a href="#features" className="hidden text-ink/70 hover:text-ink sm:block">What you get</a>
            <button onClick={toggle} aria-label={moving ? 'Stop animations' : 'Play animations'} title={moving ? 'Stop animations' : 'Play animations'} className="grid size-9 place-items-center rounded-lg text-ink/70 hover:bg-black/5 hover:text-ink">{moving ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
            <a href="/studio" className="rounded-lg bg-ink px-4 py-2 font-medium text-white hover:bg-ink/85">Open studio</a>
          </div>
        </nav>
      </header>
      <main>
        <section className="relative -mt-16 px-5 pt-40 pb-24 text-center sm:pt-52">
          <Mesh className="bottom-40" />
          <div className="relative">
            <h1 className="mx-auto max-w-4xl text-5xl leading-[1.02] font-semibold tracking-[-0.045em] text-balance sm:text-[5.25rem]">Any web page, as <AuroraText colors={['#2f7bff', '#8b4dff', '#ff3d81', '#ff7a1c']}>code you can read</AuroraText></h1>
            <div className="mt-12"><UrlForm id="hero-url" /></div>
            <div className="mt-20"><StudioMock moving={moving} /></div>
          </div>
        </section>

        <section aria-labelledby="can" className="pb-28">
          <h2 id="can" className="mb-10 px-5 text-center text-4xl font-semibold tracking-[-0.03em] text-balance sm:text-5xl">What RECODE can do</h2>
          <div className="fade-x space-y-2">
            {[CAN.slice(0, 5), CAN.slice(5)].map((row, i) => (
              <Marquee key={i} reverse={i === 1} pauseOnHover className="[--duration:45s]">
                {row.map(item => <CanCard key={item[1]} item={item} />)}
              </Marquee>
            ))}
          </div>
        </section>

        <section id="how" className="scroll-mt-16 px-3 sm:px-5">
          <div className="mx-auto max-w-7xl rounded-[2.5rem] bg-linear-to-br from-[#e4efff] via-[#f1e8ff] to-[#ffe9ee] px-5 py-20 sm:px-12 sm:py-24">
            <Heading center title="Everything on the page, sorted into clean files">RECODE opens the page in Chrome, reads how each part is built, and writes it again as plain code. Trackers stay behind.</Heading>
            <div className="mt-14"><Flow moving={moving} /></div>
          </div>
        </section>

        <section id="features" className="scroll-mt-16 px-5 py-28">
          <div className="mx-auto max-w-6xl">
            <Heading title="Looks the same, scrolls the same, reads better">The result is checked against the original before you see it.</Heading>
            <div className="mt-14 grid gap-5 lg:grid-cols-6">
              <Feature className="bg-linear-to-br from-[#1a1140] via-[#35177a] to-[#7a2bd1] text-white lg:col-span-4" title="Watch it work" text="Every step is shown while the page is converted.">
                <Terminal className="max-w-full border-white/15 bg-black/35 text-white [&_*]:border-white/10">
                  <TypingAnimation className="font-mono text-[#9cc8ff]" duration={35}>recode https://example.com</TypingAnimation>
                  {LOG.map(([t, c]) => <AnimatedSpan key={t} className={cn('font-mono whitespace-normal', c)}>{t}</AnimatedSpan>)}
                </Terminal>
              </Feature>
              <Feature className="bg-linear-to-br from-[#ffe3ec] to-[#ffd9b8] lg:col-span-2" title="Headers that hide" text="Sticky, shrinking and hiding bars come back as a short script."><ScrollDemo /></Feature>
              <Feature className="bg-linear-to-br from-[#dcebff] to-[#e6dcff] lg:col-span-3" title="Compared at four sizes" text="Screenshots of both pages are compared pixel by pixel. You get a score for each, like this example."><Gauges /></Feature>
              <Feature className="bg-linear-to-br from-[#d8f7e4] to-[#d3f0ff] lg:col-span-3" title="The details survive" text="Not only the layout. These are written out as normal CSS too.">
                <div className="h-64 w-full max-w-xs overflow-hidden">{moving ? <AnimatedList delay={1400} className="gap-2.5">{KEPT.map(([label, icon, tint]) => <Kept key={label} {...{ label, icon, tint }} />)}</AnimatedList> : <div className="space-y-2.5">{KEPT.slice(0, 4).map(([label, icon, tint]) => <Kept key={label} {...{ label, icon, tint }} />)}</div>}</div>
              </Feature>
            </div>
          </div>
        </section>

        <section className="relative overflow-hidden bg-[#120a2e] px-5 py-28 text-white">
          <Mesh className="opacity-45" />
          {moving && <Particles className="absolute inset-0" quantity={70} color="#ffffff" size={0.5} />}
          <div className="relative mx-auto max-w-6xl">
            <Heading light title="Names that say what things are">Generated class names and empty wrappers go. What comes back has sections, comments and one stylesheet you can edit.</Heading>
            <div className="mt-14 grid items-center gap-6 md:grid-cols-2"><Code title="Before" icon={Braces}>{BEFORE}</Code><Code title="After" icon={Wand2} glow={moving}><After /></Code></div>
          </div>
        </section>

        <section className="px-5 py-28">
          <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-2">
            <Heading title="Plain files that open anywhere">No framework and no build step. Open the folder in your editor, change a colour, and refresh.</Heading>
            <div className="grid h-[23rem] place-items-center sm:h-[28rem]"><div className="relative flex size-[28rem] shrink-0 scale-[0.78] items-center justify-center justify-self-center max-sm:-mx-16 sm:scale-100">
              <div className="absolute size-72 rounded-full bg-linear-to-br from-[#9cc5ff] via-[#d3b0ff] to-[#ffb3c9] opacity-60 blur-3xl" aria-hidden="true" />
              <span className="z-10 grid size-20 place-items-center rounded-3xl bg-linear-to-br from-[#2f7bff] via-[#8b4dff] to-[#ff5d8f] text-white shadow-xl"><CodeXml className="size-9" aria-hidden="true" /></span>
              <OrbitingCircles iconSize={58} radius={180} duration={40}><Orb name="chrome" /><Orb name="vscode" /><Orb name="figma" /><Orb name="react" /><Orb name="wordpress" /><Orb name="tailwind" /></OrbitingCircles>
              <OrbitingCircles iconSize={52} radius={105} duration={26} reverse><Orb name="html" /><Orb name="css" /><Orb name="js" /></OrbitingCircles>
            </div></div>
          </div>
        </section>

        <section className="px-3 pb-5 sm:px-5">
          <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2.5rem] px-5 py-28 text-center">
            <Mesh className="strong" />
            <div className="relative"><h2 className="text-4xl font-semibold tracking-[-0.035em] text-balance sm:text-6xl">Try it on your own page</h2><div className="mt-10"><UrlForm id="end-url" /></div></div>
          </div>
        </section>
      </main>
      <footer className="px-5 py-8"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 text-sm"><Brand /><p className="text-muted">Convert pages you own or have permission to copy.</p></div></footer>
    </div>
  );
}
