// The round profile badge in the landing page's top bar. Built to public/assets/landing-account.js.
import { getConfig, getMe, initials, leftText, signOut } from './lib/account.js';

const slot = document.querySelector('[data-account]');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

function show(me, local) {
  if (!me.user) { slot.hidden = false; return; }
  const face = () => (me.user.image ? el('img', { src: me.user.image, alt: '', referrerPolicy: 'no-referrer' }) : el('span', { textContent: initials(me.user.name) }));
  const button = el('button', { type: 'button', className: 'account-badge' }, face());
  button.setAttribute('aria-label', `Account of ${me.user.name}`); button.setAttribute('aria-expanded', 'false');
  const menu = el('div', { className: 'account-menu', hidden: true },
    el('div', { className: 'account-who' }, el('strong', { textContent: me.user.name, translate: false }), el('span', { textContent: me.user.email, translate: false })),
    el('div', { className: 'account-plan' }, el('span', { textContent: `${me.planName} plan` }), el('span', { textContent: leftText(me) })),
    el('a', { href: '/account', textContent: 'New build' }), el('a', { href: '/account/designs', textContent: 'Designs' }), el('a', { href: '/account/profile', textContent: 'Account' }));
  if (!local) menu.append(el('button', { type: 'button', textContent: 'Sign out', onclick: () => signOut() }));
  const toggle = on => { menu.hidden = !on; button.setAttribute('aria-expanded', on); };
  button.onclick = () => toggle(menu.hidden);
  document.addEventListener('click', e => { if (!slot.contains(e.target)) toggle(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { toggle(false); button.focus(); } });
  slot.replaceChildren(button, menu); slot.hidden = false;
}

Promise.all([getMe(), getConfig()]).then(([me, config]) => show(me, config.local)).catch(() => { slot.hidden = false; });
