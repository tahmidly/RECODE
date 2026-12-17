# RECODE

Paste a page URL, get clean and editable HTML and CSS that looks like the original.

## Start

    cd RECODE
    npm start

Open http://localhost:4600, paste a URL and press Convert page. The studio opens, shows progress, then the page beside its code. Most pages take up to two minutes.
Needs Node 22 or newer and Google Chrome. If packages are missing, run `npm install` once.

Without the app: `npm run convert -- https://example.com`

## Accounts, plans and payments

| | Designs | CSS | ZIP downloads |
|---|---|---|---|
| No account | 1 | locked | none |
| Free (Google sign-in) | 3 in total | open | 1 design |
| Starter, 99 taka | 5 per 30 days | open | all |
| Plus, 299 taka | 20 per 30 days | open | all |
| Premium, 999 taka | unlimited, and whole websites | open | all |

Premium can build a whole website: `src/site.js` finds the pages and shows pages with the same design (products, posts) once, up to 50 are built, one after another in the background, and one ZIP holds them all with working links. `node test/site.mjs` checks this.

Limits and prices are in `src/plans.js`. The prices shown on the pages are in `web/public/landing/index.html` and `web/src/Account.jsx`.

1. Copy `.env.example` to `.env`.
2. Clerk: make an app at https://dashboard.clerk.com, switch on Google, copy both API keys into `.env`.
3. Put your own Google address in `ADMIN_EMAIL`. That account has no limits. Folders made with `cli.js` or in local mode belong to no account and only show with `npm run start:local`.
4. bKash: put your number in `BKASH_NUMBER`. Customers use Send Money and enter the transaction ID, and you approve it under **Payments** (only the owner sees that page). With merchant keys in `.env` payments become automatic. Keep `BKASH_MODE=sandbox` until a test payment works, then change it to `live`.
5. Restart with `npm start`. The first lines say what is switched on.

`npm run start:local` skips accounts and limits and only works on this computer.
Accounts, downloads and payments are in `data/recode.db`. Back that folder up.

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

Set `APP_URL` in `.env` to the https address. `deploy/nginx.conf` is an example for nginx. The memory and CPU limits are in `deploy/recode.service`.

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
| `src/build.js` | Runs each build in its own process |
| `server.js`, `src/app.js` | The web server and its rules |
| `src/plans.js`, `src/store.js` | Limits and prices, the database |
| `src/auth.js`, `src/bkash.js` | Google sign-in through Clerk, bKash payments |
| `web/` | Landing page (plain HTML in `web/public/landing/`) and studio (React, Tailwind). After a change run `npm run build` in `web/` |
| `public/` | Built from `web/`, do not edit by hand |

`npm test` checks the converter offline. `npm run test:accounts` checks every account, limit and payment rule with stand-ins for Google and bKash.

## Limits

- Match % is the share of identical pixels at 1920, 1440, 768 and 390px. Scroll % compares eight scroll positions at 1440px. Other widths follow the original media queries but are not measured.
- Only the first 15,000px of a page's height is compared. The whole page is converted.
- Headers that stick, shrink or hide and reading progress bars are rebuilt in `js/main.js`. Other JavaScript is not copied: menus, sliders and forms look right but do not work. Positions set by scripts, such as a carousel that starts in the middle, can differ.
- Canvas, video and embeds become a picture.
- Sites that block automated visits or need a login fail with a message. RECODE does not try to get around that.
- One URL is one page. Convert pages you own or have permission to copy. Text, images and fonts still belong to their owners.
