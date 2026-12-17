const element1 = document.querySelector('.header');
const element2 = document.querySelector('.image.image-2');
// How visible it is along the page: [part of the page that was read, opacity]
const element2Fade = [[0, 1], [0.05, 1], [0.1, 0.59], [0.15, 0.21], [0.2, 0.05], [0.3, 0.02], [0.5, 0.15], [0.75, 0.25], [1, 0.02]];
let lastY = scrollY;

// The value at a point between two steps of a list.
function between(steps, at) {
  const i = Math.max(1, steps.findIndex(([part]) => part >= at)), [a, from] = steps[i - 1], [b, to] = steps[i];
  return from + (to - from) * Math.min(1, Math.max(0, (at - a) / (b - a)));
}

function onScroll() {
  const y = scrollY;

  // Changes its look after 840px, and changes back above 780px.
  if (y > 840) element1.classList.add('is-scrolled');
  else if (y <= 780) element1.classList.remove('is-scrolled');

  // Fades along the page.
  element2.style.opacity = between(element2Fade, y / Math.max(1, document.documentElement.scrollHeight - innerHeight));

  if (Math.abs(y - lastY) > 4) lastY = y;
}

addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ---------- Address boxes: hand the page over to the studio ----------
function openStudio(form, value) {
  const note = form.querySelector('.convert-error');
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
    if (!/^https?:$/.test(url.protocol) || !/\.|localhost/.test(url.hostname)) throw new Error();
    sessionStorage.setItem('recode-url', url.href);
    location.href = '/studio';
  } catch {
    if (note) { note.textContent = 'Enter a full page address, for example example.com'; note.hidden = false; }
    form.querySelector('input').focus();
  }
}
for (const form of document.querySelectorAll('.convert-form, .footer-form')) {
  form.addEventListener('submit', e => { e.preventDefault(); openStudio(form, form.querySelector('input').value.trim()); });
  form.addEventListener('input', () => { const note = form.querySelector('.convert-error'); if (note) note.hidden = true; });
}
for (const link of document.querySelectorAll('[data-convert]')) link.addEventListener('click', e => {
  e.preventDefault();
  scrollTo({ top: 0, behavior: 'smooth' });
  document.querySelector('#page-url').focus({ preventScroll: true });
});

// ---------- Start things when they come into view ----------
const seen = new IntersectionObserver(list => {
  for (const { target, isIntersecting } of list) if (isIntersecting) { target.classList.add('in-view'); seen.unobserve(target); }
}, { threshold: 0.2 });
const blocks = 'h2, h3:not(.plan h3), .plan, .sgch, .sg-bar-col, .stack-29, [class*="card-card"], .common-content:has(> .text-7)';
for (const block of document.querySelectorAll(blocks)) { if (block.matches('.card-row-2 > *')) continue; if (block.matches('.sg-bar-col') || !block.closest('[aria-hidden]')) { block.classList.add('reveal'); seen.observe(block); } }

// ---------- Three steps that take turns ----------
const steps = [...document.querySelectorAll('.sgst-step')], captions = [...document.querySelectorAll('.sgst-capi')], panels = [0, 1, 2].map(i => document.querySelector(`#sg-pn-${i}`));
const stepBox = steps[0].parentElement.parentElement;
let step = 0, timer = 0;
function showStep(i) {
  step = i;
  for (const list of [steps, captions, panels]) list.forEach((el, k) => el.classList.toggle('on', k === i));
  steps.forEach((s, k) => s.setAttribute('aria-selected', k === i));
}
function play() { clearInterval(timer); timer = setInterval(() => showStep((step + 1) % 3), 6000); }
steps.forEach((s, i) => s.addEventListener('click', () => { clearInterval(timer); stepBox.classList.add('still'); showStep(i); }));
showStep(0);
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) new IntersectionObserver(([e]) => (e.isIntersecting && !stepBox.classList.contains('still') ? play() : clearInterval(timer)), { threshold: 0.3 }).observe(stepBox);
else stepBox.classList.add('still');

