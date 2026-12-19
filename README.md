# RECODE

Paste a page URL, get clean and editable HTML and CSS that looks like the original.

## Start

    cd RECODE
    npm start

Open http://localhost:4600, press Get started, sign in with Google and paste a URL. The dashboard shows the build live, then the page next to the original, and the studio opens its code. Most pages take up to two minutes.
Needs Node 22 or newer and Google Chrome. If packages are missing, run `npm install` once.

Without the app: `npm run convert -- https://example.com`

## Accounts, plans and payments

| | Designs | CSS | ZIP downloads |
|---|---|---|---|
| Free | 1 in total | open | 1 design |
| Starter, 99 taka | 5 per 30 days | open | all |
| Plus, 299 taka | 15 per 30 days | open | all |
| Premium, 999 taka | unlimited, and whole websites | open | all |

Building always needs a Google sign-in; the server refuses everybody else. Designs that visitors made before this rule stay readable in their browser and move into their account when they sign in.

Premium can build a whole website: `src/site.js` finds the pages and shows pages with the same design (products, posts) once, up to 50 are built, one after another in the background, and one ZIP holds them all with working links. `node test/site.mjs` checks this.

Limits and prices are in `src/plans.js`. The prices shown on the pages are in `web/public/landing/index.html` and `web/src/Account.jsx`.

1. Copy `.env.example` to `.env`.
2. Google sign-in: at https://console.cloud.google.com make a project, then in Google Auth Platform fill in Branding, choose External under Audience and publish the app, and add a Client of the type Web application. Its allowed redirect address is `<APP_URL>/auth/google/callback` (also `http://localhost:4600/auth/google/callback` for your computer). Put the client id and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Sign-in goes straight from this server to Google: no other service, and the session stays in RECODE's own database.
3. Put your own Google address in `ADMIN_EMAIL`, or several separated by commas. Those accounts get the Owner plan, with no limits. Folders made with `cli.js` or in local mode belong to no account and only show with `npm run start:local`.
4. bKash: put your number in `BKASH_NUMBER`. Customers use Send Money and enter the transaction ID, and you approve it under **Payments** (only the owner sees that page). With merchant keys in `.env` payments become automatic. Keep `BKASH_MODE=sandbox` until a test payment works, then change it to `live`.
5. Restart with `npm start`. The first lines say what is switched on.

`npm run start:local` skips accounts and limits and only works on this computer.
Accounts, downloads and payments are in `data/recode.db`. Back that folder up.

## Invites

Every signed-in person has a link, `/r/<code>`. It sets a 30-day `recode_ref` cookie and serves the landing page with a preview that names the inviter by first name. A friend who signs in with Google and gets a **new** account receives 3 bonus builds at once. The inviter gets 3 when that friend finishes a first design, so accounts that never build earn nothing. 5 active friends give Plus free for 30 days, 20 give Premium, once each (a given plan, not income). The per-friend reward stops after 50 friends. All numbers are `REFER` in `src/plans.js`.

Same-browser check: the server gives every browser a `recode_guest` cookie and keeps a hash of it (table `browsers`) for each signed-in person. If the inviter has used the friend's browser, the friend gets no gift and is not linked to the inviter (event `referral-blocked`, counted in the admin overview). The same applies at the friend's first build if their account was later used in the inviter's browser. There is no IP check on purpose: mobile carriers and shared Wi-Fi put many real people behind one address.

Bonus builds never expire and are used only after the plan's own builds. A design made with one can always be downloaded. `GET /api/invite` and `GET /api/me?full` return the invite details. `node test/referral.mjs` checks the rules.

## Made with RECODE (share pages)

