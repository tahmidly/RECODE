// Everything that needs Chrome waits here. One at a time, first come first served.
export function createQueue() {
  const list = [], times = []; let busy = false; // list[0] is the one that runs
  const usual = () => (times.length ? times.reduce((a, b) => a + b, 0) / times.length : 120);
  // How many are ahead of this one, and about how many seconds that takes
  const place = item => {
    const ahead = list.indexOf(item); if (ahead < 1) return { ahead: 0, wait: 0 };
    const ran = list[0].since ? (Date.now() - list[0].since) / 1000 : 0;
    return { ahead, wait: Math.round(Math.max(10, usual() - ran) + (ahead - 1) * usual()) };
  };
  const tell = () => { for (const item of list) item.onPlace?.(place(item)); };
  async function next() {
    if (busy || !list.length) return;
    busy = true; const item = list[0]; item.since = Date.now(); tell();
    try { item.done(await item.work()); times.push((Date.now() - item.since) / 1000); if (times.length > 10) times.shift(); } catch (e) { item.fail(e); }
    list.shift(); busy = false; next();
  }
  return {
    add(work, onPlace) {
      const item = { work, onPlace };
      item.result = new Promise((done, fail) => { item.done = done; item.fail = fail; });
      list.push(item); queueMicrotask(() => { if (busy) onPlace?.(place(item)); else next(); });
      return item;
    },
    // Leaves the line. The one that runs stays until it has stopped by itself.
    leave(item) { const i = list.indexOf(item); if (i > 0 || (i === 0 && !busy)) { list.splice(i, 1); item.done(); tell(); } },
    place, waiting: () => Math.max(0, list.length - 1),
  };
}
