---
title: published-results
date: 2026-12-28T21:45
scope: [scripts_hunt]
kind: decision
git: 14665ef
---

## Context
Follows [[2026-12-28-2114-outlier-scan]]. The results were only on one machine. Anantiz, 2026-12-28, chat: "I would
keep in git the scatter plots, a list of all the transaction ids we used" and "an other script that would be
able to read the "only IDs" file, and reproduce our end-results".

## Options considered
**What to list**
- **A** - transaction IDs alone (rejected: the CoW API is asked by auction and by order, and an extra buy is
  one order out of a transaction that can hold several)
- **B** - transaction, auction and order ID of each fill, and whether it was an extra buy (chosen)

**How to reproduce**
- **A** - a second, independent script (rejected: two copies of the same formulas would drift apart)
- **B** - a short script that reads the list, then calls the same code as `analytics.py` (chosen)

## Decision
`results/` holds the charts, the scan and `ids.csv`. `reproduce.py` rebuilds them in `out/`.

## Accountable
- **Trigger** - `player`
- **Failure** - `cowprotocol`

## Consequences
`results/` is copied from `out/` by hand, so it can fall behind the code. Reproducing needs the CoW API to keep
these old auctions.
