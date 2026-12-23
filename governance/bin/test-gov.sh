#!/usr/bin/env bash
# Smoke test. Builds a throwaway repo, exercises every verb and every hook path, and
# asserts on behavior rather than exit codes alone. Run it in CI next to `gov check`:
# a governance tool that breaks quietly corrupts the record quietly.
#
#   bash governance/bin/test-gov.sh   ->  [ok N passed | FAIL: <what>], exit 0|1
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); }
bad()  { FAIL=$((FAIL+1)); printf 'FAIL: %s\n' "$1"; }
have() { if printf '%s' "$2" | grep -qF -- "$3"; then ok; else bad "$1 (expected '$3')"; fi; }
lack() { if printf '%s' "$2" | grep -qF -- "$3"; then bad "$1 (should not contain '$3')"; else ok; fi; }

mkdir -p "$T/governance/bin" "$T/src/auth" "$T/src/db"
cp "$HERE"/gov.py "$HERE"/hook-*.sh "$HERE"/hook-*.py "$T/governance/bin/"
cd "$T" || exit 1
git init -q . && git config user.email t@t && git config user.name t
export GOV_ROOT="$T" CLAUDE_PROJECT_DIR="$T"
G="python3 $T/governance/bin/gov.py"

# ---------------------------------------------------------------- scaffold
$G init >/dev/null
for d in specs modules/_deprecated tasks/_done tasks/_discarded devlog; do
  [ -d "governance/$d" ] && ok || bad "init did not create $d"
done
have "init seeds PHILOSOPHY"  "$(cat governance/PHILOSOPHY.md)" "manual fixing"
have "init seeds CONVENTIONS" "$(cat governance/CONVENTIONS.md)" "Idempotence"
have "empty store is clean"   "$($G check)" "clean"

# ---------------------------------------------------------------- specs
printf -- '---\nspec: 003-tracking\n---\n## Asked\n- supabase\n' > governance/specs/003-tracking.md
have "spec without sources fails"  "$($G check)" "SOURCE"
printf -- '---\nspec: 003-tracking\n---\n## Asked\n- supabase\n\n## Sources\n- Anantiz, 2026-12-01: "make it work with supabase"\n' > governance/specs/003-tracking.md
lack "a dated chat quote clears it" "$($G check)" "SOURCE"
printf -- '---\nspec: 003-tracking\n---\n## Sources\n- "make it work with supabase"\n' > governance/specs/003-tracking.md
have "undated quote fails"         "$($G check)" "carry no date"
printf -- '---\nspec: 003-tracking\n---\n## Sources\n- Anantiz, 2026-12-01: "make it work with supabase"\n' > governance/specs/003-tracking.md

# ---------------------------------------------------------------- tasks
$G task wire-auth --intent "wire supabase auth" >/dev/null
have "new task is numbered"      "$(ls governance/tasks)" "0000-wire-auth.md"
have "new task appears in next"  "$($G next)" "wire-auth"
lack "fresh task does not self-fail check" "$($G check)" "DANGLE"
$G task --done wire-auth >/dev/null
[ -f governance/tasks/_done/0000-wire-auth.md ] && ok || bad "--done did not move the numbered file"
lack "done task leaves the queue" "$($G next)" "wire-auth"
$G task drop-me --intent x >/dev/null
have "numbering keeps counting up after a done task" "$(ls governance/tasks)" "0001-drop-me.md"
$G task --drop drop-me --why "not needed" >/dev/null
have "--drop records the reason" "$(cat governance/tasks/_discarded/0001-drop-me.md)" "not needed"
have "--done/--drop resolve the bare slug without its number" \
  "$(cat governance/tasks/_discarded/0001-drop-me.md)" "task: 0001-drop-me"

# ---------------------------------------------------------------- modules
cat > governance/modules/db.md <<'EOF'
---
module: db
path: src/db/
status: active
depends: []
owns: [migrations]
---
WHAT: pooling and migrations

