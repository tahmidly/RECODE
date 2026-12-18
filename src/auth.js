// Sign-in with Google through Clerk. The browser holds Clerk's session cookie, this file checks it.
import { createClerkClient } from '@clerk/backend';

export function clerkAuth({ secretKey, publishableKey, appUrl, parties, adminEmail }) {
  if (!secretKey || !publishableKey) return { key: null, user: async () => null };
  const clerk = createClerkClient({ secretKey, publishableKey }), people = new Map();
  // ADMIN_EMAIL can hold several addresses, separated by commas. Each of them gets the Owner plan.
  const owners = new Set((adminEmail || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean));

  async function profile(id) {
    const known = people.get(id);
    if (known && known.until > Date.now()) return known.user;
    const u = await clerk.users.getUser(id), main = u.emailAddresses.find(e => e.id === u.primaryEmailAddressId);
    const email = main?.emailAddress || '', verified = main?.verification?.status === 'verified';
    const user = {
      id: u.id, email, image: u.imageUrl,
      name: [u.firstName, u.lastName].filter(Boolean).join(' ') || email.split('@')[0],
      admin: verified && owners.has(email.toLowerCase()),
    };
    people.set(id, { user, until: Date.now() + 300000 });
    if (people.size > 5000) people.delete(people.keys().next().value);
    return user;
  }

  return {
    key: publishableKey,
    async user(req) {
      if (!/(^|;\s*)__session/.test(req.headers.cookie || '')) return null;
      const request = new Request(new URL(req.url, appUrl), { headers: { cookie: req.headers.cookie } });
      const state = await clerk.authenticateRequest(request, { authorizedParties: parties });
      const id = state.isAuthenticated ? state.toAuth().userId : null;
      return id ? profile(id) : null;
    },
  };
}
