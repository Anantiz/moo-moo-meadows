---
module: solver
path: browser_visualizer/src/solver/
status: mvp
depends: [chain]
owns: []
accountable: solver
---
WHAT: the house solver's mind: which strategies exist and what each makes of a set of orders

## Provides
- think({orders, pools, reference, feeBps}, enabled) -> Idea[] · idempotent by its arguments
- STRATEGIES · one pool, split, detour, coincidence of wants, ring, shared middle
- PRESETS, toIntent · ready-made sets of intents, one per strategy and one with all of them

## Invariants
- pure: no clock, no randomness, no state
- integers only for anything that reaches the chain
- an idea that works gives every order at least its minimum, and pays out no more than comes in
- everybody in one idea trades at the same prices
- proposed ideas share no order, and there are three at most
