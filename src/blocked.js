// Recognises the page a bot-protection service shows instead of the real site. This only detects: RECODE never tries to get
// past, solve or wait out such checks. Any one signal is enough. Returns the provider's name, or null for a normal page.
const SHORT = 400; // a block page has almost no text. Titles and wording only count on a page this short, so real articles about "access denied" never match.

// Titles are matched whole (not "contains"), for the same reason.
const TITLES = [
  [/^vercel security checkpoint$/i, 'Vercel'],
  [/^just a moment\.{0,3}$/i, 'Cloudflare'],
  [/^attention required! \| cloudflare$/i, 'Cloudflare'],
  [/^please wait\.{0,3} \| cloudflare$/i, 'Cloudflare'],
  [/^ddos-guard$/i, 'DDoS-Guard'],
  [/^pardon our interruption\.{0,3}$/i, 'Imperva'],
  [/^human verification$/i, 'bot protection'],
  [/^access denied$/i, 'bot protection'],
  [/^403 forbidden$/i, 'bot protection'],
];
// What a block page says, matched only on a short page.
const TEXTS = [
  [/failed to verify your browser/i, 'Vercel'],
  [/checking your browser before accessing|checking if the site connection is secure/i, 'Cloudflare'],
  [/verifying you are human|checking your browser/i, 'bot protection'],
  [/enable javascript and cookies to continue/i, 'Cloudflare'],
  [/access to this page has been denied/i, 'PerimeterX'],
  [/request unsuccessful\. incapsula/i, 'Imperva'],
];

export function blockedBy({ status = 200, headers = {}, title = '', text = '' } = {}) {
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).toLowerCase()]));
  // Headers the provider itself sets on a challenge or a denied request. Matched exactly.
  if (h['x-vercel-mitigated'] === 'challenge' || h['x-vercel-mitigated'] === 'deny') return 'Vercel';
  if (h['cf-mitigated'] === 'challenge') return 'Cloudflare';
  const refused = [403, 429, 503].includes(status);
  if (refused && ('x-dd-b' in h || 'x-datadome' in h)) return 'DataDome'; // DataDome also marks pages it let through, so only with a refusal
  if (refused && h['x-cdn'] === 'imperva') return 'Imperva';
  const t = String(title).replace(/\s+/g, ' ').trim(), body = String(text).replace(/\s+/g, ' ').trim();
  if (body.length >= SHORT) return null;
  // Cloudflare in front of a refused page that has almost nothing on it.
  if (refused && h.server === 'cloudflare' && /cloudflare|just a moment|attention required|access denied|forbidden|checking your browser/i.test(t + ' ' + body)) return 'Cloudflare';
  for (const [re, name] of TITLES) if (re.test(t)) return name;
  for (const [re, name] of TEXTS) if (re.test(body)) return name;
  return null;
}

// One-time cleanup of designs saved from a block page before this check existed: they go to the Trash and the owner gets a
// build back for each. Recorded in the events table, so it never repeats and never refunds the same design twice.
export async function cleanBlocked({ store, output, fs, path }) {
  if (store.cleaned('blocked-designs')) return 0;
  let n = 0;
  for (const d of store.designRows()) {
    let title = ''; try { title = JSON.parse(await fs.readFile(path.join(output, d.name, 'report', 'result.json'), 'utf8')).title || ''; } catch { continue; }
    if (blockedBy({ title }) && store.refund(d.owner, d.name)) n++;
  }
  store.markCleaned('blocked-designs');
  return n;
}
