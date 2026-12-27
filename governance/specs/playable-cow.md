---
spec: playable-cow
---
A map in the browser that looks like a factory game. Each building is a part of CoW Protocol.
What moves on the belts is real data from programs running on the player's own machine. It
teaches one thing first: how a trade goes from a signature to a settlement, and how a solver
can break its promise without the contract noticing.

This file stands alone: build from it, the module contracts and the tasks.

## Asked
- services isolated behind mock input and output, plus a tool that makes valid and invalid
  mock data with the real shapes
- a dashboard served locally, used in the browser
- a game feel, with real programs behind it
- a world clock that every service asks for the time and whether it is frozen; the dashboard
  can pause it or change the time
- ticks, not real time: a tick means something happened, and the player plays them one by one
- every service that keeps state keeps it as a stack of transitions, so going back and forth is easy
- visual, step by step, with details the player can show or hide
- no realism where it doesn't matter, no deployment

## Sources
- Anantiz, 2026-12-27, chat: "Isolating services with mock I/O (and having a local tool to create mock endpoints with real-shaped valid/invalid data) could be good"
- Anantiz, 2026-12-27, chat: "an overview Dashboard I run on a local-server for browser"
- Anantiz, 2026-12-27, chat: "let's Cut aggresively realism where it doesn't matter"
- Anantiz, 2026-12-27, chat: "Video game environment, that happens to run actual programs and docker"
- Anantiz, 2026-12-27, chat: "We don't want to deploy it on Vercel/Supabse/VPS"
  context: these five came from a planning chat. Shown the list and asked if they were exact, Anantiz replied "Yes, my quote" on 2026-12-27.
- Anantiz, 2026-12-27, chat: "World clock: Just a service that every other one pings that cast the time, and if it's frozen or not. And on the dashboard we can decide to pause it or change the time."
- Anantiz, 2026-12-27, chat: "They are very visual, step by step, and can have varying levels of details that can ve hidden/displayed based on user intent"
  context: the answer to what they like about pythontutor.com and learngitbranching.js.org.
- Anantiz, 2026-12-27, chat: "When go back in time it replays what happened back; As in: every stateful services I want them to work as a Stack of transitions rather than Imperative storage. So it's easy to go back and forth. I don't want the thing to be "real time" I want it to be Ticked, and we can play the ticks one-by-one. ticks being "Something happened""
  context: the answer to whether going back means replaying, or changing something and continuing differently.
- Anantiz, 2026-12-27, chat: "I actually want to work in Project mode and claude working in the cloud for testing and all."

Everything below that is not quoted here is `inferred`: it comes from the planning notes
Anantiz passed on, or from CoW's source. Anantiz can change any of it.

## Implications
- **A tick is one thing that happened**, not a slice of time. One building handles one message; the
  tick records what changed and what was sent. A mined block is a tick like any other.
- **State is a stack of transitions.** A service never overwrites its state. It returns changes, each
  with the value before and after. Forward applies them, back undoes them. See [[world]].
- **The clock is a tick counter.** Services ask it `now()` and learn the tick, block, time and whether
  it is frozen. It hands out messages one at a time, in a fixed order, so two runs never differ.
- **Game time moves only when a block is mined**, by 12 seconds. Playing at 1x or 50x only changes
  how fast ticks are shown.
- **Claude builds and tests in the cloud.** Anantiz's laptop is where the game is played.
- **Same scenario + same seed = same bytes**, down to the transaction hashes. Pause, going back
  and "try again with one change" can't be trusted without it. The method is called deterministic
  simulation testing; [TigerBeetle made a browser game from theirs](https://tigerbeetle.com/blog/2023-07-11-we-put-a-distributed-database-in-the-browser).
- **Every transaction sets its own fees and gas.** When viem asks Anvil for a fee, Anvil 1.7.1
  and 1.8.6 give different answers, so the hashes differ. With fixed fees they matched.
- **Going back undoes ticks on the recording.** The Anvil chain stays where it was, because the player
  is only looking. "Change something here and continue differently" comes later: drop the ticks above
  that point and put the chain back with `evm_revert`.
- **The map plays ticks and decides nothing.** Only CoW's contract and CoW's validator say
  whether a settlement is good.
- **Real contracts on an empty Anvil chain, small TypeScript services around them.** Why:
  [[2026-12-27-1141-set-up-in-the-cloud]].
- **No Docker in version 1.** The quote mentions it, but everything runs as normal processes.

### What is real
| Real | Our small version | Left out |
|---|---|---|
| Settlement, allowlist, relayer, hooks and deadline contracts | Order book, autopilot, driver, solvers | Gas auctions, builders, relays |
| Uniswap V2 pool and its maths | Dune: SQLite filled from chain events | Balancer, other DEXs, other chains |
| Order signatures (EIP-712) | Weekly payouts, simplified formula | Grafana, tracing, Kubernetes |
| CoW's validator | The circuit breaker around it (CoW's is private) | Postgres, Docker |

