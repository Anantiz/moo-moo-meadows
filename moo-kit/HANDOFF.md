# Handoff: moo-moo-meadows, a playable CoW Protocol

For the coding agents working on `github.com/Anantiz/moo-moo-meadows`, local and cloud.

**Don't commit this file.** Turn it into a spec, module contracts and tasks with the repo's own `governance` skill. The repo is public.

## 1. What we are building

A map in the browser that looks like a factory game. Every building is a part of CoW Protocol, and what moves on the belts is real data from programs running on the laptop. The player can pause, step, change speed, scrub back, and open any building to see what it knows and what it is doing.

It teaches one thing first: **how a trade goes from a signature to a settlement, and how a solver can break its promise without the contract noticing.**

What Anantiz asked for, in his words (27 Dec 2026, chat). Have him confirm these before they go under `## Sources` in a spec:

- "Isolating services with mock I/O (and having a local tool to create mock endpoints with real-shaped valid/invalid data) could be good"
- "an overview Dashboard I run on a local-server for browser"
- "let's Cut aggresively realism where it doesn't matter"
- "Video game environment, that happens to run actual programs and docker"
- "We don't want to deploy it on Vercel/Supabse/VPS"

He also asked for a world clock the services follow, so he can pause, speed up and slow down. References he named: pythontutor.com and learngitbranching.js.org.

## 2. What a professional would add

**What he didn't ask for: make every run repeatable.** Same scenario and same seed must give the same result, down to the transaction hashes. Without that, pause, rewind and "try it again with one change" can't be trusted, and a bug can't be replayed. The method is called deterministic simulation testing. TigerBeetle does it with its database, and turned the simulator into a browser game that runs the real code: read https://tigerbeetle.com/blog/2023-07-11-we-put-a-distributed-database-in-the-browser before designing anything.

**Rawest material.** Use these, not summaries of them (including this one):

| Need | Source |
|---|---|
| Contract behaviour | the compiled contracts in `vendor/artifacts/` |
| Deployment order | `cowprotocol/services`, `crates/e2e/src/setup/deploy.rs` |
| Message shapes | `openapi.yml` in `crates/orderbook`, `crates/driver`, `crates/solvers` of the same repo |
| Safety rules | `cowprotocol/circuit-breaker-validator`, code and tests |
| A real case | mainnet tx `0x39fa8bd7f139aa48e73cf034523660f571038c9224eb6776e43c76743d025699`, auction 14547992 |

Pin `cowprotocol/services` at `865b068e14af93e4389e9e65083a8c54ff74e036`.

**Tools.** Anvil for the chain, viem to talk to it, Prism to serve and check API shapes, Vite and Canvas 2D for the map, SQLite for mock Dune, Nix and direnv for the setup.

**Who says it is right, other than an agent or Anantiz:**

1. CoW's own contract accepts or reverts each settlement.
2. CoW's own validator passes or fails it, unmodified.
3. CoW's own API files accept or reject each message.
4. A real mainnet settlement goes through the same checker as the sandbox ones.
5. Someone who doesn't know CoW plays level 2 and explains, unprompted, what the solver did wrong.

## 3. The main decision: real contracts, everything else rewritten small

| Option | Verdict |
|---|---|
| CoW's own playground | **No.** It needs a mainnet RPC that takes heavy traffic, and compiles four Rust services in their containers. Its health check allows 45 minutes for that. |
| Patch CoW's Rust services to follow our clock | **No.** They read the system clock in many places (I counted 53 in autopilot, 43 in shared, 24 in driver, 19 in orderbook). We would be maintaining a fork. |
| Write a fake chain in Python or TypeScript | **No.** Anvil is a real EVM, already light, and lets us control time. A fake chain would only prove that our fake agrees with us. |
| **Real contracts on an empty Anvil chain, small TypeScript versions of the services** | **Yes.** CoW's own `local_node` tests also start from an empty chain: no fork, no RPC. |

