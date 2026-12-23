---
name: modules-and-tasks
description: >
  Module contracts (what a module provides, needs, and owns — so one can be replaced
  without the rest breaking) and the task queue (three-line work items whose folder is
  their status). USE THIS SKILL when creating or changing a module contract, when picking
  up work, when a change crosses a module boundary, or when retiring a module. Covers the
  contract shape, the task shape, and the loop from spec to shipped.
---

# Modules and tasks

## The module contract

One file per module, `governance/modules/<name>.md`:

```markdown
---
module: auth
path: src/auth/
status: planned | poc | mvp | alpha | release | deprecated
depends: [db, config]
owns: [users_table, sessions_table]
accountable: <an actor id from actors.md, or prose - see below>
---
WHAT: session issuance and token verification

## Provides
- authenticate(Credentials) -> Result[Session, AuthError]
- verify(Token) -> Result[Claims, AuthError]  · idempotent by token

## Invariants
- tokens are stateless; revocation goes through sessions_table only
```

Four rules. They are what make a module replaceable:

1. **Reach another module only through its `## Provides`.** Need something not listed? The
   contract is wrong — change the contract. Reaching around it is how a module stops being
   replaceable, silently.
2. **A module owns its state exclusively.** Anything in `owns:` is nobody else's to touch.
3. **`depends:` is acyclic.** `gov check` fails on a cycle and prints the path.
4. **Idempotence is declared inline or not claimed.** `· idempotent by <key>` on the
   `## Provides` line. Unmarked means unknown, not safe.

**`## Invariants` holds what is true now, not what you intend.** An aspirational invariant
is a lie with a long fuse — put the intent in a devlog entry and add the line here once it
actually holds.

**`status:` is the maturity rung, and the body behind it is disposable.** `planned` → `poc`
(works once, may be deleted) → `mvp` (wired in, main path, known gaps) → `alpha` (edges and
errors handled) → `release` (hardened) → `deprecated`. Most modules stop at `mvp` and that is
a success. Spend your care on the `## Provides` signature — changing it moves every call
site — and almost none on the implementation beyond making it work. Core (`identity`,
`attribution`, `edge`, the reconciliation identity) is the exception: it may sit low while
being explored, but never reaches a customer below `release`. See CONVENTIONS.md.

**Nothing verifies these against the code.** No import parsing, deliberately — the checker
that would catch a boundary violation costs more to maintain than the violations cost to
fix by hand. That is a live tenet ([[PHILOSOPHY]] P1), not an oversight. The contract binds
because you keep it, so keep it.

`accountable:` names who answers for the invariant, not what state it writes. A human
role, a module name, or an external service — whichever is actually the single point you'd
point to if `## Invariants` stops holding. Not `owns:` — that's state a module writes;
this is who's on the hook.

Write a bare actor id from `governance/actors.md` and `gov check` resolves it, failing
on a dangle. Write prose (anything with a space) and it is accepted untouched. Both are
legal; the id is worth more, because it puts the module on the accountability graph.

Retiring one: `gov deprecate <module>`. It names every module that declared a dependency
and refuses; `--force` moves the contract to `modules/_deprecated/`. Contracts are never
deleted — "this existed and was retired" is the fact a future session needs.

## Tasks

```markdown
---
task: 0003-wire-supabase-auth
status: open
---
INTENT: wire Supabase auth into the session layer
NEEDS:  server-side session store has to exist first — don't start client-side before it
REFS:   [[003-tracking]] · [[auth]]
```

Three lines. If it needs more, it is a spec, not a task.

`gov task <name>` numbers it for you — `0003-wire-supabase-auth`, zero-padded to 4
digits, counted up across every task ever written (open, done, or discarded) so the number
is chronology that survives the file moving folders and is never reused. When
`governance/allocator.json` names a URL, the number comes from that shared server
(`governance/allocator/`) so parallel branches never collide; it needs
`GOV_ALLOCATOR_TOKEN` in the environment. If the server is unreachable or refuses, `gov
task` warns and falls back to local highest + 1 plus a UTC stamp,
`0018-20261025T153727Z-wire-supabase-auth`, which cannot collide with another branch's
fallback; keep that name, it is the task's permanent id.

**Always create a task with `gov task`. Never write, copy or rename a file into `tasks/`
by hand**, not even to "fix" a number: the number is only safe because one place hands it
out. `gov check` fails on two tasks sharing a number (`TASKNUM`).
`--needs` and `--refs` fill the other two lines in the same call. `--done`/`--drop`
accept the bare name (`wire-supabase-auth`) and resolve it, but cite the numbered slug in
new `[[refs]]` since that's what's actually on disk.

`NEEDS:` is **prose that nothing parses.** Write the constraint the way you would say it.
Do not invent structured wake conditions — a previous version of this kit had them, and
they were machinery that answered a question nobody was asking.

**The folder is the status.** `gov task --done <slug>` and `gov task --drop <slug> --why
"..."` move the file into `tasks/_done/` or `tasks/_discarded/`. There is no index to
desync and no state to forget to update, because moving the file *is* the update. The
`status:` line in the frontmatter is for a human skimming the file — it is not the truth.

Dropping a task is a **success outcome** when the reason is real. Always pass `--why`;
"considered and dropped" is retrievable knowledge, and it stops the same idea coming back
next month.

## The loop

1. A chat settles an ask. The human's words are the source.
2. You write `specs/<slug>.md`: the reconciliation, every claim under a quoted `## Sources`.
   Unresolvable forks go under `## Open questions`, unanswered.
3. You create `modules/<name>.md` at `status: planned` for each module the spec names.
4. `gov task <slug> --intent "..."` for the work.
5. `gov next` → pick one, read its `NEEDS`.
6. `gov brief <module>` before touching that module.
7. Implement to the lowest rung that meets the requirement. Move `status:` to `poc` or `mvp`
   and stop there unless something demands more.
8. `gov log <slug>` — Context, Options considered, Decision, Accountable, Consequences.
9. `gov task --done <slug>`, then `gov check`.
