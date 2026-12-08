#!/usr/bin/env bash
# Stop VS-Stagent: the server from its PID file (in your data folder), or (older servers) the node.exe listening on the port.
# Claude sessions are not affected — hooks just fail quietly while VS-Stagent is off.
set -uo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-4777}"
# your data folder (D-198): %LOCALAPPDATA%\VS-Stagent, unless VS_STAGENT_DATA says otherwise
DATA_DIR="$(cygpath -u "${VS_STAGENT_DATA:-$LOCALAPPDATA\\VS-Stagent}")"
PID_FILE="$DATA_DIR/server.pid"
stopped=0

if [ -f "$PID_FILE" ]; then
  pid="$(cat "$PID_FILE")"
  if taskkill //PID "$pid" //T //F >/dev/null 2>&1; then
    echo "stopped VS-Stagent (pid $pid)"
    stopped=1
  fi
  rm -f "$PID_FILE"
fi

port_pid="$(netstat -ano | awk -v p=":$PORT" '$1 == "TCP" && $2 ~ p"$" && $4 == "LISTENING" { print $5; exit }')"
if [ -n "$port_pid" ] && tasklist //FI "PID eq $port_pid" //NH 2>/dev/null | grep -qi 'node.exe'; then
  taskkill //PID "$port_pid" //T //F >/dev/null 2>&1 && echo "stopped node.exe on port $PORT (pid $port_pid)" && stopped=1
fi

[ "$stopped" = 1 ] || echo "VS-Stagent wasn't running (port $PORT is free)"
