#!/usr/bin/env bash
# Stop VS-Stagent (scripts/stop-server.mjs: it saves first). It stays down until you start it again.
# Claude sessions are not affected — hooks just fail quietly while VS-Stagent is off.
cd "$(dirname "$0")" && exec node scripts/stop-server.mjs --say