A design is private until its owner presses **Share** (Designs menu, Studio header, or the strip after a build). That makes `/d/<slug>`: a public page with the owner's first name, the address of the site, the match, a before and after slider and a sign-up button. The slug is 9 random letters and digits, kept in the `shares` table (`slug, owner, name, created, stopped, views`), and the same design always gets the same slug. Only screenshots are served (`/d/<slug>/before.png`, `after.png`, `og.png`, cut from `report/original-1440.png` and `rebuilt-1440.png` with pngjs and kept next to the report as `share-*.png`), never code, files or an email address. Visiting the page sets the owner's `recode_ref` cookie unless the visitor already has one, so a new account becomes their friend. People count as views, bots do not.

Stopping, deleting or erasing a design ends the link: `/d/<slug>` then answers 410 (or 404 once erased). Restoring from the trash does not turn it back on. `POST` and `DELETE /api/designs/<name>/share` turn it on and off, and `GET /api/projects` carries `share` for each design. The page template is `web/public/share/index.html`. `node test/share.mjs` checks all of it.

## Bangla and English

The pages are written in English. `web/public/brand/lang.js` replaces every text with the Bangla one from `web/public/brand/bn.js`, also when the page changes, and the switch in the top bar changes the language at once. Visitors from Bangladesh start in Bangla.

After adding or changing a text, add the exact English text and its translation to `words` in `bn.js`, or to `patterns` when it holds a number or a name. `npm run test:lang` lists every text that has no Bangla yet. `npm run lint` checks the code. Mark text that must never change, such as code or a person's name, with `translate="no"`.

## On a small server

One page is built at a time, in its own low-priority process. Measured on one real page: about 1 GB at the peak with the small Chrome, 1.6 GB with the normal one. Between builds only the web server runs, about 100 MB.

On Ubuntu or Debian with Node 22.13 or newer:

```
sudo useradd --system --home /opt/recode recode
# copy the project to /opt/recode, without node_modules, data and output
cd /opt/recode && sudo mkdir -p data output && sudo npm ci --omit=dev
sudo PLAYWRIGHT_BROWSERS_PATH=/opt/recode/browsers npx playwright-core install --with-deps chromium-headless-shell
sudo chown -R recode data output && sudo chown recode .env && sudo chmod 600 .env
sudo cp deploy/recode.service /etc/systemd/system/ && sudo systemctl enable --now recode
```

