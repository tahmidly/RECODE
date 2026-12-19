// Everything that needs Chrome waits here, first come first served. A few run side by side (BUILDS_AT_ONCE, 3 unless
// set): one long build no longer holds up everyone behind it.
export function createQueue(atOnce = Math.max(1, Number(process.env.BUILDS_AT_ONCE) || 3)) {
  const list = [], times = []; let running = 0; // the ones that run have a start time ("since")
  const usual = () => (times.length ? times.reduce((a, b) => a + b, 0) / times.length : 120);
  // Its number in the line (1: it starts next), and about how many seconds until it starts
  const place = item => {
    const at = list.indexOf(item); if (at < 0 || item.since) return { ahead: 0, wait: 0 };
    const waitingBefore = list.slice(0, at).filter(i => !i.since).length;
    const soonest = Math.min(...list.filter(i => i.since).map(i => Math.max(10, usual() - (Date.now() - i.since) / 1000)), usual());
    return { ahead: waitingBefore + 1, wait: Math.round(soonest + Math.floor(waitingBefore / atOnce) * usual()) };
  };
  const tell = () => { for (const item of list) item.onPlace?.(place(item)); };
  function next() {
    while (running < atOnce) {
      const item = list.find(i => !i.since); if (!item) return;
      item.since = Date.now(); running++;
      Promise.resolve().then(() => item.work()).then(item.done, item.fail).finally(() => {
        times.push((Date.now() - item.since) / 1000); if (times.length > 10) times.shift();
        list.splice(list.indexOf(item), 1); running--; next(); tell();
      });
    }
    tell();
  }
  return {
    // priority: skips the line. It waits behind earlier priority items, ahead of everyone else, and never stops a build that runs.
    add(work, onPlace, { priority = false } = {}) {
      const item = { work, onPlace, priority };
      item.result = new Promise((done, fail) => { item.done = done; item.fail = fail; });
      const at = priority ? list.findIndex(i => !i.since && !i.priority) : -1;
      if (at < 0) list.push(item); else list.splice(at, 0, item);
      queueMicrotask(() => { next(); if (!item.since) onPlace?.(place(item)); });
      return item;
    },
    // Leaves the line. One that already runs stays until it has stopped by itself.
    leave(item) { const i = list.indexOf(item); if (i >= 0 && !item.since) { list.splice(i, 1); item.done(); tell(); } },
    place, waiting: () => list.filter(i => !i.since).length,
  };
}
