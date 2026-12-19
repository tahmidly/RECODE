// The round profile badge in the landing page's top bar. Built to public/assets/landing-account.js.
// The picture shows at once from a small cookie; the plan is filled in when the server answers.
import { fromPage, getMe, initials, knownPerson, leftText, signOut } from './lib/account.js';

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

// A link from a friend (/r/<code>): the server puts the friend's first name in the page, and a slim bar says what they get.
const invite = fromPage('invite');
// The page itself is kept by caches and sets no cookie, so this small call remembers the invite for the sign-in.
if (invite?.code || invite?.name) fetch('/api/ref', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: location.pathname.split('/')[2] || '' }) }).catch(() => {});
if (invite?.name && !known) {
  document.head.append(el('style', { textContent: '.invite-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 16px;padding:10px 16px;background:#2ef58e;color:#03140a;font:500 14px/1.4 var(--font-main,system-ui,sans-serif);text-align:center}.invite-bar a{padding:6px 14px;border-radius:999px;background:#03140a;color:#2ef58e;font-weight:600;white-space:nowrap}' }));
  document.body.prepend(el('div', { className: 'invite-bar', role: 'status' },
    el('span', { textContent: `${invite.name} gave you ${invite.gift || 3} free builds. Sign in with Google to claim them.` }),
    el('a', { href: '/sign-in?mode=register', textContent: 'Claim my builds' })));
}
