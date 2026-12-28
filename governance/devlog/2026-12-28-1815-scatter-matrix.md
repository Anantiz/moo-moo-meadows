---
title: scatter-matrix
date: 2026-12-28T18:15
scope: [scripts_hunt]
kind: decision
git: 69db850
---

## Context
The script in `scripts_hunt/` knew the two CIP-65 orders by name and checked its results against them.
Anantiz, 2026-12-28, chat: "I want the paradigm to be "just do vanila casual analytics stuff, and magic
magic an anomaly shows up in one of the chart"". Also asked: scatter plots instead of bars, "all charts in
a single large image", and the script split in three steps, "I'd rather one file tbf".

## Options considered
**Which charts**
- **A** - nine hand-picked pairs (rejected: picking them is already a guess about where to look)
- **B** - every pair of the eight measures, 28 charts (chosen)

**Which weeks**
- **A** - only 4 to 10 March 2025 (rejected: "Make it start a week earlier too, and end a week later")
- **B** - three weeks at the same sample size (rejected: "not waste compute and api limit on unremarkable data")
- **C** - three weeks, with a quarter of the draws in the first and last (chosen)

**Outliers (squared deviation, K-means)**
- **A** - keep them, without the CIP-65 check (rejected: "drop both for now")
- **B** - remove them until the chart has been read (chosen)

## Decision
One script, `analytics.py`, with `fetch`, `process` and `chart`. It replaces `cip65.py`, `chart.py` and
`odd_auctions.py`. Prices are per whole token, which needs each token's decimals from a public Base node.

## Accountable
- **Trigger** - `player`
- **Failure** - `cowprotocol`

## Consequences
The weeks are not sampled equally, so the number of dots can't be compared between them. The old
stage tracking is gone: after a change, one has to know which step to run again. The middle week was
still picked because of CIP-65, so the choice of period is not neutral.
