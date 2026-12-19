// What to leave out of a build. The choice is remembered in this browser.
// Fast mode is off until someone turns it on: every part is built.
// The key changed when fast mode stopped being the default, so older saved choices start fresh.
const KEY = 'recode-options-3';
export const PARTS = ['motion', 'effects', 'sizes', 'check'];
export const fill = value => Object.fromEntries(PARTS.map(p => [p, value]));
export function savedOptions() {
  try { const old = JSON.parse(localStorage.getItem(KEY)) || {}; return Object.fromEntries(PARTS.map(p => [p, old[p] !== false])); } catch { return fill(true); }
}
export function saveOptions(options) { try { localStorage.setItem(KEY, JSON.stringify(options)); } catch { /* private window */ } }
