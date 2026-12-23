---
name: governance
description: >
  How this repo records intent and decisions: PHILOSOPHY (tradeoffs, human-only),
  CONVENTIONS (mechanical, yours to edit), specs (every claim backed by a chat quote), the
  devlog, and keeping personal data out of a public repo. USE THIS SKILL before writing
  anything under governance/, when a change fights a standing rule, when a chat settles an
  ask and it needs writing down, or when a session ends having added or deleted a file. Read it rather than guessing — it is short on purpose.
---

# Governance

Everything lives in `governance/`. Tooling: `python3 governance/bin/gov.py <verb>`.

| Where | What | Who writes it |
|---|---|---|
| `PHILOSOPHY.md` | tenets that carry a real design tradeoff | **human only** — hook-denied to you |
| `CONVENTIONS.md` | mechanical rules, no tradeoff behind them | you, freely, no ceremony |
| `COMMITMENTS.md` | what Anantiz gave their word on, quoted, due date, status | you write it down; only Anantiz's words add or drop one |
| `specs/` | what was asked for, reconciled; **every claim backed by a quote of the human from a chat** | you |
| `modules/` | one contract per module | you — see the `modules-and-tasks` skill |
| `tasks/` | open work, three lines each | you — same skill |
| `devlog/` | what happened and why | you, append-only |
| `evidence/` | measured numbers a decision rests on, each tied to its run | you, immutable once committed |

**Which file does a rule go in?** Would violating it require a real design tradeoff
(→ `PHILOSOPHY.md`), or is it purely mechanical (→ `CONVENTIONS.md`)? Unsure → Conventions.
A misplaced convention costs one edit; a misplaced tenet bloats the file that binds
everything else. You may not write Philosophy at all — propose a tenet in a devlog entry,
with the recurring evidence, and let a human move it.

## Specs: every claim backed by a chat quote

Asks arrive in chats, not in files. There is no `specs/human/` and nobody writes spec files
by hand. When a chat settles an ask, you write `specs/<slug>.md`. The rule it lives by:
**nothing in a spec is yours alone. Every claim traces to words a human said in a chat.**

Your job is not to make it sound professional. It is to **work out what the asks do to each
other**, the product-owner move the human skipped:

```markdown
---
spec: 003-tracking
---
## Asked
- supabase as datastore · in-app-browser cookie retention · multi-workspace

## Sources              ← required. `gov check` fails without a dated quote here
- Anantiz, 2026-09-15, chat: "make it work with supabase, instagram in-app browser has to
  keep the cookie, multi-workspace"
  context: <only if the line is not clear alone: the messages around it, or what the
  conversation was about, in one or two lines>

## Implications        ← the reason this file exists
- supabase + multi-workspace ⇒ row-level security keyed on workspace_id, not one project
  per workspace; otherwise switching workspaces needs N connections.

## Modules
links · attribution · workspace

## Open questions      ← human only. Do not answer these.
- attribution model: last-touch or multi-touch? Changes the schema; not cheaply reversible.

## Non-goals
- payment providers beyond Stripe
```

- **Quote verbatim, with the date.** Three words or more, in quotation marks. A paraphrase
  is marked `inferred` and has no authority; an `inferred` claim belongs under Open
  questions, not Asked.
- **Add context when the quote cannot stand alone.** A one-liner like "yes, do that" means
  nothing cold: add the question it answered, or the one to three messages around it. Write
  the context as `context:` under the quote, plainly, never as a second quote you invented.
- **A claim with no quote is not a claim.** If you cannot point at the chat line, it is an
  Open question for the human, not a choice you make quietly. Guessing here is the failure
  this layer exists to prevent: the human finds out three modules later.
- **Two defensible readings of an ask** is an Open question too.
- **Scrub quotes** per "Public repo" below before they are written.

### When a later chat changes the ask

Append a dated quote under `## Sources`, mark the superseded line in `## Asked`, and lead
`## Implications` with what is now true. Never delete the older quote: it is why the line
used to say what it said. Only the human saying *drop that spec* retires one: delete the
file and say so in a devlog entry. Log the decision in the devlog as usual.

