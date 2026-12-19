// Signing in, straight from this server: with Google, or with an email and a password. No other service and no script from outside.
// A session is a random token in a private cookie. The database keeps only its hash.
// An account made with a password gets no session until its email is confirmed with a 6-digit code (src/mail.js sends it).
import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { createMail } from './mail.js';

const GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth', TOKEN = 'https://oauth2.googleapis.com/token';
const SESSION = 'recode_session', TRIP = 'recode_signin', WHO = 'recode_who', REF = 'recode_ref', DAYS = 60;
const random = n => randomBytes(n).toString('base64url');
const readCookie = (req, name) => new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie || '')?.[1];
// Only addresses on this site, so a link cannot send people elsewhere after signing in.
const safeNext = next => (typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/account');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// A code works for 15 minutes and for 5 wrong tries. A new one can be asked for after a minute, about 5 an hour per address.
const CODE_MINUTES = 15, CODE_TRIES = 5, CODE_GAP = 60;
const codeHash = (user, code) => createHash('sha256').update(`${user}:${code}`).digest('base64url');
const WRONG_CODE = 'The code is not right or has expired. Check the email, or ask for a new code.';

// Passwords are kept as scrypt hashes: scrypt$salt$hash
const derive = (password, salt) => new Promise((done, fail) => scrypt(password.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1 }, (e, key) => (e ? fail(e) : done(key))));
export const hashPassword = async password => { const salt = randomBytes(16); return `scrypt$${salt.toString('base64url')}$${(await derive(password, salt)).toString('base64url')}`; };
async function passwordMatches(password, stored) {
  const [kind, salt, hash] = (stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hash) { await derive(password, randomBytes(16)); return false; } // the same time as a real check
  const want = Buffer.from(hash, 'base64url'), got = await derive(password, Buffer.from(salt, 'base64url'));
  return want.length === got.length && timingSafeEqual(want, got);
}

// Few tries per address and minute, so passwords cannot be guessed and accounts not made by the thousand.
function limiter(most, minutes) {
  const tries = new Map();
  return key => {
    const now = Date.now(), list = (tries.get(key) || []).filter(t => now - t < minutes * 6e4);
    if (tries.size > 20000) tries.clear();
    if (list.length >= most) { tries.set(key, list); return false; }
    list.push(now); tries.set(key, list); return true;
  };
}

async function readBody(req) {
  let text = '';
  for await (const chunk of req) { text += chunk; if (text.length > 10000) throw Object.assign(new Error('Too long'), { status: 413 }); }
  try { return JSON.parse(text || '{}'); } catch { return {}; }
}

