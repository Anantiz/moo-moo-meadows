#!/usr/bin/env bash
# Stop. One condition, inherited from the version of this that worked:
#
#   structural source change (a file added, deleted, or renamed) with no devlog entry
#   touched this session -> block.
#
# Line edits never trigger it. Refactoring three files is not a decision; adding or
# deleting one is. Gating on ordinary churn would demand an essay per commit, which
# produces filler, and filler trains you to stop reading the log.
set -uo pipefail
IN=$(cat)
ACTIVE=$(printf '%s' "$IN" | python3 -c 'import sys,json
try: d=json.load(sys.stdin)
except Exception: d={}
print("true" if d.get("stop_hook_active") else "false")' 2>/dev/null || echo false)
[ "$ACTIVE" = "true" ] && exit 0

ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
[ -d "$ROOT/governance" ] || exit 0
cd "$ROOT" || exit 0

# structural = added / deleted / renamed, in source (not governance, not tooling).
# -uall expands untracked directories: without it a new src/billing/charge.py collapses
# to "src/" and the message names a directory instead of the file you actually added.
STRUCT=$(git status --porcelain -uall 2>/dev/null \
  | grep -E '^(\?\?|A |D |R )' \
  | awk '{print $NF}' \
  | grep -vE '^(governance/|gov/|\.gov/|\.claude/)' || true)
[ -z "$STRUCT" ] && exit 0

# any devlog entry written or modified this session?
LOGGED=$(git status --porcelain governance/devlog 2>/dev/null | grep -c . || true)
[ "$LOGGED" -gt 0 ] && exit 0

COUNT=$(printf '%s\n' "$STRUCT" | grep -c . || true)
FIRST=$(printf '%s\n' "$STRUCT" | head -3 | tr '\n' ' ')

python3 - "$COUNT" "$FIRST" <<'PY'
import json, sys
n, files = sys.argv[1], sys.argv[2]
print(json.dumps({"decision": "block", "reason":
    f"{n} file(s) added/deleted/renamed this session ({files.strip()}) with no devlog "
    f"entry.\n\nRun `gov log <slug>` and fill it in: Context, Options considered, "
    f"Decision, Consequences. The options section is the part that matters - it is the "
    f"only record of what you rejected and why, and it is unrecoverable later.\n\n"
    f"Line edits do not trigger this. Added, deleted, and renamed files do."}))
PY
