// node test/google.mjs: Google sign-in from start to end, with Google played by this test.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { openStore } from '../src/store.js';
import { createSignIn } from '../src/signin.js';
import { createMail } from '../src/mail.js';

let failed = 0; const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-google-')), store = openStore(path.join(dir, 'recode.db'));
const token = claims => `x.${Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'id-1', exp: Date.now() / 1000 + 600, email_verified: true, ...claims })).toString('base64url')}.y`;
let next = {}, sent = null;
const fetch = async (url, init) => { sent = { url, body: new URLSearchParams(init.body) }; return { json: async () => ({ id_token: token(next) }) }; };
const mail = createMail({ local: true, key: '', print: () => {} }), codeFor = to => /\b\d{6}\b/.exec(mail.outbox.findLast(m => m.to === to)?.subject || '')?.[0];
const auth = createSignIn({ clientId: 'id-1', clientSecret: 'secret-1', appUrl: 'https://recode.test', adminEmail: 'boss@example.com, other@example.com', store, fetch, mail });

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

// ---------- Email and password
function post(address, body, cookies = {}, from = '1.1.1.1') {
  const text = JSON.stringify(body), req = { method: 'POST', headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '), 'cf-connecting-ip': from }, async *[Symbol.asyncIterator]() { yield text; } };
  let out = ''; const res = { status: 0, headers: {}, writeHead(s, h) { this.status = s; this.headers = h; }, end(b) { out = b; } };
  return auth.handle(req, res, new URL(address, 'https://recode.test')).then(() => ({ ...res, body: JSON.parse(out || '{}'), cookies: Object.fromEntries([res.headers['set-cookie'] || []].flat().map(c => c.split(';')[0].split('='))) }));
}
{ const made = await post('/auth/sign-up', { email: 'pat@example.com', password: 'longenough1' });
  check('an account made with an email and a password has no session until the email is confirmed', made.status === 200 && made.body.verify === true && !made.cookies.recode_session);
  const confirmed = await post('/auth/verify', { email: 'pat@example.com', code: codeFor('pat@example.com') }), me = await user({ recode_session: confirmed.cookies.recode_session });
  check('the code from the email confirms it and signs in', confirmed.status === 200 && me?.name === 'pat' && me.hasPassword && me.verified);
  check('the password is not kept as it is', !fs.readFileSync(path.join(dir, 'recode.db')).includes('longenough1'));
  check('the same email cannot get a second account', (await post('/auth/sign-up', { name: 'X', email: 'PAT@example.com', password: 'longenough2' })).status === 409);
  check('a short password is refused', (await post('/auth/sign-up', { name: 'Y', email: 'y2@example.com', password: 'short' })).status === 400);
  const back = await post('/auth/sign-in', { email: 'Pat@Example.com', password: 'longenough1' });
  check('signing in with the password works', back.status === 200 && (await user({ recode_session: back.cookies.recode_session }))?.email === 'pat@example.com');
  check('a wrong password is refused', (await post('/auth/sign-in', { email: 'pat@example.com', password: 'wrongwrong' })).status === 401);
  check('an account made with Google says so', (await post('/auth/sign-in', { email: 'boss@example.com', password: 'whatever12' })).body.error.includes('Google'));
  const own = await post('/auth/sign-up', { name: 'Fake Boss', email: 'other@example.com', password: 'longenough3' });
  check('an owner email that was not confirmed gets no session', own.body.verify === true && !own.cookies.recode_session && !await user({ recode_session: own.cookies.recode_session }));
  // The real owner of the address signs in with Google: the account is theirs and the password stops working
  const real = await signIn({ sub: 'g-own', email: 'other@example.com', name: 'Real' });
  check('Google takes over an unconfirmed email and its password stops working', (await user({ recode_session: real.back.cookies.recode_session }))?.admin === true && (await post('/auth/sign-in', { email: 'other@example.com', password: 'longenough3' })).status === 401);
  const set = await post('/auth/password', { password: 'brandnew99' }, { recode_session: real.back.cookies.recode_session });
  check('a signed-in person can set a password', set.status === 200 && (await post('/auth/sign-in', { email: 'other@example.com', password: 'brandnew99' }, {}, '2.2.2.2')).status === 200);
  check('setting a password needs a session', (await post('/auth/password', { password: 'brandnew99' })).status === 401);
  let last; for (let i = 0; i < 9; i++) last = await post('/auth/sign-in', { email: 'pat@example.com', password: 'wrongwrong' }, {}, '3.3.3.3');
  check('guessing stops after a few tries', last.status === 429);
  let made2; for (let i = 0; i < 6; i++) made2 = await post('/auth/sign-up', { name: 'Z', email: `z${i}@example.com`, password: 'longenough1' }, {}, '4.4.4.4');
  check('only a few new accounts per hour from one place', made2.status === 429); }

store.close(); fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
