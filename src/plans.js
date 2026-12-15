// Every limit and price in one place. Prices are in taka. Paid plans last 30 days and do not renew by themselves.
export const GUEST = { id: 'guest', name: 'Guest', designs: 1, downloads: 0, css: false };
export const FREE = { id: 'free', name: 'Free', designs: 3, downloads: 1, css: true };
export const PAID = {
  starter: { id: 'starter', name: 'Starter', price: 99, designs: 5, downloads: Infinity, css: true },
  plus: { id: 'plus', name: 'Plus', price: 299, designs: 10, downloads: Infinity, css: true },
  pro: { id: 'pro', name: 'Pro', price: 1000, designs: 30, downloads: Infinity, css: true },
};
export const ADMIN = { id: 'admin', name: 'Owner', designs: Infinity, downloads: Infinity, css: true };
export const DAYS = 30;
