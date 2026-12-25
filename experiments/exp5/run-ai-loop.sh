#!/bin/bash
# experiments/exp5/run-ai-loop.sh
# Runs the AI agent N times in a row, each time in a FRESH browser window (one session per
# launch, like exp5-prescreen). Needs AI_MODE_SESSIONS = 1 and AI_EXIT_WHEN_DONE = true in
# ai-config.js so each launch ends by itself.
#
# Usage (from the repo root):  bash experiments/exp5/run-ai-loop.sh 3
N="${1:-3}"
for i in $(seq 1 "$N"); do
  echo "=== AI launch $i of $N: $(date) ==="
  bash experiments/exp5/run-ai.sh || { echo "Launch $i failed (exit $?), stopping."; exit 1; }
  sleep 5
done
echo "=== Done: $N launches ==="
