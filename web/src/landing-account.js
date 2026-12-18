// The round profile badge in the landing page's top bar. Built to public/assets/landing-account.js.
// The picture shows at once from a small cookie; the plan is filled in when the server answers.
import { getMe, initials, knownPerson, leftText, signOut } from './lib/account.js';

const slot = document.querySelector('[data-account]');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

function badge(person) {
  const face = el('span', { textContent: initials(person.name) });
  if (person.image) face.replaceChildren(el('img', { src: person.image, alt: '', referrerPolicy: 'no-referrer', onerror() { this.remove(); } }));
  const button = el('button', { type: 'button', className: 'account-badge' }, face);
  button.setAttribute('aria-label', `Account of ${person.name}`); button.setAttribute('aria-expanded', 'false');
  const who = el('div', { className: 'account-who' }, el('strong', { textContent: person.name, translate: false })), plan = el('div', { className: 'account-plan', hidden: true });
  const menu = el('div', { className: 'account-menu', hidden: true }, who, plan,
    el('a', { href: '/account', textContent: 'New build' }), el('a', { href: '/account/designs', textContent: 'Designs' }), el('a', { href: '/account/profile', textContent: 'Account' }),
    el('button', { type: 'button', textContent: 'Sign out', onclick: () => signOut() }));
  const toggle = on => { menu.hidden = !on; button.setAttribute('aria-expanded', on); };
  button.onclick = () => toggle(menu.hidden);
  document.addEventListener('click', e => { if (!slot.contains(e.target)) toggle(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { toggle(false); button.focus(); } });
  slot.replaceChildren(button, menu); slot.hidden = false;
  return me => {
    who.append(el('span', { textContent: me.user.email, translate: false }));
    plan.replaceChildren(el('span', { textContent: `${me.planName} plan` }), el('span', { textContent: leftText(me) })); plan.hidden = false;
  };
}

const known = knownPerson();
const fill = known ? badge(known) : (slot.hidden = false, null);
getMe().then(me => {
  if (!me.user) { if (known) { slot.replaceChildren(el('a', { className: 'account-sign-in', href: '/sign-in?mode=sign-in', textContent: 'Sign in' })); } return; }
  (fill || badge(me.user))(me);
}).catch(() => {});
