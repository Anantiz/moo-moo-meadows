// The map as data: which buildings exist, where they stand, what they are and how honest the
// copy is. Shared by the server and the browser, so there is one description of each building.

/** Who runs it in real life. Sets the colour, as on my_notes/Cow-Protocol-Map.png. */
export type Owner = 'cow' | 'cow-private' | 'other' | 'onchain'
/** What the copy in this world is made of. */
export type Reality = 'real' | 'simplified' | 'invented' | 'absent'

export interface Building {
  id: string
  /** The service whose state this building shows. Contracts all show the chain. */
  service: string | null
  title: string
  /** Where the real thing lives. */
  home: string
  wakes: string
  owner: Owner
  reality: Reality
  icon: 'vault' | 'screen' | 'gears' | 'radar' | 'crates' | 'drums' | 'furnace' | 'orbs' | 'gate' | 'shield' | 'pie'
  x: number; y: number; w: number; h: number
  does: string
  knows: string
  blind: string
  /** What was cut or made up, in one or two sentences. */
  fidelity: string
  /** Words painted on the side of the tall buildings. */
  steps?: string[]
}

const W = 176
const H = 118
const COL = [60, 378, 695, 1012] as const
type Spot = [col: 0 | 1 | 2 | 3, y: number, h?: number]
const b = (id: string, service: string | null, [col, y, h = H]: Spot, rest: Omit<Building, 'id' | 'service' | 'x' | 'y' | 'w' | 'h'>): Building => ({ id, service, x: COL[col], y, w: W, h, ...rest })

const absent = (id: string, spot: Spot | { x: number; y: number }, title: string, home: string, wakes: string, icon: Building['icon'], owner: Owner, does: string): Building => ({
  ...(Array.isArray(spot) ? { x: COL[spot[0]], y: spot[1], w: W, h: H } : { ...spot, w: 216, h: 98 }),
  id, service: null, title, home, wakes, icon, owner, reality: 'absent', does,
  knows: '', blind: '', fidelity: 'Not simulated yet. It stands here so that the map is complete.',
})

