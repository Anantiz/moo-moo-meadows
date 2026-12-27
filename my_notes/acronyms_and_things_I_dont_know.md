## Acronyms

CoW: Coincidence of Wants
DAO: Decentralized Autonomous Organization
MEV: Maximal Extractable Value (a bot strategy to benefit from arbitrage/baits)
EOA: externally owned account
UTXO: unspent transaction output (BTC specific)
IOU: I owe you (legal claim)
AMM: Automated market maker (the thing that makes Liquidity-pool instead of Order books)
LVR: Loss vs Rebalancing (It's taking advantage of a liquidity-pool through arbitrage)
PGA: Priority Gas Auction
TVL: Total value locked
ECDSA: Elliptic Curve Digital Signature Algorithm
RWA: Real World Asset
TWAP: Time Weighted Average Price
EBBO: Ethereum's Best Bid and Offer

(Guys wtf with this shit tones of acronyms btw, feels like I'm doing government forms)

multisig:multi-signature

## That's a thing ?! (but won't dive in a whole rabit-hole cuz time isn't infinite)

cross-chain swaps

"when should you be a stall (provide liquidity), a broker (use an aggregator), or a smart broker (use an intent-based system)?"

Auction MEV, arbitrage on marketplaces (real issue) vs Base MEV, validators ask too much of a fee (already solved)

Lending Market Liquidation arbitrage

Beaver Build & Titan Builder control over 80% of blocks creation

Impermanent loss, liquidity provider might lose from arbitrage when keeping ratios of tokens, their goal is to collect more from liquidity gained fees than from the arbitrage loss


## Understanding

### mempool & co:

In my words:
On-chain & off-chain exchange are a thing.

Off-chain: people exchange tokens by "courtesy" like fine gentlemans (on exchanges with KYC -> Legal protection), the token never moved within the block-chain, but the person owning the reference/pointer of that token changes.

On-chain: An actual on-chain operation, the token gets a new 'pointer' -> Decentralized, no real-world-identity -> No legal protection, so need cryptographic protection. This goes to the 'mempool' of nodes, and then gets written permanently on the block-chain history in the next "mined-block".


### CoW:

*ultra simplified*

CoWSwap is an interface for *CoW protocol*

Cow Dao built a network of Nodes & Solvers that people using the protocol can use to build their own Decentralized-Exchanges

MetaDEX: Dex vs Dex Aggregator vs Meta Dex Aggregator

DEX: Gives best trade within it's own liquidity pool

Order book: Match buyers-sellers, classic.
"... a liquidity pool lets traders swap against a smart-contract reserve priced by a formula for continuous, permissionless liquidity"  🫪
So Centralized Crypto exchanges (off-chain I guess) have Order-Books like classical finance. and Decentralized-exchanges (on-chain) have liquidity-pools

Intent based trading: "I want X for Min/Max this price" -> to a pool of *solvers* who then will find the deal for you (what Cow Protocol does I presume)
Well, sounds fancy but it's standard conditional orders thingy. But it's done "privately" so you don't get gamed by market-manipulators.
The best Solver gets a reward Fee

Batched trades

## Gnosis

- **Relationship to CoW:** Origin and parent; Gnosis Chain is a supported chain; Gnosis App swaps are powered by CoW
- **What the Solver team needs from it:** Coverage of Gnosis Chain settlements; understanding that CoW is live infrastructure for a parent ecosystem
- **The job-role angle:** Your pipelines span multiple chains, not just Ethereum

## Uniswap

- **Relationship to CoW:** Liquidity venue solvers route through; data source for cross-checking execution
- **What the Solver team needs from it:** Reconciliation against venue-level swap data; handling v4's hook-complicated events
- **The job-role angle:** "Why do two data sources disagree?" is literally a v4 data problem

## 1inch

- **Relationship to CoW:** Largest aggregator; architectural competitor with its own intent layer (Fusion) and resolver network
- **What the Solver team needs from it:** Benchmark for competition quality; comparison of settlement models (batch uniform price vs. per-order resolver competition)
- **The job-role angle:** "Is our competition fair?" requires knowing what the closest competitor's model looks like


## MEV-boost & Flashbot

mev-geth, mev-relay; "transaction bundles" (Flashbots specific ; != batch). But that was the old Proof-of-work thingy with miners
mev-boost is the proof-of-stake version

mev-share; SUAVE (to protect from major token-holder that risk centralizing the system)


## Ethereum model

No separate "contracts table" — every address is an entry in the global state trie with the same 4 fields. "User" vs "contract" = is `codeHash` the empty-string hash?

| Field | EOA | Contract Account |
|---|---|---|
| **nonce** | tx count | contract-creation count |
| **balance** | ETH in Wei (1 ETH = 10^18) | same |
| **codeHash** | hash of empty string (no code) | hash of deployed bytecode |
| **storageRoot** | empty trie | its own storage trie |

*A trie (prefix tree) is a tree where each node's position is determined by the path to it, not by insertion order, Ethereum uses a Merkle Patricia Trie (MPT)*

Global state = `address → {nonce, balance, codeHash, storageRoot}`, committed via one Merkle Patricia Trie; root (`stateRoot`) in block header.

**EOA** (Externally Owned Account): private-key-controlled wallet. No code/storage. Only EOAs originate txs & pay gas. Addr = pubkey → Keccak-256 → last 20 bytes.

**CA** (Contract Account): account with populated `code`. Can't originate txs — only reacts to calls. Own storage trie; `SLOAD`/`SSTORE` scoped to `address(this)` (can't read another contract's storage directly — only via `CALL`). Addr can exist/funded pre-deployment (CREATE2/counterfactual). Code inspectable at runtime (`EXTCODESIZE`/`EXTCODECOPY`) — it's just a field.

**Why no separate code table?** `codeHash` lives *in* the account, committed by `stateRoot` — nodes verify "addr's code is X" from the state trie alone; a side table needs a 2nd commitment + cross-refs. Storage is per-account by necessity (separate trie per account).

**TL;DR:** contract = account whose `code` field is populated.


## Understanding the Repos

cowprotocol/cow-amm: Claims it's depreacted, redirects to: wonderland-archive/balancer-v1-amm, who is also an archived repo (so it's deprecated too I guess)
