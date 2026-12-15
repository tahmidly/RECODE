import { freshen } from './account.js';

// A refusal can carry a reason: 'signin' needs an account, 'upgrade' needs a plan.
export async function api(path, options) {
  await freshen();
  const res = await fetch(path, options);
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw Object.assign(new Error(e.error || `Request failed (${res.status})`), { reason: e.reason }); }
  return res;
}
export const getProjects = async () => (await api('/api/projects')).json();

// Starts a job and reports each log line until it is done.
export async function runJob(path, body, onLog) {
  const { job } = await (await api(path, { method: 'POST', body: JSON.stringify(body || {}) })).json();
  return new Promise((resolve, reject) => {
    const events = new EventSource(`/api/jobs/${job}`);
    events.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'log') return onLog(m.text);
      events.close();
      if (m.type === 'done') resolve(m.result); else reject(new Error(m.text));
    };
    events.onerror = () => { events.close(); reject(new Error('Lost contact with RECODE. Check that the server is still running.')); };
  });
}

// The landing page hands the URL over in session storage, so a link from another site can never start a conversion.
export function startConversion(url) {
  sessionStorage.setItem('recode-url', url);
  location.href = '/studio';
}
export function takePendingUrl() {
  const url = sessionStorage.getItem('recode-url');
  sessionStorage.removeItem('recode-url');
  return url;
}
export const host = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
