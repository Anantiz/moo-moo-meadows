// Where the real thing lives: for every building and every message, the files in CoW's repositories
// that do this job, and the page of CoW's documentation that describes it.
//
// Every place names a repository, a file, a line and the function on that line, at the commit
// below. A test looks them up in the pinned copies of `services` and the validator, so a wrong
// line fails. After moving a commit, run the tests and correct the lines they name.
import type { Message } from './kernel/types.ts'

export const REPOS = {
  services: '865b068e14af93e4389e9e65083a8c54ff74e036',
  contracts: '52941c88971c47897b1ddbfdf51850d93cd5b9a7',
  cowswap: '57557d5838d3cc286d3d11b2f5e4300fb898f6c0',
  'circuit-breaker-validator': 'dd5b2ea9de9b1cddbd250e8418124589c50599f7',
  'solver-rewards': '88d63881b056a71d77764911d6c8ce2570cb54dd',
  'hooks-trampoline': '102b876e02c47bb6e821470d146ca4648f6592f9',
  'watch-tower': '658437984448832dd23300763466f62ac69b88da',
  'composable-cow': 'ea01be1d0b8ddf3d4f54b0906e0a5cdf0aeba91e',
  ethflowcontract: '0f5a1aa1f91e395a4d80b71cdf453cc8296b041a',
  'dune-queries': '75b4aff7662d7cae47cb3e69c04ae64a0cee695b',
  bff: '4fc7294032b05b85bb322594e5fbaa06da4c0fcf',
  cms: 'c8aba4e53cda1031c9676c6d2a25484e8fbff54e',
  'balances-watcher': '2ee021f237340a67594aaf4415de914bdbfeb487',
  'cow-programmatic-orders-api': '0c2617b027035b76936783036f81e44b39c286b5',
  'token-lists': '315b06290ad0088fc611f91d26e498b5f434a9d7',
} as const
export type Repo = keyof typeof REPOS

export interface Place { repo: Repo; file: string; line: number; symbol: string; does: string }
export const linkTo = (repo: Repo, path: string, line?: number) =>
  `https://github.com/cowprotocol/${repo}/${path ? `${line ? 'blob' : 'tree'}/${REPOS[repo]}/${path}` : `tree/${REPOS[repo]}`}${line ? `#L${line}` : ''}`

/** A place, written as `file:line symbol`. */
const at = (repo: Repo, where: string, does: string): Place => {
  const [, file, line, symbol] = /^(\S+):(\d+) (\S+)$/.exec(where)!
  return { repo, file: file!, line: Number(line), symbol: symbol!, does }
}
const rust = (where: string, does: string) => at('services', `crates/${where}`, does)
const sol = (where: string, does: string) => at('contracts', `src/contracts/${where}`, does)
const app = (where: string, does: string) => at('cowswap', `apps/cowswap-frontend/src/${where}`, does)
const judge = (where: string, does: string) => at('circuit-breaker-validator', `circuit_breaker_validator/${where}`, does)
const pay = (where: string, does: string) => at('solver-rewards', `src/${where}`, does)

// ---- Documentation.

export interface Doc { url: string; title: string; look: string }
const doc = (path: string, title: string, look: string): Doc => ({ url: `https://docs.cow.fi/cow-protocol/${path}`, title, look })

// ---- Buildings.

