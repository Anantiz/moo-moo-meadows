---
title: logs-and-ledger
date: 2026-12-27T15:00
scope: [server, map]
kind: decision
git: 80240e6
---

## Context
Anantiz played the second version ([[001-playable-world]]): the counter went from "step 4 of 4" to
"step 5 of 5", the console was worth more room than its corner, a click on a service opened a menu
where its logs were expected, and what the services remember was only to be seen one at a time.

## Options considered
**The total of the counter**
- **A** - the usual steps of a trade as an estimate (rejected: a broken promise has two more, so the
  total would still move)
- **B** - rehearse: run a copy of the world ahead until nothing is left to do, count, throw it away
  (chosen: the same start always gives the same steps, and it takes about a tenth of a second)

**The menu of a building**
- **A** - logs instead of the menu (rejected: any service must open down to its raw state)
- **B** - one window on the right. It opens on the logs; now, raw state and about are tabs (chosen)

**Room for a log of 120 characters**
- **A** - three columns (rejected: on a laptop the map would be a strip)
- **B** - drop the left column. The steps are in the log, the scoreboard moved next to the controls,
  the colours are painted on the map (chosen)

**The state on the map**
- **A** - a panel over the map (rejected: the ask was "on the Map (not an UI item)")
- **B** - painted on a field left of the town, each part next to its zone (chosen)

## Decision
B everywhere. A log line belongs to the service that received the message. A contract is not a
program, so its log is the calls that reached it. The map keeps a minimum width, so on a small
screen the logs start narrower than asked.

## Accountable
- **Trigger** - `player`
- **Failure** - `server` for a wrong line or total, `map` for what cannot be read

## Consequences
The list of steps to come names them, so it gives away how a story ends. When nobody can fill an
order the auctions never stop; the rehearsal then gives up after 300 messages and no total is shown.
