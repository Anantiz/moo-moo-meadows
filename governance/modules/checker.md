---
module: checker
path: <checker/>
status: planned
depends: []
owns: []
accountable: CoW's validator, pinned and unmodified
---
WHAT: turns a settlement and the winning bid into the validator's input, and returns its verdict (Python)

## Provides
- verdict(onchain, offchain) -> { ok, reason }  · idempotent by input. Calls the validator's own `inspect`; `reason` holds both numbers when amounts differ (promised, delivered)
- settlecheck <file>  · the same check as a command. Anantiz writes this one, see [[0003-settlecheck-on-a-mainnet-settlement]]

## Invariants
- none yet as a module. `spike/check.py` already does this for the golden test, without hooks.
