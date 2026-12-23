# Commitments

What Anantiz said they will do, in their own words. Anantiz does not get to back down from it quietly.
Everything else in this repo can be given up. These cannot, unless Anantiz gives them up out loud.

The rules, all of them:

1. **Only Anantiz's word goes in.** Each line quotes them, with the date. An agent may write the
   section down; it never invents a commitment, rewords the promise, or softens it.
2. **It stays until Anantiz drops it, out loud.** "Drop C2" in a message, logged in a devlog
   entry. A missed date does not drop it: it stays, marked `broken`, until kept or dropped.
3. **Each one says when it is due and what kept looks like**, so nobody argues later.
4. **Kept or dropped → delete the section**; the devlog entry is the record. Numbers are
   never reused.
5. **The `callout` skill checks every section** against what actually happened when Anantiz comes
   back after time away, says plainly where their word slipped and what it cost, and logs it
   with `gov log callout`.

Status is one of `open` · `broken <date>`. The SessionStart hook prints each section's title,
due date and status, and says OVERDUE when an `open` one is past due.

---

<!-- Sections look like:

## C1 - <what was promised>

> since: YYYY-MM-DD · due: YYYY-MM-DD · status: open

Anantiz, 4 Nov: "<their words, verbatim, scrubbed of personal data>"

- **Kept when:** <what done looks like>
- **If broken:** <what it costs>
-->
