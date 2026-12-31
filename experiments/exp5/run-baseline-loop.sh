#!/bin/bash
# experiments/exp5/run-baseline-loop.sh
# Collects N COMPLETED #auto baseline sessions, each in a FRESH browser window (one session per
# launch). A fresh browser is a new anonymous user, so every session gets its own participant_id.
# Needs AUTO_MODE_SESSIONS = 1 in src/config.js.
#
# Retry rule: a retry happens ONLY when run-baseline.js reports a technical failure (non-zero exit:
# timeout, browser crash, page would not load). It never looks at the data. A failed session is never
# resumed; the retry is a brand-new session with a new participant_id. After MAX_ATTEMPTS failures in
# a row for one session, the loop stops, because the problem is probably not temporary.
#
# Every attempt, failed or not, is one row in attempts.csv. Nothing is deleted from Firestore.
#
# Usage (repo root, dev server up):  caffeinate -di bash experiments/exp5/run-baseline-loop.sh 3
# Optional settings: RUN_TIMEOUT_MS=1500000  MAX_ATTEMPTS=3  RETRY_WAIT=60  LOG_DIR=~/qart-baseline-logs
N="${1:-3}"
MAX_ATTEMPTS="${MAX_ATTEMPTS:-3}"
RETRY_WAIT="${RETRY_WAIT:-60}"     # seconds before 1st retry; 5x longer before each later one
SESSION_GAP="${SESSION_GAP:-5}"
LOG_DIR="${LOG_DIR:-$HOME/qart-baseline-logs}"
# Give up on a session after this many ms (25 min). run-baseline.js reads it; its own default is 90 min.
export RUN_TIMEOUT_MS="${RUN_TIMEOUT_MS:-1500000}"

mkdir -p "$LOG_DIR" || exit 1
CSV="$LOG_DIR/attempts.csv"
RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)"
[ -f "$CSV" ] || echo "run_id,session,attempt,start_utc,end_utc,exit_code,result,log_file" > "$CSV"

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
record() { echo "$RUN_ID,$i,$attempt,$start,$(now),$1,$2,$(basename "$log")" >> "$CSV"; }

# Ctrl-C must stop the whole loop, not count as a failure and trigger a retry.
trap 'record 130 interrupted; echo "Stopped by you during session $i."; exit 130' INT TERM

failed=0
for i in $(seq 1 "$N"); do
  attempt=1
  wait_s="$RETRY_WAIT"
  while true; do
    start="$(now)"
    log="$LOG_DIR/${RUN_ID}_s${i}_a${attempt}.log"
    echo "=== Baseline session $i of $N, attempt $attempt of $MAX_ATTEMPTS: $(date) ==="
    SESSIONS_PER_RUN=1 node experiments/exp5/run-baseline.js 2>&1 | tee "$log"
    code="${PIPESTATUS[0]}"

    if [ "$code" -eq 0 ]; then record 0 completed; break; fi

    failed=$((failed + 1))
    reason="$(sed -n 's/.*Run ended early: \([a-z]*\).*/\1/p' "$log" | tail -1)"
    if [ -z "$reason" ]; then
      if grep -q "Navigation failed" "$log"; then reason="navigation_failed"; else reason="other"; fi
    fi
    record "$code" "failed_$reason"
    echo "Session $i attempt $attempt failed ($reason, exit $code)."

    if [ "$attempt" -ge "$MAX_ATTEMPTS" ]; then
      echo "=== STOPPED: $MAX_ATTEMPTS failures in a row. Completed $((i - 1)) of $N. See $CSV ==="
      exit 1
    fi
    echo "Waiting ${wait_s}s, then starting a new session in a new browser."
    sleep "$wait_s"
    wait_s=$((wait_s * 5))
    attempt=$((attempt + 1))
  done
  sleep "$SESSION_GAP"
done
echo "=== Done: $N sessions completed, $failed failed attempt(s). Log: $CSV ==="