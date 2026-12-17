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
// Leaves steps out of a build that is running. Without steps: everything that can be left out.
export const skipSteps = (build, steps) => post(`${build}/skip`, steps && { steps });
// Starts a job and reports each log line until it is done.
export const runJob = async (path, body, onLog, onPicture) => followJob(await startJob(path, body), onLog, onPicture);
// Also works for a job that another tab started: everything that happened so far is reported first.
export function followJob(job, onLog, onPicture, onQueue, onOff) {
  return new Promise((resolve, reject) => {
    const events = new EventSource(`/api/jobs/${job}`);
    events.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'log') return onLog(m.text);
      if (m.type === 'picture') return onPicture?.(m);
      if (m.type === 'queue') return onQueue?.(m.queue);
      if (m.type === 'off') return onOff?.(m.off);
      events.close();
      if (m.type === 'done') resolve(m.result); else reject(Object.assign(new Error(m.text), { cancelled: m.cancelled }));
    };
    events.onerror = () => { events.close(); reject(Object.assign(new Error('Lost contact with RECODE. Check that the server is still running.'), { lost: true })); };
  });
}

// Returns a full address, or null when the text is not one
export function readAddress(text) {
  const value = text.trim();
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
    return /^https?:$/.test(url.protocol) && /\.|localhost/.test(url.hostname) ? url.href : null;
  } catch { return null; }
}
export const host = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
