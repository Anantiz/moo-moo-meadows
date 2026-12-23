#!/usr/bin/env python3
"""Stop hook. Regenerates .commit_message.txt (repo root) from whatever devlog
entries are currently uncommitted, every turn end, so it always matches the
working tree at the moment you're actually ready to commit.

Meant to be used verbatim — `git commit -F .commit_message.txt` (or
`-m "$(cat .commit_message.txt)"`, quoted) — then delete it, for disposable
dev-branch history that gets squashed on merge to main. So the file contains
ONLY commit-message content, no "#"-prefixed commentary: git only strips
comment-char lines under the interactive-editor cleanup mode (the default when
no -m/-F is given); with -m/-F non-interactively it defaults to
`cleanup=whitespace`, which would leave "#" lines sitting in the permanent log
verbatim. Conventional-commit type/subject are a deterministic best-guess from
the devlog entry's own title/kind, not a fact — glance at it before using. If
the tree goes clean again (nothing uncommitted) the file is removed instead of
left stale.
"""
import importlib.machinery, importlib.util, os, re, subprocess

ROOT = os.environ.get("GOV_ROOT", ".")
OUT = os.path.join(ROOT, ".commit_message.txt")

# The devlog lives under governance/ and gov owns the frontmatter format, so borrow its
# parser rather than keeping a second copy in sync. gov.py is guarded by
# `if __name__ == "__main__"`, so it loads by path with no side effects. Anchored to this
# file rather than to ROOT, so the script works whatever the cwd or GOV_ROOT happens to be.
_REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEVLOG_DIR = "governance/devlog"


def _load_parse_front():
    """None when gov cannot be loaded. A Stop hook that raises produces silence, which is
    how the previous breakage went unnoticed for weeks - degrade to the file-list message
    instead of dying."""
    path = os.path.join(_REPO, "governance", "bin", "gov.py")
    try:
        loader = importlib.machinery.SourceFileLoader("gov", path)
        spec = importlib.util.spec_from_loader("gov", loader)
        if spec is None:
            return None
        mod = importlib.util.module_from_spec(spec)
        loader.exec_module(mod)
        return mod.parse_front
    except Exception:
        return None


parse_front = _load_parse_front()

# Fixed, deterministic keyword -> conventional-commit-type table (checked in title order).
_TYPE_KEYWORDS = [
    (re.compile(r"\b(fix|restor\w*)\b", re.I), "fix"),
    (re.compile(r"\b(add|implement|introduc\w*|support)\b", re.I), "feat"),
    (re.compile(r"\b(refactor|rewrit\w*|restructur\w*|reorganiz\w*)\b", re.I), "refactor"),
    (re.compile(r"\b(remove|delete|drop)\b", re.I), "chore"),
]
_KIND_FALLBACK_TYPE = {"decision": "chore", "postmortem": "fix", "audit": "chore"}


def sh(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True).stdout


def infer_type(title, kind):
    for pattern, ctype in _TYPE_KEYWORDS:
        if pattern.search(title):
            return ctype
    return _KIND_FALLBACK_TYPE.get(kind, "chore")


def subject_case(title):
    title = title.strip().rstrip(".")
    return title[:1].lower() + title[1:] if title else title


def porcelain(*pathspec):
    """(status, path) pairs. The status matters for the devlog: an entry that is merely
    *modified* is an edit to an old record, not a decision taken now, so it must never
    become the subject line."""
    out = []
    for line in sh("status", "--porcelain", "--", *pathspec).splitlines():
        path = line[3:].strip().strip('"')
        if path:
            out.append((line[:2], path))
    return out


def porcelain_paths(*pathspec):
    return [path for _status, path in porcelain(*pathspec)]


def uncommitted_devlog_entries():
    if parse_front is None:
        return []
    entries = []
    for status, path in porcelain(DEVLOG_DIR):
        name = os.path.basename(path)
        if name == "INDEX.md" or name.startswith("_") or not name.endswith(".md"):
            continue
        full = os.path.join(ROOT, path)
        if not os.path.isfile(full):
            continue
        with open(full, encoding="utf-8") as fh:
            fm, _body = parse_front(fh.read())
        if not fm:
            continue
        entries.append({
            "title": fm.get("title") or name,
            "kind": fm.get("kind", "decision"),
            "scope": fm.get("scope") or [],
            "added": "?" in status or "A" in status,
            "name": name,
        })
    # Newly added entries first, then newest first within each group. Filenames are
    # date-stamped, so the name sorts chronologically. git returns them oldest-first, which
    # would otherwise headline the commit with the stalest thing in the tree.
    entries.sort(key=lambda e: e["name"], reverse=True)
    entries.sort(key=lambda e: not e["added"])  # stable, so the newest-first order survives
    return entries


def build_message():
    all_changed = [p for p in porcelain_paths(".") if os.path.basename(p) != ".commit_message.txt"]
    if not all_changed:
        return None

    entries = uncommitted_devlog_entries()
    if not entries:
        n = len(all_changed)
        lines = [f"chore: update {n} file{'s' if n != 1 else ''}", ""]
        lines += [f"- {f}" for f in sorted(all_changed)]
        return "\n".join(lines) + "\n"

    primary, rest = entries[0], entries[1:]
    scope = ",".join(str(s) for s in primary["scope"][:2])
    ctype = infer_type(primary["title"], primary["kind"])
    subject = subject_case(primary["title"])
    header = f"{ctype}({scope}): {subject}" if scope else f"{ctype}: {subject}"

    if not rest:
        return header + "\n"

    lines = [header, "", "Also recorded:"]
    lines += [f"- {e['title']}" for e in rest]
    return "\n".join(lines) + "\n"


def main():
    msg = build_message()
    if msg is None:
        try:
            os.remove(OUT)
        except FileNotFoundError:
            pass
        return
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(msg)


if __name__ == "__main__":
    main()
