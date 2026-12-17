import { freshen } from './account.js';

// A refusal can carry a reason: 'signin' needs an account, 'upgrade' needs a plan.
export async function api(path, options) {
  await freshen();
  const res = await fetch(path, options);
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw Object.assign(new Error(e.error || `Request failed (${res.status})`), { reason: e.reason }); }
  return res;
}
export const getProjects = async () => (await api('/api/projects')).json();

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) }).then(r => r.json());
export const startJob = async (path, body) => (await post(path, body)).job;
export const cancelJob = id => post(`/api/jobs/${id}/cancel`);
// Starts a job and reports each log line until it is done.
export const runJob = async (path, body, onLog, onPicture) => followJob(await startJob(path, body), onLog, onPicture);
// Also works for a job that another tab started: everything that happened so far is reported first.
export function followJob(job, onLog, onPicture) {
  return new Promise((resolve, reject) => {
    const events = new EventSource(`/api/jobs/${job}`);
    events.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'log') return onLog(m.text);
      if (m.type === 'picture') return onPicture?.(m);
      events.close();
      if (m.type === 'done') resolve(m.result); else reject(Object.assign(new Error(m.text), { cancelled: m.cancelled }));
    };
    events.onerror = () => { events.close(); reject(Object.assign(new Error('Lost contact with RECODE. Check that the server is still running.'), { lost: true })); };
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
