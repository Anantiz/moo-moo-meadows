---
title: console-and-calm-camera
date: 2026-12-27T14:19
scope: [kernel, server, map]
kind: decision
git: c9f8962
---

## Context
Anantiz played the first version ([[001-playable-world]]): the moving camera caused motion sickness,
the boxes were gone before they could be read, "1955" steps were too many to mean anything, and the
box with the changes said too little about what the real system does.

## Options considered
**Steps**
- **A** - work out from outside which ticks matter (rejected: a list of rules to keep in step with
  the services)
- **B** - the service that does something important says so, with a title (chosen)

**Camera**
- **A** - glide more slowly (rejected: it is still the gliding that makes people dizzy)
- **B** - never move by itself (kept as a choice: "camera follows" off, with a pointer to the action)
- **C** - stay put while the action is in view, otherwise dissolve into one of a few fixed views at
  the same zoom (chosen)

**Links to real code**
- **A** - link to the main branch (rejected: lines move)
- **B** - pin each repository to a commit and test the lines (chosen)

**Explanations**
- **A** - next to the code that makes each field (rejected: most fields appear in many messages)
- **B** - one dictionary, looked up by field and by what is above it, with a test that fails when a
  field has none (chosen)

## Decision
B, C, B, B. The console writes each message as a request in the real system's form, although nothing
goes over a network here. Where our version takes a short cut, the entry says so. The two private
services have no code to link to, and say that too.

At the pace of steps, the messages in between are not played as boxes. Their roads light up, and the
console lists them.

## Accountable
- **Trigger** - `player`
- **Failure** - `server` for a wrong link or explanation, `map` for the camera

## Consequences
A new field, message or solver needs a sentence or a link, or the tests fail. Only the places in
`services` and the validator are tested, because only those are in `vendor/`; the others were
checked once, by hand, at the pinned commits. Links to the documentation can break when CoW moves a
page. The console takes some height from the map.
