---
module: world
path: <src/world/>
status: planned
depends: []
owns: [clock, chain, history]
accountable: the golden test, then whoever changed the clock last
---
WHAT: the tick counter, the Anvil chain and the history of ticks; the only code that mines a block or decides the time

## Provides
- now() -> Now  · the clock every service asks
- freeze(boolean) -> Now  · idempotent by value
- next() -> Tick  · handles one message, or mines a block when none is left
- run(Scenario, Service[]) -> Tick[]  · idempotent by scenario and seed
- apply(State, Tick) -> State and undo(State, Tick) -> State  · pure; undo(apply(s, t), t) equals s
- send(Tx) -> TxResult  · explicit gas, maxFeePerGas and maxPriorityFeePerGas
- the types below; [[map]] and [[services]] import them from here

```ts
type Now = { tick: number; block: number; time: number; frozen: boolean }
type Change = { path: string[]; before: unknown; after: unknown }   // path[0] is a building id
type State = Record<string, { status: 'idle'|'working'|'blocked'|'alarm'; detail: string; [key: string]: unknown }>
type Message = { step: string; from: string; to: string; kind: 'order'|'bid'|'tx'|'data'|'coin'|'rule'; body: unknown }
type Verdict = { by: 'contract'|'validator'; ok: boolean; reason: string; tx: string }
type Tick = {
  tick: number; block: number; time: number
  by: string            // the building that acted
  what: string          // one plain sentence: what happened
  handled: Message | null
  sent: Message[]
  changes: Change[]
  verdicts: Verdict[]
}
type Scenario = { name: string; seed: number; blocks: number; setup: unknown }
type Service = { id: string; handle(state: unknown, message: Message, now: Now): { what: string; changes: Change[]; sent: Message[]; verdicts?: Verdict[] } }
```

- The history is the stack: a JSON array of ticks. The state at tick N is the first N ticks applied in order.
- `before` and `after` are missing from the JSON when the value did not exist on that side.
- Messages wait in one queue, first in, first out. That fixes the order.
- `by`, `from` and `to` are building ids from `design/map.json`. `step` is a step id from there
  ("1a" to "10"), or "" for a move with no numbered arrow.
- Token amounts are decimal strings, never JS numbers.

## Invariants
- none yet: nothing is built. The rules to meet are in [[playable-cow]]. Move each one here once it holds.
