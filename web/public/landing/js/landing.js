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

// The English text of an element, also while the page is shown in Bangla
const source = el => window.recodeLang.source(el);

// ---------- Address box: the dashboard goes on with it after signing in ----------
function build(form, value) {
  const note = form.querySelector('.convert-error');
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
    if (!/^https?:$/.test(url.protocol) || !/\.|localhost/.test(url.hostname)) throw new Error();
    sessionStorage.setItem('recode-url', url.href);
    location.href = '/account';
  } catch {
    if (note) { note.textContent = 'Enter a full page address, for example example.com'; note.hidden = false; }
    form.querySelector('input').focus();
  }
}
for (const form of document.querySelectorAll('.footer-form')) {
  form.insertAdjacentHTML('beforeend', '<p class="convert-error" role="alert" hidden></p>');
  form.addEventListener('submit', e => { e.preventDefault(); build(form, form.querySelector('input').value.trim()); });
  form.addEventListener('input', () => { const note = form.querySelector('.convert-error'); if (note) note.hidden = true; });
}

// ---------- Start things when they come into view ----------
const seen = new IntersectionObserver(list => {
  for (const { target, isIntersecting } of list) if (isIntersecting) { target.classList.add('in-view'); seen.unobserve(target); }
}, { threshold: 0.2 });
for (const block of document.querySelectorAll('h2, h3:not(.plan h3, .hood h3), .plan, .sgch, [class*="card-card"]')) if (block.matches('.sgch') || !block.closest('[aria-hidden]')) { block.classList.add('reveal'); seen.observe(block); }

// ---------- Questions ----------
const answers = {
  'Do buttons, forms and menus work?': 'Links and hover effects work. Menus, sliders and forms look right, but you add your own script to make them run.',
  'Which websites work?': 'Most public websites. Pages behind a login do not work. Only use pages that are yours or that you may copy.',
  'Is my work private?': 'Yes. Only you see the designs in your account.',
  'How do I pay?': 'Pick a plan, send the money with bKash and enter the transaction ID. We check it and open your plan. Nothing renews by itself.',
};
const openQuestion = (item, on) => { item.classList.toggle('open', on); item.setAttribute('aria-expanded', on); };
const firstAnswer = document.querySelector('.text-46').closest('.stack-72');
for (const title of document.querySelectorAll('.subtitle-10')) {
  const item = title.closest('[tabindex]'), text = answers[source(title)];
  if (text) { const a = firstAnswer.cloneNode(true); a.querySelector('p').textContent = text; item.append(a); }
  item.classList.add('question'); item.setAttribute('role', 'button');
  openQuestion(item, !text);
  // Opening one question closes the others
  item.addEventListener('click', () => { const on = !item.classList.contains('open'); document.querySelectorAll('.question').forEach(q => openQuestion(q, q === item && on)); });
  item.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.click(); } });
}

// ---------- Under the hood: a heading opens its text and its picture ----------
const parts = [...document.querySelectorAll('.hood-item')], views = document.querySelectorAll('.hood-view');
parts.forEach((part, i) => part.querySelector('button').addEventListener('click', () => {
  parts.forEach((p, k) => { p.classList.toggle('on', k === i); p.querySelector('button').setAttribute('aria-expanded', k === i); views[k].classList.toggle('on', k === i); });
}));

// ---------- Menu on small screens ----------
const burger = document.querySelector('.header-row-5');
if (burger) {
  const menu = document.createElement('nav'); menu.className = 'small-menu'; menu.hidden = true; menu.setAttribute('aria-label', 'Menu');
  menu.innerHTML = '<a href="#how">How it works</a><a href="#features">Features</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a><a href="/account">Get started</a><a class="menu-sign-in" href="/sign-in">Sign in</a>';
  document.querySelector('.header').append(menu);
  burger.setAttribute('role', 'button'); burger.setAttribute('aria-label', 'Menu'); burger.setAttribute('aria-expanded', 'false');
  const toggle = on => { menu.hidden = !on; burger.setAttribute('aria-expanded', on); };
  burger.addEventListener('click', () => toggle(menu.hidden));
  burger.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(menu.hidden); } });
  menu.addEventListener('click', () => toggle(false));
}
