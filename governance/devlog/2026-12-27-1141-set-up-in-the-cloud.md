---
title: set up in the cloud
date: 2026-12-27T11:41
scope: [world, services, checker, map, cases]
kind: decision
git: fc5da79
---

## Context
The repo had notes, an empty `flake.nix` and a planning kit in `moo-kit/`. The old
`circuit-breaker-validator` entry had no `.gitmodules`, so a clone gave an empty folder. Anantiz,
2026-12-27: "Ignore a bit the local stuff it was said; just work on the repo and cloud for now".

## Options considered
How to run CoW Protocol:
- **CoW's own playground** - rejected: it needs a mainnet RPC under heavy use, and compiles four
  Rust services in their containers.
- **Patch CoW's Rust services to follow our clock** - rejected: they read the system clock in more
  than a hundred places, so we would maintain a fork.
- **A fake chain in Python or TypeScript** - rejected: it would only prove that our code agrees
  with itself. Anvil is a real EVM, is light, and lets us control time.
- **Real contracts on an empty Anvil chain, small TypeScript services** - chosen. CoW's own
  `local_node` tests also start from an empty chain, with no fork and no RPC.

How the clock works:
- **Services ask whenever they like** - rejected: two runs would differ.
- **The clock only pushes ticks** - rejected: it is not what was asked for.
- **The clock answers `now()` and also calls the services in order** - chosen.

Python in the flake:
- **python312, as in the kit** - rejected: Nix had no pre-built packages for it and was still
  compiling after nine minutes on a 4-core machine, when I stopped it.
- **python3, the version nixpkgs pre-builds** - chosen: the environment starts in seconds, and the
  validator's own tests pass on it.

## Decision
The kit is in place, with one change to it, the Python version above. The seven contract files match
CoW's `services` repo at the pinned commit byte for byte. The validator is a submodule in `vendor/`,
pinned and never edited. `flake.lock` is committed. The golden test passes with npm's Anvil and with
the one from Nix.

The plan is in [[playable-cow]], five module contracts, and one task per PR.

Deleted: `Trash/round1.json` (it held a stranger's email address), the handoff file and
`moo-kit.zip`. Anantiz, 2026-12-27: "U can delete all these yes."

## Accountable
- **Trigger** - Anantiz, by merging
- **Failure** - the golden test: if it goes red, nothing built on it can be trusted

## Consequences
- Cloud agents can start on [[0001-world-clock-and-first-two-levels]] and [[0002-map-plays-frames]].
- The deleted files are still in the git history.
- Transaction hashes depend on the Anvil version until every transaction sets its own fees.
  `spike/` does not do that yet. The PR 1 task asks for it.
- Level 7 changed from the planning notes. They asked what happens to the delisted solver's next win.
  In CoW's code the autopilot drops it before picking a winner, so the question is now about its next bid.
- Nothing has run on the laptop yet: [[0009-laptop-checks]].
