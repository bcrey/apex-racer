#!/usr/bin/env bash
# Renders public/share-card.jpg from the game's own title scene.
# Usage: scripts/brand/render-card.sh   (needs macOS, Google Chrome and npm install)
set -euo pipefail
cd "$(dirname "$0")/../.."

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PORT=4179
TMP="$(mktemp -d)"
# The page imports the game's TypeScript, so it has to be served
node_modules/.bin/vite --port "$PORT" --strictPort > "$TMP/vite.log" 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null || true; rm -rf "$TMP"' EXIT
curl -s --retry 40 --retry-delay 1 --retry-connrefused -o /dev/null "http://localhost:$PORT/scripts/brand/og-card.html"

"$CHROME" --headless=new --user-data-dir="$TMP/chrome" --no-first-run --use-angle=metal --hide-scrollbars \
  --force-device-scale-factor=1 --window-size=1200,630 --virtual-time-budget=8000 --screenshot="$TMP/card.png" \
  "http://localhost:$PORT/scripts/brand/og-card.html" 2>/dev/null
sips -s format jpeg -s formatOptions 88 "$TMP/card.png" --out public/share-card.jpg > /dev/null
ls -la public/share-card.jpg