// ---------- Questions ----------
const answers = {
  'How is the match measured?': 'Both pages are photographed at four screen sizes and compared pixel by pixel, then again at eight scroll positions. The report marks every pixel that differs.',
  'Do buttons, forms and menus work?': 'Links, hover states and headers that change on scroll work. Sliders, menus and forms look right but need your own script, because the original scripts are not copied.',
  'Which websites work?': 'Most public pages, whatever they were made with. Pages that need a login or block automated visits stop with a message and do not count. Only copy pages you own or have permission to use.',
  'Is my work private?': 'Your designs belong to your account and are not shown to other users. Without an account they belong to the browser you made them in, so sign in if you want to keep them.',
  'How long does a page take?': 'Usually one to two minutes. Long pages with many moving parts take the longest, because they are scrolled and compared at every size.',
  'How do I pay?': 'Choose a plan, send the amount with bKash Send Money and enter the transaction ID. Your plan opens when we have checked the payment, and lasts 30 days. Nothing renews by itself.',
};
const firstAnswer = document.querySelector('.text-46').closest('.stack-72');
for (const title of document.querySelectorAll('.subtitle-10')) {
  const item = title.closest('[tabindex]'), text = answers[title.textContent.trim()];
  if (text) { const a = firstAnswer.cloneNode(true); a.querySelector('p').textContent = text; item.append(a); }
  item.classList.add('question'); item.setAttribute('role', 'button');
  const open = on => { item.classList.toggle('open', on); item.setAttribute('aria-expanded', on); };
  open(!text);
  item.addEventListener('click', () => open(!item.classList.contains('open')));
  item.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.click(); } });
}

// ---------- Developers and designers ----------
const people = {
  'For developers': ['Start from a finished layout instead of an empty file.', 'Class names that say what things are', 'A comment above every section', 'Hover, focus and phone styles kept'],
  'For designers': ['Take a page you like working on and try your own ideas on it.', 'Change a brand colour in one place', 'See every edit straight away', 'Check tablet and phone side by side'],
};
const heads = document.querySelectorAll('.card-title-2'), intros = document.querySelectorAll('.card-text-4'), points = document.querySelectorAll('.card-text-5');
// The page holds the tabs twice, for wide and for small screens. Both always show the same choice.
const tabs = [...document.querySelectorAll('.card-row-2 > .card-card')].map(el => ({ el, text: el.querySelector('.card-text'), name: el.textContent.trim() }));
function showPeople(name) {
  for (const { el, text, name: own } of tabs) {
    const on = own === name;
    el.classList.toggle('card-card-2', on); el.classList.toggle('card-card-3', !on);
    text.classList.toggle('card-text-2', on); text.classList.toggle('card-text-3', !on);
    el.setAttribute('aria-pressed', on);
  }
  const [intro, ...list] = people[name];
  heads.forEach(h => { h.textContent = name; });
  intros.forEach(p => { p.textContent = intro; });
  points.forEach((p, i) => { p.textContent = list[i % 3]; });
}
for (const { el, name } of tabs) {
  el.tabIndex = 0; el.setAttribute('role', 'button');
  el.addEventListener('click', () => showPeople(name));
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showPeople(name); } });
}
showPeople('For developers');

// ---------- Menu on small screens ----------
const burger = document.querySelector('.header-row-5');
if (burger) {
  const menu = document.createElement('nav'); menu.className = 'small-menu'; menu.hidden = true; menu.setAttribute('aria-label', 'Menu');
  menu.innerHTML = '<a href="#how">How it works</a><a href="#features">Features</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a><a href="/studio">Open studio</a>';
  document.querySelector('.header').append(menu);
  burger.setAttribute('role', 'button'); burger.setAttribute('aria-label', 'Menu'); burger.setAttribute('aria-expanded', 'false');
  const toggle = on => { menu.hidden = !on; burger.setAttribute('aria-expanded', on); };
  burger.addEventListener('click', () => toggle(menu.hidden));
  burger.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(menu.hidden); } });
  menu.addEventListener('click', () => toggle(false));
}
