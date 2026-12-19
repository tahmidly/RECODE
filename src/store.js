// Who owns which design, what was downloaded and what was paid. One SQLite file, no server needed.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DAYS, FREE, GUEST, PAID, ADMIN, REFER } from './plans.js';

const DAY = 864e5;

export function openStore(file, now = Date.now) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS designs (id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT UNIQUE, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS designs_owner ON designs (owner, created);
    CREATE TABLE IF NOT EXISTS downloads (owner TEXT NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (owner, name));
    CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, owner TEXT NOT NULL, plan TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL,
      bkash_id TEXT UNIQUE, trx_id TEXT, created INTEGER NOT NULL, starts INTEGER, ends INTEGER);
    CREATE INDEX IF NOT EXISTS payments_owner ON payments (owner, status);
    CREATE TABLE IF NOT EXISTS sites (id TEXT PRIMARY KEY, owner TEXT NOT NULL, url TEXT NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sites_owner ON sites (owner, created);
    CREATE TABLE IF NOT EXISTS site_pages (site TEXT NOT NULL, place INTEGER NOT NULL, url TEXT NOT NULL, status TEXT NOT NULL, name TEXT, error TEXT, PRIMARY KEY (site, place));
    DELETE FROM designs WHERE name IS NULL;
    UPDATE site_pages SET status = 'stopped' WHERE status IN ('waiting', 'building');
  `);
  // Payments sent by hand also keep the sender's number and who bought it.
  const columns = db.prepare('PRAGMA table_info(payments)').all().map(c => c.name);
  for (const c of ['sender', 'buyer']) if (!columns.includes(c)) db.exec(`ALTER TABLE payments ADD COLUMN ${c} TEXT`);
  // A deleted design keeps its row, because it still counts as used. options: what a website was built without.
  const add = (table, column, type) => { if (!db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`); };
  add('designs', 'deleted', 'INTEGER'); add('sites', 'deleted', 'INTEGER'); add('sites', 'options', 'TEXT');
  // People who signed in with Google or with an email and a password. Accounts from the time of Clerk keep their id and have no google id until they sign in again.
  // A session is kept as a hash, so a copy of the database cannot be used to sign in.
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, google TEXT UNIQUE, email TEXT NOT NULL, name TEXT NOT NULL, image TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS users_email ON users (email);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user TEXT NOT NULL, ends INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user);
  `);
  // verified: Google (or Clerk before it) confirmed the email. Only then can it be an owner's address.
  add('users', 'password', 'TEXT'); add('users', 'verified', 'INTEGER NOT NULL DEFAULT 1');
  // The 6-digit code that confirms the email of an account made with a password. Only its hash, one per person.
  // ends: when it stops working. tries: wrong codes so far. sent: when the last email went out.
  db.exec('CREATE TABLE IF NOT EXISTS email_codes (user TEXT PRIMARY KEY, hash TEXT, ends INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL)');
  // given: the email of the admin who gave this plan. Given plans count as plans but not as income.
  add('payments', 'given', 'TEXT');
  // google: 1 when the session started with Google. Only those sessions open the admin panel.
  add('sessions', 'google', 'INTEGER');
  // Invites. code: the short code in a person's invite link, made the first time it is asked for. referred_by: who invited them.
  // activated: when they finished their first design, which is when the inviter is rewarded.
  // credits: bonus builds, one row for each gift or reward. designs.bonus: 1 when a design was built with a bonus build.
  add('users', 'code', 'TEXT'); add('users', 'referred_by', 'TEXT'); add('users', 'activated', 'INTEGER'); add('designs', 'bonus', 'INTEGER');
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_code ON users (code);
    CREATE INDEX IF NOT EXISTS users_referred ON users (referred_by);
    CREATE TABLE IF NOT EXISTS credits (owner TEXT NOT NULL, amount INTEGER NOT NULL, reason TEXT NOT NULL, ref TEXT, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS credits_owner ON credits (owner);
  `);
  // browsers: which browsers a signed-in person has used, as a hash of their recode_guest cookie (never the cookie). Used to stop
  // someone inviting their own second account from the same browser. No IP check on purpose: mobile carriers in Bangladesh put
  // thousands of people behind one address and friends share office Wi-Fi, so it would block real invites.
  db.exec(`CREATE TABLE IF NOT EXISTS browsers (user TEXT NOT NULL, browser TEXT NOT NULL, last INTEGER NOT NULL, PRIMARY KEY (user, browser))`);
  // Public share pages: /d/<slug> shows the before and after of one design. stopped: when the owner turned it off. views: visits by people, not bots.
  db.exec(`
    CREATE TABLE IF NOT EXISTS shares (slug TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, stopped INTEGER, views INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS shares_owner ON shares (owner);
  `);
  // For the admin report. events: sign-ins and builds that failed or were cancelled.
  // visits: one row per visitor per day. The visitor is a hash that changes every day, never an address or a cookie.
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (kind TEXT NOT NULL, who TEXT, created INTEGER NOT NULL, url TEXT, detail TEXT);
    CREATE INDEX IF NOT EXISTS events_kind ON events (kind, created);
    CREATE INDEX IF NOT EXISTS events_who ON events (who, kind);
    CREATE TABLE IF NOT EXISTS visits (day TEXT NOT NULL, visitor TEXT NOT NULL, first INTEGER NOT NULL, views INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (day, visitor));
  `);
  // Sites that turned RECODE away. Kept 24 hours, so the next try is refused at once instead of using a build. reason: the sentence the person was shown.
  db.exec(`CREATE TABLE IF NOT EXISTS blocked_hosts (host TEXT PRIMARY KEY, reason TEXT NOT NULL, until INTEGER NOT NULL)`);
  // Feedback: ratings after a design, ideas, problems and praise. rating: 3 great, 2 okay, 1 not good. detail: the failure message of a build.
  // reply: the owner's answer, shown to the person. done: when the owner marked it as dealt with.
  // speed_claims: "I sent a Speed" from a bKash number. It waits in 'review' until the owner has seen the money, then 'approved' or 'rejected'.
  db.exec(`
    CREATE TABLE IF NOT EXISTS feedback (id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, rating INTEGER, text TEXT NOT NULL DEFAULT '', design TEXT, url TEXT, detail TEXT,
      created INTEGER NOT NULL, reply TEXT, replied INTEGER, done INTEGER);
    CREATE INDEX IF NOT EXISTS feedback_owner ON feedback (owner, created);
    CREATE TABLE IF NOT EXISTS speed_claims (id TEXT PRIMARY KEY, owner TEXT NOT NULL, sender TEXT NOT NULL, design TEXT, status TEXT NOT NULL, created INTEGER NOT NULL, decided INTEGER, gift INTEGER);
    CREATE INDEX IF NOT EXISTS speed_claims_owner ON speed_claims (owner, status);
  `);
  // The visual editor. One row for each edited design: ops is its edit log (JSON), rev counts saves, epoch counts times the code was saved by hand (which makes the log start again),
  // base_sha tells which original the log belongs to, mat_sha is the hash of the files written from it, empty while they are being written.
  // edit_snaps keeps earlier states of the log, to go back to.
  db.exec(`
    CREATE TABLE IF NOT EXISTS edits (design TEXT PRIMARY KEY, owner TEXT NOT NULL, rev INTEGER NOT NULL, epoch INTEGER NOT NULL, base_sha TEXT NOT NULL, ops TEXT NOT NULL, mat_sha TEXT, updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS edit_snaps (design TEXT NOT NULL, rev INTEGER NOT NULL, epoch INTEGER NOT NULL, ops TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (design, rev));
  `);
  const trim = design => run('DELETE FROM edit_snaps WHERE design = ? AND rev NOT IN (SELECT rev FROM edit_snaps WHERE design = ? ORDER BY rev DESC LIMIT 20)', design, design);
  const hostOf = u => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
  // A statement is compiled once for each text of SQL and used again.
  const statements = new Map();
  const prepared = sql => { let s = statements.get(sql); if (!s) statements.set(sql, s = db.prepare(sql)); return s; };
  const one = (sql, ...a) => prepared(sql).get(...a), all = (sql, ...a) => prepared(sql).all(...a), run = (sql, ...a) => prepared(sql).run(...a);
  const together = work => { db.exec('BEGIN IMMEDIATE'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  // The plan that counts right now: the most valuable one that is running.
  const running = owner => one(`SELECT * FROM payments WHERE owner = ? AND status = 'paid' AND starts <= ? AND ends > ? ORDER BY amount DESC, starts LIMIT 1`, owner, now(), now());

  // The calendar month in Dhaka (UTC+6, no summer time) that a moment falls in: [start, start of the next month].
  const DHAKA = 6 * 3600e3;
  const month = at => { const d = new Date(at + DHAKA); return [Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - DHAKA, Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - DHAKA]; };

  const SPEED_GIFT = 3; // bonus builds for a Speed, once a month
  function allowance(who) {
    const paid = who.user && !who.admin ? running(who.id) : null;
    const plan = who.admin ? ADMIN : paid ? PAID[paid.plan] : who.user ? FREE : GUEST;
    const [since, renews] = plan.monthly ? month(now()) : [paid ? paid.starts : 0, null];
    // Designs made with a bonus build do not use the plan's builds.
    const used = one('SELECT count(*) n FROM designs WHERE owner = ? AND created >= ? AND bonus IS NULL', who.id, since).n;
    // Bonus builds never expire. Deleted designs still count as spent.
    const bonus = Math.max(0, one('SELECT coalesce(sum(amount), 0) n FROM credits WHERE owner = ?', who.id).n - one('SELECT count(*) n FROM designs WHERE owner = ? AND bonus = 1', who.id).n);
    // A design downloaded once can always be downloaded again. Only new ones count. A design built with a bonus build is always free to download.
    const sent = all('SELECT name FROM downloads WHERE owner = ?', who.id).map(d => d.name);
    const downloaded = [...sent, ...all('SELECT name FROM designs WHERE owner = ? AND bonus = 1 AND name IS NOT NULL', who.id).map(d => d.name)];
    const fresh = plan.monthly ? one('SELECT count(*) n FROM downloads WHERE owner = ? AND created >= ?', who.id, since).n : sent.length;
    return { plan, used, left: Math.max(0, plan.designs - used), bonus, downloaded, downloadsLeft: Math.max(0, plan.downloads - fresh), ends: paid?.ends ?? null, renews };
  }

  // A plan given for free. A plan the person already has goes on after its last day. Any other plan starts now.
  function grant(owner, plan, days, by) {
    const after = one(`SELECT max(ends) e FROM payments WHERE owner = ? AND plan = ? AND status = 'paid' AND ends > ?`, owner, plan.id, now()).e;
    const starts = after || now();
    listed = null; run(`INSERT INTO payments (id, owner, plan, amount, status, created, starts, ends, given) VALUES (?, ?, ?, ?, 'paid', ?, ?, ?, ?)`, randomUUID(), owner, plan.id, plan.price, now(), starts, starts + days * DAY, by);
    return { starts, ends: starts + days * DAY };
  }

  // ---------- Invites ----------
  // No 0, o, 1, i or l, so a code can be read out loud or typed from a screenshot.
  const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
  const makeCode = () => Array.from(randomBytes(7), b => LETTERS[b % LETTERS.length]).join('');
  function codeOf(id) {
    const u = one('SELECT code FROM users WHERE id = ?', id);
    if (!u) return null;
    if (u.code) return u.code;
    for (;;) { const code = makeCode(); if (!one('SELECT 1 x FROM users WHERE code = ?', code)) { run('UPDATE users SET code = ? WHERE id = ? AND code IS NULL', code, id); return one('SELECT code FROM users WHERE id = ?', id).code; } }
  }
  const firstName = name => String(name || '').trim().split(/\s+/)[0].slice(0, 30);
  const inviterOf = code => (/^[a-z0-9]{4,12}$/i.test(code || '') ? one('SELECT id, name FROM users WHERE code = ?', code.toLowerCase()) : null) || null;
  const browserHash = raw => (raw ? createHash('sha256').update(`recode-browser:${raw}`).digest('base64url') : null);
  // Writes at most once a day for each person and browser, so busy requests do not touch the database.
  const noted = new Map();
  function noteBrowser(user, browser) {
    if (!user || !browser) return;
    const key = `${user}|${browser}`, t = now();
    if (t - (noted.get(key) || 0) < 864e5) return;
    if (noted.size > 50000) noted.clear();
    noted.set(key, t); run('INSERT INTO browsers (user, browser, last) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET last = excluded.last', user, browser, t);
  }
  const sharedBrowser = (a, b) => !!one('SELECT 1 x FROM browsers x JOIN browsers y ON y.browser = x.browser WHERE x.user = ? AND y.user = ?', a, b);
  // The first design an invited person finishes pays their inviter. Once only, and it must be inside the same transaction as the design.
  function activate(owner) {
    const u = one('SELECT referred_by, activated FROM users WHERE id = ?', owner);
    if (!u?.referred_by || u.activated) return;
    run('UPDATE users SET activated = ? WHERE id = ?', now(), owner);
    // The friend's account was used in the inviter's own browser: still counted as done, but nobody is paid.
    if (sharedBrowser(u.referred_by, owner)) { event('referral-blocked', u.referred_by, null, 'same browser'); return; }
    const inviter = u.referred_by, active = one('SELECT count(*) n FROM users WHERE referred_by = ? AND activated IS NOT NULL', inviter).n;
    if (active <= REFER.cap) run(`INSERT INTO credits (owner, amount, reason, ref, created) VALUES (?, ?, 'reward', ?, ?)`, inviter, REFER.reward, owner, now());
    for (const [at, plan] of REFER.milestones) {
      if (active < at || one(`SELECT 1 x FROM events WHERE kind = 'milestone' AND who = ? AND detail = ?`, inviter, String(at))) continue;
      grant(inviter, PAID[plan], REFER.days, 'referral'); event('milestone', inviter, null, String(at));
    }
  }

  // 9 letters and digits from the same alphabet as invite codes: too many to guess, easy to read out.
  const makeSlug = () => Array.from(randomBytes(9), b => LETTERS[b % LETTERS.length]).join('');
  const shown = r => r && !r.stopped && { slug: r.slug, views: r.views };

  const hash = token => createHash('sha256').update(token).digest('base64url');
  const event = (kind, who, url = null, detail = null) => run('INSERT INTO events (kind, who, created, url, detail) VALUES (?, ?, ?, ?, ?)', kind, who, now(), url, detail);
  const SESSION = 60 * 864e5; // 60 days, renewed while it is used

  // Everyone with their counts (or one person), for the admin panel.
  const people = (where, ...args) => all(`SELECT u.id, u.email, u.name, u.image, u.created, u.google IS NOT NULL AS google, u.password IS NOT NULL AS password, u.verified,
          (SELECT count(*) FROM designs d WHERE d.owner = u.id AND d.name IS NOT NULL AND d.name NOT LIKE 'gone:%' AND d.deleted IS NULL) AS designs,
          (SELECT max(created) FROM designs d WHERE d.owner = u.id AND d.name IS NOT NULL) AS lastDesign,
          (SELECT count(*) FROM downloads w WHERE w.owner = u.id) AS downloads,
          (SELECT coalesce(sum(amount), 0) FROM payments p WHERE p.owner = u.id AND p.status = 'paid' AND p.given IS NULL) AS spent,
          (SELECT count(*) FROM events e WHERE e.who = u.id AND e.kind = 'failed') AS failed,
          coalesce((SELECT max(created) FROM events e WHERE e.who = u.id AND e.kind = 'signin'), (SELECT max(ends) - 60 * 86400000 FROM sessions s WHERE s.user = u.id)) AS seen
        FROM users u ${where} ORDER BY u.created DESC`, ...args).map(u => {
    const p = running(u.id);
    return { ...u, google: !!u.google, password: !!u.password, verified: !!u.verified, plan: p ? { id: p.id, plan: p.plan, ends: p.ends, given: p.given } : null };
  });
  // The counts are subqueries, so the whole list is slow with thousands of people: it is kept for 30 seconds (and dropped when someone signs up or a plan starts or ends). One person is asked for alone.
  let listed = null;
  return {
    allowance, event,
    // The Speed popup after a build: one record per person, design and choice, so a double click counts once.
    tipped: (who, design, choice) => { if (!one("SELECT 1 x FROM events WHERE kind = 'tip' AND who = ? AND url IS ? AND detail = ?", who, design, choice)) event('tip', who, design, choice); },
    // The Speed popup shows once per person, ever: to anyone who has made a design and has not seen it yet.
    tipDue: who => !!one("SELECT 1 x FROM designs WHERE owner = ? AND name IS NOT NULL AND name NOT LIKE 'gone:%'", who) && !one("SELECT 1 x FROM events WHERE kind = 'tip' AND who = ? AND detail = 'shown'", who),
    // A Speed someone says they sent, from a bKash number. It brings nothing by itself: it waits for the owner to see the money.
    // One open claim per person. Gives back the claim, or null when they already have one waiting.
    speedClaim: (who, design, sender) => together(() => {
      if (one("SELECT 1 x FROM speed_claims WHERE owner = ? AND status = 'review'", who)) return null;
      const id = randomUUID();
      run("INSERT INTO speed_claims (id, owner, sender, design, status, created) VALUES (?, ?, ?, ?, 'review', ?)", id, who, sender, design, now());
      return { id, sender, created: now() };
    }),
    // The owner saw the money: 3 bonus builds, but only the first approved Speed in a month (Dhaka time) brings them. Once only for each claim.
    // Gives back how many builds it brought, or null when the claim is not waiting any more.
    speedApprove: id => together(() => {
      const c = one("SELECT * FROM speed_claims WHERE id = ? AND status = 'review'", id);
      if (!c) return null;
      const gift = one("SELECT 1 x FROM credits WHERE owner = ? AND reason = 'speed' AND created >= ?", c.owner, month(now())[0]) ? 0 : SPEED_GIFT;
      run("UPDATE speed_claims SET status = 'approved', decided = ?, gift = ? WHERE id = ?", now(), gift, id);
      event('speed', c.owner, c.design, JSON.stringify({ name: c.sender }));
      if (gift && !one("SELECT 1 x FROM credits WHERE reason = 'speed' AND ref = ?", id)) run("INSERT INTO credits (owner, amount, reason, ref, created) VALUES (?, ?, 'speed', ?, ?)", c.owner, gift, id, now());
      return gift;
    }),
    speedReject: id => run("UPDATE speed_claims SET status = 'rejected', decided = ?, gift = 0 WHERE id = ? AND status = 'review'", now(), id).changes > 0,
    // What a person sees about their own Speed: the open claim, and the last answer from the last 14 days.
    speedOf: who => ({
      open: one("SELECT sender, created FROM speed_claims WHERE owner = ? AND status = 'review'", who) || null,
      last: one("SELECT status, sender, gift, decided FROM speed_claims WHERE owner = ? AND status <> 'review' AND decided >= ? ORDER BY decided DESC LIMIT 1", who, now() - 14 * DAY) || null,
    }),
    // How many designs a person has made (not in the trash, not gone). The second one brings the Speed popup.
    madeCount: who => one("SELECT count(*) n FROM designs WHERE owner = ? AND name IS NOT NULL AND name NOT LIKE 'gone:%' AND deleted IS NULL", who).n,

    // ---------- The visual editor ----------
    edits: {
      get: design => one('SELECT * FROM edits WHERE design = ?', design),
      open: (design, owner, baseSha, matSha) => together(() => { run('INSERT OR IGNORE INTO edits (design, owner, rev, epoch, base_sha, ops, mat_sha, updated) VALUES (?, ?, 0, 0, ?, ?, ?, ?)', design, owner, baseSha, '[]', matSha, now()); return one('SELECT * FROM edits WHERE design = ?', design); }),
      // Stores a new log if nobody saved in between (same rev and epoch). The new rev, or null when somebody did.
      // A state is kept for going back to at most every 2 minutes, and always when keep is set. The newest 20 stay.
      save: (design, rev, epoch, ops, keep = false) => together(() => {
        const next = rev + 1, done = run('UPDATE edits SET ops = ?, rev = ?, mat_sha = NULL, updated = ? WHERE design = ? AND rev = ? AND epoch = ?', ops, next, now(), design, rev, epoch).changes;
        if (!done) return null;
        const last = one('SELECT max(created) t FROM edit_snaps WHERE design = ? AND epoch = ?', design, epoch).t;
        if (keep || last == null || now() - last >= 12e4) { run('INSERT OR REPLACE INTO edit_snaps (design, rev, epoch, ops, created) VALUES (?, ?, ?, ?, ?)', design, next, epoch, ops, now()); trim(design); }
        return next;
      }),
      // The files were written: remember what they are, unless a newer save has started
      matted: (design, rev, sha) => run('UPDATE edits SET mat_sha = ? WHERE design = ? AND rev = ?', sha, design, rev).changes > 0,
      // The code was saved by hand: it becomes the original, and the log starts again
      rebase: (design, baseSha) => together(() => { run('DELETE FROM edit_snaps WHERE design = ?', design); run('UPDATE edits SET epoch = epoch + 1, rev = rev + 1, ops = ?, base_sha = ?, mat_sha = NULL, updated = ? WHERE design = ?', '[]', baseSha, now(), design); return one('SELECT * FROM edits WHERE design = ?', design); }),
      // A state that is not in the list yet, so a restore can be undone
      keep: design => together(() => { const r = one('SELECT * FROM edits WHERE design = ?', design); if (r) { run('INSERT OR IGNORE INTO edit_snaps (design, rev, epoch, ops, created) VALUES (?, ?, ?, ?, ?)', design, r.rev, r.epoch, r.ops, now()); trim(design); } }),
      snaps: (design, epoch) => all('SELECT rev, ops, created FROM edit_snaps WHERE design = ? AND epoch = ? ORDER BY rev DESC', design, epoch),
      snap: (design, epoch, rev) => one('SELECT rev, ops, created FROM edit_snaps WHERE design = ? AND epoch = ? AND rev = ?', design, epoch, rev),
    },

    // ---------- Feedback ----------
    feedback: {
      // One rating for each design and person: rating it again changes it. text is kept when the new one has none.
      rate: ({ owner, rating, design, text = '' }) => together(() => {
        const old = one("SELECT id, text FROM feedback WHERE owner = ? AND kind = 'rating' AND design IS ?", owner, design);
        if (old) { run('UPDATE feedback SET rating = ?, text = ? WHERE id = ?', rating, text || old.text, old.id); return old.id; }
        const id = randomUUID(); run("INSERT INTO feedback (id, owner, kind, rating, text, design, created) VALUES (?, ?, 'rating', ?, ?, ?, ?)", id, owner, rating, text, design, now()); return id;
      }),
      add: ({ owner, kind, text, design = null, url = null, detail = null }) => {
        const id = randomUUID(); run('INSERT INTO feedback (id, owner, kind, text, design, url, detail, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, owner, kind, text, design, url, detail, now()); return id;
      },
      // The rating row is asked for at most once a day for each person
      rateDue: owner => !one("SELECT 1 x FROM feedback WHERE owner = ? AND kind = 'rating' AND created >= ?", owner, now() - DAY),
      mine: owner => all('SELECT id, kind, rating, text, created, reply, replied FROM feedback WHERE owner = ? ORDER BY created DESC LIMIT 100', owner),
      // For the admin panel: everyone's, newest first, with who sent it and their plan
      list: () => all(`SELECT f.*, u.name, u.email, u.image FROM feedback f LEFT JOIN users u ON u.id = f.owner ORDER BY f.created DESC LIMIT 500`).map(f => { const p = running(f.owner); return { ...f, plan: p ? p.plan : 'free' }; }),
      reply: (id, text) => run('UPDATE feedback SET reply = ?, replied = ? WHERE id = ?', text, now(), id).changes > 0,
      done: (id, on) => run('UPDATE feedback SET done = ? WHERE id = ?', on ? now() : null, id).changes > 0,
      open: () => one('SELECT count(*) n FROM feedback WHERE done IS NULL AND reply IS NULL').n,
    },
    browserHash, noteBrowser, inviterOf: code => { const i = inviterOf(code); return i ? { id: i.id, name: firstName(i.name) } : null; }, codeOf,
    visit: (day, visitor) => run('INSERT INTO visits (day, visitor, first) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET views = views + 1', day, visitor, now()),

    // ---------- Sign-in ----------
    // The same Google account always gets the same id. The first sign-in of an older account finds it by its email.
    // An account made with a password for this email was never confirmed. Google confirms it now, and its password stops working,
    // so nobody can take an address that is not theirs and wait for its owner.
    signIn: ({ google, email, name, image, ref, browser }) => together(() => {
      const found = one('SELECT id, verified FROM users WHERE google = ?', google) || one('SELECT id, verified FROM users WHERE google IS NULL AND email = ? COLLATE NOCASE ORDER BY created LIMIT 1', email);
      if (found) { run(`UPDATE users SET google = ?, email = ?, name = ?, image = ?, verified = 1${found.verified ? '' : ', password = NULL'} WHERE id = ?`, google, email, name, image, found.id); noteBrowser(found.id, browser); return found.id; }
      const id = `u_${randomUUID()}`;
      listed = null; run('INSERT INTO users (id, google, email, name, image, created) VALUES (?, ?, ?, ?, ?, ?)', id, google, email, name, image, now());
      // Only a brand-new account counts for an invite, and never your own.
      const inviter = inviterOf(ref);
      if (inviter && inviter.id !== id && browser && one('SELECT 1 x FROM browsers WHERE user = ? AND browser = ?', inviter.id, browser)) {
        // The inviter has used this very browser: no gift and no link to the inviter, so they can never be rewarded for it.
        event('referral-blocked', inviter.id, null, 'same browser');
      } else if (inviter && inviter.id !== id) {
        run('UPDATE users SET referred_by = ? WHERE id = ?', inviter.id, id);
        run(`INSERT INTO credits (owner, amount, reason, ref, created) VALUES (?, ?, 'gift', ?, ?)`, id, REFER.gift, inviter.id, now());
        event('referral', inviter.id, null, id);
      }
      noteBrowser(id, browser);
      return id;
    }),
    // With an email and a password. Answers null when the email already has an account.
    addPasswordUser: ({ email, name, password }) => together(() => {
      if (one('SELECT 1 x FROM users WHERE email = ? COLLATE NOCASE', email)) return null;
      const id = `u_${randomUUID()}`;
      listed = null; run('INSERT INTO users (id, email, name, image, created, password, verified) VALUES (?, ?, ?, ?, ?, ?, 0)', id, email, name, '', now(), password);
      return id;
    }),
    passwordOf: email => one('SELECT id, email, password, name, image, verified FROM users WHERE email = ? COLLATE NOCASE ORDER BY verified DESC, created LIMIT 1', email) || null,
    // An account that was made with a password and whose email is not confirmed yet
    unconfirmed: email => one('SELECT id, email, name, image FROM users WHERE email = ? COLLATE NOCASE AND verified = 0 AND password IS NOT NULL ORDER BY created LIMIT 1', email) || null,
    // A new code replaces the last one and starts with no wrong tries.
    newCode: (user, hash, minutes) => run('INSERT INTO email_codes (user, hash, ends, tries, sent) VALUES (?, ?, ?, 0, ?) ON CONFLICT (user) DO UPDATE SET hash = excluded.hash, ends = excluded.ends, tries = 0, sent = excluded.sent', user, hash, now() + minutes * 60000, now()),
    // expired: past its 15 minutes. age: milliseconds since it was sent.
    emailCode: user => { const c = one('SELECT hash, ends, tries, sent FROM email_codes WHERE user = ?', user); return c ? { hash: c.hash, tries: c.tries, expired: c.ends <= now(), age: now() - c.sent } : null; },
    forgetCode: user => run('DELETE FROM email_codes WHERE user = ?', user),
    wrongCode: user => run('UPDATE email_codes SET tries = tries + 1 WHERE user = ?', user),
    // The right code: the email is confirmed and the code is used up.
    confirm: user => together(() => { listed = null; run('UPDATE users SET verified = 1 WHERE id = ?', user); run('DELETE FROM email_codes WHERE user = ?', user); return one('SELECT id, email, name, image FROM users WHERE id = ?', user); }),
    // An account that was just made, when its first email could not be sent
    dropNew: user => together(() => { listed = null; run('DELETE FROM email_codes WHERE user = ?', user); run('DELETE FROM users WHERE id = ? AND verified = 0', user); }),
    setPassword: (id, password) => run('UPDATE users SET password = ? WHERE id = ?', password, id),
    newSession: (user, google = false) => { event('signin', user); const token = randomBytes(32).toString('base64url'); run('INSERT INTO sessions (hash, user, ends, google) VALUES (?, ?, ?, ?)', hash(token), user, now() + SESSION, google ? 1 : 0); return token; },
    sessionUser: token => {
      const s = one('SELECT s.hash, s.ends, s.google AS viaGoogle, u.id, u.email, u.name, u.image, u.verified, u.password IS NOT NULL AS hasPassword FROM sessions s JOIN users u ON u.id = s.user WHERE s.hash = ? AND s.ends > ?', hash(token), now());
      if (s && s.ends - now() < SESSION / 2) run('UPDATE sessions SET ends = ? WHERE hash = ?', now() + SESSION, s.hash);
      return s ? { id: s.id, email: s.email, name: s.name, image: s.image, verified: !!s.verified, hasPassword: !!s.hasPassword, viaGoogle: !!s.viaGoogle } : null;
    },
    endSession: token => { run('DELETE FROM sessions WHERE hash = ?', hash(token)); run('DELETE FROM sessions WHERE ends < ?', now()); },
    // Accounts that were made with Clerk, so they keep their designs and payments
    keepUsers: list => together(() => { for (const u of list) run('INSERT OR IGNORE INTO users (id, email, name, image, created) VALUES (?, ?, ?, ?, ?)', u.id, u.email, u.name, u.image || '', u.created || now()); }),
    // Automatic emails. Each one goes once per person (or once per friend, for rewards), written down as a 'mail' event before it is sent.
    // start: when automatic emails began. Only what happens after it is emailed, so nobody gets mail about something old.
    mail: {
      start: () => one("SELECT created FROM events WHERE kind = 'mail-start'") ?.created ?? (event('mail-start', null), now()),
      mark: (who, kind) => (one("SELECT 1 x FROM events WHERE kind = 'mail' AND who = ? AND detail = ?", who, kind) ? false : (event('mail', who, null, kind), true)),
      unmark: (who, kind) => run("DELETE FROM events WHERE kind = 'mail' AND who = ? AND detail = ?", who, kind),
      // Who is due which email. first: a person's first finished design, made after start. invite: a day after that.
      due: (since, dayAgo) => {
        const firsts = `SELECT u.id, u.email, u.name, (SELECT d.name FROM designs d WHERE d.owner = u.id AND d.name IS NOT NULL AND d.name NOT LIKE 'gone:%' ORDER BY d.created LIMIT 1) AS design,
          (SELECT min(d.created) FROM designs d WHERE d.owner = u.id AND d.name IS NOT NULL) AS made FROM users u WHERE u.verified = 1`;
        const not = kind => `NOT EXISTS (SELECT 1 FROM events e WHERE e.kind = 'mail' AND e.who = x.id AND e.detail = '${kind}')`;
        return {
          welcome: all(`SELECT id, email, name FROM users x WHERE created >= ? AND verified = 1 AND ${not('welcome')}`, since),
          first: all(`SELECT * FROM (${firsts}) x WHERE made >= ? AND design IS NOT NULL AND ${not('first')}`, since),
          invite: all(`SELECT * FROM (${firsts}) x WHERE made >= ? AND made <= ? AND ${not('invite')}`, since, dayAgo),
          // A friend activated: one row per reward, with how many friends the inviter has now
          rewards: all(`SELECT c.owner AS id, c.ref, c.amount, u.email, u.name, (SELECT count(*) FROM users f WHERE f.referred_by = c.owner AND f.activated IS NOT NULL) AS friends
            FROM credits c JOIN users u ON u.id = c.owner WHERE c.reason = 'reward' AND c.created >= ?
            AND NOT EXISTS (SELECT 1 FROM events e WHERE e.kind = 'mail' AND e.who = c.owner AND e.detail = 'reward:' || c.ref)`, since),
        };
      },
    },
    close: () => db.close(),
    owner: name => one('SELECT owner FROM designs WHERE name = ? AND deleted IS NULL', name)?.owner ?? null,
    names: owner => all('SELECT name FROM designs WHERE owner = ? AND name IS NOT NULL AND deleted IS NULL', owner).map(d => d.name),
    busy: owner => !!one('SELECT 1 x FROM designs WHERE owner = ? AND name IS NULL', owner),

    // A place is taken before the work starts, so two quick clicks cannot use one place twice.
    // The plan's own builds go first. A bonus build is used only when they are gone.
    reserve: who => together(() => {
      const a = allowance(who), usesBonus = a.left < 1;
      if (usesBonus && a.bonus < 1) return null;
      const id = randomUUID();
      run('INSERT INTO designs (id, owner, created, bonus) VALUES (?, ?, ?, ?)', id, who.id, now(), usesBonus ? 1 : null);
      return id;
    }),
    finish: (id, name) => together(() => {
      run('UPDATE designs SET name = ? WHERE id = ?', name, id);
      const d = one('SELECT owner FROM designs WHERE id = ?', id); if (d) activate(d.owner);
    }),
    // What an invite page shows. Null when the person has no account of their own (guests).
    invite: id => {
      const code = codeOf(id); if (!code) return null;
      const friends = one('SELECT count(*) n FROM users WHERE referred_by = ?', id).n, active = one('SELECT count(*) n FROM users WHERE referred_by = ? AND activated IS NOT NULL', id).n;
      const step = REFER.milestones.find(([at]) => at > active), from = one('SELECT i.name FROM users u JOIN users i ON i.id = u.referred_by WHERE u.id = ?', id);
      return { code, friends, active, earned: one(`SELECT coalesce(sum(amount), 0) n FROM credits WHERE owner = ? AND reason = 'reward'`, id).n,
        next: step ? { at: step[0], plan: step[1], planName: PAID[step[1]].name } : null, from: from ? firstName(from.name) : null };
    },
    // Turning sharing on again gives the same address. Only the owner of a design that is not in the trash can turn it on.
    share: (owner, name) => together(() => {
      if (!one('SELECT 1 x FROM designs WHERE owner = ? AND name = ? AND deleted IS NULL', owner, name)) return null;
      const old = one('SELECT slug, owner FROM shares WHERE name = ?', name);
      if (old && old.owner !== owner) run('DELETE FROM shares WHERE name = ?', name); // the design changed hands
      if (old && old.owner === owner) run('UPDATE shares SET stopped = NULL WHERE name = ?', name);
      else for (;;) { const slug = makeSlug(); if (!one('SELECT 1 x FROM shares WHERE slug = ?', slug)) { run('INSERT INTO shares (slug, owner, name, created) VALUES (?, ?, ?, ?)', slug, owner, name, now()); break; } }
      return shown(one('SELECT * FROM shares WHERE name = ?', name));
    }),
    unshare: (owner, name) => run('UPDATE shares SET stopped = ? WHERE owner = ? AND name = ? AND stopped IS NULL', now(), owner, name).changes > 0,
    sharing: owner => new Map(all('SELECT * FROM shares WHERE owner = ? AND stopped IS NULL', owner).map(r => [r.name, shown(r)])),
    // What a public page needs: who made it and whether it is still shared. state: 'live', 'stopped' or null for an address that never existed.
    // Never an email address.
    shared: slug => {
      const r = /^[a-z0-9]{6,16}$/.test(slug || '') ? one(`SELECT s.*, u.name AS who, u.image, d.deleted, d.name AS present FROM shares s JOIN users u ON u.id = s.owner
        LEFT JOIN designs d ON d.name = s.name AND d.owner = s.owner WHERE s.slug = ?`, slug) : null;
      if (!r) return null;
      return { slug: r.slug, owner: r.owner, name: r.name, first: firstName(r.who), image: r.image || '', code: codeOf(r.owner), state: r.stopped || !r.present || r.deleted !== null ? 'stopped' : 'live' };
    },
    seen: slug => run('UPDATE shares SET views = views + 1 WHERE slug = ?', slug),
    // Designs that were saved from a block page: trashed, and one bonus build back. Once for each design name.
    designRows: () => all('SELECT name, owner FROM designs WHERE name IS NOT NULL AND deleted IS NULL'),
    cleaned: what => !!one(`SELECT 1 x FROM events WHERE kind = 'cleanup' AND detail = ?`, what),
    markCleaned: what => event('cleanup', null, null, what),
    refund: (owner, name) => together(() => {
      if (one(`SELECT 1 x FROM events WHERE kind = 'refund' AND detail = ?`, name)) return false;
      const done = run('UPDATE designs SET deleted = ? WHERE owner = ? AND name = ? AND deleted IS NULL', now(), owner, name).changes > 0;
      if (!done) return false;
      run('UPDATE shares SET stopped = ? WHERE name = ? AND stopped IS NULL', now(), name);
      run(`INSERT INTO credits (owner, amount, reason, ref, created) VALUES (?, 1, 'refund', ?, ?)`, owner, name, now());
      event('refund', owner, null, name); return true;
    }),
    // Remember a site that blocked us (the reason is the sentence shown). Forgotten after 24 hours, or when a build of it works.
    block: (url, reason) => { const h = hostOf(url); if (h) run('INSERT OR REPLACE INTO blocked_hosts (host, reason, until) VALUES (?, ?, ?)', h, reason, now() + 864e5); },
    unblock: url => run('DELETE FROM blocked_hosts WHERE host = ?', hostOf(url)),
    blockedReason: url => one('SELECT reason FROM blocked_hosts WHERE host = ? AND until > ?', hostOf(url), now())?.reason ?? null,
    blockedHosts: () => all('SELECT host, reason, until FROM blocked_hosts WHERE until > ? ORDER BY until DESC', now()),
    release: id => run('DELETE FROM designs WHERE id = ? AND name IS NULL', id),

    // Downloading the same design again is always fine.
    download: (who, name) => together(() => {
      const a = allowance(who);
      if (a.downloaded.includes(name)) return true;
      if (a.downloadsLeft < 1) return false;
      run('INSERT INTO downloads (owner, name, created) VALUES (?, ?, ?)', who.id, name, now());
      return true;
    }),

    // A guest who signs in keeps the design, as long as the account still has room for it.
    adopt: (guest, who) => together(() => {
      for (const d of all('SELECT id FROM designs WHERE owner = ?', guest)) if (allowance(who).left > 0) run('UPDATE designs SET owner = ?, created = ? WHERE id = ?', who.id, now(), d.id);
    }),

    // ---------- Whole websites. A page is waiting, building, done, failed or stopped. ----------
    newSite: (owner, { url, title, pages, options }) => together(() => {
      const id = randomUUID();
      run('INSERT INTO sites (id, owner, url, title, created, options) VALUES (?, ?, ?, ?, ?, ?)', id, owner, url, title, now(), JSON.stringify(options || {}));
      pages.forEach((p, i) => run(`INSERT INTO site_pages (site, place, url, status) VALUES (?, ?, ?, 'waiting')`, id, i, p));
      return id;
    }),
    sites: owner => all('SELECT id, url, title, created, options FROM sites WHERE owner = ? AND deleted IS NULL ORDER BY created DESC', owner).map(s => ({ ...s, options: JSON.parse(s.options || '{}'), pages: all('SELECT url, status, name, error FROM site_pages WHERE site = ? ORDER BY place', s.id) })),
    building: owner => !!one(`SELECT 1 x FROM site_pages p JOIN sites s ON s.id = p.site WHERE s.owner = ? AND p.status IN ('waiting', 'building')`, owner),
    nextPage: site => one(`SELECT place, url FROM site_pages WHERE site = ? AND status = 'waiting' ORDER BY place LIMIT 1`, site),
    beginPage: (site, place) => run(`UPDATE site_pages SET status = 'building' WHERE site = ? AND place = ? AND status = 'waiting'`, site, place).changes > 0,
    pageDone: (site, place, owner, name) => together(() => {
      run('INSERT INTO designs (id, owner, name, created) VALUES (?, ?, ?, ?)', randomUUID(), owner, name, now());
      activate(owner);
      run(`UPDATE site_pages SET status = 'done', name = ?, error = NULL WHERE site = ? AND place = ?`, name, site, place);
    }),
    pageFailed: (site, place, error, raw) => { run(`UPDATE site_pages SET status = 'failed', error = ? WHERE site = ? AND place = ?`, error, site, place); const p = one('SELECT s.owner, p.url FROM site_pages p JOIN sites s ON s.id = p.site WHERE p.site = ? AND p.place = ?', site, place); if (p) event('failed', p.owner, p.url, raw ? `${error} (${raw})` : error); },
    pageStopped: (site, place) => { run(`UPDATE site_pages SET status = 'stopped' WHERE site = ? AND place = ?`, site, place); const p = one('SELECT s.owner, p.url FROM site_pages p JOIN sites s ON s.id = p.site WHERE p.site = ? AND p.place = ?', site, place); if (p) event('cancelled', p.owner, p.url); },
    stopSite: site => run(`UPDATE site_pages SET status = 'stopped' WHERE site = ? AND status = 'waiting'`, site),
    resumeSite: site => run(`UPDATE site_pages SET status = 'waiting', error = NULL WHERE site = ? AND status IN ('failed', 'stopped')`, site),

    // ---------- Trash. Nothing here gives a used design back. ----------
    siteOf: name => one('SELECT s.id FROM site_pages p JOIN sites s ON s.id = p.site WHERE p.name = ?', name)?.id ?? null,
    renameSite: (id, title) => run('UPDATE sites SET title = ? WHERE id = ?', title, id),
    take: (owner, name) => run('INSERT OR IGNORE INTO designs (id, owner, name, created) VALUES (?, ?, ?, ?)', randomUUID(), owner, name, now()), // local mode only
    trashed: () => new Set(all('SELECT name FROM designs WHERE deleted IS NOT NULL').map(d => d.name)),
    // A deleted design stops being shared. Restoring it does not turn the link back on.
    trash: (owner, name) => together(() => {
      const done = run('UPDATE designs SET deleted = ? WHERE owner = ? AND name = ? AND deleted IS NULL', now(), owner, name).changes > 0;
      if (done) run('UPDATE shares SET stopped = ? WHERE name = ? AND stopped IS NULL', now(), name);
      return done;
    }),
    trashSite: (owner, id) => together(() => {
      if (!run('UPDATE sites SET deleted = ? WHERE owner = ? AND id = ? AND deleted IS NULL', now(), owner, id).changes) return false;
      run('UPDATE shares SET stopped = ? WHERE stopped IS NULL AND name IN (SELECT name FROM site_pages WHERE site = ?)', now(), id);
      run('UPDATE designs SET deleted = ? WHERE owner = ? AND deleted IS NULL AND name IN (SELECT name FROM site_pages WHERE site = ?)', now(), owner, id); return true;
    }),
    restore: (owner, name) => run('UPDATE designs SET deleted = NULL WHERE owner = ? AND name = ?', owner, name).changes > 0,
    restoreSite: (owner, id) => together(() => {
      if (!run('UPDATE sites SET deleted = NULL WHERE owner = ? AND id = ?', owner, id).changes) return false;
      run('UPDATE designs SET deleted = NULL WHERE owner = ? AND name IN (SELECT name FROM site_pages WHERE site = ?)', owner, id); return true;
    }),
    inTrash: owner => ({
      sites: all('SELECT id, url, title, deleted FROM sites WHERE owner = ? AND deleted IS NOT NULL', owner).map(s => ({ ...s, names: all('SELECT name FROM site_pages WHERE site = ? AND name IS NOT NULL', s.id).map(p => p.name) })),
      designs: all(`SELECT name, deleted FROM designs WHERE owner = ? AND deleted IS NOT NULL AND name NOT LIKE 'gone:%' AND name NOT IN (SELECT p.name FROM site_pages p JOIN sites s ON s.id = p.site WHERE p.name IS NOT NULL AND s.deleted IS NOT NULL)`, owner),
    }),
    // For good. The row stays without its name's files, and the name can never be used again.
    forget: (owner, name) => together(() => {
      const done = run("UPDATE designs SET name = 'gone:' || id WHERE owner = ? AND name = ? AND deleted IS NOT NULL", owner, name).changes > 0;
      if (done) { run('DELETE FROM shares WHERE name = ?', name); run('DELETE FROM edits WHERE design = ?', name); run('DELETE FROM edit_snaps WHERE design = ?', name); }
      return done;
    }),
    forgetSite: id => together(() => { run('DELETE FROM site_pages WHERE site = ?', id); run('DELETE FROM sites WHERE id = ? AND deleted IS NOT NULL', id); }),
    oldTrash: days => ({ designs: all("SELECT owner, name FROM designs WHERE deleted < ? AND name NOT LIKE 'gone:%'", now() - days * DAY), sites: all('SELECT id FROM sites WHERE deleted < ?', now() - days * DAY).map(s => s.id) }),

    newPayment(owner, plan) {
      const id = randomUUID().replaceAll('-', '').slice(0, 20);
      run(`INSERT INTO payments (id, owner, plan, amount, status, created) VALUES (?, ?, ?, ?, 'new', ?)`, id, owner, plan.id, plan.price, now());
      return id;
    },
    sent: (id, bkashId) => run(`UPDATE payments SET bkash_id = ?, status = 'sent' WHERE id = ?`, bkashId, id),
    payment: bkashId => one('SELECT * FROM payments WHERE bkash_id = ?', bkashId),
    unclear: owner => all(`SELECT * FROM payments WHERE owner = ? AND status = 'checking'`, owner),
    mark: (id, status) => run(`UPDATE payments SET status = ? WHERE id = ? AND status <> 'paid'`, status, id),
    paid: (id, trxId) => together(() => {
      const p = one('SELECT * FROM payments WHERE id = ?', id);
      if (p.status === 'paid') return;
      const current = running(p.owner);
      // A bigger plan starts now. The same or a smaller one starts when the last one ends, so no paid day is lost.
      const starts = current && p.amount <= current.amount ? one(`SELECT max(ends) e FROM payments WHERE owner = ? AND status = 'paid'`, p.owner).e : now();
      listed = null; run(`UPDATE payments SET status = 'paid', trx_id = ?, starts = ?, ends = ? WHERE id = ?`, trxId, starts, starts + DAYS * DAY, id);
    }),
    payments: owner => all(`SELECT plan, amount, status, trx_id AS trx, created, starts, ends FROM payments WHERE owner = ? AND status IN ('paid', 'checking', 'review', 'rejected') ORDER BY created DESC LIMIT 50`, owner),

    // ---------- Payments sent by hand: the customer reports a transaction, the owner checks it. ----------
    claim: (owner, plan, { trx, sender, buyer }) => together(() => {
      if (one(`SELECT 1 x FROM payments WHERE owner = ? AND status = 'review'`, owner)) return 'waiting';
      if (one(`SELECT 1 x FROM payments WHERE trx_id = ? AND status IN ('review', 'paid')`, trx)) return 'used';
      run(`INSERT INTO payments (id, owner, plan, amount, status, trx_id, sender, buyer, created) VALUES (?, ?, ?, ?, 'review', ?, ?, ?, ?)`, randomUUID(), owner, plan.id, plan.price, trx, sender, buyer, now());
      return 'ok';
    }),
    claims: () => all(`SELECT id, plan, amount, status, trx_id AS trx, sender, buyer, created FROM payments WHERE sender IS NOT NULL ORDER BY created DESC LIMIT 200`),
    claimed: id => one('SELECT * FROM payments WHERE id = ? AND sender IS NOT NULL', id),
    usedElsewhere: p => !!one(`SELECT 1 x FROM payments WHERE trx_id = ? AND id <> ? AND status IN ('review', 'paid')`, p.trx_id, p.id),
    toCheck: () => one(`SELECT count(*) n FROM payments WHERE status = 'review'`).n,
    reject: id => run(`UPDATE payments SET status = 'rejected' WHERE id = ? AND status = 'review'`, id),

    // ---------- The admin panel ----------
    admin: {
      // Counts for the overview, plus the times of recent sign-ups and designs so the page can draw them per day.
      overview(since) {
        const t = now(), week = t - 7 * DAY, month = t - 30 * DAY, live = "name IS NOT NULL AND name NOT LIKE 'gone:%'";
        const active = all(`SELECT plan, given FROM payments WHERE status = 'paid' AND starts <= ? AND ends > ?`, t, t);
        const plans = {}; for (const p of active) plans[p.plan] = (plans[p.plan] || 0) + 1;
        return {
          users: one('SELECT count(*) n FROM users').n, usersWeek: one('SELECT count(*) n FROM users WHERE created >= ?', week).n,
          designs: one(`SELECT count(*) n FROM designs WHERE ${live} AND deleted IS NULL`).n, designsWeek: one(`SELECT count(*) n FROM designs WHERE ${live} AND deleted IS NULL AND created >= ?`, week).n,
          active: active.length, gifted: active.filter(p => p.given).length, plans,
          income: one(`SELECT coalesce(sum(amount), 0) n FROM payments WHERE status = 'paid' AND given IS NULL`).n,
          incomeMonth: one(`SELECT coalesce(sum(amount), 0) n FROM payments WHERE status = 'paid' AND given IS NULL AND created >= ?`, month).n,
          toCheck: one(`SELECT count(*) n FROM payments WHERE status = 'review'`).n,
          speedToCheck: one(`SELECT count(*) n FROM speed_claims WHERE status = 'review'`).n,
          feedbackWeek: one('SELECT count(*) n FROM feedback WHERE created >= ?', week).n, feedbackOpen: one('SELECT count(*) n FROM feedback WHERE done IS NULL AND reply IS NULL').n,
          ratingsWeek: one("SELECT count(*) n FROM feedback WHERE kind = 'rating' AND created >= ?", week).n, greatWeek: one("SELECT count(*) n FROM feedback WHERE kind = 'rating' AND rating = 3 AND created >= ?", week).n,
          sites: one('SELECT count(*) n FROM sites WHERE deleted IS NULL').n,
          shared: one('SELECT count(*) n FROM shares WHERE stopped IS NULL').n, shareViews: one('SELECT coalesce(sum(views), 0) n FROM shares').n,
          referrals: one('SELECT count(*) n FROM users WHERE referred_by IS NOT NULL').n, referralsWeek: one('SELECT count(*) n FROM users WHERE referred_by IS NOT NULL AND created >= ?', week).n,
          referralsBlocked: one(`SELECT count(*) n FROM events WHERE kind = 'referral-blocked'`).n,
          designTimes: all(`SELECT created FROM designs WHERE ${live} AND deleted IS NULL AND created >= ?`, since).map(d => d.created),
          userTimes: all('SELECT created FROM users WHERE created >= ?', since).map(u => u.created),
        };
      },
      users: () => (listed && now() - listed.at < 3e4 ? listed : (listed = { at: now(), rows: people('') })).rows,
      user: id => people('WHERE u.id = ?', id)[0] || null,
      designs: (limit = 600) => all(`SELECT d.name, d.owner, d.created, d.deleted, u.name AS ownerName, u.email AS ownerEmail FROM designs d LEFT JOIN users u ON u.id = d.owner
        WHERE d.name IS NOT NULL AND d.name NOT LIKE 'gone:%' ORDER BY d.created DESC LIMIT ?`, limit),
      // Everyone who saw the Speed popup, with what they chose and when, newest first.
      speeds: () => {
        const people = new Map(), person = r => people.get(r.who) || people.set(r.who, { id: r.who, name: r.name, email: r.email, image: r.image || '', paid: [] }).get(r.who);
        for (const r of all(`SELECT e.who, e.detail, max(e.created) t, u.name, u.email, u.image FROM events e LEFT JOIN users u ON u.id = e.who WHERE e.kind = 'tip' AND e.who IS NOT NULL GROUP BY e.who, e.detail`)) person(r)[r.detail] = r.t;
        for (const r of all(`SELECT e.who, e.created, e.url design, e.detail, u.name, u.email, u.image FROM events e LEFT JOIN users u ON u.id = e.who WHERE e.kind = 'speed' ORDER BY e.created DESC`)) {
          let d = {}; try { d = JSON.parse(r.detail); } catch { /* old row */ }
          person(r).paid.push({ created: r.created, gave: d.name, design: r.design });
        }
        const gifts = new Map(all("SELECT owner, sum(amount) n FROM credits WHERE reason = 'speed' GROUP BY owner").map(g => [g.owner, g.n]));
        const list = [...people.values()].map(p => ({ ...p, gift: gifts.get(p.id) || 0, last: Math.max(p.shown || 0, p.later || 0, p.send || 0, p.close || 0, p.paid[0]?.created || 0) })).sort((a, b) => b.last - a.last);
        // Claims: waiting ones first (oldest first, so nobody waits longest), then the checked ones. gotThisMonth: an approval now would bring no builds.
        const claims = all(`SELECT c.id, c.owner, c.sender, c.design, c.status, c.created, c.decided, c.gift, u.name, u.email, u.image FROM speed_claims c LEFT JOIN users u ON u.id = c.owner
          ORDER BY c.status = 'review' DESC, CASE WHEN c.status = 'review' THEN c.created END ASC, c.created DESC LIMIT 300`)
          .map(c => ({ ...c, gotThisMonth: c.status === 'review' && !!one("SELECT 1 x FROM credits WHERE owner = ? AND reason = 'speed' AND created >= ?", c.owner, month(now())[0]) }));
        return { claims, people: list };
      },
      subscriptions: () => all(`SELECT p.id, p.owner, p.plan, p.amount, p.given, p.trx_id AS trx, p.created, p.starts, p.ends, u.name, u.email, u.image
        FROM payments p LEFT JOIN users u ON u.id = p.owner WHERE p.status = 'paid' ORDER BY p.ends DESC LIMIT 300`).map(p => ({ ...p, active: p.starts <= now() && p.ends > now(), waiting: p.starts > now() })),
      // Everything one person did, for their page in the admin panel.
      activity: id => ({
        designs: all('SELECT name, created, deleted FROM designs WHERE owner = ? AND name IS NOT NULL ORDER BY created DESC', id),
        downloads: all('SELECT name, created FROM downloads WHERE owner = ? ORDER BY created DESC', id),
        payments: all('SELECT id, plan, amount, status, trx_id AS trx, created, starts, ends, given FROM payments WHERE owner = ? ORDER BY created DESC', id),
        sites: all('SELECT id, url, title, created, deleted FROM sites WHERE owner = ? ORDER BY created DESC', id),
        events: all('SELECT kind, created, url, detail FROM events WHERE who = ? ORDER BY created DESC LIMIT 300', id),
      }),
      // Everything since a moment: visits, sign-ups, sign-ins, builds that finished, failed or were cancelled, per day too.
      // Finished builds and sign-ups come from the designs and users, so they go back to the start. The rest is recorded from the day events began.
      report(since) {
        const live = "name IS NOT NULL", count = (kind) => one('SELECT count(*) n FROM events WHERE kind = ? AND created >= ?', kind, since).n;
        const local = col => `date(${col} / 1000, 'unixepoch', 'localtime')`, days = {};
        const put = (rows, key) => { for (const r of rows) (days[r.day] ||= { day: r.day, visitors: 0, views: 0, signups: 0, signins: 0, built: 0, failed: 0, cancelled: 0 })[key] = r.n; };
        put(all('SELECT day, count(*) n FROM visits WHERE first >= ? GROUP BY day', since), 'visitors');
        put(all('SELECT day, sum(views) n FROM visits WHERE first >= ? GROUP BY day', since), 'views');
        put(all(`SELECT ${local('created')} day, count(*) n FROM users WHERE created >= ? GROUP BY day`, since), 'signups');
        put(all(`SELECT ${local('created')} day, count(*) n FROM designs WHERE ${live} AND created >= ? GROUP BY day`, since), 'built');
        for (const k of ['signin', 'failed', 'cancelled']) put(all(`SELECT ${local('created')} day, count(*) n FROM events WHERE kind = ? AND created >= ? GROUP BY day`, k, since), k === 'signin' ? 'signins' : k);
        const visits = one('SELECT count(*) n, coalesce(sum(views), 0) v FROM visits WHERE first >= ?', since);
        return {
          visitors: visits.n, views: visits.v,
          signups: one('SELECT count(*) n FROM users WHERE created >= ?', since).n,
          signins: count('signin'), signedIn: one(`SELECT count(DISTINCT who) n FROM events WHERE kind = 'signin' AND created >= ?`, since).n,
          built: one(`SELECT count(*) n FROM designs WHERE ${live} AND created >= ?`, since).n,
          builders: one(`SELECT count(DISTINCT owner) n FROM designs WHERE ${live} AND created >= ?`, since).n,
          failed: count('failed'), cancelled: count('cancelled'), editOpens: count('edit-open'), editErrors: count('edit-save-error'), editConflicts: count('edit-conflict'),
          recordedFrom: one("SELECT min(t) t FROM (SELECT min(created) t FROM events UNION ALL SELECT min(first) FROM visits)").t,
          days: Object.values(days).sort((a, b) => (a.day < b.day ? 1 : -1)),
          // retried: the owner's build of this address was started again from the admin panel after it failed
          failures: all(`SELECT e.created, e.url, e.detail, e.who AS owner, u.name, u.email, EXISTS (SELECT 1 FROM events r WHERE r.kind = 'retry' AND r.who = e.who AND r.url = e.url AND r.created >= e.created) AS retried FROM events e LEFT JOIN users u ON u.id = e.who WHERE e.kind = 'failed' AND e.created >= ? ORDER BY e.created DESC LIMIT 50`, since),
          tips: Object.fromEntries(['shown', 'later', 'send', 'copy', 'close'].map(k => [k, one("SELECT count(*) n FROM events WHERE kind = 'tip' AND detail = ? AND created >= ?", k, since).n])),
          speeds: all(`SELECT e.created, e.url design, e.detail, u.name, u.email FROM events e LEFT JOIN users u ON u.id = e.who WHERE e.kind = 'speed' AND e.created >= ? ORDER BY e.created DESC LIMIT 100`, since)
            .map(({ detail, ...r }) => { let d = {}; try { d = JSON.parse(detail); } catch { /* old row */ } return { ...r, gave: d.name }; }),
        };
      },
      // A plan the person already has goes on after its last day. Any other plan starts now.
      give: (owner, plan, days, by) => together(() => grant(owner, plan, days, by)),
      // Ends every plan of a person today, also ones that were still to come. Their payments stay in the list.
      end: owner => (listed = null, run(`UPDATE payments SET ends = ?, starts = min(starts, ?) WHERE owner = ? AND status = 'paid' AND ends > ?`, now(), now(), owner, now()).changes),
    },
  };
}
