#!/usr/bin/env bash
set -euo pipefail

CAMPAIGN="${1:-${CAMPAIGN:-demo-1}}"
PLAN_FILE="${2:-campaigns/checkout-hardening/plan.json}"
SCOPE_ARGS=()
if [[ -n "${VERCEL_SCOPE:-}" ]]; then
  SCOPE_ARGS+=(--scope "$VERCEL_SCOPE")
fi

if [[ ! -f "$PLAN_FILE" ]]; then
  echo "Plan file not found: $PLAN_FILE" >&2
  exit 1
fi

export BOARD_PROFILE="${BOARD_PROFILE:-lead}"

echo "==> Seeding campaign '${CAMPAIGN}' into build/${CAMPAIGN} from ${PLAN_FILE}"
vercel board tasks create "build/${CAMPAIGN}" --file "$PLAN_FILE" "${SCOPE_ARGS[@]}"

echo ""
echo "==> Current tasks in build/${CAMPAIGN}:"
vercel board tasks "build/${CAMPAIGN}" --state all "${SCOPE_ARGS[@]}"

echo ""
echo "Next steps:"
echo "  Terminal 1 (Lead):    ./local/lead.sh ${CAMPAIGN}"
echo "  Terminal 2 (Workers): ./local/workers.sh ${CAMPAIGN}"
echo "  Terminal 3 (Owner):   vercel board tasks decisions/${CAMPAIGN} --state all"
