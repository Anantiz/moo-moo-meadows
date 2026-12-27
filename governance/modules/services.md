---
module: services
path: src/services/
status: mvp
depends: [kernel, chain, validator]
owns: [service_states, sql_tables]
accountable: services
---
WHAT: every party on the map as a function from its state and one message to what it does next (put together in src/world.ts)

## Provides
- createSetup() -> { kernel, services, genesis, validator, read, readPools }
- one Service per party: wallet, cowswap, orderbook, postgres, autopilot, the drivers and engines of
  Daisy and Bramble, pool-indexer, chain, breaker, validator, dune, scheduler, analytics-db, payouts, safe
- BEHAVIOURS · what Bramble can be told to do

## Invariants
- a service sees its own state and the message, plus read-only calls to the chain. Nothing else
- only `breaker` holds a promise next to its on-chain delivery before the weekly load
- messages with a public schema match CoW's openapi.yml (test/shapes.test.ts)
