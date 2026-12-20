#!/usr/bin/env bash
# Pull-based continuous deployment for one server.
#
# Run every few minutes by deploy/systemd/easy-quick-form-deploy.timer. Each run:
#   1. fetches the deploy branch and stops if the server already runs its head;
#   2. asks GitHub whether the CI "check" job passed on that commit, and waits
#      (does nothing) while it runs, skips the commit if it failed;
#   3. checks the commit out, rebuilds and restarts the containers;
#   4. checks the site and API answer, and goes back to the previous commit if
#      they do not.
#
# The server needs no GitHub credentials and GitHub needs none for the server:
# it only reads the public repo and the public checks API.
#
# Settings (environment, all optional):
#   REPO_DIR      checkout to deploy        (default /opt/easy-quick-form)
#   BRANCH        branch to follow          (default main)
#   GITHUB_REPO   owner/name for the API    (default SahinurDEV/easy-quick-form)
#   CHECK_NAME    CI job that must pass     (default check)
#   FORCE=1       rebuild even if already on the head commit
set -euo pipefail

REPO_DIR=${REPO_DIR:-/opt/easy-quick-form}
BRANCH=${BRANCH:-main}
GITHUB_REPO=${GITHUB_REPO:-SahinurDEV/easy-quick-form}
CHECK_NAME=${CHECK_NAME:-check}
STATE_DIR=${STATE_DIR:-/var/lib/easy-quick-form-deploy}
COMPOSE=(docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml)

log() { echo "[deploy] $*"; }

mkdir -p "$STATE_DIR"
exec 9>"$STATE_DIR/lock"
flock -n 9 || { log "another deploy is running"; exit 0; }

cd "$REPO_DIR"
git fetch --quiet origin "$BRANCH"
target=$(git rev-parse "origin/$BRANCH")
current=$(git rev-parse HEAD)

if [ "$target" = "$current" ] && [ "${FORCE:-0}" != 1 ]; then
  exit 0
fi
if [ "$(cat "$STATE_DIR/skipped" 2>/dev/null)" = "$target" ] && [ "${FORCE:-0}" != 1 ]; then
  exit 0 # CI failed on this commit; wait for a newer one
fi

ci=$(curl -fsS -H 'Accept: application/vnd.github+json' \
  "https://api.github.com/repos/$GITHUB_REPO/commits/$target/check-runs?check_name=$CHECK_NAME" |
  python3 -c '
import json, sys
runs = json.load(sys.stdin).get("check_runs", [])
if not runs:
    print("none")
elif any(r["status"] != "completed" for r in runs):
    print("pending")
elif all(r["conclusion"] == "success" for r in runs):
    print("success")
else:
    print("failure")
')

case "$ci" in
  success) ;;
  pending | none)
    log "${target:0:7}: CI has not finished yet, trying again later"
    exit 0
    ;;
  *)
    log "${target:0:7}: CI failed, not deploying it"
    echo "$target" >"$STATE_DIR/skipped"
    exit 0
    ;;
esac

healthy() {
  for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null http://127.0.0.1:8081/ &&
      curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:8010/api/docs/ | grep -q '^200$'; then
      return 0
    fi
    sleep 2
  done
  return 1
}

deploy() {
  git checkout --quiet --detach "$1"
  "${COMPOSE[@]}" up -d --build --remove-orphans
}

log "deploying ${current:0:7} -> ${target:0:7}"
deploy "$target"
if healthy; then
  log "${target:0:7} is live"
  docker image prune -f >/dev/null
  rm -f "$STATE_DIR/skipped"
else
  log "${target:0:7} did not come up healthy, going back to ${current:0:7}"
  echo "$target" >"$STATE_DIR/skipped"
  deploy "$current"
  healthy && log "back on ${current:0:7}" || log "rollback is not healthy either; check docker compose logs"
  exit 1
fi
