// Email, sent through Resend's HTTP API with a plain fetch. The emails themselves are in emails.js.
// Without RESEND_API_KEY an email is written to the console on this computer (local mode and tests), and refused on a real server.
import { verify } from './emails.js';

const RESEND = 'https://api.resend.com/emails';

// local: no key needed, the email goes to the console and to outbox (tests read the code there).
export function createMail({ key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM || 'RECODE <noreply@recode.meer.men>', replyTo = process.env.MAIL_REPLY_TO || '', local = false, fetch = globalThis.fetch, print = console.log } = {}) {
  const outbox = [];
  async function send({ to, subject, html, text }) {
    if (!key) {
      if (!local) throw new Error('Email is not set up on this server.');
      outbox.push({ to, subject, html, text }); print(`[mail] to ${to}: ${subject}`); return { id: `local-${outbox.length}` };
    }
    const res = await fetch(RESEND, {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to, subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    const body = await res.json().catch(() => ({}));
    // Only the status and Resend's own message, never the key
    if (!res.ok) { print(`[mail] Resend refused the email: ${res.status} ${String(body.message || body.name || '').slice(0, 200)}`); throw new Error('The email could not be sent.'); }
    return { id: body.id };
  }
  return { on: !!key || local, outbox, send, sendCode: (to, code) => send({ to, ...verify({ code, email: to }) }) };
}
