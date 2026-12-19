// A token bucket for each key (a person or an address). Everyone starts with a full bucket of `burst` tries,
// and it fills again by `perMinute` tries a minute. take() answers 0 when the try is allowed, otherwise the seconds to wait.
export function createLimit({ burst, perMinute, now = Date.now }) {
  const rate = perMinute / 6e4, buckets = new Map(); // tries per millisecond
  const refill = (b, t) => { b.tokens = Math.min(burst, b.tokens + (t - b.at) * rate); b.at = t; };
  // A bucket that is full again is the same as no bucket, so it is forgotten and memory stays small.
  const clean = () => { const t = now(); for (const [k, b] of buckets) { refill(b, t); if (b.tokens >= burst) buckets.delete(k); } };
  const sweep = setInterval(clean, 6e4); sweep.unref();
  return {
    take(key) {
      const t = now(), b = buckets.get(key) || { tokens: burst, at: t };
      refill(b, t);
      if (b.tokens < 1) { buckets.set(key, b); return Math.ceil((1 - b.tokens) / rate / 1000); }
      b.tokens -= 1; buckets.set(key, b); return 0;
    },
    size: () => buckets.size,
    clean,
    stop: () => clearInterval(sweep),
  };
}
