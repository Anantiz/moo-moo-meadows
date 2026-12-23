# general_gov: the governance kit

A copy-paste kit. Everything is anonymous: no project data, no personal data, no account URLs.
The owner is the GitHub handle `Anantiz`; change it with `GOV_OWNER` or in `bin/gov.py`.

## What is in it

| Path here | Goes to, in your repo | What |
|---|---|---|
| `governance/bin/gov.py` | same | the CLI: `python3 governance/bin/gov.py <verb>` (`next`, `task`, `brief`, `log`, `check`, ...) |
| `governance/bin/hook-*` | same | SessionStart, Stop and write-guard hooks |
| `governance/bin/test-gov.sh` | same | the CLI's own tests: `bash governance/bin/test-gov.sh` |
| `governance/{PHILOSOPHY,CONVENTIONS,SMELLS,COMMITMENTS,actors}.md` | same | PHILOSOPHY and CONVENTIONS carry the rules; the other three are empty templates |
| `governance/allocator/`, `allocator.example.json` | same (optional) | Cloudflare Worker that hands out task numbers across branches |
| `.claude/skills/{governance,modules-and-tasks}` | same | the agent instructions |
| `.claude/agents/fresh-eyes.md` | same (optional) | cold-context reviewer |
| `.claude/scripts/draft-commit-message.py` | same | Stop hook that drafts a commit message from the devlog |
| `.claude/settings.json` | **merge** into yours | the hook wiring |

## Install

1. Copy the folders into the repo root (merge `.claude/settings.json` by hand if you have one).
2. `python3 governance/bin/gov.py init` creates the empty folders (`specs`, `modules`, `tasks`,
   `devlog`, `evidence`).
3. Add to `CLAUDE.md`: governance lives in `governance/`; tooling is
   `python3 governance/bin/gov.py <verb>`; run `gov.py check` before calling anything done;
   `PHILOSOPHY.md` is human-only.
4. CI (optional): `python3 governance/bin/gov.py check` and `bash governance/bin/test-gov.sh`.
5. `.gitignore`: add `__pycache__/` and, if you use the allocator on a public repo,
   `governance/allocator.json`.

## What changed from the original

- Versioned names dropped: `gov3` is `gov.py`, `governanceV3/` is `governance/`, `GOV3_*` is `GOV_*`.
- No `specs/human/`. Asks come from chats. `specs/<slug>.md` is written by the agent and `gov check`
  fails (`SOURCE`) unless its `## Sources` holds a dated verbatim chat quote, with context when the
  line would not stand alone. `SPEC-DRIFT.md` is gone with the split.
- Quote rule (`QUOTE`) applies to every devlog, task and spec, with no grandfather dates.
- Public-repo rules (skill + CONVENTIONS): no personal data, owner is `Anantiz`, everyone else by
  GitHub handle, quotes scrubbed with `[redacted]`.
- `hook-write-guard.py` now guards only `PHILOSOPHY.md`.

Not in the kit: your user-level skills (`callout`, `gov-next`, `case-study`) live outside the
repo; copy and rename them yourself if you want them.
