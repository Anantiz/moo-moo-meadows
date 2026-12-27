---
module: validator
path: browser_visualizer/src/validator/
status: mvp
depends: []
owns: []
accountable: validator
---
WHAT: hands a settlement to CoW's circuit-breaker-validator and returns its verdict

## Provides
- Validator.inspect({ onchain, offchain }) -> { valid, error, checks, log } · idempotent by request
- Validator.stop()

## Invariants
- vendor/circuit-breaker-validator is a pinned submodule, never edited
- the adapter translates JSON and decides nothing
