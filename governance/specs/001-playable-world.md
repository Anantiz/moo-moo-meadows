---
spec: 001-playable-world
---
## Asked
- one map with the whole ecosystem, readable at any level of detail, that feels like a game world
- one state that advances in small ticks, with exact undo, and no real time
- situations to play: a normal trade, and a solver that misbehaves in several ways
- any service can be opened, and any service can run alone against mocks
- realism only where it helps understanding; always visible what is real, simplified or invented
- runs on a NixOS laptop with Firefox from one command; nothing hosted, no accounts, no keys
- first delivery: the smallest version worth opening

## Sources
- Anantiz, 2026-12-27, chat: "Build a playable simulation of the CoW Protocol ecosystem that runs on
  one computer and is explored in the browser. It looks like a factory or city-builder game."
- Anantiz, 2026-12-27, chat: "Behind it, real programs run and exchange real-shaped data."
- Anantiz, 2026-12-27, chat: "The viewer chooses how much detail to show"
- Anantiz, 2026-12-27, chat: "Undo restores everything together: chain, services, databases and
  messages in transit."
- Anantiz, 2026-12-27, chat: "Same start and same actions always give the same states."
- Anantiz, 2026-12-27, chat: "Nothing in the world moves on real time. If ticks stop, everything stops."
- Anantiz, 2026-12-27, chat: "Cause problems and see who notices, when, and why: a solver delivers less
  than it bid, goes below the user's limit, isn't approved, misses the deadline, or skips a hook the
  user asked for."
- Anantiz, 2026-12-27, chat: "Any service can run alone, with its neighbours replaced by mocks."
- Anantiz, 2026-12-27, chat: "Cut realism hard wherever it doesn't help understanding."
- Anantiz, 2026-12-27, chat: "The viewer can always tell which parts are real CoW code, which are
  simplified, and which are invented."
- Anantiz, 2026-12-27, chat: "Nothing is deployed: no Vercel, Supabase, VPS or other hosting."
- Anantiz, 2026-12-27, chat: "The verdicts come from CoW's own contract and validator, not from code
  written to agree with them."
- Anantiz, 2026-12-27, chat: "The smallest version that is already worth opening: the map, one normal
  trade, one broken promise, stepping forward and back, and at least one service that can be opened."
- Anantiz, 2026-12-27, chat: "Ask Anantiz when a choice changes what the user experiences or would be
  expensive to undo. Decide the rest and record why."

## Implications
- exact undo + same states every time ⇒ one queue of messages with simulated arrival times. No
  service may read a clock, a random number, or another service's state.
- undo of the chain ⇒ the EVM must be able to run from any past state, not only the latest.
- player actions must be undone too ⇒ pulling a lever is a tick like any other.
- acting in the past ⇒ the old future is discarded. Branches side by side were not asked for.
- verdicts not written to agree ⇒ contract bytecode and validator are pinned and unmodified, and the
  services never compute a verdict of their own.
- weak laptop ⇒ no container, no database server, nothing drawn while nothing moves.

## Modules
[[kernel]] · [[chain]] · [[validator]] · [[services]] · [[server]] · [[map]]

## Done when
| Asked | State |
|---|---|
| fresh clone, one command, smooth | `./play`; tried from a fresh clone with Nix in the cloud, not on the laptop |
| normal trade to the end and back, identical start | done, tested by fingerprint |
| contract accepts, circuit breaker objects, both amounts visible | done, tested |
| go back, change behaviour, different outcome | done, tested |
| any service opens to raw state and messages | done for every building that is simulated |
| any service alone against mocks | open: [[0000-isolate-a-service]] |
| a newcomer can explain what the solver did wrong | needs a newcomer |

## Open questions
- "real programs run": the services are small programs written for this world, hosted in one process,
  because CoW's own cannot be wound back. Is that real enough, or should some of CoW's own services
  run here one day? Expensive to change later.

## Non-goals
- real prices, real pools, or a connection to any live network