Set `APP_URL` in `.env` to the https address. The memory and CPU limits and `BUILDS_AT_ONCE=1` (builds running together; one build at a time keeps Chrome within RECODE's 4 GB) are in `deploy/recode.service`.

### nginx and Cloudflare (for busy days)

`deploy/nginx.conf` compresses text (gzip), serves `/assets`, `/brand` and `/landing` files straight from `/opt/recode/public` (hashed asset names for a year, the rest for a day), keeps `/` and `/r/<code>` for 60 seconds in a small cache, and turns buffering off only for the live build view (`/api/jobs/<id>`). Certbot edited the live file on the server, so merge the changes into it and keep its https and redirect lines, do not overwrite it blindly:

```
sudo cp deploy/nginx.conf /etc/nginx/sites-available/recode && sudo nginx -t && sudo systemctl reload nginx
sudo chmod -R o+rX /opt/recode/public && sudo chmod o+x /opt/recode   # nginx must be able to read the files
sudo cp deploy/recode.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl restart recode
```

Cloudflare: add a Cache Rule for hostname `recode.meer.men` where the path is `/` or starts with `/r/`: "Eligible for cache", Edge TTL "Use cache-control header if present" (the page says `s-maxage=60`). Files under `/assets/*` are cached automatically because of their extension.

### Going live by itself

On the server a timer looks at the `main` branch on GitHub every minute. A new version is first started on another port. Only when it answers does it take over. It waits up to 20 minutes for pages that are being built to finish, then takes over anyway and any build still running stops. The script itself is installed by hand, so after changing it run `sudo install -m 755 deploy/recode-deploy.sh /usr/local/sbin/recode-deploy`. If it does not answer afterwards, the old version comes back by itself. `.env`, `data` and `output` are never touched, and the last five copies of `data` are in `/var/lib/recode-deploy`.

```
sudo install -m 755 deploy/recode-deploy.sh /usr/local/sbin/recode-deploy
sudo cp deploy/recode-deploy.service deploy/recode-deploy.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now recode-deploy.timer
journalctl -u recode-deploy     # what happened
```

A version that was refused is not tried again. After fixing the cause, push again, or run `sudo rm /var/lib/recode-deploy/bad && sudo systemctl start recode-deploy`.

The script itself is installed by hand, so a push can never change what runs as root. Build the pages (`cd web && npx vite build`) before a push: the server only copies `public/`.

### Behind Cloudflare

Styles, scripts, pictures and fonts may be kept for a year; their address changes with their content. Accounts, designs and downloads are never kept. Cloudflare does not keep pages by itself: add a cache rule for the address `/` (Eligible for cache, use the cache-control of the origin) to keep the landing page for five minutes.

## In the app

- **Desktop / Tablet / Phone** show the page at that width, with the match % next to it.
- **Rebuilt / Original / Difference** switch between your version, the original and what differs.
- Edit `index.html` or `style.css` and the preview follows. Ctrl+S saves.
- **Measure again** compares your edited version with the original screenshots.
- **Download ZIP** gives `index.html`, `css/` and `assets/`.

Results are kept in `output/`. Converting the same URL again makes a new folder, so edits are never overwritten.

## How it works

| File | Job |
|---|---|
| `src/capture.js` | Opens the page in Chrome, takes screenshots, collects images and fonts |
| `src/collect.js` | Works out which CSS rules win for every element, per screen size and hover state |
| `src/prepare.js` | Removes junk and useless wrappers, picks semantic tags, saves assets |
| `src/names.js` | Chooses readable class names |
| `src/render.js` | Writes the HTML and CSS |
| `src/refine.js` | Removes CSS without effect, corrects elements that differ |
| `src/compare.js` | Pixel comparison, in bands of rows to save memory |
| `src/queue.js` | The line: one build at a time, first come first served |
| `src/build.js` | Runs each build in its own process |
| `server.js`, `src/app.js` | The web server and its rules |
| `src/plans.js`, `src/store.js` | Limits and prices, the database |
| `src/google.js`, `src/bkash.js` | Google sign-in, bKash payments |
| `web/` | Landing page (plain HTML in `web/public/landing/`) and studio (React, Tailwind). After a change run `npm run build` in `web/` |
| `public/` | Built from `web/`, do not edit by hand |

`npm test` checks the converter offline. `npm run test:accounts` checks every account, limit and payment rule with stand-ins for Google and bKash. `npm run test:lang` checks the Bangla texts.

## Limits

- Match % is the share of identical pixels at 1920, 1440, 768 and 390px. Scroll % compares eight scroll positions at 1440px. Other widths follow the original media queries but are not measured.
- Only the first 15,000px of a page's height is compared. The whole page is converted.
- Headers that stick, shrink or hide and reading progress bars are rebuilt in `js/main.js`. Other JavaScript is not copied: menus, sliders and forms look right but do not work. Positions set by scripts, such as a carousel that starts in the middle, can differ.
- Canvas, video and embeds become a picture.
- Sites that block automated visits or need a login fail with a message. RECODE does not try to get around that.
- Block and challenge pages (Vercel, Cloudflare, DataDome and similar) are recognised: the build stops with a clear message and the build is given back. Nothing is saved.
- One URL is one page. Convert pages you own or have permission to copy. Text, images and fonts still belong to their owners.

`BUILD_MINUTES` (default 25; normal builds on the server take 1 to 21 minutes) ends a build that runs longer than that, counted from when it starts running and not while it waits in the line.
`BUILD_MAX_MB` (default 1500) ends a build whose process tree, Chrome included, grows past that memory, measured as PSS so Chrome's shared pages are not counted once per process (checked every 5 seconds on Linux; RECODE's own `MemoryMax=4G` is the hard stop; the server sets 3500); both give the build back and kill Chrome too.
