// Every limit and price in one place. Prices are in taka. Paid plans last 30 days and do not renew by themselves.
// priority: paid plans and the owner skip the line (see queue.js).
// Building needs an account. Visitors only keep designs they made before that rule, and take them along when they sign in.
export const GUEST = { id: 'guest', name: 'Guest', designs: 0, downloads: 0, css: false };
// Free gives designs and downloads every calendar month, counted in Dhaka time. Unused ones do not carry over.
export const FREE = { id: 'free', name: 'Free', designs: 5, downloads: 5, css: true, monthly: true };
export const PAID = {
  starter: { id: 'starter', name: 'Starter', price: 99, designs: 10, downloads: Infinity, css: true, priority: true },
  plus: { id: 'plus', name: 'Plus', price: 299, designs: 30, downloads: Infinity, css: true, priority: true },
  pro: { id: 'pro', name: 'Premium', price: 999, designs: Infinity, downloads: Infinity, css: true, sites: true, priority: true },
};
export const ADMIN = { id: 'admin', name: 'Owner', designs: Infinity, downloads: Infinity, css: true, sites: true, priority: true };
export const SITE_PAGES = 50; // most pages in one website
export const DAYS = 30;
// Invite a friend: they get `gift` builds when they join, you get `reward` when they finish a first design. Bonus builds never expire.
// milestones: [activated friends, plan given free for `days`]. After `cap` activated friends the per-friend reward stops, the milestones still count.
export const REFER = { gift: 3, reward: 3, cap: 50, milestones: [[5, 'plus'], [20, 'pro']], days: 30 };