## Provides
- query(SQL) -> Result[Rows, DbError]
EOF
cat > governance/modules/auth.md <<'EOF'
---
module: auth
path: src/auth/
status: active
depends: [db]
owns: [users_table]
---
WHAT: session issuance

## Provides
- verify(Token) -> Result[Claims, AuthError]  · idempotent by token
EOF
have "clean store passes"        "$($G check)" "clean"
# brief stopped reprinting the rulebook per module - 9.5KB a call. --full restores it.
lack "brief omits philosophy"     "$($G brief auth)" "manual fixing"
have "brief --full has philosophy" "$($G brief auth --full)" "manual fixing"
have "brief carries the contract" "$($G brief auth)" "idempotent by token"
have "brief --json parses"        "$($G brief auth --json)" '"module": "auth"'
have "brief --sections narrows"   "$($G brief auth --sections provides)" "idempotent by token"
lack "brief --sections excludes"  "$($G brief auth --sections provides)" "## Invariants"

sed -i 's|^path: src/db/|path: src/nope/|' governance/modules/db.md
have "missing path is caught" "$($G check)" "PATH"
sed -i 's|^path: src/nope/|path: src/db/|' governance/modules/db.md

sed -i 's|^depends: \[db\]|depends: [db, ghost]|' governance/modules/auth.md
have "undeclared dep is caught" "$($G check)" "DEPS"
sed -i 's|^depends: \[db, ghost\]|depends: [db]|' governance/modules/auth.md

sed -i 's|^depends: \[\]|depends: [auth]|' governance/modules/db.md
have "cycle is caught" "$($G check)" "CYCLE"
sed -i 's|^depends: \[auth\]|depends: []|' governance/modules/db.md

have "deprecate refuses a depended-on module" "$($G deprecate db)" "depended on by: auth"
[ -f governance/modules/db.md ] && ok || bad "refused deprecate still moved the file"
$G deprecate db --force >/dev/null
[ -f governance/modules/_deprecated/db.md ] && ok || bad "--force did not move the contract"

# ---------------------------------------------------------------- citations
printf -- '---\ntask: cite\nstatus: open\n---\nINTENT: x\nREFS: [[nope-nope]]\n' \
  > governance/tasks/cite.md
have "dangling citation is caught" "$($G check)" "DANGLE"
sed -i 's|\[\[nope-nope\]\]|[[auth]]|' governance/tasks/cite.md
lack "valid citation passes" "$($G check)" "DANGLE"

