#!/usr/bin/env bash
# SessionStart. Injects the smallest thing that orients a session: what is open, what is
# waiting on you, what happened last. Never the full Philosophy - `gov brief <module>`
# fetches that on demand, when a module is actually being touched.
#
# All the logic is in `gov _session` so that "what counts as an open task" has one
# definition, not one here and a different one in Python. Output is capped at 2KB there.
set -uo pipefail
ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
[ -d "$ROOT/governance" ] || exit 0
GOV_ROOT="$ROOT" python3 "$ROOT/governance/bin/gov.py" _session 2>/dev/null || exit 0
