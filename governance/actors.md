---
title: actors
---
Hand-authored accountability graph: who and what exists, and what flows between them.
Line shape: `id | type | Label | k=v...`; flows: `a -> b | freq | action`.
People are named by GitHub handle.

## Actors
- player | human | Whoever sits at the browser
- kernel | module | Delivers messages, keeps the past (src/kernel)
- chain | module | CoW's contracts in a local EVM (src/chain)
- validator | module | CoW's circuit-breaker-validator behind an adapter (src/validator)
- services | module | Every party on the map (src/services)
- solver | module | What the house solver can think of (src/solver)
- server | module | Holds the running game (src/server.ts)
- map | module | The game screen (src/ui)
- cowprotocol | party | The CoW repos pinned here: contracts, validator, services

## Flows
- player -> map | often | steps, levers, clicks
- map -> server | often | moves, and questions about a building
- server -> kernel | often | one tick, or one player action
- kernel -> services | often | one message
- services -> solver | often | one auction, answered with ideas
- server -> solver | often | a preview for the intent board
- services -> chain | often | transactions and reads
- services -> validator | sometimes | promise and delivery
- cowprotocol -> chain | rare | contract bytecode, bumped by hand
- cowprotocol -> validator | rare | the library, bumped by hand