## Public repo: keep personal data out

This repo may be public. Anything written under `governance/`, in a commit message or in a PR
body is published. So:

- **Never write** an email address, phone number, street address, real full name, API key,
  token, password, private URL or internal hostname. Not in a devlog, a task, a spec, a
  quote, a commit message or a PR.
- **The owner is `Anantiz`**, their GitHub handle. Never their real name or email.
- **Refer to every other person by their GitHub handle**, wherever you name them in a devlog,
  doc, task or spec. Write it bare, without `@` (an `@` in a commit, PR or issue notifies
  them). No known handle: use the role ("a reviewer", "the client"), never a name.
- **Quotes stay verbatim but get scrubbed.** If a chat quote contains personal data, replace
  just that span with `[redacted]` and keep the rest of the words. Never drop the quote to
  avoid scrubbing it.
- **Do not name third parties' private conversations**: say "a chat", with the date.
- Unsure whether something is personal? Leave it out and add an Open question.

## The devlog

`gov log <slug>` → `devlog/YYYY-MM-DD-HHMM-<slug>.md`. Five sections: **Context ·
Options considered · Decision · Accountable · Consequences.**

`## Options considered` is the section that pays. It is the only record of what was
rejected and why, and nobody reconstructs it later — a devlog entry with one option is a
status update wearing a decision's clothes. Write what got worse under Consequences too;
an entry with no downside listed reads as marketing.

`## Accountable` is two lines, not a debate: **Trigger** — who/what starts this; **Failure**
— who/what, if it breaks, this breaks with it. They can name the same thing or different
things. Name actor ids from `governance/actors.md` where one fits. Name people by GitHub handle. Skipping it is how
"we decided to gate the deploy" quietly has no one behind the gate.

Entries are immutable. Changed your mind? New entry, referencing the old one.

The Stop hook blocks the session if a file was **added, deleted, or renamed** and no devlog
entry was touched. Line edits never trigger it — refactoring three files is not a decision,
adding one is.

## Evidence

A number a decision rests on goes in `evidence/`, not only in the devlog prose, so that a
year from now "why X and not Y" has the measurement next to the choice.

1. `gov run <slug> -- <command>` runs a measuring tool with `GOV_RUN` set. The tool writes
   `{inputs: {path: sha256}, caches: [path], values: {...}}` there (a few lines of
   JSON from any language); gov adds the command, commit and time, and stores
   `evidence/runs/<date>-<slug>.json`. Pin the tool to its inputs (e.g. `--as-of`) so a
   rerun after new captures still reproduces.
2. `gov evidence <slug> --run <run>` scaffolds a record: Claim, Supports, Numbers,
   Method, Reverse if. Each number is a line `` - `key.in.run` = value  - meaning ``;
   `gov check` fails when it drifts from the run.
3. The devlog's Decision cites the record `[[<date>-<slug>]]`. From 2026-10-22 on,
   `check` warns on a Decision quoting figures with no evidence citation.
4. `gov rerun <run>` re-measures and diffs inputs and values. Use it before trusting an
   old number.

Records and runs never change after commit (`check` fails on it). A new measurement is a
new run and a new record with `supersedes: <old record>`. Raw data stays in project files;
only manifests and records go in git.

Be brief.

## Retrieval

- `gov brief <module>` — that module's contract, its `## Impacts` from [[actors]], and the
  devlog entries mentioning it. Run it **before** touching a module you have not touched
  this session. It does **not** reprint Philosophy + Conventions — the SessionStart spine
  and these skills already carry them, and a third copy per module cost 9.5KB a call.
  `--full` prepends both for a cold read; `--json` and `--sections what,provides,invariants,impacts,devlog,evidence`
  narrow it further.
- `gov next` — what is open. INTENT and NEEDS are clipped; `--json` has the full text.
- `gov check` — before you call anything done.

Cite by name in double brackets: `[[003-tracking]]`, `[[auth]]`,
`[[2026-08-27-1726-auth-uses-supabase-rls]]`. `gov check` fails on a citation that does
not resolve, so "as we decided earlier" is not an appeal — the name is.
