---
module: kernel
path: browser_visualizer/src/kernel/
status: mvp
depends: []
owns: [world, timeline, simulated_time]
accountable: kernel
---
WHAT: delivers one message per tick and keeps every past world

## Provides
- Kernel.step(World) -> Frame · idempotent by world: the same world always gives the same frame
- Kernel.act(World, service, name, body) -> Frame · a player's action, as a tick
- Timeline.forward() / back() / act() · the present, and the past it can return to
- fingerprint(World) -> 16 hex digits · diff(before, after) -> changes
- the vocabulary of services: Message, Context, Service, Face
- Context.milestone(title) · the service says that this tick is a major step

## Invariants
- a world is plain JSON and is never modified once it exists
- messages arrive ordered by simulated time, then by the order they were sent
- nothing here reads a clock or a random number
- acting in the past discards the future that followed
