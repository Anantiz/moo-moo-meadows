---
title: first-playable-world
date: 2026-12-27T13:17
scope: [kernel, chain, services, validator, server, map]
kind: decision
git: acd0df8
---

## Context
The repo held notes and governance, no code. [[001-playable-world]] asks for a world that advances
in ticks and undoes exactly, on a weak laptop, with verdicts from CoW's own contract and validator.

## Options considered
**What runs the services**
- **A** - one OS process per service, talking HTTP (rejected: undo would need a snapshot of every
  process, and their order would depend on the scheduler of the machine)
- **B** - CoW's own Rust services with a real Postgres (rejected: too heavy for the laptop, they read
  the system clock, and their state cannot be wound back)
- **C** - each service is a function from (its state, one message) to (its new state, messages to
  send), all in one process; a tick delivers one message (chosen)

**The chain**
- **A** - Anvil (rejected: works, but adds a second process with its own clock and snapshots that
  are consumed when used, so stepping back and forth needs bookkeeping)
- **B** - ethereumjs in-process (chosen: every state has a root hash, and going back is running from
  an older root)

**The contracts**
- **A** - compile CoW's Solidity sources (rejected: a second build to trust)
- **B** - the creation bytecode from the npm package `@cowprotocol/contracts`, deployed the way
  mainnet was (chosen: it lands on the real mainnet addresses, which only happens if the bytecode
  is the same)

**The validator**
- **A** - port it to TypeScript (rejected: the verdict must not come from code written to agree)
- **B** - the pinned library, unmodified, behind a small Python adapter (chosen)

**The map**
- **A** - DOM or SVG (rejected: hundreds of nodes to restyle at every zoom step)
- **B** - a game engine (rejected: a large dependency for boxes and belts)
- **C** - one canvas with a cached floor, HTML for the panels, no framework (chosen)

**API shapes** - CoW's `services` repo is a submodule that only the tests download, so the laptop
does not pay for it.

## Decision
C, B, B, B, C. A tick costs well under a millisecond and undo is a pointer move
([[2026-12-27-tick-cost]]). Every building carries a badge: real, simplified, invented, or not yet.

Smaller choices, cheap to change:
- Two invented solvers. Daisy runs CoW's driver and cannot lie. Bramble runs its own driver, which is
  how a solver can bid one number and deliver another in reality.
- Bramble promises 0.7% more than it pays. Enough to beat Daisy and see the gap, small enough
  to stay above the user's minimum.
- An accounting week lasts three blocks, so the payout is reachable by hand.
- A solver removed by the circuit breaker is not paid until a person decides. Invented.
- The circuit breaker holds the allowlist's manager role directly, in place of CoW's multisig.
- Keys come from public labels, prices are fixed, gas is free.

## Accountable
- **Trigger** - `player`: nothing moves unless somebody presses a button
- **Failure** - `kernel` for order and undo; `validator` for verdicts

## Consequences
- Any state can be compared by one fingerprint. The tests use it for undo and for determinism.
- Mocks for [[0000-isolate-a-service]] are just hand-written messages.
- Worse: the services are rewritten, so they can drift from CoW's. The shape test catches the
  messages, not the behaviour.
- Worse: all past worlds stay in memory. Fine for hundreds of ticks, unmeasured for many thousands.
- Worse: the database keeps JSON tables; the SQL shown is a description and is not executed.
- Worse: Python is needed next to Node for one library.
