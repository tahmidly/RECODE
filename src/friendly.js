// Browser errors are written for programmers. The person gets a short plain sentence, and the raw text goes only to the admin report.
const KNOWN = [
  [/ERR_NAME_NOT_RESOLVED|ERR_ADDRESS_INVALID/, "We couldn't find this address. Check the link."],
  [/ERR_CERT|ERR_SSL|ERR_TLS/, "This site's security certificate is not valid. Try another site."],
  [/ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET|ERR_CONNECTION_CLOSED|ERR_EMPTY_RESPONSE|ERR_NETWORK_CHANGED|ERR_ADDRESS_UNREACHABLE|ERR_INTERNET_DISCONNECTED|chrome-error:/, "The site didn't answer. Try again in a minute."],
  [/Timeout|ERR_TIMED_OUT|ERR_CONNECTION_TIMED_OUT/, 'The site took too long to open. Try again.'],
  [/Execution context was destroyed|Cannot find context|frame was detached/, "The page kept reloading itself, so RECODE can't read it. Try again."],
];
// Our own messages pass through. An unknown browser error stays as it was, so nothing is hidden from the admin.
export function friendly(e) {
  const raw = String(e?.message || e), inner = raw.replace(/^Could not open the page: /, '');
  if (e?.raw || (!/page\.\w+:|net::ERR|Timeout|Execution context|chrome-error/.test(inner))) return e;
  const hit = KNOWN.find(([re]) => re.test(inner));
  return Object.assign(new Error(hit ? hit[1] : "We couldn't open this page. Check the link and try again."), { raw: raw.split('\n')[0] });
}
