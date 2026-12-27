#!/usr/bin/env bash
# cow-repo-radar — lean, bounded per-repo dossier.
# - stale/archived repos: metadata only, no API calls
# - active repos: ~28 list items max per repo, trimmed strings
set -euo pipefail

for cmd in gh jq timeout date; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "Error: '$cmd' not in PATH" >&2; exit 1; }
done

ORG="${ORG:-cowprotocol}"
OUTPUT="${OUTPUT:-round1.json}"
WORKERS="${WORKERS:-8}"
TIMEOUT="${TIMEOUT:-20}"
STALE_DAYS="${STALE_DAYS:-180}"   # no push in this many days → skip API calls

log() { echo "$(date +%H:%M:%S) $*" >&2; }
days_ago() { date -u -d "-$1 days" +%Y-%m-%dT%H:%M:%SZ; }
CUT30=$(days_ago 30); CUT90=$(days_ago 90); CUT365=$(days_ago 365); CUT_STALE=$(days_ago "$STALE_DAYS")

TMPDIR=$(mktemp -d)
trap 'rm -rf "$TMPDIR"' EXIT
mkdir -p "$TMPDIR/results"

log "Fetching repo list for '$ORG'..."
gh api --paginate "/orgs/$ORG/repos?type=all&per_page=100" | jq -s 'add' > "$TMPDIR/repos.json"
N=$(jq 'length' "$TMPDIR/repos.json")
log "Found $N repos. workers=$WORKERS timeout=${TIMEOUT}s stale_cutoff=${STALE_DAYS}d"

