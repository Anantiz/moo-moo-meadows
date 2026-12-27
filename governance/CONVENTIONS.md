# Conventions

Mechanical rules. No ratchet, no ratification, no recurrence requirement - the agent edits
this file directly and freely. It exists so mechanical rules do not have to fight the
Philosophy ratchet to change, and so Philosophy stays small.

Which file: would violating it require a real design tradeoff (-> PHILOSOPHY.md), or is it
purely mechanical (-> here)? Unsure -> here. A misplaced convention costs an edit; a
misplaced tenet bloats the file that binds everything.

---

## Idempotence is declared, not assumed

An operation safe to re-run says so on its own `## Provides` line
(`· idempotent by <key>`). Unmarked means unknown, not safe.

## Module boundaries

Reach another module only through its `## Provides` list. If you need something that is not
there, the contract is wrong - change the contract, do not reach around it.

## Numbers live in evidence/

A measured number that a decision rests on is quoted from an evidence record, which quotes
it from a stored run (`gov run`). Prose may round it; the record may not. Records and runs
are immutable once committed: re-measure into a new run and supersede the record.


## Long jobs

A job expected to run more than about 5 minutes, or any pipeline over an external service, runs as
named stages, not one opaque call. Each stage writes a timing line and its output (a run, a
snapshot, a file) before the next starts, so a stalled job shows which stage it stalled in and
resumes from the last output. Logging means stage boundaries, not prose. A job that cannot be split
says so in its task's `NEEDS:` line before it starts, so nobody mistakes the silence for progress.

## Developpers words are quoted, never paraphrased as fact

Developpers asks reach governance through chats, recorded as a spec, a devlog entry, a task or
COMMITMENTS.md. The risk is an agent writing down something they never said. So a line that
speaks for Developpers ("DevelopperHandle, 5 Nov", "DevelopperHandle asked", "DevelopperHandle decided") carries, in the same
paragraph, their words verbatim in quotes and the date; a reading of what they meant is marked
`inferred` and has no authority. A spec carries its quotes under `## Sources`, with the chat's
context when one line would not stand alone. `gov check` fails on the form; Developpers checks the
content: a PR that adds a quote of theirs lists it in a `> [!NOTE]` HUMAN ACTION block,
"confirm these are your words", so a wrong quote has to get past them in a short list.

## Public repo: no personal data

Everything under `governance/`, every commit message and every PR body can be public.

- Never write emails, phone numbers, addresses, real full names, keys, tokens, passwords,
  private URLs or internal hostnames. The owner is `Anantiz` (GitHub handle), nothing else.
- Refer to any other person by their GitHub handle, bare (no `@`, which notifies them), in
  devlogs, docs, tasks and specs. No known handle: use the role, never a name.
- A quote with personal data in it keeps its words and gets that span replaced by
  `[redacted]`. Never drop a quote to dodge the scrub.
- Allocator, deploy and webhook URLs that identify a person or account stay out of git:
  commit `allocator.example.json`, keep the real `allocator.json` ignored.

## PR bodies flag what must not be auto-accepted

A reader skimming a PR must see, without reading prose, anything that needs thought before merge:
migrations, env vars or secrets, compatibility breaks, steps a human has to do. Each such item goes
in a GitHub alert block, one block per kind, placed before the description:

| Kind | Block | Inline tag |
|---|---|---|
| Migration / env var, low risk | `> [!TIP]` (green) | `$\color{#2DA44E}\textsf{LOW RISK}$` |
| Migration / env var / break that needs attention or action | `> [!WARNING]` (yellow) | `$\color{#BF8700}\textsf{ATTENTION}$` |
| Human action required | `> [!NOTE]` (blue) | `$\color{#0FA5C9}\textsf{HUMAN ACTION}$` |
| Consequence / danger | `> [!CAUTION]` (red) | `$\color{#F85149}\textsf{DANGER}$` |

The alert carries the colour and degrades to a quote with its label where math does not render
(emails, some clients). The inline tag is the optional first line inside the block, or a mark in
running text; its hexes read on both light and dark themes, where named `cyan`/`yellow` vanish on
white. Inside `$...$`: only `\color{#RRGGBB}` (not `\color[HTML]{..}`, which does not render), no
space after the opening or before the closing `$`, escape `\_ \% \& \#`, and keep tags to a word or
two, never a sentence.

Every PR body ends with the devlog's two accountability lines, then the consequences of merging:

```
## Accountable
- **Trigger** - <who/what starts this - a module, a human role, an external service>
- **Failure** - <who/what, if it breaks, this breaks with it>

## Consequences
**Expected:** <what changes once merged>
**Worst case:** <what breaks if it is wrong, or "Trivial" / "None">
```

`## Accountable` follows the devlog rule: two lines, actor ids from `actors.md` where one fits; a
PR that ships a devlog entry copies its lines. A non-trivial worst case goes inside `> [!CAUTION]`. Put the skeleton in `.github/pull_request_template.md` if the repo has one.
