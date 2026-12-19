// A small cover picture for a design: the top of the rebuilt page, 480 by 300.
// The full picture can be 1440 by 12000 and more, far too heavy to show in a list of cards.
// A cover is made when a build ends (in the build process, see report.js). Older designs get theirs the first time it is asked for,
// in a worker thread. It is kept next to the full picture and made again when the full picture is newer.
import fs from 'node:fs/promises';
import { offload } from './offload.js';

const making = new Map();

export async function cover(full, file) {
  const [from, made] = await Promise.all([fs.stat(full), fs.stat(file).catch(() => null)]);
  if (made && made.mtimeMs >= from.mtimeMs) return file;
  if (!making.has(file)) {
    const work = offload('cover', full, file).finally(() => making.delete(file)); // in a worker thread, one at a time
    making.set(file, work);
  }
  await making.get(file);
  return file;
}
