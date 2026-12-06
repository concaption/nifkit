#!/usr/bin/env bash
# Build the static site and publish it with rsync. Set DEPLOY_TARGET=user@host:/path/ (kept out of the repo).
# Usage: scripts/deploy.sh            full strict build, then upload
#        scripts/deploy.sh --no-build upload the existing out/
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${1:-}" != "--no-build" ]]; then
  pnpm build
fi
test -f out/en/index.html || { echo "out/ is missing or incomplete"; exit 1; }
# Refuse to publish a build with fewer tools than the live site (an old or partial checkout would silently roll nifkit.com back).
if [[ "${FORCE_DEPLOY:-}" != "1" ]]; then
  new=$(node -e "console.log(require(\"./out/en/search.json\").tools.length)")
  live=$(curl -fsS "https://nifkit.com/en/search.json?ts=$(date +%s)" | node -e "let s=\"\";process.stdin.on(\"data\",d=>s+=d).on(\"end\",()=>console.log(JSON.parse(s).tools.length))" || echo 0)
  if (( new < live )); then echo "Refusing to deploy: out/ has $new tools, nifkit.com has $live. Deploy from the current nifkit export, or set FORCE_DEPLOY=1."; exit 1; fi
fi
rsync -az --delete out/ "${DEPLOY_TARGET:?set DEPLOY_TARGET=user@host:/path/}"
echo "Deployed $(find out -name index.html | wc -l) pages to https://nifkit.com"
