import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createApp } from './src/app.js';
import { clerkAuth } from './src/auth.js';
import { bkashPay } from './src/bkash.js';
import { openStore } from './src/store.js';
import { convert, recheck } from './src/build.js';
import { OUTPUT } from './src/pipeline.js';
import { findPages } from './src/site.js';

const ROOT = import.meta.dirname, env = process.env;
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* no .env yet */ }
const PORT = Number(env.PORT) || 4600, HOST = env.HOST || '127.0.0.1', appUrl = env.APP_URL || `http://localhost:${PORT}`;
const local = process.argv.includes('--local'); // one user, no limits, only on this computer
if (local && !['127.0.0.1', 'localhost'].includes(HOST)) { console.error('--local only works on this computer. Remove HOST or --local.'); process.exit(1); }

const data = env.DATA_DIR || path.join(ROOT, 'data'), secretFile = path.join(data, 'secret');
fs.mkdirSync(data, { recursive: true });
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, randomBytes(32).toString('hex'), { mode: 0o600 });

const auth = clerkAuth({ secretKey: env.CLERK_SECRET_KEY, publishableKey: env.CLERK_PUBLISHABLE_KEY, appUrl, parties: [...new Set([new URL(appUrl).origin, `http://localhost:${PORT}`])], adminEmail: env.ADMIN_EMAIL });
const pay = bkashPay({ mode: env.BKASH_MODE || 'sandbox', username: env.BKASH_USERNAME, password: env.BKASH_PASSWORD, appKey: env.BKASH_APP_KEY, appSecret: env.BKASH_APP_SECRET });
const number = /^01[3-9]\d{8}$/.test(env.BKASH_NUMBER || '') ? env.BKASH_NUMBER : null; // used while there are no merchant keys
const server = createApp({ port: PORT, appUrl, output: OUTPUT, store: openStore(path.join(data, 'recode.db')), auth, pay, number, secret: fs.readFileSync(secretFile, 'utf8'), convert, recheck, findPages, local });
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Start with another one, for example: $env:PORT=4700; npm start` : e.message); process.exit(1); });
const state = local ? 'Local mode: no sign-in, no limits' : `Google sign-in: ${auth.key ? 'on' : 'off, add the Clerk keys to .env'} | bKash: ${pay ? pay.mode : number ? `Send Money to ${number}, you approve each payment` : 'off, add BKASH_NUMBER or the merchant keys to .env'}`;
server.listen(PORT, HOST, () => console.log(`RECODE is running at ${appUrl}\n${state}`));
