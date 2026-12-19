// Keeps one build from taking the server down: a time limit, a memory limit, and a way to end a build for good (its Chrome too).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

// One process's memory in MB. Prefers PSS from smaps_rollup (shared pages split between the processes sharing them, so Chrome's many processes are not counted over and over); if that cannot be read, falls back to RSS (statm).
export function procMB(pid, read = f => fs.readFileSync(f, 'utf8')) {
  try { const m = /^Pss:\s+(\d+)\s*kB/m.exec(read(`/proc/${pid}/smaps_rollup`)); if (m) return +m[1] / 1024; } catch { /* not readable: use RSS */ }
  return +read(`/proc/${pid}/statm`).split(' ')[1] * 4096 / 1048576;
}

// Every process as pid -> { ppid, mb }. Linux reads /proc. Elsewhere (a dev Mac) ps does it.
export function readProcs() {
  const all = new Map();
  if (fs.existsSync('/proc/self/stat')) {
    for (const pid of fs.readdirSync('/proc').filter(n => /^\d+$/.test(n))) {
      try {
        const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'), after = stat.slice(stat.lastIndexOf(')') + 2).split(' '); // the name in brackets may hold spaces
        all.set(+pid, { ppid: +after[1], mb: procMB(pid) });
      } catch { /* it ended while it was read */ }
    }
  } else {
    for (const line of execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss=']).toString().split('\n')) { const [pid, ppid, kb] = line.trim().split(/\s+/).map(Number); if (pid) all.set(pid, { ppid, mb: kb / 1024 }); }
  }
  return all;
}
export const hasProc = () => fs.existsSync('/proc/self/stat');

// The process and everything it started, at any depth.
export function tree(procs, root) {
  const found = [root];
  for (let i = 0; i < found.length; i++) for (const [pid, p] of procs) if (p.ppid === found[i] && !found.includes(pid)) found.push(pid);
  return found;
}
export const treeMB = (procs, root) => tree(procs, root).reduce((sum, pid) => sum + (procs.get(pid)?.mb || 0), 0);

// Memory is measured as PSS where Linux gives it (RSS otherwise). RECODE's own cgroup cap (MemoryMax=2G) is the hard stop; this guard stops one runaway build first.
// Checks the memory of a build every few seconds and calls onHeavy(mb) once when it is over the limit. Returns a function that stops checking.
export function watchMemory(pid, { maxMB, every = 5000, read = readProcs, onHeavy }) {
  const timer = setInterval(() => { let mb; try { mb = treeMB(read(), pid); } catch { return; } if (mb > maxMB) { clearInterval(timer); onHeavy(Math.round(mb)); } }, every);
  timer.unref?.();
  return () => clearInterval(timer);
}

export const BUILD_MINUTES = () => { const n = Number(process.env.BUILD_MINUTES); return n > 0 ? n : 25; };
export const BUILD_MAX_MB = () => { const n = Number(process.env.BUILD_MAX_MB); return n > 0 ? n : 1500; };
