#!/usr/bin/env bash
# Fetch all repositories for a GitHub organization using the gh CLI.
# Options:
#   --org ORG        GitHub organization (default: cowprotocol)
#   --output FILE    Write JSON array to FILE (default: stdout)
#   --yes            Suppress progress messages (optional)
set -euo pipefail

# Check required tools
for cmd in gh jq; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "Error: required command '$cmd' not found in PATH." >&2
        exit 1
    fi
done

# Default values
ORG="cowprotocol"
OUTPUT="-"
SILENT=0

# Parse arguments
while [[ $# -gt 0 ]]; do
    case "$1" in
        --org)
            ORG="${2:?missing argument for --org}"
            shift 2
            ;;
        --output)
            OUTPUT="${2:?missing argument for --output}"
            shift 2
            ;;
        --yes)
            SILENT=1
            shift
            ;;
        -*)
            echo "Unknown option: $1" >&2
            exit 1
            ;;
        *)
            echo "Unexpected positional argument: $1" >&2
            exit 1
            ;;
    esac
done

# Helper for progress messages
log() {
    if [[ $SILENT -eq 0 ]]; then
        echo "$@" >&2
    fi
}

log "Fetching repositories for organization '$ORG'..."

# Use gh api with pagination; collect all pages into a JSON array
# The endpoint returns an array per page; we combine them with jq -s
JSON=$(gh api --paginate "/orgs/$ORG/repos?type=all&per_page=100" | jq -s 'add')

log "Fetched $(echo "$JSON" | jq '. | length') repositories."

# Output handling
if [[ "$OUTPUT" == "-" ]]; then
    echo "$JSON"
else
    echo "$JSON" >"$OUTPUT"
    log "Saved to $OUTPUT"
fi
