---
title: analytics-fields
date: 2026-12-28T10:26
scope: [analytics_fields]
kind: decision
git: 2aed564
---

## Context
Before writing an analytics query, one has to know which fields exist and where. Anantiz, 2026-12-28,
chat: "Think of it like a Store-Front when I'm shopping for the Fields I want to include in my
analytics query." The page was first made outside the repo; then "make it actual files in the Repo pls".

## Options considered
**How the page gets its data**
- **A** - a JSON file loaded by the page (rejected: browsers block that when the file is opened directly,
  so it would need a local server)
- **B** - the same records in a script file, one per line (chosen)

**Where it lives**
- **A** - inside the game (rejected: the game is its own folder, with a build this page does not need)
- **B** - its own folder, no build and no dependencies (chosen)

## Decision
B for both: `analytics_fields/`, opened by double-clicking `index.html`.

## Accountable
- **Trigger** - `player`
- **Failure** - `cowprotocol`

## Consequences
The data is a snapshot, edited by hand: when CoW or Dune changes a table, or trading volume moves, the
page is wrong until someone updates it. The starter Dune queries were never run.
