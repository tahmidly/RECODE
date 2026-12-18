// node test/google.mjs: Google sign-in from start to end, with Google played by this test.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { openStore } from '../src/store.js';
import { googleAuth } from '../src/google.js';

let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-google-')), store = openStore(path.join(dir, 'recode.db'));
const token = claims => `x.${Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'id-1', exp: Date.now() / 1000 + 600, email_verified: true, ...claims })).toString('base64url')}.y`;
let next = {}, sent = null;
const fetch = async (url, init) => { sent = { url, body: new URLSearchParams(init.body) }; return { json: async () => ({ id_token: token(next) }) }; };
const auth = googleAuth({ clientId: 'id-1', clientSecret: 'secret-1', appUrl: 'https://recode.test', adminEmail: 'boss@example.com, other@example.com', store, fetch });

// A tiny request and answer, enough for the sign-in code
function call(method, address, cookies = {}) {
  const req = { method, headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') } }, res = { status: 0, headers: {}, writeHead(s, h) { this.status = s; this.headers = h; }, end() {} };
  return auth.handle(req, res, new URL(address, 'https://recode.test')).then(handled => ({ handled, ...res, cookies: Object.fromEntries([res.headers['set-cookie'] || []].flat().map(c => c.split(';')[0].split('='))) }));
}
const user = cookies => auth.user({ headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') } });

async function signIn(claims, nextPath = '/account/designs') {
  next = claims;
  const start = await call('GET', `/auth/google?next=${encodeURIComponent(nextPath)}`), to = new URL(start.headers.location);
  const back = await call('GET', `/auth/google/callback?code=c1&state=${to.searchParams.get('state')}`, { recode_signin: start.cookies.recode_signin });
  return { start, to, back };
}

{ const { start, to, back } = await signIn({ sub: 'g-1', email: 'boss@example.com', name: 'Boss', picture: 'https://p/1.png' });
  check('starts at Google with the right address', to.origin === 'https://accounts.google.com' && to.searchParams.get('redirect_uri') === 'https://recode.test/auth/google/callback' && to.searchParams.get('code_challenge_method') === 'S256');
  check('the sign-in cookie is short and private', /Max-Age=600; SameSite=Lax; HttpOnly; Secure/.test(start.headers['set-cookie'][0]));
  check('the code is swapped with the secret and the proof', sent.body.get('client_secret') === 'secret-1' && sent.body.get('code_verifier').length > 40);
  check('comes back to the page asked for', back.status === 302 && back.headers.location === '/account/designs');
  const me = await user({ recode_session: back.cookies.recode_session });
  check('the session finds the person', me?.email === 'boss@example.com' && me.name === 'Boss' && me.admin === true);
  check('the readable cookie holds no email', !Buffer.from(back.cookies.recode_who, 'base64url').toString().includes('@'));
  check('the database keeps only a hash of the session', !fs.readFileSync(path.join(dir, 'recode.db')).includes(back.cookies.recode_session));
  const out = await call('POST', '/auth/sign-out', { recode_session: back.cookies.recode_session });
  check('signing out ends the session', out.status === 200 && !await user({ recode_session: back.cookies.recode_session })); }

{ store.keepUsers([{ id: 'user_clerk1', email: 'Old@Example.com', name: 'Old', image: '' }]);
  const { back } = await signIn({ sub: 'g-2', email: 'old@example.com', name: 'Old Person' });
  const me = await user({ recode_session: back.cookies.recode_session });
  check('an account from Clerk keeps its id', me?.id === 'user_clerk1' && me.admin === false);
  const again = await signIn({ sub: 'g-2', email: 'old@example.com', name: 'Old Person' });
  check('the next sign-in finds the same account', (await user({ recode_session: again.back.cookies.recode_session }))?.id === 'user_clerk1'); }

{ const { back } = await signIn({ sub: 'g-3', email: 'new@example.com', name: 'New' }, 'https://evil.test/x');
  check('a link to another site goes to the dashboard', back.headers.location === '/account');
  check('a new person gets a new id', (await user({ recode_session: back.cookies.recode_session }))?.id.startsWith('u_')); }

{ const { back } = await signIn({ sub: 'g-4', email: 'x@example.com', email_verified: false });
  check('an email Google has not confirmed is refused', back.headers.location === '/sign-in?error=email');
  const wrong = await signIn({ sub: 'g-5', email: 'y@example.com', aud: 'someone-else' });
  check('a token for another app is refused', wrong.back.headers.location === '/sign-in?error=google');
  const start = await call('GET', '/auth/google?next=/account');
  const forged = await call('GET', '/auth/google/callback?code=c1&state=wrong', { recode_signin: start.cookies.recode_signin });
  check('a wrong state is refused', forged.headers.location === '/sign-in?error=expired');
  const cancel = await call('GET', '/auth/google/callback?error=access_denied', {});
  check('cancelling at Google says so', cancel.headers.location === '/sign-in?error=cancelled');
  check('an unknown session is nobody', !await user({ recode_session: 'nothing' })); }

store.close(); fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
