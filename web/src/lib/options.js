// What to leave out of a build. The choice is remembered in this browser.
// Fast mode is on until someone changes it: everything that can be left out is left out.
const KEY = 'recode-options-2';
export const PARTS = ['motion', 'effects', 'sizes', 'check'];
export const fill = value => Object.fromEntries(PARTS.map(p => [p, value]));
export function savedOptions() {
  try { const old = JSON.parse(localStorage.getItem(KEY)) || {}; return Object.fromEntries(PARTS.map(p => [p, old[p] === true])); } catch { return fill(false); }
}
export function saveOptions(options) { try { localStorage.setItem(KEY, JSON.stringify(options)); } catch { /* private window */ } }