/** The folder with the real code. `null` means there is none to show, and `why` says so. */
export interface Home { repo: Repo | null; path: string; why?: string; doc?: Doc }
const HOMES: Record<string, Home> = {
  wallet: { repo: null, path: '', why: 'Any wallet, such as MetaMask or Rabby. It is not CoW\'s code.', doc: doc('reference/core/signing-schemes', 'Signing schemes', 'Read "Order digest" for the twelve fields you sign, and "EIP-712" for how a wallet shows them.') },
  cowswap: { repo: 'cowswap', path: 'apps/cowswap-frontend/src', doc: doc('concepts/how-it-works/flow-of-an-order', 'Flow of an order', 'Steps 1 to 3 are what the app does: get an estimate, let you authorize, submit.') },
  explorer: { repo: 'cowswap', path: 'apps/explorer/src', doc: doc('tutorials/cow-explorer/order', 'CoW Explorer: by order', 'Read "States" for what each order status means.') },
  bots: { repo: null, path: '', why: 'Everybody\'s own code, on the same public API.', doc: doc('reference/apis/orderbook', 'Order book API', 'The endpoints anyone may call.') },
  'watch-tower': { repo: 'watch-tower', path: '', doc: doc('concepts/order-types/programmatic-orders', 'Programmatic orders', 'Read "Decide where to enforce the condition" to see why something has to watch the chain.') },
  orderbook: { repo: 'services', path: 'crates/orderbook', doc: doc('tutorials/arbitrate/orderbook', 'Order book', 'Read "Getting quotes" and "Placing orders", and compare with the messages that arrive here.') },
  postgres: { repo: 'services', path: 'database/sql', doc: doc('tutorials/arbitrate/autopilot', 'Autopilot', 'Read "Auction data storage" for what is kept. The tables themselves are only described in the repository.') },
  autopilot: { repo: 'services', path: 'crates/autopilot', doc: doc('tutorials/arbitrate/autopilot', 'Autopilot', 'Read "Cutting auctions" and "Solver competition". "What the autopilot doesn\'t do" explains why a lie can pass here.') },
  driver: { repo: 'services', path: 'crates/driver', doc: doc('tutorials/arbitrate/solver/driver', 'Driver', 'Read "Methodology": fetching liquidity, postprocessing solutions and submitting settlements are the floors of this building.') },
  engine: { repo: 'services', path: 'crates/solvers', why: 'Every solver writes its own, and keeps it private. CoW publishes a simple one as an example.', doc: doc('tutorials/arbitrate/solver/solver-engine', 'Solver engine', 'Read "Baseline": the example engine that finds a path through pools, like this one.') },
  'pool-indexer': { repo: 'services', path: 'crates/pool-indexer', doc: doc('tutorials/arbitrate/solver/driver', 'Driver', 'Read "Fetching liquidity" for how a driver gets to know the pools.') },
  settlement: { repo: 'contracts', path: 'src/contracts/GPv2Settlement.sol', doc: doc('reference/contracts/core/settlement', 'GPv2Settlement', 'Read "Guarantees and invariants" for what the contract enforces. Notice that bids are not in the list.') },
  relayer: { repo: 'contracts', path: 'src/contracts/GPv2VaultRelayer.sol', doc: doc('reference/contracts/core/vault-relayer', 'GPv2VaultRelayer', 'Read "Guarantees and invariants" for why this is the only contract you approve.') },
  allowlist: { repo: 'contracts', path: 'src/contracts/GPv2AllowListAuthentication.sol', doc: doc('reference/contracts/core/allowlist', 'GPv2AllowListAuthentication', 'Read "removeSolver" and "isSolver", the two functions used in this world.') },
  pools: { repo: null, path: '', why: 'Uniswap, Balancer, Curve and many others. They are not CoW\'s code.', doc: doc('concepts/how-it-works/coincidence-of-wants', 'Coincidence of wants', 'Look for when a trade does not need a pool at all.') },
  composable: { repo: 'composable-cow', path: '', doc: doc('reference/contracts/periphery/composable-cow', 'ComposableCoW', 'What a conditional order is, and who checks the condition.') },
  trampoline: { repo: 'hooks-trampoline', path: '', doc: doc('reference/contracts/periphery/hooks-trampoline', 'HooksTrampoline', 'Why hooks do not run from the settlement contract itself.') },
  ethflow: { repo: 'ethflowcontract', path: '', doc: doc('reference/contracts/periphery/eth-flow', 'ETH flow', 'How native ETH is wrapped into an order.') },
  validator: { repo: 'circuit-breaker-validator', path: 'circuit_breaker_validator', doc: doc('reference/core/auctions/competition-rules', 'Solver competition rules', 'Read "Off-chain protocol": the promises that no contract enforces, and that this code checks.') },
  breaker: { repo: null, path: '', why: 'CoW runs it from a private repository. Only the library that judges is public: circuit-breaker-validator.', doc: doc('reference/core/auctions/competition-rules', 'Solver competition rules', 'Read "Off-chain protocol" for the rules it watches over, and "Governance" for what happens after.') },
  dune: { repo: 'dune-queries', path: '', why: 'Dune is a separate company. CoW\'s queries for it are public.', doc: doc('reference/core/auctions/accounting', 'Accounting and payouts', 'Look for which numbers come from the chain.') },
  queries: { repo: 'dune-queries', path: '', doc: doc('reference/core/auctions/accounting', 'Accounting and payouts', 'Look for which numbers come from the chain.') },
  safe: { repo: null, path: '', why: 'A Safe wallet, from Safe. CoW\'s owners sign in it.', doc: doc('reference/core/auctions/accounting', 'Accounting and payouts', 'Read "Payout processing" for what is checked before money moves.') },
  payouts: { repo: 'solver-rewards', path: 'src/fetch', doc: doc('reference/core/auctions/rewards', 'Solver rewards', 'Read "Performance rewards" for the formula, and "Penalty caps" for the limits.') },
  'analytics-db': { repo: null, path: '', why: 'CoW\'s internal database.', doc: doc('reference/core/auctions/accounting', 'Accounting and payouts', 'Look for "Auction rewards and penalties": the numbers that are collected each week.') },
  scheduler: { repo: null, path: '', why: 'CoW runs it from a private repository.', doc: doc('reference/core/auctions/accounting', 'Accounting and payouts', 'Look for the length of the accounting week.') },
  chain: { repo: null, path: '', why: 'Ethereum itself.', doc: doc('concepts/how-it-works/flow-of-an-order', 'Flow of an order', 'Step 4 is what happens here.') },
  refunder: { repo: 'services', path: 'crates/refunder' },
  bff: { repo: 'bff', path: '' }, notifications: { repo: 'bff', path: '' }, cms: { repo: 'cms', path: '' },
  'balances-watcher': { repo: 'balances-watcher', path: '' }, programmatic: { repo: 'cow-programmatic-orders-api', path: '' }, 'token-lists': { repo: 'token-lists', path: '' },
}
/** `driver-daisy` and every other driver share one entry, and so do the engines. */
export const roleOf = (id: string) => id.replace(/^(driver|engine)-.*/, '$1')
export const homeOf = (id: string): Home => HOMES[id] ?? HOMES[roleOf(id)] ?? { repo: null, path: '', why: 'No counterpart in CoW\'s code.' }

