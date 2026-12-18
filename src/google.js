// Sign-in with Google, straight from this server. No other service and no script from outside.
// Google sends the person back with a code, this server swaps it for their name and email, and keeps a session in its own database.
import { createHash, randomBytes } from 'node:crypto';

const GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth', TOKEN = 'https://oauth2.googleapis.com/token';
const SESSION = 'recode_session', TRIP = 'recode_signin', WHO = 'recode_who';
const random = n => randomBytes(n).toString('base64url');
const readCookie = (req, name) => new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie || '')?.[1];
// Only addresses on this site, so a link cannot send people elsewhere after signing in.
const safeNext = next => (typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/account');

export function googleAuth({ clientId, clientSecret, appUrl, adminEmail, store, fetch = globalThis.fetch }) {
  const on = !!(clientId && clientSecret), home = new URL(appUrl), back = new URL('/auth/google/callback', home).href;
  const owners = new Set((adminEmail || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean)); // they get the Owner plan
  const cookie = (name, value, age, { readable = false } = {}) => `${name}=${value}; Path=/; Max-Age=${age}; SameSite=Lax${readable ? '' : '; HttpOnly'}${home.protocol === 'https:' ? '; Secure' : ''}`;
  // Name and picture without the email, readable by the pages, so the profile picture shows before anything is loaded.
  const whoCookie = u => cookie(WHO, Buffer.from(JSON.stringify({ name: u.name, image: u.image })).toString('base64url'), 60 * 86400, { readable: true });
  const go = (res, to, cookies = []) => { res.writeHead(302, { location: to, 'set-cookie': cookies, 'cache-control': 'no-store' }); res.end(); };
  const fail = (res, why) => go(res, `/sign-in?error=${why}`, [cookie(TRIP, '', 0)]);

  async function finish(req, res, url) {
    const [state, verifier, next] = (readCookie(req, TRIP) || '').split('.');
    if (url.searchParams.get('error')) return fail(res, 'cancelled');
    if (!state || state !== url.searchParams.get('state') || !url.searchParams.get('code')) return fail(res, 'expired');
    const answer = await fetch(TOKEN, {
      method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: url.searchParams.get('code'), client_id: clientId, client_secret: clientSecret, redirect_uri: back, grant_type: 'authorization_code', code_verifier: verifier }),
    }).then(r => r.json()).catch(() => ({}));
    // The token comes straight from Google over https, so its content can be read without checking the signature.
    let p = {}; try { p = JSON.parse(Buffer.from(answer.id_token.split('.')[1], 'base64url').toString('utf8')); } catch { return fail(res, 'google'); }
    const fresh = p.aud === clientId && ['https://accounts.google.com', 'accounts.google.com'].includes(p.iss) && p.exp * 1000 > Date.now();
    if (!fresh || !p.sub) return fail(res, 'google');
    if (p.email_verified !== true || !p.email) return fail(res, 'email');
    const user = { google: p.sub, email: p.email, name: (p.name || p.email.split('@')[0]).slice(0, 80), image: typeof p.picture === 'string' && p.picture.startsWith('https://') ? p.picture : '' };
    const token = store.newSession(store.signIn(user));
    go(res, safeNext(Buffer.from(next || '', 'base64url').toString('utf8')), [cookie(SESSION, token, 60 * 86400), whoCookie(user), cookie(TRIP, '', 0)]);
  }

  return {
    on,
    async user(req) {
      const token = readCookie(req, SESSION), u = token && store.sessionUser(token);
      return u ? { ...u, admin: owners.has(u.email.toLowerCase()) } : null;
    },
    // /auth/google, /auth/google/callback and /auth/sign-out. Answers false for other addresses.
    async handle(req, res, url) {
      const path = url.pathname;
      if (path === '/auth/sign-out' && req.method === 'POST') {
        const token = readCookie(req, SESSION); if (token) store.endSession(token);
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'set-cookie': [cookie(SESSION, '', 0), cookie(WHO, '', 0, { readable: true })] });
        res.end('{"ok":true}'); return true;
      }
      if (req.method !== 'GET') return false;
      if (path === '/auth/google') {
        if (!on) { fail(res, 'off'); return true; }
        const state = random(16), verifier = random(32), next = Buffer.from(safeNext(url.searchParams.get('next'))).toString('base64url');
        const to = new URL(GOOGLE);
        to.search = new URLSearchParams({ client_id: clientId, redirect_uri: back, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account', code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
        go(res, to.href, [cookie(TRIP, `${state}.${verifier}.${next}`, 600)]); return true;
      }
      if (path === '/auth/google/callback') { if (!on) fail(res, 'off'); else await finish(req, res, url); return true; }
      return false;
    },
  };
}