The interface shows which buildings are ours. Never present an invented rule as CoW's.

### Ticks
A tick is small enough to explain in one sentence, such as "the order book saved Alice's order".
For one trade they come in this order: orders arrive, the auction is cut, solvers bid, the autopilot
picks, the winner is told, the driver signs, the block is mined, its events are indexed, the circuit
breaker checks.

- When no message is left to handle, the clock mines the next block. That is how time passes.
- A settlement is one transaction but several ticks: tokens in, swap, tokens out. The world reads them
  from the transaction's trace. Level 1 needs them, to show which building moves Alice's tokens.
- The player steps by tick, or jumps to the next or previous block. Like "step into" and "step over".

### Levels
Ask for a prediction before the run, then show what happened.

| # | Situation | Question | What is known today |
|---|---|---|---|
| 1 | Honest trade | Which building moves Alice's tokens? | golden test |
| 2 | Broken promise: bids 2985, delivers 2920, Alice's limit is 2900 | Will the contract stop it? | golden test: the contract accepts, the validator fails it |
| 3 | Below the limit: delivers 2800 | What changes? | golden test: reverts, "GPv2: limit price not respected" |
| 4 | Not on the list | Who refuses this caller, and when? | golden test: reverts, "GPv2: not a solver" |
| 5 | Too late | Who notices? | not tried here. The driver adds a `DeadlineCheck` call that reverts with `DeadlineExceeded` after the deadline block. It must not go through the hooks trampoline, which hides reverts. The validator has no deadline rule |
| 6 | Skipped hook | Who notices? | not tried here. The validator's `check_hooks` compares target, calldata and gas limit with the calls in the transaction trace |
| 7 | Caught: after level 2 the solver is taken off the list | What happens to its next bid? | not tried here. CoW's autopilot drops a solver that is off the list before it picks a winner. A win already on its way reverts, "GPv2: not a solver" |

Free play comes after levels 1 to 4 work: the player is the solver and chooses what to promise.

### Where the truth is
When this spec and the source disagree, the source wins. Pin `cowprotocol/services` at
`865b068e14af93e4389e9e65083a8c54ff74e036`.

| Need | Read |
|---|---|
| Contract behaviour | `vendor/artifacts/` |
| Deployment order | services, `crates/e2e/src/setup/deploy.rs` |
| Message shapes | services, `openapi.yml` in `crates/orderbook`, `crates/driver`, `crates/solvers` |
| Deadline call | services, `crates/driver/src/domain/competition/solution/encoding.rs` |
| Solver off the list | services, `try_solve` in `crates/autopilot/src/run_loop.rs` |
| Safety rules | `vendor/circuit-breaker-validator`, code and tests |
| A real case | mainnet tx `0x39fa8bd7f139aa48e73cf034523660f571038c9224eb6776e43c76743d025699`, auction 14547992 |

### Rules for every PR
- `npm run spike` ends with `GOLDEN TEST PASSED`. Don't weaken it to get a PR through.
- The PR body says how to run it, what to look at, and what is still fake.
- In the cloud: `npm ci`, `pip install hexbytes eth-typing pytest`, `git submodule update --init`.
  npm brings an Anvil that runs on ordinary Linux.
- Bind every server to `127.0.0.1`. No deployment, accounts, analytics or tracking.
- No mainnet fork, no RPC key, no real private key. The keys in `spike/` are Anvil's public ones.
- Test in the cloud before asking for a review. For anything visible, put screenshots in the PR.
- Never edit anything in `vendor/`.
- No issue, PR or comment on CoW's repos.
- Text in the interface is short, plain English. Explain a term the first time it appears.
- Anantiz must be able to explain each PR to a CoW engineer. Write PR bodies that help with that.
- No tooling to maintain the tooling: P1 and P2 in PHILOSOPHY.md.

### Who says it is right, other than an agent
1. CoW's contract accepts or reverts the settlement.
2. CoW's validator, unmodified, passes or fails it.
3. CoW's API files accept or reject each message.
4. A real mainnet settlement goes through the same checker as ours.
5. Someone who doesn't know CoW plays level 2 and can say what the solver did wrong.

## Modules
[[world]] · [[services]] · [[checker]] · [[map]] · [[cases]]

## Open questions
- none

## Non-goals
- Real time: nothing in the game waits on the wall clock.
- Running or patching CoW's own Rust services or playground.
- A fake chain.
- Hosting it anywhere.