// ---- Messages.

export interface Real {
  /** What the real thing runs when this message arrives, in the order it runs. */
  places: Place[]
  /** Where this world takes a short cut. */
  differs?: string
  doc?: Doc
}
const quoteApi = doc('reference/apis/orderbook/post-api-v1-quote', 'POST /api/v1/quote', 'Open "Request body" and "Responses" and compare them field by field with this message.')
const orderApi = doc('reference/apis/orderbook/post-api-v1-orders', 'POST /api/v1/orders', 'Open "Request body": the same fields as here, plus the ones this world leaves out.')
const orderGet = doc('reference/apis/orderbook/get-api-v1-orders-uid', 'GET /api/v1/orders/{UID}', 'Look at "status" and the "executed…" amounts in the answer.')
const competitionApi = doc('reference/apis/orderbook/get-api-v2-solver-competition-by-tx-hash-tx-hash', 'GET /api/v2/solver_competition/by_tx_hash', 'Look at "solutions" in the answer: every bid is public after the auction.')
const driverApi = doc('reference/apis/driver', 'Driver API', 'Find this endpoint in the list and open its schema. A solver with its own driver must speak exactly this.')
const engineApi = doc('reference/core/auctions/schema', 'Auction instance and solution schema', '"Instances" is the question to the engine, "Solutions" is its answer. "Worked auction" is a complete example.')
const arbitration = doc('concepts/introduction/fair-combinatorial-auction', 'Batch auctions and the solver competition', 'Read "What is being scored?" and "Fairness and winner selection".')
const rules = doc('reference/core/auctions/competition-rules', 'Solver competition rules', '"Smart contract" lists what the chain enforces. "Off-chain protocol" lists what it cannot.')
const settleDoc = doc('reference/contracts/core/settlement', 'GPv2Settlement', 'Read "settle" for the four inputs, and "Guarantees and invariants" for what is checked.')
const rewardsDoc = doc('reference/core/auctions/rewards', 'Solver rewards', 'Read "Performance rewards" for the formula, and "Penalty caps" for the limits.')
const accountingDoc = doc('reference/core/auctions/accounting', 'Accounting and payouts', 'Read "Auction rewards and penalties", then "Payout processing and operational adjustments".')
const autopilotDoc = doc('tutorials/arbitrate/autopilot', 'Autopilot', 'Read "Cutting auctions" for which orders get in and which do not.')

