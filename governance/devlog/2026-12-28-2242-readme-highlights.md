---
title: readme-highlights
date: 2026-12-28T22:42
scope: [scripts_hunt]
kind: decision
git: 4990b61
---

## Context
Follows [[2026-12-28-2145-published-results]]. The main README showed the full image of buy
orders, 28 charts. Anantiz, 2026-12-28, chat: "the charts are like TOO zoomed out. Maybe we can filter out and pick
just a few ?"

## Options considered
**Which charts**
- **A** - the full image, larger (rejected: 28 charts can't be read at the width of a web page)
- **B** - three pairs where the incident is easiest to see, with links to the full images (chosen)

**Which orders**
- **A** - buy orders only, as before (rejected: it leaves out most normal trades)
- **B** - buy and sell orders together (chosen)

**How to make it**
- **A** - crop the full image by hand (rejected: it would not follow the data)
- **B** - drawn by `analytics.py chart`, from a short list of pairs (chosen)

## Decision
`results/highlights.png`, from `HIGHLIGHTS` in `analytics.py`.

## Accountable
- **Trigger** - `player`
- **Failure** - `cowprotocol`

## Consequences
The three pairs were picked after the incident was known, so this image illustrates the finding. The full
images remain the neutral view. One more file to copy by hand from `out/` to `results/`.