jq -r --arg c "$CUT_STALE" '
  .[] | select(.archived == false and ((.pushed_at // "") > $c)) | .full_name
' "$TMPDIR/repos.json" > "$TMPDIR/active.txt"

jq -r --arg c "$CUT_STALE" '
  .[] | select(.archived == true or ((.pushed_at // "") <= $c)) |
  "\(.full_name)\t\(if .archived then "archived" else "stale" end)"
' "$TMPDIR/repos.json" > "$TMPDIR/skipped.tsv"

log "Active: $(wc -l < "$TMPDIR/active.txt")   Skipped: $(wc -l < "$TMPDIR/skipped.tsv")"

cat > "$TMPDIR/worker.sh" <<'WORKER_EOF'
#!/usr/bin/env bash
set -euo pipefail
FULL="$1"; C30="$2"; C90="$3"; C365="$4"; TIMEOUT="$5"; OUTDIR="$6"
SAFE=$(echo "$FULL" | tr "/" "__")
OUTFILE="$OUTDIR/$SAFE.json"

fetch() {
  local path="$1" label="$2" t0 t1 out
  t0=$(date +%s)
  if out=$(timeout "$TIMEOUT" gh api "$path" 2>/dev/null); then
    t1=$(date +%s); echo "  ok  $FULL $label ($((t1-t0))s)" >&2
    printf '%s' "$out"
  else
    t1=$(date +%s); echo "  ERR $FULL $label ($((t1-t0))s)" >&2
    printf '[]'
  fi
}

echo "> $FULL" >&2

C=$(fetch "/repos/$FULL/commits?per_page=100" commits | jq --arg c30 "$C30" --arg c90 "$C90" --arg c365 "$C365" '
  {
    commits_30d:  ([.[] | select(.commit.author.date > $c30)] | length),
    commits_90d:  ([.[] | select(.commit.author.date > $c90)] | length),
    commits_365d: ([.[] | select(.commit.author.date > $c365)] | length),
    last_commit_at: (.[0].commit.author.date // null),
    recent_authors: ([.[] | (.author.login // .commit.author.name)] | unique | .[0:6]),
    recent_commits: ([.[] | {
      d: .commit.author.date,
      a: (.author.login // .commit.author.name),
      m: ((.commit.message | split("\n")[0]) | .[0:140])
    }] | .[0:8])
  }' 2>/dev/null || echo '{}')

I=$(fetch "/repos/$FULL/issues?state=open&per_page=50" issues | jq '
  {
    issues_open: ([.[] | select(.pull_request == null)] | length),
    recent_issues: ([.[] | select(.pull_request == null) | {
      t: (.title[0:140]), l: [.labels[].name], c: .created_at, n: .comments
    }] | .[0:5])
  }' 2>/dev/null || echo '{}')

PO=$(fetch "/repos/$FULL/pulls?state=open&per_page=50" open_prs | jq '
  {
    prs_open: length,
    recent_open_prs: ([.[] | {
      t: (.title[0:140]), u: .user.login, c: .created_at, d: .draft
    }] | .[0:5])
  }' 2>/dev/null || echo '{}')

PM=$(fetch "/repos/$FULL/pulls?state=closed&per_page=50" closed_prs | jq --arg c90 "$C90" '
  {
    prs_merged_90d: ([.[] | select(.merged_at != null and .merged_at > $c90)] | length),
    recent_merged_prs: ([.[] | select(.merged_at != null) | {
      t: (.title[0:140]), u: .user.login, m: .merged_at
    }] | .[0:5])
  }' 2>/dev/null || echo '{}')

jq -n --arg full "$FULL" --argjson c "$C" --argjson i "$I" \
      --argjson po "$PO" --argjson pm "$PM" \
  '{full_name: $full} + $c + $i + $po + $pm' > "$OUTFILE"
WORKER_EOF
chmod +x "$TMPDIR/worker.sh"

if [[ -s "$TMPDIR/active.txt" ]]; then
  log "Spawning workers..."
  xargs -r -P "$WORKERS" -I{} bash "$TMPDIR/worker.sh" {} \
    "$CUT30" "$CUT90" "$CUT365" "$TIMEOUT" "$TMPDIR/results" < "$TMPDIR/active.txt"
fi

while IFS=$'\t' read -r FULL REASON; do
  [[ -z "${FULL:-}" ]] && continue
  SAFE=$(echo "$FULL" | tr "/" "__")
  jq -n --arg f "$FULL" --arg r "$REASON" \
    '{full_name: $f, skipped: $r}' > "$TMPDIR/results/$SAFE.json"
done < "$TMPDIR/skipped.tsv"

log "Merging..."
jq -s --slurpfile repos "$TMPDIR/repos.json" '
  . as $results |
  [ $repos[0][] as $meta |
    ($results | map(select(.full_name == $meta.full_name)) | .[0] // {}) as $r |
    {
      full_name: $meta.full_name,
      name: $meta.name,
      description: $meta.description,
      language: $meta.language,
      archived: $meta.archived,
      fork: $meta.fork,
      stars: $meta.stargazers_count,
      pushed_at: $meta.pushed_at,
      created_at: $meta.created_at,
      default_branch: $meta.default_branch,
      topics: $meta.topics,
      skipped: ($r.skipped // null),
      commits_30d: ($r.commits_30d // 0),
      commits_90d: ($r.commits_90d // 0),
      commits_365d: ($r.commits_365d // 0),
      last_commit_at: ($r.last_commit_at // null),
      recent_authors: ($r.recent_authors // []),
      recent_commits: ($r.recent_commits // []),
      issues_open: ($r.issues_open // 0),
      recent_issues: ($r.recent_issues // []),
      prs_open: ($r.prs_open // 0),
      recent_open_prs: ($r.recent_open_prs // []),
      prs_merged_90d: ($r.prs_merged_90d // 0),
      recent_merged_prs: ($r.recent_merged_prs // []),
      score: (
        (($r.commits_30d // 0) * 5) +
        (($r.commits_90d // 0) * 3) +
        (($r.prs_merged_90d // 0) * 4) +
        (($r.prs_open // 0) * 2) +
        (($r.issues_open // 0) * 1)
      )
    }
  ] | sort_by(-.score)
' "$TMPDIR/results"/*.json > "$OUTPUT"

log "Wrote $OUTPUT ($(jq 'length' "$OUTPUT") repos, $(wc -c < "$OUTPUT") bytes)"
jq -r '.[:15][] | "\(.score|floor)\t\(.full_name)\t30d=\(.commits_30d // 0)\t90d=\(.commits_90d // 0)\tpr=\(.prs_merged_90d // 0)\tissues=\(.issues_open // 0)\tskip=\(.skipped // "-")"' "$OUTPUT" >&2