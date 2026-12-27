---
module: chain
path: browser_visualizer/src/chain/
status: mvp
depends: []
owns: [contract_state, addresses]
accountable: chain
---
WHAT: CoW's contracts, four tokens and six toy pools in an EVM that can run from any past state

## Provides
- Evm.create() -> { evm, genesisRoot } · every account funded, three solvers approved
- Evm.transact(root, rawTransaction, block) -> Receipt with the new root · idempotent by its arguments
- Evm.call(root, block, call) -> result · read-only
- decodeLog, decodeSettle · events and calldata in words
- POOLS · name, tokens, fee and made-up contents of each pool
- addresses, labels and toy keys · `node src/build.ts` compiles the toy contracts first

## Invariants
- CoW's contracts are the published creation bytecode, unmodified, at their mainnet addresses
- toy keys come from public labels and guard nothing outside this world
