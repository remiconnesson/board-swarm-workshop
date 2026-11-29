#!/usr/bin/env bash
set -euo pipefail

CAMPAIGN="${1:-${CAMPAIGN:-demo-1}}"

export CAMPAIGN
export BOARD_PROFILE="lead"
export BOARD_CLI="${BOARD_CLI:-vercel board}"

echo "==> Starting local lead agent on build/${CAMPAIGN} & decisions/${CAMPAIGN} (AGENT=${AGENT:-fx})"
exec ./local/run-agent.sh prompts/lead.md
