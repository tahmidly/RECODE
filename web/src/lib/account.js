// Who is signed in. Shared by the landing page and the app. Sign-in goes straight to Google through this server.
let config = null;

// The dashboard and the studio get their first data inside the page. Each part can be taken once.
const boot = typeof window !== 'undefined' && window.__BOOT__ ? window.__BOOT__ : {};
export const fromPage = key => { const value = boot[key]; delete boot[key]; return value; };
if (boot.config) config = Promise.resolve(boot.config);

export const getConfig = () => (config ||= fetch('/api/config').then(r => r.json()).catch(e => { config = null; throw e; }));

// Name and picture of the person who signed in on this browser, known before anything is loaded
export function knownPerson() {
  const raw = /(?:^|;\s*)recode_who=([^;]+)/.exec(document.cookie)?.[1];
  try { return raw ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))) : null; } catch { return null; }
}

export async function getMe(full = false) {
  const res = await fetch(`/api/me${full ? '?full' : ''}`);
  if (!res.ok) throw new Error('Could not load your account');
  return res.json();
}

// Only addresses on this site, so a link cannot send people elsewhere after signing in.
export const safeNext = (value, fallback = '/account') => { try { const u = new URL(value, location.origin); return value && u.origin === location.origin ? u.pathname + u.search + u.hash : fallback; } catch { return fallback; } };

// admin: the sign-in of the admin panel. Only the admin emails get in, and it always goes back to /admin.
export async function signInWithGoogle(next, admin = false) {
  const { google } = await getConfig();
  if (!google) throw new Error('Google sign-in is not connected yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the .env file.');
  location.href = admin ? '/auth/google?admin' : `/auth/google?next=${encodeURIComponent(safeNext(next))}`;
}
// Sends to /auth/... with the language the page shows, so the email with the code comes in the same language.
async function authPost(path, fields) {
  const lang = typeof window !== 'undefined' && window.recodeLang?.now === 'bn' ? 'bn' : 'en';
  const res = await fetch(`/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...fields, lang }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || 'That did not work. Try again.'), { wait: body.wait });
  return body;
}
// With an email and a password. kind: 'sign-in' or 'sign-up'. Throws the server's message when it does not work.
// Answers { verify: true, wait } when the email still has to be confirmed with the code that was just sent.
export const withPassword = (kind, fields) => authPost(kind, fields);
// The 6-digit code from the email. Starts the session when it is right.
export const confirmCode = (email, code) => authPost('verify', { email, code });
// Another code. Answers { wait }: the seconds until the next one may be asked for.
export const resendCode = email => authPost('resend', { email });
export async function signOut(to = '/') {
  await fetch('/auth/sign-out', { method: 'POST' }).catch(() => {});
  location.href = to;
}

export const initials = name => (name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
export const leftText = me => (me.left === null ? 'No limits' : me.bonus > 0 ? `${me.left} design${me.left === 1 ? '' : 's'} left with ${me.bonus} bonus` : `${me.left} of ${me.designs} design${me.designs === 1 ? '' : 's'} left${me.renews ? ' this month' : ''}`);