export const BUILDINGS: Building[] = [
  b('wallet', 'wallet', [0, 140], {
    title: "User's wallet", home: 'your key', wakes: 'a request to sign', owner: 'other', reality: 'simplified', icon: 'vault',
    does: 'Holds your tokens and your key. It signs the order. It never sends a transaction in this story. Your neighbours Goat, Hen and Duck have one too.',
    knows: 'The balances and what was signed.',
    blind: 'Who will settle the order, what they bid, and whether they kept their word.',
    fidelity: 'The signature is a real EIP-712 signature over a real CoW order. The keys are toy keys, they sign without asking, and four wallets share one building.',
  }),
  b('cowswap', 'cowswap', [1, 140], {
    title: 'CoW Swap', home: 'cowswap', wakes: 'a click', owner: 'cow', reality: 'simplified', icon: 'screen',
    does: 'Turns a click into a quote request, then an order to sign, then an API call. Later it asks how the order is doing.',
    knows: 'The quote, your minimum, and the status the order book reports.',
    blind: 'The bids. It shows you what you received, not what you were promised.',
    fidelity: 'A few lines in place of the web app. The requests have the shape of the public API.',
  }),
  absent('explorer', [2, 140], 'CoW Explorer', 'cowswap', 'a page view', 'screen', 'cow', 'Shows orders, trades and past auctions to anyone.'),
  absent('bots', [3, 140], 'Bots, DAOs, other sites', 'same API as CoW Swap', 'their own logic', 'gears', 'other', 'Trade through the same public API as CoW Swap.'),

  absent('watch-tower', [0, 417], 'Watch-tower', 'watch-tower', 'each block', 'radar', 'cow', 'Checks each block whether a programmatic order is due, and posts it.'),
  b('orderbook', 'orderbook', [1, 417], {
    title: 'Order book API', home: 'services/orderbook', wakes: 'an HTTP call', owner: 'cow', reality: 'simplified', icon: 'crates',
    does: 'The public door of the protocol. It collects quotes, checks and stores orders, and publishes what happened in past auctions.',
    knows: 'Every order and, through the database, every bid of every finished auction.',
    blind: 'Whether an auction is running right now.',
    fidelity: 'Rewritten and much shorter. The signature check, order ids and message shapes follow CoW; quotes are not simulated, and gas is free.',
  }),
  b('postgres', 'postgres', [2, 417], {
    title: 'Postgres', home: 'services/database', wakes: 'a query', owner: 'cow', reality: 'simplified', icon: 'drums',
    does: 'Remembers orders, auctions, bids and trades. When an order arrives it wakes the autopilot.',
    knows: 'Everything the backend ever wrote down, promises included.',
    blind: 'Whether any of it is consistent. It compares nothing.',
    fidelity: 'JSON tables with the table and column names of the real schema. The SQL text describes each statement; it is not executed as SQL.',
  }),
  b('autopilot', 'autopilot', [3, 417], {
    title: 'Autopilot', home: 'services/autopilot', wakes: 'a new block or order', owner: 'cow', reality: 'simplified', icon: 'gears',
    does: 'Runs the auctions. It gathers open orders, asks every approved solver for a bid, picks the winner and tells it to settle.',
    knows: 'All bids, and which settlements it is waiting for.',
    blind: 'Whether a bid is honest. It takes the number as given.',
    fidelity: 'Scores, winner selection and reference scores are a port of the winner-selection crate. It waits for all bids instead of a deadline, and ties are not random.',
  }),

  b('driver-bramble', 'driver-bramble', [1, 700, 355], {
    title: "Bramble's driver", home: "the solver's own code", wakes: 'an HTTP call', owner: 'other', reality: 'invented', icon: 'furnace',
    does: 'Speaks the same API as CoW\'s driver, but Bramble wrote it. That is allowed: many solvers run their own.',
    knows: 'What its transaction will really deliver, and what it told the autopilot.',
    blind: 'The bids of the others.',
    fidelity: 'An invented solver. You can choose how it behaves.',
    steps: ['adds pool data', 'builds the transaction', 'decides what to claim', 'signs and submits'],
  }),
  b('engine-daisy', 'engine-daisy', [2, 695], {
    title: "Daisy's engine", home: "the solver's own code", wakes: 'an HTTP call', owner: 'other', reality: 'invented', icon: 'gears',
    does: 'Pure maths: finds the best route for the orders in the auction.',
    knows: 'The auction and the pool balances it was handed.',
    blind: 'Everything else, including whether it won.',
    fidelity: 'An invented solver that only trades with the Clover pool. Requests and answers follow the solver engine API.',
  }),
  b('pool-indexer', 'pool-indexer', [2, 818], {
    title: 'Pool indexer', home: 'services/pool-indexer', wakes: 'each block', owner: 'cow', reality: 'simplified', icon: 'orbs',
    does: 'Keeps the balances of the exchange pools up to date for the drivers.',
    knows: 'What the pools hold, as of the last block.',
    blind: 'Orders and bids.',
    fidelity: 'Reads the six toy pools and pushes the numbers. The real one indexes Uniswap v3 and is asked by the driver.',
  }),
  b('engine-bramble', 'engine-bramble', [2, 941], {
    title: "Bramble's engine", home: "the solver's own code", wakes: 'an HTTP call', owner: 'other', reality: 'invented', icon: 'gears',
    does: 'Pure maths, like Daisy\'s engine.',
    knows: 'The auction and the pool balances it was handed.',
    blind: 'What its own driver will claim.',
    fidelity: 'An invented solver that only trades with the Thistle pool, which is a little worse.',
  }),
  b('driver-daisy', 'driver-daisy', [3, 700, 355], {
    title: "Daisy's driver", home: 'services/driver', wakes: 'an HTTP call', owner: 'cow', reality: 'simplified', icon: 'furnace',
    does: 'Turns a route into a transaction, tries it out, bids, and sends the transaction if it wins.',
    knows: 'Its own route, transaction and key.',
    blind: 'The bids of the others.',
    fidelity: 'Rewritten. It builds the same settle() call as CoW\'s driver, auction id included. Daisy herself is invented.',
    steps: ['adds pool data', 'tries it out', 'bids what it will pay', 'signs and submits'],
  }),

  { ...b('driver-buttercup', 'driver-buttercup', [3, 1010, 255], {
    title: "Buttercup's driver", home: 'services/driver', wakes: 'an HTTP call', owner: 'cow', reality: 'simplified', icon: 'furnace',
    does: 'The same driver as Daisy\'s, with another engine behind it. It turns up to three solutions into transactions and bids on each.',
    knows: 'Its own solutions, transactions and key.',
    blind: 'The bids of the others.',
    fidelity: 'Rewritten, like Daisy\'s. It only takes part in the open meadow; the two scripted trades stay a duel.',
    steps: ['adds pool data', 'tries it out', 'bids what it will pay', 'signs and submits'],
  }), x: 1338 },
  { ...b('engine-buttercup', 'engine-buttercup', [3, 1390], {
    title: "Buttercup's engine", home: "the solver's own code", wakes: 'an HTTP call', owner: 'other', reality: 'invented', icon: 'gears',
    does: 'The house solver. It tries every strategy it is allowed to use on every group of orders, and proposes the best set that does not overlap.',
    knows: 'The auction and the pool balances it was handed.',
    blind: 'What the other solvers thought of, and whether the pools will still look the same when its transaction lands.',
    fidelity: 'A small solver written for this world, about 300 lines. Its strategies are real ones. Real solvers know hundreds of pools, private market makers and gas costs, and have a few seconds to think.',
  }), x: 1338 },

  absent('composable', [0, 1215], 'ComposableCoW', 'composable-cow', 'a check', 'radar', 'onchain', 'Holds the rules of programmatic orders such as TWAPs and stop-losses.'),
  absent('trampoline', [1, 1215], 'Hooks trampoline', 'hooks-trampoline', 'a settlement', 'gears', 'onchain', "Runs the extra calls a user attached to an order, away from the settlement contract's privileges."),
  b('relayer', 'chain', [2, 1215], {
    title: 'Vault relayer', home: 'contracts', wakes: 'settle()', owner: 'onchain', reality: 'real', icon: 'crates',
    does: 'The only contract you approve. It moves your tokens, and only when the settlement contract says so.',
    knows: 'Who may command it.',
    blind: 'Prices and limits.',
    fidelity: "CoW's own contract, created by the settlement contract itself, at its mainnet address.",
  }),
  b('settlement', 'chain', [3, 1215, 255], {
    title: 'GPv2Settlement', home: 'contracts', wakes: 'settle()', owner: 'onchain', reality: 'real', icon: 'furnace',
    does: 'Executes the trade in one go. It refuses unapproved solvers, bad signatures and prices below your minimum. If anything fails, all of it is undone.',
    knows: 'The orders and prices in the transaction in front of it.',
    blind: 'The auction. It has never heard of bids, so it cannot tell whether one was kept.',
    fidelity: "CoW's own contract: the bytecode deployed on mainnet, at its mainnet address, in a local EVM.",
    steps: ['pre-hooks', 'tokens in', 'swaps', 'tokens out', 'post-hooks'],
  }),
  absent('ethflow', [0, 1393], 'ETH flow', 'ethflowcontract', 'a deposit', 'orbs', 'onchain', 'Lets people trade native ETH, which cannot be pulled from a wallet.'),
  b('allowlist', 'chain', [1, 1393], {
    title: 'Solver allowlist', home: 'contracts', wakes: 'settle()', owner: 'onchain', reality: 'real', icon: 'gate',
    does: 'Answers one question: may this address settle?',
    knows: 'The list of approved solvers, and who may change it.',
    blind: 'Why somebody is on it, or not.',
    fidelity: "CoW's own contract behind its own proxy. In this world the circuit breaker holds the manager role directly; in reality it acts through CoW's multisig.",
  }),
  b('pools', 'chain', [2, 1393], {
    title: 'DEX pools', home: 'Uniswap and others', wakes: 'a swap', owner: 'other', reality: 'invented', icon: 'orbs',
    does: 'Give one token for another at a price set by how much of each they hold.',
    knows: 'Their own balances.',
    blind: 'That CoW exists.',
    fidelity: 'Six toy pools over four tokens, with the constant-product formula of Uniswap v2 and a fixed fee. Their contents are made up, at the prices of an imaginary quiet day.',
  }),

  b('validator', 'validator', [0, 1722], {
    title: 'Validator', home: 'circuit-breaker-validator', wakes: 'a settlement to judge', owner: 'cow', reality: 'real', icon: 'shield',
    does: 'Compares what was promised with what happened on-chain: same solver, same transaction, same trades and amounts, hooks executed.',
    knows: 'The two sets of numbers it is given.',
    blind: 'Where they come from. It fetches nothing.',
    fidelity: "CoW's own Python library, pinned and unmodified.",
  }),
  b('breaker', 'breaker', [1, 1722], {
    title: 'Circuit breaker', home: 'code not public', wakes: 'a settlement', owner: 'cow-private', reality: 'invented', icon: 'gate',
    does: 'Watches every settlement. It gathers both sides of the story, asks the validator, and takes a solver off the allowlist when it broke the rules.',
    knows: 'Promise and delivery. It is the first to hold both.',
    blind: 'Intent. It cannot tell a lie from a bug.',
    fidelity: "CoW's service is private. This one is reconstructed from the README of the validation library.",
  }),
  b('dune', 'dune', [2, 1722], {
    title: 'Dune', home: 'the chain as SQL tables', wakes: 'each block', owner: 'other', reality: 'simplified', icon: 'pie',
    does: 'Copies the public chain into tables that anyone can query.',
    knows: 'Everything that happened on-chain.',
    blind: 'Everything that did not, such as bids.',
    fidelity: 'A handful of tables filled as blocks arrive, inside the world. One fixed query.',
  }),
  absent('queries', [3, 1722], 'Queries', 'dune-queries', 'a merge to main', 'screen', 'cow', 'The SQL that CoW runs on Dune, kept in a public repository.'),
  b('safe', 'safe', [0, 1940], {
    title: 'Payout Safe', home: 'a multisig wallet', wakes: 'enough signatures', owner: 'onchain', reality: 'simplified', icon: 'vault',
    does: 'Holds the reward money. Pays once enough owners have signed.',
    knows: 'The transfers it was asked to make.',
    blind: 'How they were worked out.',
    fidelity: 'One toy key in place of several owners.',
  }),
  b('payouts', 'payouts', [1, 1940], {
    title: 'Payouts', home: 'solver-rewards', wakes: 'once a week', owner: 'cow', reality: 'simplified', icon: 'gears',
    does: 'Works out what each solver earned and proposes the transfers.',
    knows: 'The scores of the week and who settled.',
    blind: 'Anything that is not in the weekly numbers.',
    fidelity: "The performance reward follows CoW's published formula and mainnet caps. Quote rewards, consistency rewards and slippage are left out. Holding back a removed solver's reward is invented.",
  }),
  b('analytics-db', 'analytics-db', [2, 1940], {
    title: 'Analytics DB', home: 'not public', wakes: 'a weekly load', owner: 'cow-private', reality: 'invented', icon: 'drums',
    does: 'Keeps the weekly numbers that payouts are based on.',
    knows: 'Auction scores and on-chain facts, side by side.',
    blind: 'The current week, until it ends.',
    fidelity: 'Not public, so its tables are a guess.',
  }),
  b('scheduler', 'scheduler', [3, 1940], {
    title: 'Job scheduler', home: 'cow-dagster (private)', wakes: 'on a schedule', owner: 'cow-private', reality: 'invented', icon: 'gears',
    does: 'Ends the accounting week and collects the numbers from Dune and Postgres.',
    knows: 'When the week ends.',
    blind: 'What the numbers mean.',
    fidelity: 'Not public. A week lasts three blocks here instead of seven days.',
  }),

  ...([
    ['refunder', 'Refunder', 'services/refunder', 'every 30 s', 'gears', 'Returns ETH from ETH flow orders that expired.'],
    ['bff', 'BFF API', 'bff', 'an HTTP call', 'crates', 'Serves the web app data that the order book does not have.'],
    ['notifications', 'Notifications', 'bff', 'every 10 s', 'radar', 'Tells users about their orders.'],
    ['cms', 'CMS', 'cms', 'an HTTP call', 'screen', 'Holds the texts of the websites.'],
    ['balances-watcher', 'Balances watcher', 'balances-watcher', 'each block', 'drums', 'Follows token balances for the web app.'],
    ['programmatic', 'Programmatic orders API', 'cow-programmatic-orders-api', 'contract events', 'gears', 'Lists programmatic orders found on-chain.'],
    ['token-lists', 'Token lists', 'token-lists', 'scheduled CI jobs', 'crates', 'Publishes which tokens the web app shows.'],
  ] as const).map(([id, title, home, wakes, icon, does], i) => absent(id, { x: 1318, y: 132 + i * 113 }, title, home, wakes, icon, 'cow', does)),
]