const NOT_COW = 'No CoW code runs here.'
const mined: Place[] = [
  sol('GPv2Settlement.sol:87 onlySolver', 'asks the allowlist whether the sender may settle'),
  sol('GPv2Settlement.sol:121 settle', 'the whole trade, in one call'),
  sol('mixins/GPv2Signing.sol:151 recoverOrderSigner', 'recovers who signed the order'),
  sol('GPv2Settlement.sol:337 computeTradeExecution', 'checks expiry and your minimum, and works out the amounts'),
  sol('GPv2VaultRelayer.sol:41 transferFromAccounts', 'takes the sold tokens'),
  sol('GPv2Settlement.sol:446 executeInteractions', 'runs the swap'),
  sol('libraries/GPv2Transfer.sol:145 transferToAccounts', 'pays the bought tokens'),
]
const newBlock = rust('ethrpc/src/block_stream.rs:105 current_block_ws_stream', 'hears about new blocks from the node')

/** By sender and receiver, kind and name. The parts may be `*`. The most exact entry wins. */
const MESSAGES: Record<string, Real> = {
  '* > cowswap player click Swap': { places: [app('modules/tradeQuote/services/fetchAndProcessQuote.ts:45 fetchAndProcessQuote', 'asks for a quote through the CoW SDK')], differs: 'The real app asks for a quote while you type. The button comes later.', doc: doc('concepts/how-it-works/flow-of-an-order', 'Flow of an order', 'Step 1, "Review an estimate and set a bound", starts here.') },
  '* > cowswap player place intents': { places: [app('modules/tradeFlow/services/swapFlow/index.ts:51 swapFlow', 'asks for the signature and sends the order, for one order at a time')], differs: 'The real app belongs to one person and places one order at a time. The orders of strangers meet in the auction.', doc: doc('concepts/introduction/intents', 'Intents', 'Read "What the trader authorizes": your signature sets the limits, and the solvers find the way.') },
  '* > engine player set strategies': { places: [], differs: 'Invented. Whoever writes a solver decides what it tries.', doc: doc('concepts/how-it-works/coincidence-of-wants', 'Coincidence of wants', 'Compare "Types of CoWs" with the strategies on the board.') },
  '* > driver player set behaviour': { places: [], differs: 'Invented. There is no such switch: whoever writes a driver decides what it does.', doc: rules },
  '* > orderbook http POST /api/v1/quote': { places: [
    rust('orderbook/src/api/post_quote.rs:18 post_quote_handler', 'the endpoint'),
    rust('orderbook/src/quoter.rs:133 calculate_quote', 'checks the request and adds the protocol fee'),
    rust('shared/src/order_quoting.rs:765 calculate_quote', 'collects the prices'),
    rust('price-estimation/src/trade_finding/external.rs:98 shared_query', 'asks one driver'),
  ], differs: 'The real one also simulates each price against the chain.', doc: quoteApi },
  '* > driver http GET /quote': { places: [
    rust('driver/src/infra/api/routes/quote/mod.rs:17 route', 'the endpoint'),
    rust('driver/src/domain/quote.rs:156 quote', 'makes up an auction with this one order'),
    rust('driver/src/infra/solver/mod.rs:397 solve', 'asks the engine'),
  ], doc: driverApi },
  '* > engine http POST /solve': { places: [
    rust('solvers/src/api/routes/solve/mod.rs:7 solve', 'the endpoint'),
    rust('solvers/src/domain/solver/baseline.rs:117 solve', 'searches for the best path through the pools'),
  ], differs: 'Daisy and Bramble look at one pool only, and Buttercup at six. Real ones search thousands.', doc: engineApi },
  'engine > driver reply POST /solve': { places: [
    rust('driver/src/infra/solver/mod.rs:397 solve', 'reads the answer of the engine'),
    rust('driver/src/domain/competition/solution/encoding.rs:39 tx', 'builds the settle() transaction'),
    rust('driver/src/domain/competition/solution/settlement.rs:72 new', 'simulates it on the current chain'),
    rust('driver/src/domain/competition/solution/scoring.rs:22 compute_score', 'works out the score of the bid'),
  ], doc: doc('tutorials/arbitrate/solver/driver', 'Driver', 'Read "Postprocessing solutions": merging, simulating, encoding and ranking.') },
  'driver > orderbook reply GET /quote': { places: [
    rust('price-estimation/src/trade_finding/external.rs:98 shared_query', 'reads the answer of the driver'),
    rust('price-estimation/src/competition/quote.rs:227 compare_quote_result', 'compares it with the other prices'),
    rust('database/src/quotes.rs:73 save', 'stores the quote'),
  ], doc: driverApi },
  'orderbook > cowswap reply POST /api/v1/quote': { places: [
    app('modules/tradeQuote/services/fetchAndProcessQuote.ts:45 fetchAndProcessQuote', 'receives the quote'),
    app('modules/tradeFlow/services/swapFlow/index.ts:51 swapFlow', 'runs when you confirm: approve, sign, post'),
  ], differs: 'In reality you look at the price here and press Swap. This world presses it for you.', doc: quoteApi },
  '* > wallet rpc eth_signTypedData_v4': { places: [], differs: `${NOT_COW} Your wallet shows the fields and signs them.`, doc: doc('reference/core/signing-schemes', 'Signing schemes', 'Read "EIP-712" under "Supported schemes", and "Order digest" for what exactly is hashed.') },
  'wallet > cowswap reply eth_signTypedData_v4': { places: [app('modules/tradeFlow/services/swapFlow/index.ts:51 swapFlow', 'sends the signed order')], doc: orderApi },
  '* > orderbook http POST /api/v1/orders': { places: [
    rust('orderbook/src/api/post_order.rs:25 post_order_handler', 'the endpoint'),
    rust('orderbook/src/orderbook.rs:291 add_order', 'the whole job: check, then store'),
    rust('shared/src/order_validation.rs:950 validate_and_construct_order', 'checks signature, balance, approval and expiry'),
    rust('orderbook/src/database/orders.rs:227 insert_order', 'writes it to Postgres'),
  ], differs: 'The real one also refuses banned tokens, and simulates the transfer of the sold token.', doc: orderApi },
  'postgres > orderbook reply INSERT': { places: [rust('orderbook/src/orderbook.rs:291 add_order', 'answers with the id of the order')], doc: orderApi },
  'orderbook > cowswap reply POST /api/v1/orders': { places: [app('modules/tradeFlow/services/swapFlow/index.ts:51 swapFlow', 'shows the order as open')], doc: orderApi },
  'orderbook > postgres sql INSERT': { places: [
    rust('database/src/orders.rs:218 insert_order', 'INSERT INTO orders'),
    rust('database/src/app_data.rs:7 insert', 'INSERT INTO app_data'),
    rust('database/src/orders.rs:493 insert_quote', 'INSERT INTO order_quotes'),
    rust('database/src/quotes.rs:73 save', 'INSERT INTO quotes'),
    at('services', 'database/sql/V094__add_order_notification_trigger.sql:3 notify_new_order', 'the trigger that wakes the autopilot'),
  ], doc: doc('tutorials/arbitrate/orderbook', 'Order book', 'Read "Placing orders" for what is checked before a row is written.') },
  '* > autopilot notify *': { places: [
    rust('autopilot/src/infra/order_notify/mod.rs:42 spawn', 'listens on the new_order channel'),
    rust('autopilot/src/infra/order_notify/run_loop.rs:12 on_new_order', 'wakes the run loop'),
    rust('autopilot/src/solvable_orders.rs:176 update', 'collects the orders that can be traded'),
  ], doc: autopilotDoc },
  'autopilot > postgres sql SELECT': { places: [
    rust('autopilot/src/infra/persistence/mod.rs:173 all_solvable_orders', 'the query of the autopilot'),
    rust('database/src/orders.rs:831 solvable_orders', 'the SQL itself, with every reason to leave an order out'),
  ], doc: autopilotDoc },
  'postgres > autopilot reply SELECT': { places: [
    rust('autopilot/src/run_loop.rs:430 next_auction', 'waits for the next auction'),
    rust('autopilot/src/run_loop.rs:453 cut_auction', 'freezes the list of orders'),
    rust('autopilot/src/run_loop.rs:687 build_auction_requests', 'writes the request for the drivers'),
    rust('autopilot/src/run_loop.rs:826 try_solve', 'asks the allowlist, then the driver'),
  ], differs: 'The real one also drops orders whose owner no longer has the tokens.', doc: autopilotDoc },
  '* > driver http POST /solve': { places: [
    rust('driver/src/infra/api/routes/solve/mod.rs:17 route', 'the endpoint'),
    rust('driver/src/domain/competition/mod.rs:342 solve', 'the whole job, from orders to bid'),
    rust('driver/src/domain/competition/mod.rs:682 assemble_auction', 'adds balances and pools, sorts the orders'),
    rust('driver/src/infra/liquidity/fetcher.rs:58 fetch', 'fetches the pools'),
  ], doc: driverApi },
  'driver > autopilot reply POST /solve': { places: [
    rust('autopilot/src/run_loop.rs:797 solve', 'reads the bid'),
    rust('autopilot/src/run_loop.rs:717 fetch_solutions', 'waits for all drivers until the deadline'),
  ], differs: 'The real autopilot waits until a fixed deadline. This one goes on as soon as all have answered.', doc: driverApi },
  '* > autopilot timer all bids are in': { places: [
    rust('autopilot/src/run_loop.rs:487 single_run', 'one auction from start to end'),
    rust('winner-selection/src/arbitrator.rs:41 arbitrate', 'throws out unfair bids, ranks the rest'),
    rust('winner-selection/src/arbitrator.rs:183 pick_winners', 'picks the winners'),
    rust('winner-selection/src/arbitrator.rs:229 compute_reference_scores', 'what the auction is worth without each solver'),
    rust('autopilot/src/run_loop.rs:631 post_processing', 'stores the competition'),
    rust('autopilot/src/run_loop.rs:580 start_settlement_execution', 'tells the winners to settle'),
  ], doc: arbitration },
  'autopilot > postgres sql INSERT': { places: [
    rust('database/src/auction.rs:41 insert_auction_with_id', 'INSERT INTO auctions'),
    rust('database/src/auction.rs:76 save', 'INSERT INTO competition_auctions'),
    rust('database/src/solver_competition_v2.rs:253 save', 'INSERT INTO proposed_solutions, proposed_trade_executions'),
    rust('database/src/reference_scores.rs:17 insert', 'INSERT INTO reference_scores'),
    rust('database/src/settlement_executions.rs:22 insert', 'INSERT INTO settlement_executions'),
    rust('database/src/events.rs:113 insert_trade', 'INSERT INTO trades'),
    rust('database/src/events.rs:134 insert_settlement', 'INSERT INTO settlements'),
    rust('database/src/order_execution.rs:30 save', 'INSERT INTO order_execution'),
  ], doc: doc('tutorials/arbitrate/autopilot', 'Autopilot', 'Read "Auction data storage".') },
  'autopilot > postgres sql UPDATE': { places: [rust('database/src/settlement_executions.rs:50 update', 'UPDATE settlement_executions')], doc: doc('tutorials/arbitrate/autopilot', 'Autopilot', 'Read "Auction data storage".') },
  '* > driver http POST /settle': { places: [
    rust('driver/src/infra/api/routes/settle/mod.rs:18 route', 'the endpoint'),
    rust('driver/src/domain/competition/mod.rs:909 settle', 'puts the request in a queue'),
    rust('driver/src/domain/competition/mod.rs:952 process_settle_request', 'finds the solution it bid with'),
    rust('driver/src/domain/mempools.rs:414 execute', 'sends the transaction to every mempool it knows'),
    rust('driver/src/domain/mempools.rs:72 submit', 'signs, sends, and raises the fee while it waits'),
  ], doc: driverApi },
  '* > chain rpc eth_sendRawTransaction': { places: [], differs: `${NOT_COW} An Ethereum node takes the transaction. Real solvers often use a private mempool, so that nobody can jump ahead of them.`, doc: settleDoc },
  '* > chain timer slot': { places: [], differs: `${NOT_COW} An Ethereum validator makes a block every 12 seconds.` },
  '* > chain timer execute': { places: mined, doc: settleDoc },
  '* > chain timer seal': { places: [], differs: `${NOT_COW} The block is spread through the network, and everyone's node reports it.` },
  'chain > driver block *': { places: [rust('driver/src/domain/mempools.rs:72 submit', 'sees that its transaction is in a block')], doc: driverApi },
  'driver > autopilot reply POST /settle': { places: [
    rust('autopilot/src/settle_call.rs:96 settle', 'waits for the driver and for the chain at the same time'),
    rust('autopilot/src/settle_call.rs:208 wait_for_settlement_transaction', 'looks for the transaction itself, in case the driver says nothing'),
  ], doc: driverApi },
  'chain > wallet block *': { places: [], differs: `${NOT_COW} The wallet asks a node for its balances.` },
  'chain > autopilot block *': { places: [
    newBlock,
    rust('autopilot/src/run_loop.rs:218 run_forever', 'the loop around everything the autopilot does'),
    rust('autopilot/src/maintenance.rs:161 index_until_block', 'reads the new Settlement and Trade events'),
    rust('autopilot/src/domain/settlement/observer.rs:86 post_process_settlement', 'matches a settlement with its auction'),
    rust('autopilot/src/infra/persistence/mod.rs:766 save_settlement', 'writes down what the trade cost and paid'),
  ], doc: doc('tutorials/arbitrate/autopilot', 'Autopilot', 'Read "What the autopilot doesn\'t do".') },
  'chain > pool-indexer block *': { places: [
    rust('pool-indexer/src/indexer/uniswap_v3.rs:187 run_once', 'reads the pool events of the new blocks'),
    rust('pool-indexer/src/indexer/uniswap_v3.rs:288 commit_chunk', 'stores the new pool state'),
  ], doc: doc('tutorials/arbitrate/solver/driver', 'Driver', 'Read "Fetching liquidity".') },
  'pool-indexer > driver http *': { places: [
    rust('pool-indexer/src/api/uniswap_v3/pools_list.rs:41 get_pools', 'the endpoint the driver calls'),
    rust('liquidity-sources/src/uniswap_v3/pool_indexer.rs:261 fetch_pools_page', 'the driver\'s side of it'),
  ], differs: 'The other way round in reality: the driver asks for GET /api/v1/{network}/uniswap/v3/pools.', doc: doc('tutorials/arbitrate/solver/driver', 'Driver', 'Read "Fetching liquidity".') },
  'chain > breaker block *': { places: [judge('models.py:95 OnchainSettlementData', 'the shape of the on-chain side')], differs: 'Private. Rebuilt from the README of the public library.', doc: rules },
  '* > orderbook http GET /api/v2/solver_competition/by_tx_hash/{tx_hash}': { places: [
    rust('orderbook/src/api/get_solver_competition_v2.rs:34 get_solver_competition_by_hash_handler', 'the endpoint'),
    rust('orderbook/src/database/solver_competition_v2.rs:34 load_competition_by_tx_hash', 'loads the auction'),
    rust('database/src/solver_competition_v2.rs:76 load_by_tx_hash', 'the SQL itself'),
  ], doc: competitionApi },
  'orderbook > postgres sql SELECT': { places: [
    rust('database/src/orders.rs:761 single_full_order_with_quote', 'the SQL for one order and its trades'),
    rust('database/src/solver_competition_v2.rs:76 load_by_tx_hash', 'the SQL for one auction and its bids'),
  ], doc: doc('tutorials/arbitrate/orderbook', 'Order book', 'Read "Architecture": the API only reads and writes the database.') },
  'postgres > orderbook reply SELECT': { places: [
    rust('orderbook/src/database/orders.rs:307 single_order', 'turns the row into an order'),
    rust('orderbook/src/database/solver_competition_v2.rs:94 try_into_dto', 'turns the rows into the answer about an auction'),
  ], doc: orderGet },
  'orderbook > breaker reply *': { places: [judge('models.py:119 OffchainSettlementData', 'the shape of the off-chain side')], differs: 'Private. Rebuilt from the README of the public library.', doc: competitionApi },
  '* > validator http inspect': { places: [
    judge('check_tx.py:20 inspect', 'runs all checks'),
    judge('check_tx.py:47 check_solver', 'same solver?'),
    judge('check_tx.py:63 check_execution', 'same transaction?'),
    judge('check_tx.py:82 check_orders', 'same trades and amounts?'),
    judge('check_tx.py:213 check_hooks', 'were the hooks run?'),
  ], differs: 'This code really runs here, unchanged. In reality it is a function call, not HTTP.', doc: rules },
  'validator > breaker reply *': { places: [judge('exceptions.py:37 InvalidSettlement', 'what the library raises when a rule is broken')], differs: 'What happens next is private. Here the breaker removes the solver.', doc: doc('reference/contracts/core/allowlist', 'GPv2AllowListAuthentication', 'Read "removeSolver": who may call it.') },
  'chain > dune block *': { places: [], differs: `${NOT_COW} Dune reads every block of Ethereum for all its customers.`, doc: accountingDoc },
  '* > cowswap timer check the order': { places: [app('common/updaters/orders/PendingOrdersUpdater.ts:107 PendingOrdersUpdater', 'asks about open orders again and again')], doc: orderGet },
  '* > orderbook http GET /api/v1/orders/{uid}': { places: [
    rust('orderbook/src/api/get_order_by_uid.rs:13 get_order_by_uid_handler', 'the endpoint'),
    rust('orderbook/src/orderbook.rs:501 get_order', 'loads the order'),
  ], doc: orderGet },
  'orderbook > cowswap reply GET /api/v1/orders/{uid}': { places: [app('common/updaters/orders/PendingOrdersUpdater.ts:372 _updateOrders', 'moves the order from pending to filled')], doc: orderGet },
  '* > scheduler * *': { places: [], differs: 'Private. The order of events is a guess.', doc: accountingDoc },
  'scheduler > dune http *': { places: [pay('fetch/dune.py:58 _get_query_results', 'how the payout script asks Dune')], doc: accountingDoc },
  'scheduler > postgres sql *': { places: [], differs: 'Private. The order of events is a guess.', doc: accountingDoc },
  '* > analytics-db sql *': { places: [], differs: 'Private. These tables are a guess.', doc: accountingDoc },
  '* > payouts sql *': { places: [
    pay('pg_client.py:97 get_data_per_solver', 'reads the weekly numbers'),
    pay('fetch/payouts.py:895 construct_payouts', 'the whole calculation'),
    pay('fetch/payouts.py:610 compute_solver_payouts', 'one line for each solver'),
  ], doc: rewardsDoc },
  '* > safe http *': { places: [
    pay('fetch/transfer_file.py:133 auto_propose', 'puts the transfers together'),
    pay('multisend.py:94 post_multisend', 'proposes them to the Safe'),
  ], doc: accountingDoc },
}

