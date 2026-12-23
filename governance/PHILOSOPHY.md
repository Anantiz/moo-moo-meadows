# Philosophy

Tenets that carry a real design tradeoff. Small on purpose: this is the file that binds
everything else. **Human-only** - the agent may propose in a devlog entry, never edit here.

Test before adding one: would violating this require a real design tradeoff, or just a
different formatter setting? Only the former belongs here. The rest goes in CONVENTIONS.md.

---

## P1 - Prefer an hour of manual fixing over machinery built to prevent manual fixing

> since: bootstrap-2026-10-18 · guards: tooling that costs more to maintain than the problem
> costs to suffer

A checker, a generator, or an index earns its place only if the work it saves exceeds the
work of keeping it honest. When in doubt, do it by hand and see whether the pain recurs.
Recurrence is evidence; anticipation is not.

## P2 - A mechanism must be easy to explain and pick up for a human in less than 5min, or it does not ship

> since: bootstrap-2026-10-18 · guards: systems that are correct but unusable by their owner

If describing a rule needs a whole documentation, it will be routed around
within a week - and a governance layer that gets routed around is worse than none, because
it still costs. Vocabulary is a cost paid on every future read. Think "ELI5"

## P3 - Reproduce a bug before fixing it

> since: 2026-11-02 · guards: fixes that move a symptom instead of removing it

When the cause of an error is not plain from the code or the stack trace, isolate it in a
repro that fails before the fix and passes after, and say so in the PR. A fix that ships
without one is a guess: the PR says it cannot reproduce, why, and what will show whether the
guess held. We accept slower fixes to get fixes that stay fixed.