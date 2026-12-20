#!/usr/bin/env bash
# Start (or restart) VS-Stagent: install deps once, build the page, stop an old server, run, open the browser.
#   ./start-vs-stagent.sh --no-open      same, but no new browser tab (e.g. a restart while the page is already open)
#   ./start-vs-stagent.sh --background   the server runs on its own (hidden), so you can close this terminal; output → server.log
#                                        in your data folder. A crashed server starts again by itself. start-vs-stagent.cmd uses this. Stop it with stop-vs-stagent.
#   ./start-vs-stagent.sh --at-login     what "Start with Windows" runs: --background, no browser tab, no rebuild
#   ./start-vs-stagent.sh --app          what VS-Stagent.exe runs: the same as --background
set -euo pipefail
cd "$(dirname "$0")"

OPEN=1
BG=0
AT_LOGIN=0
for arg in "$@"; do
  case "$arg" in
    --no-open) OPEN=0 ;;
    --background) BG=1 ;;
    --at-login) AT_LOGIN=1; OPEN=0; BG=1; export VS_STAGENT_AT_LOGIN=1 ;;
    --app) BG=1 ;;
    *) echo "unknown option: $arg (try --no-open or --background)" >&2; exit 1 ;;
  esac
done

PORT="${PORT:-4777}"
export PORT
# your data folder (D-198): %LOCALAPPDATA%\VS-Stagent, unless VS_STAGENT_DATA says otherwise
DATA_DIR="$(cygpath -u "${VS_STAGENT_DATA:-$LOCALAPPDATA\\VS-Stagent}")"
up() { curl -s -o /dev/null "http://127.0.0.1:$PORT/api/sessions"; }

# Windows login (D-1114): nothing to do if it runs already, and no rebuild: the page was built when you last started it
[ "$AT_LOGIN" = 1 ] && up && exit 0
[ -d node_modules ] || npm install --no-fund --no-audit

# 🦊 VS-Stagent.exe (D-1147): built here, once, by the C# compiler that comes with Windows; again when its code or icon changed
CSC="$(cygpath -u "${SYSTEMROOT:-C:\\Windows}")/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
if [ "$AT_LOGIN" = 0 ] && [ -x "$CSC" ] && { [ ! -f VS-Stagent.exe ] || [ launcher/VS-Stagent.cs -nt VS-Stagent.exe ] || [ assets/vs-stagent.ico -nt VS-Stagent.exe ]; }; then
  # built next to it, then swapped in: Windows lets a running .exe be renamed, not overwritten (VS-Stagent.exe may be what runs this)
  rm -f VS-Stagent.exe.old 2>/dev/null || true
  if "$CSC" //nologo //codepage:65001 //target:winexe //optimize //win32icon:assets\\vs-stagent.ico //out:VS-Stagent.exe.new //r:System.Windows.Forms.dll //r:System.Drawing.dll launcher\\VS-Stagent.cs >/dev/null \
    && { [ ! -f VS-Stagent.exe ] || mv -f VS-Stagent.exe VS-Stagent.exe.old; } && mv VS-Stagent.exe.new VS-Stagent.exe; then
    rm -f VS-Stagent.exe.old 2>/dev/null || true
    echo "🦊 VS-Stagent.exe is ready in this folder: double-click it next time, or pin it to the taskbar or Start"
  else
    echo "(couldn't build VS-Stagent.exe; start-vs-stagent.cmd works as always)" >&2
  fi
fi
[ "$AT_LOGIN" = 1 ] && [ -f dist/index.html ] || npm run build --silent

# stop the previous VS-Stagent server, if any (old code would silently swallow hook events)
node scripts/stop-server.mjs

open_page() { cmd.exe //c start "" "http://127.0.0.1:$PORT" >/dev/null 2>&1 || true; }

# --background (D-231): its own hidden window, NOT a child of this terminal → closing the terminal leaves it running.
# keep-running.mjs starts the server, and again if it crashes; it writes the log. (Paths ride in env vars: no quoting traps.)
if [ "$BG" = 1 ]; then
  LOG="$DATA_DIR/server.log"
  VS_DIR="$(cygpath -w "$PWD")" VS_NODE="$(cygpath -w "$(command -v node)")" powershell.exe -NoProfile -Command \
    'Start-Process -WindowStyle Hidden -WorkingDirectory $env:VS_DIR -FilePath $env:VS_NODE -ArgumentList "scripts\keep-running.mjs"'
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
