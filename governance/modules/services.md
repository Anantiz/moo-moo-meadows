---
module: services
path: <src/services/>
status: planned
depends: [world, checker]
owns: [order_book, auctions, bids, mock_dune, payouts]
accountable: CoW's API files for the shapes, Anantiz for what is simplified
---
WHAT: small TypeScript versions of the order book, autopilot, driver, solvers, circuit breaker, Dune and payouts

## Provides
- one Service per building: handle(state, message, now) -> { what, changes, sent }, a plain function with no network
- serve(Service, port) -> Server  · thin HTTP layer on 127.0.0.1, with CoW's real paths and message shapes
- describe(Service) -> { job, repo, real: boolean }  · what the map shows in the building's panel

## Invariants
- none yet: nothing is built. To meet:
  a service never overwrites its state: it returns changes, and the world applies or undoes them;
  a service gets the time only from the clock's `now()`, passed in as `now` or asked for over HTTP;
  no `Date.now()`, `setTimeout`, `setInterval` or unseeded `Math.random()`, enforced by lint;
  when the clock is frozen, a service does nothing.
  Mock Dune's SQLite file is only a copy built from the ticks. It can be deleted and rebuilt at any tick.
