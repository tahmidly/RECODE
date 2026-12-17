// Who is signed in. Shared by the landing page and the app. Clerk is only loaded when it is needed.
let config = null, clerk = null;

export const getConfig = () => (config ||= fetch('/api/config').then(r => r.json()).catch(e => { config = null; throw e; }));

function loadClerk() {
  return (clerk ||= (async () => {
    const { clerkKey } = await getConfig();
    if (!clerkKey) throw new Error('Google sign-in is not connected yet. Add the Clerk keys to the .env file.');
    const { Clerk } = await import('@clerk/clerk-js');
    const c = new Clerk(clerkKey);
    await c.load({ signInUrl: '/sign-in', signUpUrl: '/sign-in', afterSignOutUrl: '/' });
    return c;
  })().catch(e => { clerk = null; throw e; }));
}

// Clerk's session cookie lives for a minute. This renews it before the server is asked.
const maybeSignedIn = () => /(^|;\s*)__client_uat\w*=[1-9]/.test(document.cookie);
export async function freshen() {
  if (!clerk && !maybeSignedIn()) return;
  try { const c = await loadClerk(); await c.session?.getToken(); } catch { /* the server then treats this visit as signed out */ }
}

export async function getMe(full = false) {
  await freshen();
  const res = await fetch(`/api/me${full ? '?full' : ''}`);
  if (!res.ok) throw new Error('Could not load your account');
  return res.json();
}

// Only addresses on this site, so a link cannot send people elsewhere after signing in.
export const safeNext = (value, fallback = '/account') => { try { const u = new URL(value, location.origin); return value && u.origin === location.origin ? u.pathname + u.search + u.hash : fallback; } catch { return fallback; } };

export async function signInWithGoogle(next) {
  const c = await loadClerk();
  if (c.user) { location.href = next; return; }
  await c.client.signIn.authenticateWithRedirect({ strategy: 'oauth_google', redirectUrl: '/sso-callback', redirectUrlComplete: next });
}
export async function finishSignIn() {
  const c = await loadClerk();
  await c.handleRedirectCallback({ signInFallbackRedirectUrl: '/account', signUpFallbackRedirectUrl: '/account' }, to => { location.href = to; return Promise.resolve(); });
}
export async function signOut() { const c = await loadClerk(); await c.signOut({ redirectUrl: '/' }); }

export const initials = name => (name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
export const leftText = me => (me.left === null ? 'No limits' : `${me.left} of ${me.designs} design${me.designs === 1 ? '' : 's'} left`);
