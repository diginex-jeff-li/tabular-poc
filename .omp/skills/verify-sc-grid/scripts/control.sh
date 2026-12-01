#!/usr/bin/env bash
# Launch, check and stop one disposable sc-grid dev server for a verification run.
#
#   control.sh launch            start on a free port; prints RUN_ID, URL, EVIDENCE
#   control.sh doctor <RUN_ID>   is this instance ours, up, serving the app, and is the API healthy?
#   control.sh stop <RUN_ID>     kill the server this run started; evidence is kept
#
# Run state: /tmp/verify-sc-grid/<RUN_ID>/{pid,port,dev.log,data/}   (data/ is this run's SQLite database)
# Evidence:  <repo>/reports/verify-sc-grid/<RUN_ID>/   (reports/ is gitignored)
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
STATE_ROOT=/tmp/verify-sc-grid

die() { echo "error: $*" >&2; exit 1; }

state_dir() {
  [[ -n "${1:-}" ]] || die "missing RUN_ID"
  local dir="$STATE_ROOT/$1"
  [[ -d "$dir" ]] || die "no run state at $dir"
  echo "$dir"
}

free_port() {
  node -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'
}

launch() {
  [[ -d "$REPO/node_modules" ]] || (cd "$REPO" && pnpm install --frozen-lockfile >/dev/null)
  local run_id port dir evidence
  run_id="$(date +%Y%m%d-%H%M%S)-$$"
  port="$(free_port)"
  dir="$STATE_ROOT/$run_id"
  evidence="$REPO/reports/verify-sc-grid/$run_id"
  mkdir -p "$dir" "$evidence"
  echo "$port" >"$dir/port"
  # setsid gives the server its own process group, so stop kills exactly it.
  # Run the local vp binary itself: `pnpm exec` would move it to another group.
  # SC_GRID_DATA_DIR gives the run its own database, deleted with the run state.
  # Single quotes are deliberate: $$, $1 and $2 expand in the child shell.
  # shellcheck disable=SC2016
  (cd "$REPO" || exit 1
    SC_GRID_DATA_DIR="$dir/data" setsid bash -c 'echo $$ >"$1"; exec ./node_modules/.bin/vp dev --host 127.0.0.1 --port "$2" --strictPort' \
      _ "$dir/pid" "$port" </dev/null >"$dir/dev.log" 2>&1 &)
  for _ in $(seq 1 60); do
    if (doctor "$run_id") >/dev/null 2>&1; then
      echo "RUN_ID=$run_id"
      echo "URL=http://127.0.0.1:$port"
      echo "EVIDENCE=$evidence"
      return 0
    fi
    sleep 1
  done
  tail -20 "$dir/dev.log" >&2
  stop "$run_id" >/dev/null 2>&1 || true
  die "dev server did not become ready in 60s (log above)"
}

doctor() {
  local dir pid port url
  dir="$(state_dir "${1:-}")"
  pid="$(cat "$dir/pid")"
  port="$(cat "$dir/port")"
  url="http://127.0.0.1:$port"
  kill -0 "$pid" 2>/dev/null || die "server pid $pid is not running"
  # The port must belong to our process group, not some other server.
  local owner
  owner="$(ss -ltnpH "sport = :$port" 2>/dev/null | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2)"
  [[ -n "$owner" ]] || die "nothing listens on $port"
  [[ "$(ps -o pgid= -p "$owner" | tr -d ' ')" == "$pid" ]] || die "port $port is owned by pid $owner, not this run"
  # Usable, not just listening: the shell page and the app entry both transform,
  # and the API answers with its migrated database.
  curl -fsS "$url/" | grep -q '<div id="app">' || die "$url/ does not serve the app shell"
  curl -fsS -o /dev/null "$url/src/main.ts" || die "$url/src/main.ts does not transform"
  curl -fsS "$url/api/health" | grep -q '"ok":true' || die "$url/api/health is not ok"
  echo "ok run=$1 url=$url pid=$pid commit=$(git -C "$REPO" rev-parse --short HEAD)$(git -C "$REPO" diff --quiet || echo '+dirty')"
}

stop() {
  local dir pid
  dir="$(state_dir "${1:-}")"
  pid="$(cat "$dir/pid")"
  kill -- "-$pid" 2>/dev/null || true
  for _ in $(seq 1 10); do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
  kill -9 -- "-$pid" 2>/dev/null || true
  rm -rf "$dir"
  echo "stopped run=$1 (evidence kept in $REPO/reports/verify-sc-grid/$1)"
}

case "${1:-}" in
  launch) launch ;;
  doctor) doctor "${2:-}" ;;
  stop) stop "${2:-}" ;;
  *) die "usage: control.sh launch | doctor <RUN_ID> | stop <RUN_ID>" ;;
esac
