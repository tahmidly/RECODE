// A refusal can carry a reason: 'signin' needs an account, 'upgrade' needs a plan.
export async function api(path, options) {
  const res = await fetch(path, options);
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw Object.assign(new Error(e.error || `Request failed (${res.status})`), { reason: e.reason, rev: e.rev, epoch: e.epoch, ops: e.ops }); }
  return res;
}
// Fetches a ZIP first and saves it, so a refused or failed download shows a message here
// instead of replacing the page with an error.
export async function saveZip(path) {
  const res = await api(path), name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || 'recode.zip';
  const url = URL.createObjectURL(await res.blob()), a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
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
      events.close(); clearTimeout(away);
      if (m.type === 'done') resolve(m.result); else reject(Object.assign(new Error(m.text), { cancelled: m.cancelled, help: m.help }));
    };
    // The browser reconnects by itself after a dropped connection. Give up only when it cannot
    // (the job is gone) or when RECODE stays out of reach for a minute.
    let away = null;
    const lost = () => { events.close(); reject(Object.assign(new Error('Lost contact with RECODE. Check your connection and open the build again.'), { lost: true })); };
    events.onopen = () => { clearTimeout(away); away = null; };
    events.onerror = () => {
      if (events.readyState === EventSource.CLOSED) return lost();
      away ??= setTimeout(lost, 60000);
    };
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
