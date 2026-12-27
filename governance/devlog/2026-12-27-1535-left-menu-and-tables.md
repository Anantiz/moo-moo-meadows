---
title: left-menu-and-tables
date: 2026-12-27T15:35
scope: [server, map]
kind: decision
git: d930981
---

## Context
[[2026-12-27-1500-logs-and-ledger]] dropped the left column to make room for the logs. Anantiz: "I want
them to both exist separately." The state on the map was text on the ground: "have it be rows/cols".

## Options considered
**Room for menu, map and logs**
- **A** - start the logs narrower (rejected: the default width was asked for)
- **B** - a smaller map, whose opening view holds the tables and the zones of every trade; the helpers
  and the house solver stand outside of it to the right (chosen)

**A table that is too wide**
- **A** - cut the cells off (rejected: half a balance is worse than none)
- **B** - smaller letters in that table (chosen)

## Decision
B for both. The left menu is the score, the steps and the colours, as before, now with the steps to
come from the rehearsal. The logs keep the headings of the steps but no longer list those to come.

## Accountable
- **Trigger** - `player`
- **Failure** - `map`

## Consequences
In the open meadow the view changes sides when the house solver acts. With the logs at full width the
letters on the map are small; dragging the logs narrower or zooming in helps.
