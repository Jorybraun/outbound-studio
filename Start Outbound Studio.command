#!/bin/zsh
set -e
cd "${0:A:h}"
umask 077
export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"
export NEXT_TELEMETRY_DISABLED=1
if /usr/bin/curl -fsS -o /dev/null http://127.0.0.1:4168/systems/pipey 2>/dev/null; then
  echo "Workflow Studio is already open at http://127.0.0.1:4168/"
  exit 0
fi
if [[ ! -x .venv/bin/python ]]; then
  "$HOME/.codex/bin/codex-heavy" uv sync --frozen --python 3.12
fi
if [[ ! -e out/index.html ]]; then
  "$HOME/.codex/bin/codex-heavy" npm ci --ignore-scripts --no-audit --no-fund
  "$HOME/.codex/bin/codex-heavy" npm run build
fi
echo "Open http://127.0.0.1:4168/."
exec .venv/bin/python -B -m uvicorn server:app --host 127.0.0.1 --port 4168 --no-access-log
