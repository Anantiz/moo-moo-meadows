#!/usr/bin/env python3
"""PreToolUse (Write|Edit|MultiEdit). One rule. That is the whole file.

  governance/PHILOSOPHY.md   human-only. The agent proposes in a devlog entry.

Everything the agent produces - specs/, modules/, tasks/, devlog/ - is freely writable.
There is no specs/human/ any more: asks arrive in chats, and a spec must quote them.

Note on tool shape: Write sends `content`; Edit sends `old_string`/`new_string`;
MultiEdit sends `edits[]`. A guard that inspects only `content` silently permits every
Edit, so the path check here is deliberately content-independent - it denies on path
alone and cannot be routed around by choosing a different tool.
"""
import json
import os
import sys

DENY = (
    ("governance/PHILOSOPHY.md",
     "PHILOSOPHY.md is human-only. Tenets there carry real design tradeoffs and are "
     "ratified by a person, not proposed into existence by the thing they constrain. "
     "To propose one: write a devlog entry arguing it, with the recurring evidence. "
     "Do not route around this with Bash - the block is the point."),
)


def main() -> None:
    try:
        d = json.load(sys.stdin)
    except Exception:
        return
    root = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    ti = d.get("tool_input") or {}
    fp = ti.get("file_path") or ti.get("path") or ""
    if not fp:
        return
    rel = os.path.relpath(os.path.abspath(fp), root).replace(os.sep, "/")
    for prefix, msg in DENY:
        if rel == prefix or rel.startswith(prefix):
            print(json.dumps({"hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "deny",
                "permissionDecisionReason": msg}}))
            return


if __name__ == "__main__":
    main()