// mail: what sends the codes. Without one, codes go to the console when the app runs on this computer.
export function createSignIn({ clientId, clientSecret, appUrl, adminEmail, store, passwords = true, fetch = globalThis.fetch, mail = createMail({ local: ['localhost', '127.0.0.1'].includes(new URL(appUrl).hostname) }) }) {
  const google = !!(clientId && clientSecret), home = new URL(appUrl), back = new URL('/auth/google/callback', home).href;
  const owners = new Set((adminEmail || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean)); // they get the Owner plan
  const guesses = limiter(8, 15), newAccounts = limiter(5, 60), codesSent = limiter(5, 60), codeTries = limiter(30, 15);
  const ip = req => req.headers['cf-connecting-ip'] || req.socket?.remoteAddress || '';
  const cookie = (name, value, age, { readable = false } = {}) => `${name}=${value}; Path=/; Max-Age=${age}; SameSite=Lax${readable ? '' : '; HttpOnly'}${home.protocol === 'https:' ? '; Secure' : ''}`;
  // Name and picture without the email, readable by the pages, so the profile picture shows before anything is loaded.
  const whoCookie = u => cookie(WHO, Buffer.from(JSON.stringify({ name: u.name, image: u.image || '', at: Date.now() })).toString('base64url'), DAYS * 86400, { readable: true });
  const started = (id, u, viaGoogle = false) => [cookie(SESSION, store.newSession(id, viaGoogle), DAYS * 86400), whoCookie(u)];
  // Every browser gets a recode_guest id before sign-in (same as app.js), so the callback can tell which browser it is.
  const GUEST = /(?:^|;\s*)recode_guest=([0-9a-f-]{36})/;
  const guestOf = req => GUEST.exec(req.headers.cookie || '')?.[1];
  const go = (res, to, cookies = []) => { res.writeHead(302, { location: to, 'set-cookie': cookies, 'cache-control': 'no-store' }); res.end(); };
  const answer = (res, status, body, cookies = []) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'set-cookie': cookies }); res.end(JSON.stringify(body)); };
  const fail = (res, why, admin = false) => go(res, `${admin ? '/admin' : '/sign-in'}?error=${why}`, [cookie(TRIP, '', 0)]);

  async function fromGoogle(req, res, url) {
    // admin: started on /admin. Then only the admin emails get in, and no account is made for anyone else.
    const [state, verifier, next, mode] = (readCookie(req, TRIP) || '').split('.'), admin = mode === 'admin';
    if (url.searchParams.get('error')) return fail(res, 'cancelled', admin);
    if (!state || state !== url.searchParams.get('state') || !url.searchParams.get('code')) return fail(res, 'expired', admin);
    const reply = await fetch(TOKEN, {
      method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: url.searchParams.get('code'), client_id: clientId, client_secret: clientSecret, redirect_uri: back, grant_type: 'authorization_code', code_verifier: verifier }),
    }).then(r => r.json()).catch(() => ({}));
    // The token comes straight from Google over https, so its content can be read without checking the signature.
    let p = {}; try { p = JSON.parse(Buffer.from(reply.id_token.split('.')[1], 'base64url').toString('utf8')); } catch { return fail(res, 'google'); }
    const fresh = p.aud === clientId && ['https://accounts.google.com', 'accounts.google.com'].includes(p.iss) && p.exp * 1000 > Date.now();
    if (!fresh || !p.sub) return fail(res, 'google', admin);
    if (p.email_verified !== true || !p.email) return fail(res, 'email', admin);
    if (admin && !owners.has(p.email.toLowerCase())) return fail(res, 'denied', true);
    const user = { google: p.sub, email: p.email, name: (p.name || p.email.split('@')[0]).slice(0, 80), image: typeof p.picture === 'string' && p.picture.startsWith('https://') ? p.picture : '' };
    // recode_ref is the invite link this person came from. It only counts when this sign-in makes a new account, then it is used up.
    const seen = guestOf(req), guest = seen || randomUUID();
    go(res, safeNext(Buffer.from(next || '', 'base64url').toString('utf8')), [...started(store.signIn({ ...user, ref: admin ? null : readCookie(req, REF), browser: store.browserHash(guest) }), user, true), cookie(TRIP, '', 0), cookie(REF, '', 0), ...(seen ? [] : [cookie('recode_guest', guest, 31536000)])]);
  }

  // A new code by email. At most one a minute and about 5 an hour per address; inside that minute the last code still counts.
  // Answers the seconds until another code may be asked for. Throws when the email could not be sent.
  async function sendCode(u, lang, { first = false } = {}) {
    const last = store.emailCode(u.id), since = last ? last.age / 1000 : Infinity;
    if (since < CODE_GAP) return { wait: Math.ceil(CODE_GAP - since), sent: false };
    if (!codesSent(u.email.toLowerCase())) return { wait: CODE_GAP, sent: false, limited: true };
    const code = String(randomInt(0, 1e6)).padStart(6, '0');
    store.newCode(u.id, codeHash(u.id, code), CODE_MINUTES); // saved first, so two quick clicks send one email
    try { await mail.sendCode(u.email, code, lang); } catch (e) { if (first) store.dropNew(u.id); else store.forgetCode(u.id); console.error(`Sign-in code not sent: ${e.message}`); throw e; }
    return { wait: CODE_GAP, sent: true };
  }
  const language = body => (body.lang === 'bn' ? 'bn' : 'en');
  const NOT_SENT = 'The email with your code could not be sent. Try again in a few minutes, or continue with Google.';

  async function withPassword(req, res, kind) {
    const body = await readBody(req), email = String(body.email || '').trim().slice(0, 254), password = String(body.password || '');
    if (!EMAIL.test(email)) return answer(res, 400, { error: 'Enter a valid email address.' });
    if (password.length < 8 || password.length > 200) return answer(res, 400, { error: 'Use a password of at least 8 characters.' });
    if (kind === 'up') {
      // Only an email and a password: the name starts as the first part of the email.
      const name = (String(body.name || '').trim().replace(/\s+/g, ' ') || email.split('@')[0]).slice(0, 80);
      if (!newAccounts(ip(req))) return answer(res, 429, { error: 'Too many new accounts from here. Try again in an hour.' });
      const id = store.addPasswordUser({ email, name, password: await hashPassword(password) });
      if (!id) return answer(res, 409, { error: 'This email already has an account. Sign in instead.' });
      // No session yet: the email must be confirmed first. If the code cannot be sent, the account is not kept.
      try {
        const r = await sendCode({ id, email }, language(body), { first: true });
        if (!r.sent) { store.dropNew(id); return answer(res, 429, { error: 'Too many codes for this email. Try again in an hour.' }); }
        return answer(res, 200, { verify: true, wait: r.wait });
      } catch { return answer(res, 503, { error: NOT_SENT }); }
    }
    if (!guesses(`${ip(req)} ${email.toLowerCase()}`)) return answer(res, 429, { error: 'Too many tries. Wait 15 minutes, or continue with Google.' });
    const found = store.passwordOf(email);
    if (found && !found.password) { await passwordMatches(password, null); return answer(res, 401, { error: 'This account signs in with Google. Use Continue with Google.' }); }
    if (!found || !await passwordMatches(password, found.password)) return answer(res, 401, { error: 'The email or the password is not right.' });
    // The right password, but the email was never confirmed (also accounts made before codes existed): a code first, no session.
    if (!found.verified) {
      try { const { wait } = await sendCode(found, language(body)); return answer(res, 200, { verify: true, wait }); }
      catch { return answer(res, 503, { error: NOT_SENT }); }
    }
    return answer(res, 200, { ok: true }, started(found.id, found));
  }

  // The 6-digit code from the email. The same answer for a wrong code, an old one and an address without an account.
  async function confirmCode(req, res) {
    const body = await readBody(req), email = String(body.email || '').trim().slice(0, 254), code = String(body.code || '').replace(/\s+/g, '');
    if (!codeTries(ip(req))) return answer(res, 429, { error: 'Too many tries. Wait 15 minutes, or continue with Google.' });
    const u = EMAIL.test(email) ? store.unconfirmed(email) : null, c = u && store.emailCode(u.id);
    if (!u || !c?.hash || c.expired || c.tries >= CODE_TRIES || !/^\d{6}$/.test(code)) return answer(res, 400, { error: WRONG_CODE });
    const want = Buffer.from(c.hash, 'base64url'), got = Buffer.from(codeHash(u.id, code), 'base64url');
    if (want.length !== got.length || !timingSafeEqual(want, got)) { store.wrongCode(u.id); return answer(res, 400, { error: WRONG_CODE }); }
    const who = store.confirm(u.id);
    return answer(res, 200, { ok: true }, started(who.id, who));
  }

  // Another code. Only for an account that already got one after its password was given, so nobody can send codes to any address.
  async function resendCode(req, res) {
    const body = await readBody(req), email = String(body.email || '').trim().slice(0, 254);
    if (!codeTries(ip(req))) return answer(res, 429, { error: 'Too many tries. Wait 15 minutes, or continue with Google.' });
    const u = EMAIL.test(email) ? store.unconfirmed(email) : null;
    if (!u || !store.emailCode(u.id)) return answer(res, 200, { ok: true, wait: CODE_GAP }); // looks the same as a sent code
    try {
      const r = await sendCode(u, language(body));
      if (r.limited) return answer(res, 429, { error: 'Too many codes for this email. Try again in an hour.' });
      if (!r.sent) return answer(res, 429, { error: 'Wait a minute before asking for a new code.', wait: r.wait });
      return answer(res, 200, { ok: true, wait: r.wait });
    } catch { return answer(res, 503, { error: NOT_SENT }); }
  }

  return {
    on: true, google, passwords, // passwords: email and password sign-in is open
    owner: u => !!u.verified && owners.has(u.email.toLowerCase()), // has the Owner plan through ADMIN_EMAIL
    async user(req) {
      const token = readCookie(req, SESSION), u = token && store.sessionUser(token);
      // An email that was never confirmed is not signed in: such an account cannot build or pay, and is asked for a code at its next sign-in.
      if (u && !u.verified) return null;
      // admin: has the Owner plan. panel: may open the admin panel, which needs a Google sign-in.
      return u ? { ...u, admin: u.verified && owners.has(u.email.toLowerCase()), panel: u.viaGoogle && u.verified && owners.has(u.email.toLowerCase()) } : null;
    },
    // Everything under /auth/. Answers false for other addresses.
    async handle(req, res, url) {
      const path = url.pathname;
      if (req.method === 'POST') {
        if (path === '/auth/sign-out') {
          const token = readCookie(req, SESSION); if (token) store.endSession(token);
          answer(res, 200, { ok: true }, [cookie(SESSION, '', 0), cookie(WHO, '', 0, { readable: true })]); return true;
        }
        if (path === '/auth/sign-in' || path === '/auth/sign-up') { if (!passwords) { answer(res, 403, { error: 'Sign in with Google.' }); return true; } await withPassword(req, res, path.endsWith('up') ? 'up' : 'in'); return true; }
        if (path === '/auth/verify') { await confirmCode(req, res); return true; }
        if (path === '/auth/resend') { await resendCode(req, res); return true; }
        if (path === '/auth/password') {
          const me = await this.user(req), password = String((await readBody(req)).password || '');
          if (!me) answer(res, 401, { error: 'Sign in first.' });
          else if (password.length < 8 || password.length > 200) answer(res, 400, { error: 'Use a password of at least 8 characters.' });
          else { store.setPassword(me.id, await hashPassword(password)); answer(res, 200, { ok: true }); }
          return true;
        }
        return false;
      }
      if (req.method !== 'GET') return false;
      if (path === '/auth/google') {
        if (!google) { fail(res, 'off'); return true; }
        const state = random(16), verifier = random(32), admin = url.searchParams.has('admin'), next = Buffer.from(admin ? '/admin' : safeNext(url.searchParams.get('next'))).toString('base64url');
        const to = new URL(GOOGLE);
        to.search = new URLSearchParams({ client_id: clientId, redirect_uri: back, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account', code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
        go(res, to.href, [cookie(TRIP, `${state}.${verifier}.${next}${admin ? '.admin' : ''}`, 600), ...(guestOf(req) ? [] : [cookie('recode_guest', randomUUID(), 31536000)])]); return true;
      }
      if (path === '/auth/google/callback') { if (!google) fail(res, 'off'); else await fromGoogle(req, res, url); return true; }
      return false;
    },
  };
}