So there is **no patch script**, and **one submodule**: `circuit-breaker-validator`, pinned and never edited. The contracts are seven JSON files copied into `vendor/artifacts/`, with a notice.

### This was tested

`npm run spike` deploys CoW's settlement contract and a Uniswap V2 pool on an empty chain, then settles two signed orders in four ways:

| Case | Contract | CoW's validator |
|---|---|---|
| Honest: Alice gets the 2985 USD that was bid | accepts | passes |
| **Broken promise: bid 2985, delivers 2920, Alice's limit is 2900** | **accepts** | **fails** |
| Below her limit: 2800 | reverts, "limit price not respected" | not reached |
| Caller isn't on the solver list | reverts, "not a solver" | not reached |

Row 2 is the point of the whole game.

Also checked: the chain stays still when nobody mines, a snapshot restores balances, and two runs give identical transaction hashes. Measured on a 2-core cloud machine: about 2 ms per block, 1.1 s to set up, 37 MB of RAM for Anvil and 141 MB for the Node script.

**Not tested:** NixOS itself. The flake evaluates and all its packages exist, but I couldn't build it. It ships Foundry 1.8.6, and the proof ran on Anvil 1.7.1. Levels 5 and 6 below are untested too.

## 4. How it fits together

```
world clock ──tick──> small services ──transactions──> Anvil (real contracts)
     │                     │                                │
     │                     └────────── events <─────────────┘
     └──> recorder ──frames──> local web server ──> map in the browser
                                      validator (Python) ──verdict──┘
```

**World clock.** The only code allowed to mine a block or decide what time it is. One tick is one block, 12 seconds of game time. No service may call `Date.now()`, `setTimeout`, `setInterval` or unseeded `Math.random()`. Enforce it with a lint rule. Pausing means not ticking.

**One tick has phases, always in this order:** orders arrive → auction is cut → solvers bid → autopilot picks → winner is told → driver signs → block is mined → events are indexed → circuit breaker checks. The player can step by phase or by block, like "step into" and "step over" in a debugger.

**Services are plain functions first:** `(state, inbox, tick) → (state, outbox)`. That makes each one testable alone from a JSON file, with no network. A thin HTTP wrapper then exposes it with CoW's real paths and message shapes.

**The recorder writes one frame per phase.** The map only plays frames and never computes anything about CoW:

```ts
type Frame = {
  block: number; time: number; phase: string
  moves: { step: string; from: string; to: string; kind: 'order'|'bid'|'tx'|'data'|'coin'|'rule'; payload: string }[]
  buildings: Record<string, { status: 'idle'|'working'|'blocked'|'alarm'; counts: Record<string, number>; detail: string }>
  verdicts: { by: 'contract'|'validator'; ok: boolean; reason: string; tx: string }[]
}
```

**Going back means replaying recorded frames.** It needs no chain rewind. "Change something here and continue" is a later feature: it needs `evm_revert` plus the services' state from the same moment.

**Language:** TypeScript everywhere, except the checker, which is Python because CoW's validator is.

### What is real and what isn't

| Real | Small version of ours | Left out |
|---|---|---|
| Settlement, allowlist, relayer and hooks contracts | Order book, autopilot, driver, solvers | Gas auctions, builders, relays |
| Uniswap V2 pool and its maths | Dune: SQLite filled from chain events | Balancer, other DEXs, other chains |
| Order signatures (EIP-712) | Weekly payouts, with a simplified formula | Grafana, tracing, Kubernetes |
| CoW's validator | Circuit breaker service around it (CoW's is private) | Postgres, Docker |

Anantiz mentioned Docker. Version 1 doesn't need it, since everything runs as normal processes. Add a compose file only if a service ever needs one.

The interface must show which buildings are ours and simplified. Never present an invented rule as CoW's.

## 5. The map

