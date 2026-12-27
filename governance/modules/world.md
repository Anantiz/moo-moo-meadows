---
module: world
path: <src/world/>
status: planned
depends: []
owns: [clock, chain, frame_file]
accountable: the golden test, then whoever changed the clock last
---
WHAT: the clock, the Anvil chain and the recorder; the only code that mines a block or decides the time

## Provides
- now() -> Now
- freeze(boolean) -> Now  · idempotent by value
- step('phase' | 'block') -> Frame[]
- forwardTo(block) -> Frame[]  · runs every block in between, never skips
- run(Scenario, Service[]) -> Frame[]  · idempotent by scenario and seed
- send(Tx) -> TxResult  · explicit gas, maxFeePerGas and maxPriorityFeePerGas
- the types below; [[map]] and [[services]] import them from here

```ts
type Phase = 'orders'|'auction'|'bid'|'pick'|'tell'|'sign'|'mine'|'index'|'check'
type Now = { block: number; time: number; phase: Phase; frozen: boolean }
type Scenario = { name: string; seed: number; blocks: number; setup: unknown }
type Service = { name: string; step(state: unknown, inbox: Message[], tick: Now): { state: unknown; outbox: Message[] } }
type Message = { step: string; from: string; to: string; kind: MoveKind; body: unknown }
type MoveKind = 'order'|'bid'|'tx'|'data'|'coin'|'rule'
type Frame = {
  block: number; time: number; phase: string
  moves: { step: string; from: string; to: string; kind: MoveKind; payload: string }[]
  buildings: Record<string, { status: 'idle'|'working'|'blocked'|'alarm'; counts: Record<string, number>; detail: string }>
  verdicts: { by: 'contract'|'validator'; ok: boolean; reason: string; tx: string }[]
}
```

- `from`, `to` and the keys of `buildings` are building ids from `design/map.json`.
- `step` is a step id from `design/map.json` ("1a" to "10"), or "" for a move with no numbered arrow.
- `payload` is raw JSON. Token amounts are decimal strings, never JS numbers.
- One frame per phase. A frame file is a JSON array of frames.

## Invariants
- none yet: nothing is built. The rules to meet are in [[playable-cow]]. Move each one here once it holds.
