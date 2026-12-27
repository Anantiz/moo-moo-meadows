#!/usr/bin/env bash
# Usage: count-python-lines.sh [ROOT_DIR]
#   ROOT_DIR defaults to the current directory.
# Prints "<lines> <file>" for each Python file, then a total line count.

set -euo pipefail

# Check required tools
for cmd in find wc; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "Error: required command '$cmd' not found in PATH." >&2
        exit 1
    fi
done

# Root directory (default: current directory)
root="${1:-.}"
if [[ ! -d "$root" ]]; then
    echo "Error: '$root' is not a directory." >&2
    exit 1
fi

# Find Python files
mapfile -t py_files < <(find "$root" -type f -name '*.py' 2>/dev/null)

if [[ ${#py_files[@]} -eq 0 ]]; then
    echo "No Python files found under '$root'." >&2
    exit 0
fi

total=0
for file in "${py_files[@]}"; do
    # Count lines in the file
    lines=$(wc -l < "$file")
    echo "$lines $file"
    total=$((total + lines))
done

echo "Total lines: $total"
