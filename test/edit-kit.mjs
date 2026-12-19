// What the editor tests share: a server with stand-ins for sign-in, a design made from test/fixture/edit, and a way to ask as a person.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../src/store.js';
import { createApp } from '../src/app.js';

export const FIXTURE = new URL('./fixture/edit/', import.meta.url);
const PIC = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

export async function kit({ port, rates } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'recode-edit-')), output = path.join(tmp, 'output'); fs.mkdirSync(output);
  const store = openStore(path.join(tmp, 'recode.db')), people = {};
  const join = (key, name, admin = false) => { const id = store.signIn({ google: `g-${key}`, email: `${key}@example.com`, name, image: '', ref: null }); people[key] = { id, name, email: `${key}@example.com`, image: '', admin }; return id; };
  const ana = join('ana', 'Ana Test'), ben = join('ben', 'Ben Test'), boss = join('boss', 'The Owner', true);
  let made = 0;
  function design(owner, html = fs.readFileSync(new URL('index.html', FIXTURE), 'utf8')) {
    const name = `edit-${++made}`, dir = path.join(output, name);
    for (const d of ['css', 'assets', 'report']) fs.mkdirSync(path.join(dir, d), { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), html);
    fs.copyFileSync(new URL('css/style.css', FIXTURE), path.join(dir, 'css/style.css'));
    fs.writeFileSync(path.join(dir, 'assets/a.png'), PIC);
    fs.writeFileSync(path.join(dir, 'report.html'), '<h1>Report</h1>');
    for (const w of [1920, 1440, 768, 390]) fs.writeFileSync(path.join(dir, `report/rebuilt-${w}.png`), PIC);
    fs.writeFileSync(path.join(dir, 'report/result.json'), JSON.stringify({ name, url: 'https://example.com/', title: 'Edit me', checked: new Date().toISOString(), match: { 1920: 99.9, 1440: 99.8, 768: 99.1, 390: 98.7 }, scroll: { match: 99 } }));
    store.finish(store.reserve({ id: owner, user: {}, admin: true }), name);
    return name;
  }
  const home = `http://localhost:${port}`;
  const app = createApp({ port, appUrl: home, output, store, secret: 't', rates, auth: { on: false, user: async req => people[/test_user=(\w+)/.exec(req.headers.cookie || '')?.[1]] || null }, convert: async () => ({}) });
  await new Promise(r => app.listen(port, '127.0.0.1', r));
  const ask = (method, url, { as, body, headers = {} } = {}) => fetch(home + url, { method, redirect: 'manual', headers: { origin: home, cookie: as ? `test_user=${as}` : '', ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const j = async res => ({ status: res.status, ...(await res.json().catch(() => ({}))) });
  return {
    tmp, output, store, people, ids: { ana, ben, boss }, design, home, ask, j, files: name => path.join(output, name),
    read: (name, file = 'index.html') => fs.readFileSync(path.join(output, name, file), 'utf8'),
    close: () => { app.close(); app.closeAllConnections?.(); fs.rmSync(tmp, { recursive: true, force: true }); },
  };
}
export const idOf = (html, text) => { const m = new RegExp(`data-e="(e\\d+)"[^>]*>[^<]*${text}`).exec(html); return m?.[1]; };