/** What the real counterpart does with a message. Of several INSERTs it names those for the tables at hand. */
export function realOf(m: Pick<Message, 'from' | 'to' | 'kind' | 'name' | 'body'>): Real {
  const tables: string[] = m.kind === 'sql' ? (m.body?.statements ?? []).flatMap((s: any) => s.table ?? []) : []
  const fits = (p: Place) => {
    const names = /^INSERT INTO (.*)$/.exec(p.does)?.[1]?.split(', ')
    return !names || !tables.length || names.some((n) => tables.includes(n))
  }
  const [from, to] = [roleOf(m.from), roleOf(m.to)]
  for (const a of [from, '*']) for (const kind of [m.kind, '*']) for (const name of [m.name, '*']) {
    const found = MESSAGES[`${a} > ${to} ${kind} ${name}`]
    if (found) return { ...found, places: found.places.filter(fits) }
  }
  return { places: [], differs: 'Nobody has written down yet what the real counterpart is.' }
}
const cows = (type: string) => doc('concepts/how-it-works/coincidence-of-wants', `"${type}"`, `Read "${type}" under "Types of CoWs".`)
/** The strategies of the house solver, where CoW's documentation describes them. */
export const STRATEGY_DOCS: Record<string, Doc> = {
  hop: doc('tutorials/arbitrate/solver/solver-engine', '"Baseline"', 'Read "Baseline": the example engine also goes through tokens in between.'),
  cow: cows('Simple'), middle: cows('Intermediate'), ring: cows('Multidimensional (ring)'),
}
/** For the tests. */
export const allPlaces = () => Object.entries(MESSAGES).flatMap(([key, m]) => m.places.map((p) => ({ key, ...p })))
export const allDocs = () => [...Object.values(STRATEGY_DOCS), ...Object.values(HOMES).flatMap((x) => x.doc ?? []), ...Object.values(MESSAGES).flatMap((x) => x.doc ?? [])]
/** The functions of the contracts, by the name of the call. */
export const CONTRACT_PLACES: Record<string, Place> = {
  settle: sol('GPv2Settlement.sol:121 settle', ''),
  isSolver: sol('GPv2AllowListAuthentication.sol:103 isSolver', ''),
  removeSolver: sol('GPv2AllowListAuthentication.sol:97 removeSolver', ''),
  transferFromAccounts: sol('GPv2VaultRelayer.sol:41 transferFromAccounts', ''),
}
