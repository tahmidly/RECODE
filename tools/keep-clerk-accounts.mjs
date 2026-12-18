// Run once, before switching from Clerk to Google sign-in: node tools/keep-clerk-accounts.mjs
// Copies every Clerk account (id, email, name) into the database. When that person signs in with Google,
// the same email finds the old id, so their designs and payments stay theirs.
import path from 'node:path';
import { openStore } from '../src/store.js';

const ROOT = path.resolve(import.meta.dirname, '..');
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* no .env */ }
const key = process.env.CLERK_SECRET_KEY;
if (!key) { console.error('CLERK_SECRET_KEY is not in .env, so there is nothing to copy.'); process.exit(1); }

const people = [];
for (let offset = 0; ; offset += 100) {
  const res = await fetch(`https://api.clerk.com/v1/users?limit=100&offset=${offset}`, { headers: { authorization: `Bearer ${key}` } });
  if (!res.ok) { console.error(`Clerk answered ${res.status}`); process.exit(1); }
  const page = await res.json();
  for (const u of page) {
    const main = u.email_addresses.find(e => e.id === u.primary_email_address_id);
    if (main?.verification?.status !== 'verified') continue; // only an email Google can confirm again
    people.push({ id: u.id, email: main.email_address, name: [u.first_name, u.last_name].filter(Boolean).join(' ') || main.email_address.split('@')[0], image: u.image_url, created: u.created_at });
  }
  if (page.length < 100) break;
}
const store = openStore(path.join(process.env.DATA_DIR || path.join(ROOT, 'data'), 'recode.db'));
store.keepUsers(people); store.close();
console.log(`${people.length} accounts kept`);
