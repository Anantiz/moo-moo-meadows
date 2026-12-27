---
title: intents-and-house-solver
date: 2026-12-27T14:21
scope: [solver, services, chain, server, map]
kind: decision
git: 4672798
---

## Context
Anantiz, 2026-12-27: "allows me to setup several Intents to and make a Micro-solver on house. And add
mock data to the Exchanges pools." ([[002-intents-and-house-solver]]) Until now one person
could place one order, and two solvers each knew one pool.

## Options considered
**Who the solver is**
- **A** - make Daisy or Bramble smarter (rejected: the broken promise is easy to follow because they
  are simple)
- **B** - a third solver, Buttercup, awake in the open meadow only (chosen)

**How it finds solutions**
- **A** - one general optimiser (rejected: it finds good answers but cannot say which strategy it used)
- **B** - six named strategies, each tried on every group of orders it fits, then the best set
  without overlap (chosen)

**Where the intents come from**
- **A** - neighbours who trade by themselves (rejected: the player could not tell why something matched)
- **B** - the player writes everybody's intents, starting from an example (chosen)

**The minimum**
- **A** - ask for a quote for each intent (rejected: many messages before anything interesting)
- **B** - the owner names a minimum, set as a distance from the market price (chosen)

**Before sending**
- **A** - send and see (rejected: a comparison would take dozens of steps each time)
- **B** - a preview that runs the same code on the same pools and changes nothing (chosen)

## Decision
B everywhere. The autopilot now handles several orders and winners the way CoW's does, including the
fairness rule for batched bids. All of it settles in CoW's own contract, and CoW's validator judges it.
CoW's documentation names the same kinds of match, so the strategies link to it.

## Accountable
- **Trigger** - `player`
- **Failure** - `solver` for a poor idea, `services` for a wrong winner

## Consequences
The preview is a promise about Buttercup, not about the auction: another solver can still win, and two
of its own transactions in one block can disturb each other. The second is then refused and tried
again in the next auction, which is what "Market day" shows. Only sell orders filled whole are
supported. The scripted trades did not change, but every wallet, pool and auction now holds more data.
