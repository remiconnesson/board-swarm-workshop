#!/usr/bin/env bash
set -euo pipefail

CAMPAIGN="${1:-${CAMPAIGN:-demo-1}}"
WAIT_FOR="${WAIT_FOR:-10m}"
WORKER_COUNT="${WORKER_COUNT:-2}"
REVIEWER_COUNT="${REVIEWER_COUNT:-1}"

export CAMPAIGN
export BOARD_CLI="${BOARD_CLI:-vercel board}"

PIDS=()
cleanup() {
  for pid in "${PIDS[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
}
trap cleanup INT TERM EXIT

echo "==> Starting ${WORKER_COUNT} workers + ${REVIEWER_COUNT} reviewer on build/${CAMPAIGN} (AGENT=${AGENT:-fx})"

for n in $(seq 1 "$WORKER_COUNT"); do
  (
    export BOARD_PROFILE="worker-${n}"
    echo "[worker-${n}] watching build/${CAMPAIGN} (role=worker)"
    while vercel board tasks run --ready "build/${CAMPAIGN}" --label role=worker --wait "$WAIT_FOR" -- ./local/run-agent.sh prompts/worker.md; do
      echo "[worker-${n}] task finished; polling for next ready task..."
    done
    echo "[worker-${n}] exiting loop"
  ) &
  PIDS+=("$!")
done

for n in $(seq 1 "$REVIEWER_COUNT"); do
  (
    export BOARD_PROFILE="reviewer-${n}"
    echo "[reviewer-${n}] watching build/${CAMPAIGN} (role=reviewer)"
    while vercel board tasks run --ready "build/${CAMPAIGN}" --label role=reviewer --wait "$WAIT_FOR" -- ./local/run-agent.sh prompts/reviewer.md; do
      echo "[reviewer-${n}] review finished; polling for next ready review..."
    done
    echo "[reviewer-${n}] exiting loop"
  ) &
  PIDS+=("$!")
done

wait