export const ZONES = [
  { title: 'A · APPS', x: 20, y: 100, w: 1208, h: 173 },
  { title: 'B · HELPERS', x: 1287, y: 100, w: 278, h: 830 },
  { title: 'C · PROTOCOL BACKEND', x: 20, y: 378, w: 1208, h: 173 },
  { title: 'D · SOLVERS', x: 337, y: 655, w: 891, h: 430 },
  { title: 'HOUSE SOLVER', x: 1287, y: 975, w: 278, h: 555 },
  { title: 'E · ON-CHAIN', x: 20, y: 1175, w: 1208, h: 355 },
  { title: 'F · AFTER THE TRADE', x: 20, y: 1682, w: 1208, h: 401 },
]
/** The chain itself is drawn as a train of blocks, not as a house. */
export const CHAIN: Building = {
  id: 'chain', service: 'chain', x: -45, y: 1572, w: 1610, h: 56, title: 'The chain', home: 'Ethereum', wakes: 'every 12 seconds', owner: 'onchain', reality: 'simplified', icon: 'drums',
  does: 'Puts waiting transactions into a block every 12 simulated seconds, executes them in order, and tells everyone who listens.',
  knows: 'Balances, contracts, and every transaction that was ever sent.',
  blind: 'Orders, quotes and bids. Those live off-chain until somebody settles.',
  fidelity: 'A real Ethereum virtual machine executes every transaction. Block production is one line of code: no validators, no gas prices, no reorgs.',
}
/** The train of blocks. */
export const TRAIN = { y: 1600, left: -45, right: 1565 }
/** Left of the town is a field where the world's memory is written on the ground. */
export const LEDGER = { x: -690, w: 595 }
export const WORLD_BOX = { x: -715, y: 40, w: 2300, h: 2075 }
/** The tables and the zones that every trade goes through. The helpers and the house solver stand to the right. */
export const TOWN = { x: WORLD_BOX.x, w: 1943 }

