#!/usr/bin/env bash
set -euo pipefail

# Runs either `fx` (default) or `claude` (AGENT=claude) non-interactively
# with a prompt file, prepending runtime Board context so the agent always
# knows its profile, task ID, CLI command, and campaign slug.

PROMPT_FILE="${1:?Usage: run-agent.sh <prompt-file>}"
AGENT="${AGENT:-fx}"
BOARD_CLI="${BOARD_CLI:-vercel board}"
CAMPAIGN="${CAMPAIGN:-demo-1}"

if [[ ! -f "$PROMPT_FILE" ]]; then
  echo "Prompt file not found: $PROMPT_FILE" >&2
  exit 1
fi

PROMPT_CONTENT="$(cat <<EOF
Runtime context:
- BOARD_PROFILE=${BOARD_PROFILE:-unset}
- BOARD_TASK=${BOARD_TASK:-unset}
- BOARD_CLI=${BOARD_CLI}
- CAMPAIGN=${CAMPAIGN}
- Work channel: build/${CAMPAIGN}
- Decisions channel: decisions/${CAMPAIGN}

$(cat "$PROMPT_FILE")
EOF
)"

case "$AGENT" in
  fx)
    MODEL_ARGS=()
    if [[ -n "${FX_MODEL:-}" ]]; then
      MODEL_ARGS+=(--model "$FX_MODEL")
    fi
    printf '%s\n' "$PROMPT_CONTENT" | fx ask --full-access --no-save "${MODEL_ARGS[@]}"
    ;;
  claude)
    claude -p --dangerously-skip-permissions "$PROMPT_CONTENT"
    ;;
  *)
    echo "Unsupported AGENT='$AGENT'. Use AGENT=fx or AGENT=claude." >&2
    exit 2
    ;;
esac