`design/factory-map.png` is the look he likes. `design/map.json` holds its 26 buildings and the 14 arrow segments of steps 1a to 10, with grid positions. Start from that file, don't redraw the layout by eye. `design/factory_map.py` is the source of the picture (it needs cairocffi, numpy and the Fira Sans font).

- **It should feel like a city builder, not a transaction dashboard.** The map fills the screen. Panels open when a building is clicked.
- **Controls:** play or pause (space), step phase (→), step block (shift →), back (←), speed from 0.5× to 50×, and a timeline to scrub.
- **Clicking a building** shows its job in one sentence, its current state, the last message in and out as raw JSON, the repo it copies, and whether it is real or ours.
- **Clicking an item on a belt** shows its payload.
- **When the validator fails a settlement,** the circuit breaker building raises an alarm, and the two numbers appear side by side: promised 2985, delivered 2920.
- **Drawing:** paint the static map once to an offscreen canvas, redraw only moving items, stop drawing when paused. Target Firefox on a weak laptop.
- Text inside the canvas must also be reachable in a normal HTML panel, with the keyboard.
- Wording: short, plain English for a non-native reader. Explain a term the first time it appears.

### Levels

Each level asks for a prediction **before** the run, then shows what happened.

| # | Situation | Question before pressing play |
|---|---|---|
| 1 | Honest trade | Which building moves Alice's tokens? |
| 2 | Broken promise | The solver delivers less than it bid. Will the contract stop it? |
| 3 | Below the limit | Same trick, more greedy. What changes? |
| 4 | Not on the list | Who refuses this caller, and when? |
| 5 | Too late | The transaction lands after the deadline. Who notices? |
| 6 | Skipped hook | The order asked for an extra call and the solver left it out. Who notices? |
| 7 | Caught | After level 2 the solver is taken off the list. What happens to its next win? |

Free play comes after the levels: the player is the solver and chooses how much to promise.

## 6. The mock tool

Use Prism (`@stoplight/prism-cli`) instead of writing a mock server. It reads CoW's API files directly. I ran it on all three: it served an example competition from the order book, and rejected an incomplete `/solve` request, naming the missing fields.

What we write is the part Prism can't know, a folder of cases:

```
cases/<service>/<endpoint>/<name>.json
{ "why": "bid promises more than it delivers",
  "kind": "valid" | "bad-shape" | "bad-meaning",
  "request": {...}, "response": {...}, "expect": "validator:orders" }
```

- `valid`: passes the API file, and the service accepts it.
- `bad-shape`: the API file rejects it (missing field, number instead of string, short order ID).
- `bad-meaning`: **passes the API file but is still wrong** (1 wei less than promised, expired order, unknown auction). These matter most.

Commands: `just case new <service> <endpoint>`, `just case check` (each case behaves as its `kind` says), `just run-alone <service> --case <name>`.

## 7. Order of work

One PR each. Every PR body says how to run it, what to look at, and what is still fake.

| PR | Who | Content | Done when |
|---|---|---|---|
| 0 | local | Section 8 | `npm run spike` prints `GOLDEN TEST PASSED` on the laptop |
| 1 | cloud | World clock, recorder, levels 1 and 2 without a screen | same seed gives a byte-identical frame file, twice |
| 2 | cloud | The map plays those frames: play, step, back, speed, click a building | he can play level 2 from start to alarm |
| 3 | him | `settlecheck`: the checker as a command, on the mainnet tx above | a 1-wei change in the bid makes it fail |
| 4 | cloud | Levels 3 to 7 | each verdict comes from the contract or the validator |
| 5 | cloud | Cases folder and mock tool | `just case check` passes in CI |
| 6 | cloud | Each service can run alone over HTTP | one service replaced by Prism, level 1 still passes |
| 7 | cloud | Mock Dune, weekly payout | payout recomputed by hand for one week matches |
| 8 | cloud | Free play | |