# ---------------------------------------------------------------- devlog
$G log "auth decision" >/dev/null
D=$(ls governance/devlog/*.md | head -1)
have "devlog is timestamped" "$(basename "$D")" "-auth-decision.md"
have "devlog has the options section" "$(cat "$D")" "Options considered"

# ---------------------------------------------------------------- evidence
# A measuring tool writes {inputs, caches, values} to $GOV_RUN; N is its one input.
printf '7\n' > n.txt
cat > measure.py <<'PY'
import hashlib, json, os
n = int(open("n.txt").read())
json.dump({"inputs": {"n.txt": hashlib.sha256(open("n.txt", "rb").read()).hexdigest()},
           "caches": [], "values": {"count": n, "nested": {"pct": 12.5}}},
          open(os.environ["GOV_RUN"], "w"))
PY
git add -A >/dev/null 2>&1; git commit -qm measure >/dev/null
R=$($G run count -- python3 measure.py)
have "run stores a manifest" "$R" "evidence/runs/"
RUN=$(ls governance/evidence/runs/ | sed 's/\.json$//')
have "manifest has the commit" "$(cat governance/evidence/runs/$RUN.json)" "\"commit\""
have "a second run of the same slug is refused" "$($G run count -- python3 measure.py 2>&1)" "immutable"
have "rerun of an unchanged input is identical" "$($G rerun "$RUN")" "identical"
printf '8\n' > n.txt
RR=$($G rerun "$RUN")
have "rerun flags a changed input" "$RR" "INPUT"
have "rerun flags a changed value" "$RR" "VALUE  count"
printf '7\n' > n.txt
E=$($G evidence "count is seven" --run "$RUN")
EF="governance/$E"
have "evidence is scaffolded" "$(cat "$EF")" "## Reverse if"
printf -- '- `count` = 7  - the count\n- `nested.pct` = 12.5\n' >> "$EF"
lack "matching numbers pass" "$($G check)" "EVIDENCE"
sed -i 's/`count` = 7/`count` = 9/' "$EF"
have "a drifted number fails" "$($G check)" "run $RUN says 7"
sed -i 's/`count` = 9/`missing.key` = 7/' "$EF"
have "an unknown key fails" "$($G check)" "is not in run"
sed -i 's/`missing.key` = 7/`count` = 7/' "$EF"
git add -A >/dev/null 2>&1; git commit -qm evidence >/dev/null
echo "edited" >> "$EF"
have "an edited record fails" "$($G check)" "IMMUTABLE"
git checkout -- "$EF"
lack "restoring it passes" "$($G check)" "IMMUTABLE"
$G log "evidence decision" >/dev/null
L=$(ls governance/devlog/*evidence-decision.md)
printf '\n## Decision\nWe keep 1,250 events.\n' >> "$L"
have "uncited figures in a new decision warn" "$($G check)" "NUMBERS"
sed -i "s/We keep 1,250 events./We keep 1,250 events ([[$(basename "$EF" .md)]])./" "$L"
lack "citing the evidence clears it" "$($G check)" "NUMBERS"
have "brief lists scoped evidence" "$(sed -i 's/^scope: \[\]/scope: [auth]/' "$EF"; $G brief auth --sections evidence)" "count-is-seven"
git checkout -- "$EF"

# A branch is judged on its own changes: what already merged cannot be fixed, so it is not re-flagged.
sed -i "s/ (\[\[$(basename "$EF" .md)\]\])//" "$L"
git add -A >/dev/null 2>&1; git commit -qm decision >/dev/null
have "no base to diff: every entry is judged"   "$($G check)" "NUMBERS"
lack "a merged entry's figures are not re-flagged" "$(GOV_BASE=HEAD $G check)" "NUMBERS"
have "an entry the branch adds still is"        "$(GOV_BASE=HEAD~1 $G check)" "NUMBERS"
echo "edited" >> "$EF"; git commit -qam "edit evidence" >/dev/null
have "a committed edit on the branch fails"     "$(GOV_BASE=HEAD~1 $G check)" "IMMUTABLE"
lack "an edit that already merged does not"     "$(GOV_BASE=HEAD $G check)" "IMMUTABLE"
git revert --no-edit HEAD >/dev/null 2>&1

# ---------------------------------------------------------------- hooks
S=$(bash governance/bin/hook-session-start.sh)
have "session hook emits context" "$S" "additionalContext"
have "session hook lists tasks"   "$S" "Open tasks"
N=$(printf '%s' "$S" | wc -c)
[ "$N" -le 2400 ] && ok || bad "session hook emitted $N bytes, budget is ~2KB"
lack "no COMMITMENTS.md, no section" "$S" "Commitments"
printf '# Commitments\n\n## C1 - Ship it\n\n> since: 2020-01-01 · due: 2020-01-05 · status: open\n\n## C2 - Later\n\n> since: 2020-01-01 · due: 2999-01-01 · status: open\n' \
  > governance/COMMITMENTS.md
S=$(bash governance/bin/hook-session-start.sh | python3 -c 'import json,sys; print(json.load(sys.stdin)["hookSpecificOutput"]["additionalContext"])')
have "session hook lists commitments"        "$S" "C1 - Ship it** · due 2020-01-05 · open · OVERDUE"
lack "a commitment not yet due is not late"  "$S" "2999-01-01 · open · OVERDUE"
printf 'see [[nowhere]]\n' >> governance/COMMITMENTS.md
have "check resolves citations in COMMITMENTS" "$($G check)" "COMMITMENTS.md cites [[nowhere]]"
rm governance/COMMITMENTS.md

W="governance/bin/hook-write-guard.py"
gw() { printf '%s' "$1" | python3 "$W"; }
have "Write to PHILOSOPHY denied" \
  "$(gw "{\"tool_input\":{\"file_path\":\"$T/governance/PHILOSOPHY.md\",\"content\":\"x\"}}")" "deny"
have "Edit to PHILOSOPHY denied" \
  "$(gw "{\"tool_input\":{\"file_path\":\"$T/governance/PHILOSOPHY.md\",\"old_string\":\"a\",\"new_string\":\"b\"}}")" "deny"
have "MultiEdit to PHILOSOPHY denied" \
  "$(gw "{\"tool_input\":{\"file_path\":\"$T/governance/PHILOSOPHY.md\",\"edits\":[{\"new_string\":\"b\"}]}}")" "deny"
lack "spec allowed" \
  "$(gw "{\"tool_input\":{\"file_path\":\"$T/governance/specs/003-tracking.md\",\"content\":\"x\"}}")" "deny"
lack "module allowed" \
  "$(gw "{\"tool_input\":{\"file_path\":\"$T/governance/modules/auth.md\",\"content\":\"x\"}}")" "deny"
lack "source allowed" \
  "$(gw "{\"tool_input\":{\"file_path\":\"$T/src/auth/main.py\",\"content\":\"x\"}}")" "deny"

echo "x" > src/auth/main.py
git add -A >/dev/null 2>&1; git commit -qm base >/dev/null
lack "stop gate ignores a clean tree" "$(echo '{}' | bash governance/bin/hook-stop.sh)" "block"
echo "# tweak" >> src/auth/main.py
lack "stop gate ignores a line edit" "$(echo '{}' | bash governance/bin/hook-stop.sh)" "block"
git checkout -- src/auth/main.py
mkdir -p src/pay && echo "x" > src/pay/pay.py
SG=$(echo '{}' | bash governance/bin/hook-stop.sh)
have "stop gate fires on a new file" "$SG" "block"
have "stop gate names the file"      "$SG" "src/pay/pay.py"
$G log "add pay" >/dev/null
lack "a devlog entry clears the gate" "$(echo '{}' | bash governance/bin/hook-stop.sh)" "block"

# ---------------------------------------------------------------- task-number allocator
# A stub speaking the allocator's claim protocol: counter starts at 40, honours `floor`,
# wants the bearer token "tok". The real server is governance/allocator/.
cat > "$T/stub.py" <<'EOF2'
import http.server, json, sys
state = {"next": 40}
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        if self.headers.get("authorization") != "Bearer tok":
            self.send_response(401); self.end_headers(); self.wfile.write(b'{"error":"unauthorized"}'); return
        b = json.loads(self.rfile.read(int(self.headers["content-length"])))
        n = max(state["next"], b["floor"]); state["next"] = n + 1
        open(sys.argv[2], "a").write(json.dumps(b) + "\n")
        self.send_response(200); self.end_headers(); self.wfile.write(json.dumps({"number": n}).encode())
s = http.server.HTTPServer(("127.0.0.1", 0), H)
open(sys.argv[1], "w").write(str(s.server_port))
s.serve_forever()
EOF2
python3 "$T/stub.py" "$T/port" "$T/claims.log" & STUB=$!
for _ in $(seq 50); do [ -s "$T/port" ] && break; sleep 0.1; done
PORT=$(cat "$T/port")
printf '{"url": "http://127.0.0.1:%s", "namespace": "test"}\n' "$PORT" > governance/allocator.json

export GOV_ALLOCATOR_TOKEN=tok
$G task from-server --intent i --needs "the stub" --refs nothing >/dev/null
[ -f governance/tasks/0040-from-server.md ] && ok || bad "allocator number not used ($(ls governance/tasks))"
have "--needs is written" "$(cat governance/tasks/0040-from-server.md 2>/dev/null)" "NEEDS:  the stub"
have "claim carries the slug and the local floor" "$(cat "$T/claims.log")" '"slug": "from-server", "floor": 2'
printf -- '---\ntask: 0077-ahead\n---\n' > governance/tasks/_done/0077-ahead.md
$G task after-ahead --intent i >/dev/null
[ -f governance/tasks/0078-after-ahead.md ] && ok || bad "local floor did not lift the server count ($(ls governance/tasks))"

GOV_ALLOCATOR_TOKEN= $G task no-token --intent i >/dev/null 2>"$T/err"; RC=$?
[ "$RC" -eq 0 ] && ok || bad "missing token should fall back, got exit $RC"
have "missing token says why" "$(cat "$T/err")" "GOV_ALLOCATOR_TOKEN"
ls governance/tasks | grep -Eq '^0079-[0-9]{8}T[0-9]{6}Z-no-token\.md$' && ok || bad "fallback name not NNNN-stamp-slug ($(ls governance/tasks))"
GOV_ALLOCATOR_TOKEN=wrong $G task bad-token --intent i >/dev/null 2>"$T/err"
have "a 401 is reported" "$(cat "$T/err")" "refused (401)"
kill "$STUB" 2>/dev/null; wait "$STUB" 2>/dev/null
$G task server-down --intent i >/dev/null 2>"$T/err"
have "unreachable allocator falls back loudly" "$(cat "$T/err")" "numbered locally with a timestamp"
have "and still writes the task" "$(ls governance/tasks)" "-server-down.md"
lack "same local number, different stamps, is not a clash" "$($G check)" "TASKNUM"
$G task --done server-down >/dev/null
have "--done resolves a stamped task by bare slug" "$(ls governance/tasks/_done)" "-server-down.md"
rm -f governance/tasks/*-no-token.md governance/tasks/*-bad-token.md governance/tasks/_done/*-server-down.md
rm governance/allocator.json; unset GOV_ALLOCATOR_TOKEN

$G task local-again --intent i >/dev/null
[ -f governance/tasks/0079-local-again.md ] && ok || bad "no allocator should mean local numbering"
printf -- '---\ntask: 0079-clash\n---\n' > governance/tasks/_done/0079-clash.md
have "check flags two tasks sharing a number" "$($G check)" "TASKNUM"
rm governance/tasks/_done/0079-clash.md
lack "and clears once they differ" "$($G check)" "TASKNUM"

# ---------------------------------------------------------------- Anantiz's words
Q=governance/devlog/2099-01-01-0000-quote-probe.md
printf -- '---\n---\n## Context\nAnantiz said the map is fine.\n' > "$Q"
have "speaking for Anantiz unquoted fails" "$($G check)" "without quoting them"
printf -- '---\n---\n## Context\nAnantiz, 6 Nov: "keep the pins drawn".\n' > "$Q"
lack "a dated three-word quote passes" "$($G check)" "QUOTE"
# A stray quote before a long sentence once hung CI for 15 minutes (exponential regex backtracking).
printf -- '---\n---\n## Context\nAnantiz, 6 Nov, on production: the "away rule %s\n' "$(printf 'word %.0s' $(seq 80))" > "$Q"
R=$(timeout 10 $G check); [ $? -ne 124 ] && ok || bad "a stray quote made check hang"
have "and it is still judged" "$R" "without quoting them"
rm "$Q"

echo
if [ "$FAIL" -eq 0 ]; then echo "ok — $PASS passed"; exit 0; fi
echo "$FAIL failed, $PASS passed"
exit 1
