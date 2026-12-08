#!/usr/bin/env bash
# Start (or restart) VS-Stagent: install deps once, build the page, stop an old server, run, open the browser.
#   ./start-vs-stagent.sh --no-open      same, but no new browser tab (e.g. a restart while the page is already open)
#   ./start-vs-stagent.sh --background   the server runs on its own (hidden), so you can close this terminal; output → server.log
#                                        in your data folder. start-vs-stagent.cmd uses this. Stop it with stop-vs-stagent.
set -euo pipefail
cd "$(dirname "$0")"

OPEN=1
BG=0
for arg in "$@"; do
  case "$arg" in
    --no-open) OPEN=0 ;;
    --background) BG=1 ;;
    *) echo "unknown option: $arg (try --no-open or --background)" >&2; exit 1 ;;
  esac
done

PORT="${PORT:-4777}"
export PORT
# your data folder (D-198): %LOCALAPPDATA%\VS-Stagent, unless VS_STAGENT_DATA says otherwise
DATA_DIR="$(cygpath -u "${VS_STAGENT_DATA:-$LOCALAPPDATA\\VS-Stagent}")"
PID_FILE="$DATA_DIR/server.pid"

[ -d node_modules ] || npm install --no-fund --no-audit
npm run build --silent

# stop the previous VS-Stagent server, if any (old code would silently swallow hook events)
if [ -f "$PID_FILE" ]; then
  old_pid="$(cat "$PID_FILE")"
  if taskkill //PID "$old_pid" //T //F >/dev/null 2>&1; then
    echo "stopped old VS-Stagent server (pid $old_pid)"
    sleep 0.5
  fi
  rm -f "$PID_FILE"
fi
# older servers had no PID file: free the port if a node.exe is listening on it
port_pid="$(netstat -ano | awk -v p=":$PORT" '$1 == "TCP" && $2 ~ p"$" && $4 == "LISTENING" { print $5; exit }')"
if [ -n "$port_pid" ] && tasklist //FI "PID eq $port_pid" //NH 2>/dev/null | grep -qi 'node.exe'; then
  taskkill //PID "$port_pid" //T //F >/dev/null 2>&1 && echo "stopped node.exe on port $PORT (pid $port_pid)"
  sleep 0.5
fi

open_page() { cmd.exe //c start "" "http://127.0.0.1:$PORT" >/dev/null 2>&1 || true; }
up() { curl -s -o /dev/null "http://127.0.0.1:$PORT/api/sessions"; }

# --background (D-231): its own hidden window, NOT a child of this terminal → closing the terminal leaves it running.
# (PowerShell's Start-Process makes the new process; cmd.exe does the log redirect. Paths ride in env vars: no quoting traps.)
if [ "$BG" = 1 ]; then
  mkdir -p "$DATA_DIR"
  LOG="$DATA_DIR/server.log"
  : > "$LOG" 2>/dev/null || true # fresh log each start (if the old one is still locked for a moment, append)
  VS_DIR="$(cygpath -w "$PWD")" VS_LOG="$(cygpath -w "$LOG")" powershell.exe -NoProfile -Command \
    'Start-Process -WindowStyle Hidden -WorkingDirectory $env:VS_DIR -FilePath cmd.exe -ArgumentList ("/c npx tsx server\index.ts >> `"" + $env:VS_LOG + "`" 2>&1")'
  for _ in $(seq 1 100); do # up to ~20 s
    if up; then
      echo "VS-Stagent is running in the background on http://127.0.0.1:$PORT"
      echo "  log: $(cygpath -w "$LOG") · stop: stop-vs-stagent.cmd (or ./stop-vs-stagent.sh)"
      [ "$OPEN" = 1 ] && open_page
      exit 0
    fi
    sleep 0.2
  done
  echo "VS-Stagent didn't answer within 20 s. The end of its log:" >&2
  tail -n 20 "$LOG" >&2 || true
  exit 1
fi

# open the browser once the server answers (skipped with --no-open)
if [ "$OPEN" = 1 ]; then (
  for _ in $(seq 1 50); do
    if up; then
      open_page
      break
    fi
    sleep 0.2
  done
) & fi

exec npx tsx server/index.ts
