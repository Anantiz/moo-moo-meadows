---
module: chain
path: src/chain/
status: mvp
depends: []
owns: [contract_state, addresses]
accountable: chain
---
WHAT: CoW's contracts and two toy pools in an EVM that can run from any past state

## Provides
- Evm.create() -> { evm, genesisRoot } · every account funded, both solvers approved
- Evm.transact(root, rawTransaction, block) -> Receipt with the new root · idempotent by its arguments
- Evm.call(root, block, call) -> result · read-only
- decodeLog, decodeSettle · events and calldata in words
- addresses, labels and toy keys · `node src/build.ts` compiles the toy contracts first

## Invariants
- CoW's contracts are the published creation bytecode, unmodified, at their mainnet addresses
- toy keys come from public labels and guard nothing outside this world