type Point = [number, number]
export interface Belt { a: string; b: string; path: Point[]; label: string; idle?: boolean; /** Where the label stands, 0 to 1. */ at?: number }
const belt = (a: string, b: string, label: string, ...path: Point[]): Belt => ({ a, b, label, path })

export const BELTS: Belt[] = [
  belt('wallet', 'cowswap', 'sign', [236, 195], [378, 195]),
  belt('cowswap', 'orderbook', 'quotes, orders', [466, 258], [466, 417]),
  { ...belt('watch-tower', 'orderbook', 'orders', [236, 476], [378, 476]), idle: true },
  { ...belt('watch-tower', 'composable', 'anything due?', [148, 535], [148, 1215]), idle: true },
  belt('orderbook', 'postgres', 'SQL', [554, 476], [695, 476]),
  belt('postgres', 'autopilot', 'NOTIFY, SQL', [871, 476], [1012, 476]),
  belt('orderbook', 'driver-bramble', 'quote?', [466, 535], [466, 700]),
  { ...belt('orderbook', 'driver-daisy', 'quote?', [500, 535], [500, 622], [1060, 622], [1060, 700]), at: 0.55 },
  belt('autopilot', 'driver-daisy', 'auction, bids', [1140, 535], [1140, 700]),
  { ...belt('autopilot', 'driver-bramble', 'auction, bids', [1100, 535], [1100, 588], [432, 588], [432, 700]), at: 0.6 },
  belt('driver-daisy', 'engine-daisy', 'solve', [1012, 754], [871, 754]),
  belt('driver-bramble', 'engine-bramble', 'solve', [554, 1000], [695, 1000]),
  belt('pool-indexer', 'driver-daisy', 'pools', [871, 865], [1012, 865]),
  belt('pool-indexer', 'driver-bramble', 'pools', [695, 865], [554, 865]),
  belt('driver-daisy', 'settlement', 'signed transaction', [1100, 1055], [1100, 1215]),
  { ...belt('driver-bramble', 'settlement', 'signed transaction', [466, 1055], [466, 1140], [1060, 1140], [1060, 1215]), at: 0.4 },
  { ...belt('autopilot', 'driver-buttercup', 'auction, bids', [1188, 505], [1240, 505], [1240, 1050], [1338, 1050]), at: 0.42 },
  { ...belt('orderbook', 'driver-buttercup', 'quote?', [534, 535], [534, 566], [1216, 566], [1216, 1100], [1338, 1100]), at: 0.4 },
  belt('driver-buttercup', 'engine-buttercup', 'solve', [1426, 1265], [1426, 1390]),
  { ...belt('pool-indexer', 'driver-buttercup', 'pools', [871, 840], [906, 840], [906, 1070], [1200, 1070], [1200, 1150], [1338, 1150]), at: 0.5 },
  belt('driver-buttercup', 'settlement', 'signed transaction', [1338, 1235], [1188, 1235]),
  belt('settlement', 'relayer', 'pull tokens', [1012, 1274], [871, 1274]),
  belt('settlement', 'pools', 'swap', [1012, 1452], [871, 1452]),
  belt('settlement', 'allowlist', 'may it settle?', [1012, 1363], [466, 1363], [466, 1393]),
  belt('settlement', 'chain', 'into a block', [1140, 1470], [1140, 1580]),
  { ...belt('chain', 'autopilot', 'events', [1262, 1580], [1262, 440], [1188, 440]), at: 0.42 },
  { ...belt('chain', 'pool-indexer', 'new block', [1262, 1580], [1262, 1115], [941, 1115], [941, 895], [871, 895]), at: 0.62 },
  belt('chain', 'wallet', 'balances', [-12, 1580], [-12, 199], [60, 199]),
  belt('chain', 'breaker', 'settlements', [500, 1620], [500, 1722]),
  belt('breaker', 'allowlist', 'removes the solver', [430, 1722], [430, 1511]),
  belt('breaker', 'validator', 'promise and delivery', [378, 1781], [236, 1781]),
  { ...belt('breaker', 'orderbook', 'what was promised?', [378, 1750], [307, 1750], [307, 505], [378, 505]), at: 0.3 },
  belt('chain', 'dune', 'every block', [783, 1620], [783, 1722]),
  { ...belt('queries', 'dune', 'SQL', [1012, 1781], [871, 1781]), idle: true },
  belt('dune', 'scheduler', 'weekly results', [783, 1840], [783, 1893], [1100, 1893], [1100, 1940]),
  { ...belt('scheduler', 'postgres', 'scores', [1188, 1999], [1208, 1999], [1208, 396], [783, 396], [783, 417]), at: 0.06 },
  belt('scheduler', 'analytics-db', 'loads', [1012, 1999], [871, 1999]),
  belt('analytics-db', 'payouts', 'weekly numbers', [695, 1999], [554, 1999]),
  belt('payouts', 'safe', 'proposes', [378, 1999], [236, 1999]),
  belt('safe', 'chain', 'pays', [60, 1999], [33, 1999], [33, 1620]),
]

/** Trips that change belts on the way. */
const VIA: Record<string, string> = {
  'chain>driver-daisy': 'settlement', 'chain>driver-bramble': 'settlement', 'chain>driver-buttercup': 'settlement',
}

/** The road between two buildings, or null if the message does not travel. */
export function route(from: string, to: string, site: string | null): Point[] | null {
  const direct = (a: string, b: string): Point[] | null => {
    const found = BELTS.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))
    return found ? (found.a === a ? found.path : [...found.path].reverse()) : null
  }
  const target = site ?? to
  const via = VIA[`${from}>${target}`]
  if (!via) return direct(from, target)
  const [one, two] = [direct(from, via), direct(via, target)]
  return one && two ? [...one, ...two] : null
}

/** The steps every trade goes through, by the titles the services give them. Other steps can come in between. */
export const ROAD = [
  'You place an order', 'Solvers answer with a price', 'You sign the order', 'The order book accepts the order', 'The auction opens', 'The best bid wins',
  'The winner signs a transaction', 'The contract decides', 'Everyone reads the result', 'The circuit breaker compares', 'The week ends, rewards are worked out',
]
