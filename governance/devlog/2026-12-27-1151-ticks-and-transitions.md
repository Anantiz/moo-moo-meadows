---
title: ticks and transitions
date: 2026-12-27T11:51
scope: [world, services, map]
kind: decision
git: 5edbcbe
---

## Context
[[2026-12-27-1141-set-up-in-the-cloud]] planned one tick per block, services that return a new state,
and one recorded frame per phase. Anantiz, 2026-12-27: "every stateful services I want them to work as a Stack of transitions rather than Imperative storage. So it's easy to go back and forth."

## Options considered
- **One frame per phase, each a full picture** - rejected: it can be replayed, but it does not say what
  changed, and a phase can hold several events.
- **Undo code written in each service** - rejected: every service would need its own, and each could be wrong.
- **Rebuild the state from tick zero on every step back** - rejected as the only way: it works, but gets
  slower as the history grows.
- **Each tick stores its changes with the value before and after** - chosen: one apply and one undo serve
  every service.

## Decision
A tick is one thing that happened. The history of ticks is the only record of state. The world contract
now has `Tick` and `Change` in place of `Frame`. Going back undoes ticks on the recording and leaves the
chain alone.

Claude builds and tests in the cloud, so the laptop task is dropped: [[0009-laptop-checks]].

## Accountable
- **Trigger** - [[world]], which hands out every message
- **Failure** - [[world]]: a wrong undo shows a wrong past in every building

## Consequences
- One type to learn, and the map can say in one sentence what each step did.
- Services are a little harder to write: they describe a change instead of making it.
- There are more steps to click through for one trade, so jumping by block matters.
- Continuing differently from a past tick is still not planned in detail, but the stack makes it simpler.
