#!/bin/bash
# experiments/exp5/run-baseline-loop.sh
# Runs the #auto baseline N times in a row, each time in a FRESH browser window (one session per
# launch). A fresh browser is a new anonymous user, so every baseline session gets its own
# participant_id, like each AI launch. Needs AUTO_MODE_SESSIONS = 1 in src/config.js.
#
# Usage (from the repo root, dev server up):  caffeinate -di bash experiments/exp5/run-baseline-loop.sh 3
N="${1:-3}"
for i in $(seq 1 "$N"); do
  echo "=== Baseline launch $i of $N: $(date) ==="
  SESSIONS_PER_RUN=1 node experiments/exp5/run-baseline.js || { echo "Launch $i failed (exit $?), stopping."; exit 1; }
  sleep 5
done
echo "=== Done: $N launches ==="
