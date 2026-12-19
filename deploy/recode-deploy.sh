#!/usr/bin/env bash
# Puts the newest commit of the main branch live. Started every minute by recode-deploy.timer.
# Installed by hand as /usr/local/sbin/recode-deploy, so a push can change RECODE but never this script.
#   log:            journalctl -u recode-deploy
#   try again now:  rm -f /var/lib/recode-deploy/bad; systemctl start recode-deploy
set -euo pipefail
REPO=https://github.com/tahmidly/RECODE.git BRANCH=main
APP=/opt/recode SRC=/opt/recode-deploy/src NEXT=/opt/recode-deploy/next PREV=/opt/recode-deploy/prev STATE=/var/lib/recode-deploy
PORT=4600 TRY_PORT=4699 HOST=recode.meer.men
# These belong to the server and are never touched by a deploy. Older scripts stay for people whose tab is still open.
KEEP=(--exclude=/.env --exclude=/data --exclude=/output --exclude=/browsers)

exec 9>/run/recode-deploy.lock; flock -n 9 || exit 0
mkdir -p "$STATE" /opt/recode-deploy; chmod 700 "$STATE"
[ -d "$SRC/.git" ] || git clone -q --branch "$BRANCH" "$REPO" "$SRC"
git -C "$SRC" fetch -q origin "$BRANCH" || { echo 'GitHub did not answer, trying again in a minute'; exit 0; }
new=$(git -C "$SRC" rev-parse FETCH_HEAD)
[ "$new" = "$(cat "$STATE/live" 2>/dev/null || true)" ] && exit 0
[ "$new" = "$(cat "$STATE/bad" 2>/dev/null || true)" ] && exit 0
echo "New version: $(git -C "$SRC" log -1 --format='%h %s' "$new")"
refuse() { echo "Not going live: $1"; echo "$new" > "$STATE/bad"; exit 1; }

# 1. Prepare the new version next to the running one
git -C "$SRC" reset -q --hard "$new"; git -C "$SRC" clean -qfd
mkdir -p "$NEXT"; rsync -a --delete --exclude=/.git --exclude=/node_modules --chown=root:root "$SRC/" "$NEXT/"
if cmp -s "$NEXT/package-lock.json" "$APP/package-lock.json"; then rsync -a --delete "$APP/node_modules/" "$NEXT/node_modules/"
else (cd "$NEXT" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent) || refuse 'the packages could not be installed'; fi

# 2. Start it once on another port with an empty database. Only a version that answers goes on.
tmp=$(mktemp -d); chown recode: "$tmp"; pid=
# Whatever goes wrong, RECODE must not stay switched off.
cleanup() { [ -z "$pid" ] || kill "$pid" 2>/dev/null || true; rm -rf "$tmp"; systemctl is-active -q recode || systemctl start recode || true; }; trap cleanup EXIT
answers() { for _ in $(seq 20); do [ "$(curl -s -o /dev/null -m 5 -w '%{http_code}' -H "Host: $2" "http://127.0.0.1:$1/")" = 200 ] && [ "$(curl -s -o /dev/null -m 5 -w '%{http_code}' -H "Host: $2" "http://127.0.0.1:$1/api/config")" = 200 ] && return 0; sleep 1; done; return 1; }
cd "$NEXT"; setpriv --reuid=recode --regid=recode --clear-groups env -i PATH="$PATH" HOME="$tmp" DATA_DIR="$tmp" PORT=$TRY_PORT APP_URL="http://127.0.0.1:$TRY_PORT" node --disable-warning=ExperimentalWarning server.js > "$tmp/log" 2>&1 9>&- & pid=$!
answers $TRY_PORT "127.0.0.1:$TRY_PORT" || { tail -20 "$tmp/log"; refuse 'it did not start'; }
kill "$pid"; pid=

# 3. The small Chrome belongs to one version of playwright-core
shot=$(node -p "require('$NEXT/node_modules/playwright-core/package.json').version")
if [ "$shot" != "$(node -p "require('$APP/node_modules/playwright-core/package.json').version")" ]; then
  PLAYWRIGHT_BROWSERS_PATH=$APP/browsers node "$NEXT/node_modules/playwright-core/cli.js" install chromium-headless-shell || refuse 'Chrome could not be installed'
fi

# 4. Wait until nobody's page is being built. After 20 minutes go live anyway, or a busy site would never get the new version.
# (This whole run holds the lock, so the next timer runs do nothing until it is done.)
for i in $(seq 240); do
  pgrep -u recode -f build-worker.js > /dev/null || break
  [ "$i" = 1 ] && echo 'Waiting for a build to finish'
  [ "$i" = 240 ] && echo 'Still building after 20 minutes, going live anyway: running builds will stop'
  sleep 5
done

# 5. Swap, with a copy of the old version and of the database
rsync -a --delete "${KEEP[@]}" "$APP/" "$PREV/"
systemctl stop recode
cp -a "$APP/data" "$STATE/data-$(date +%Y%m%d-%H%M%S)"; find "$STATE" -maxdepth 1 -name 'data-*' | sort | head -n -5 | xargs -r rm -rf
rsync -a --delete "${KEEP[@]}" --filter='P /public/assets/*' "$NEXT/" "$APP/"
find "$APP/public/assets" -type f -mtime +60 -exec sh -c '[ -e "$2/public/assets/$(basename "$1")" ] || rm -f "$1"' _ {} "$NEXT" \;
systemctl start recode
if answers $PORT $HOST; then echo "$new" > "$STATE/live"; echo "Live: $(git -C "$SRC" log -1 --format=%h "$new")"; exit 0; fi

# 6. It does not answer: back to the old version
echo 'The new version does not answer, going back'; journalctl -u recode -n 20 --no-pager
rsync -a --delete "${KEEP[@]}" "$PREV/" "$APP/"; systemctl restart recode
answers $PORT $HOST && echo 'The old version is running again' || echo 'THE OLD VERSION DOES NOT ANSWER EITHER'
refuse 'it did not answer after the swap'