PR 1 and 2 can run in parallel: PR 2 starts from a hand-written frame file that follows the type in section 4. PR 3 depends on neither.

**CI** on GitHub Actions runs the golden test and lint. It deploys nothing.

**Cloud agents** probably won't have Nix. Use `npm ci`, which brings an Anvil binary that works on ordinary Linux, plus `pip install hexbytes eth-typing pytest` and `git submodule update --init`.

## 8. PR 0, for the local agent

Go one step at a time. Show the output of each step, say in one line what it means, and wait before anything that moves or deletes files.

1. **Look at the laptop:** `nproc; free -h; df -h / /nix; nix --version; direnv version`. If RAM available is under 2 GB, say so before going on.
2. **Check the old validator folder.** The repo records `circuit-breaker-validator` as a nested repo with no `.gitmodules`, so a fresh clone gets an empty folder. Run `git -C circuit-breaker-validator status --short` and `git -C circuit-breaker-validator log --oneline @{u}..`. If either prints something or errors, stop and show him: it may be his work.
3. **Make it a real submodule.** Move the old folder outside the repo, don't delete it. Then:
   ```sh
   git rm --cached circuit-breaker-validator
   git submodule add https://github.com/cowprotocol/circuit-breaker-validator vendor/circuit-breaker-validator
   git -C vendor/circuit-breaker-validator checkout dd5b2ea9de9b1cddbd250e8418124589c50599f7
   ```
4. **Copy the kit in:** `flake.nix` (the current one is empty), `.envrc`, `package.json`, `package-lock.json`, `spike/`, `design/`, `vendor/artifacts/`. Append `gitignore.add` to `.gitignore`.
5. **Start the environment:** `git add flake.nix .envrc`, because Nix ignores files git doesn't know. Read `.envrc` with him, then `direnv allow`. Commit the `flake.lock` this creates. If direnv says `use flake` is unknown, he needs `nix-direnv` in his NixOS config: show him the option, don't edit his system.
6. **Prove it:** `npm ci`, then `npm run spike`. If port 8545 is taken, find out by what before stopping anything.
7. **Record his numbers** with `gov run`: RAM and ms per block. They replace mine.
8. **Write the governance files:** one spec, module contracts for `world`, `services`, `checker`, `map` and `cases`, one task per PR above, one devlog entry with the options from section 3. Run `gov.py check`.
9. Open the PR. Start Claude Code from inside the folder after direnv has loaded, since the repo's hooks need `python3`.

### Guide him while he learns

He is learning the protocol by building this. After each PR, before showing results:

1. Ask what he expects to happen in the new scenario.
2. Run it.
3. If he was wrong, open the exact message or contract line that explains it.

He has to be able to explain every part of this repo to a CoW engineer. If he can't explain a PR in two minutes, it isn't done.

## 9. Don't

- Don't deploy anything, or add accounts, analytics or tracking. Bind every server to `127.0.0.1`.
- Don't fork mainnet or require an RPC key.
- Don't edit anything in `vendor/`.
- Don't use a real key. The keys in `spike/` are Anvil's public test keys.
- Don't have the map decide whether a settlement is good. Only the contract and the validator do.
- Don't weaken the golden test to get a PR through.
- Don't open issues, PRs or comments on CoW's repos. He does that himself.
- Don't build free play before levels 1 to 4 work.
- Don't add tooling to maintain the tooling. See P1 and P2 in `governance/PHILOSOPHY.md`.

## 10. Resources

| | This sandbox | CoW's playground |
|---|---|---|
| RAM | under 200 MB measured for chain and script. Budget 1 GB with server and services, plus a Firefox tab | not measured. Four Rust services compiling, Postgres, two explorers and monitoring |
| CPU | light: 2 ms per block | heavy: 1,137 Rust packages in the lock file |
| Network | only for the first install | a mainnet RPC, all the time |
| First start | the Nix download, then about 3 s | up to 45 min allowed for compiling |
