// Writes down what a message is in the words of a developer: the request as it would go over the
// wire, one line on what is in it, and everything that happened when it arrived.
//
// `CONTENT` holds the one-liners. A message without one still gets a line, made of its first
// fields, so nothing breaks when a new kind of message appears.
import { decodeFunctionData, parseAbi, type Abi } from 'viem'
import { LABELS, TOKENS } from './chain/addresses.ts'
import { plain } from './chain/decode.ts'
import { allowlistAbi, poolAbi, settlementAbi, tokenAbi, type TraceCall } from './chain/evm.ts'
import { diff } from './kernel/kernel.ts'
import type { Frame } from './kernel/timeline.ts'
import type { Message } from './kernel/types.ts'
import { CONTRACT_PLACES, realOf } from './real.ts'
import type { ChainState } from './services/chain.ts'
import { BEHAVIOURS } from './services/solvers.ts'
import { STRATEGIES, type Strategy } from './solver/strategies.ts'
import { amount, blockNo, plural, short, type Statement } from './services/common.ts'

const name = (address: string) => LABELS[address?.toLowerCase()] ?? short(address)
const solverOf = (id: string) => id.replace(/^(driver|engine)-/, '')
const trade = (o: any) => `sell ${amount(o.sellAmount, o.sellToken)} for at least ${amount(o.buyAmount, o.buyToken)}`

const QUESTIONS: Record<string, string> = {
  solvable_orders: 'Which orders can be traded now?', order_with_trades: 'How is this order doing?',
  competition_by_tx: 'Which auction does this transaction belong to?', scores_by_block_range: 'All scores of the week, please.',
}
const sqlContent = (list: Statement[]) => list.map((s) =>
  s.op === 'query' ? QUESTIONS[s.query] ?? s.query
  : s.op === 'update' ? `update ${s.table}: ${Object.entries(s.set).map(([k, v]) => `${k} = ${v}`).join(', ')}`
  : `${plural(s.rows.length, 'row')} for ${s.table}`).join(', ')

/** What is in the box, in one line. Requests by name; answers as `answer <name>`. */
const CONTENT: Record<string, (b: any, m: Message) => string> = {
  'click Swap': (b) => `Sell ${amount(b.sellAmount, b.sellToken)} for ${TOKENS[b.buyToken]!.symbol}. Accept up to ${b.slippageBps / 100}% less than the quote.`,
  'POST /api/v1/quote': (b) => `What would I get for ${amount(b.sellAmountBeforeFee, b.sellToken)}, in ${TOKENS[b.buyToken]!.symbol}?`,
  'answer POST /api/v1/quote': (b) => `About ${amount(b.quote.buyAmount, b.quote.buyToken)}. This is quote no. ${b.id}.`,
  'GET /quote': (b) => `What would you give for ${amount(b.amount, b.sellToken)}, in ${TOKENS[b.buyToken]!.symbol}?`,
  'answer GET /quote': (b) => `${pair(b.clearingPrices)}. A rough price, not a promise.`,
  'answer POST /settle': (b) => `Done: block ${blockNo(b.blockNumber)}, transaction ${short(b.txHash)}`,
  'POST /settle': (b) => `You won auction ${b.auctionId}. Settle your solution ${b.solutionId} by block ${blockNo(b.submissionDeadlineLatestBlock)}.`,
  eth_signTypedData_v4: (b) => `Please sign: ${trade(b.message)}`,
  'answer eth_signTypedData_v4': (b) => `Signed: ${short(b.signature)}`,
  'POST /api/v1/orders': (b) => `A signed order: ${trade(b)}`,
  'answer POST /api/v1/orders': (b) => `Accepted. The order's id is ${short(b)}.`,
  'NOTIFY new_order': (b) => `There is a new order: ${short(b.payload)}`,
  'all bids are in': () => 'Everyone has answered. Time to choose.',
  slot: () => '12 seconds have passed. Time for the next block.',
  execute: () => 'Run the next waiting transaction.',
  seal: () => 'Close the block and tell everyone.',
  'empty block': (b) => `Block ${blockNo(b.number)}. Nothing in it.`,
  'new block': (b) =>
    b.receipt ? `Your transaction is in block ${blockNo(b.number)}: ${b.receipt.status === 'success' ? 'it went through' : `refused, "${b.receipt.revertReason}"`}`
    : b.cowReceived ? `${amount(b.cowReceived, '0xdef1ca1fb7fbcdc777520aa7f396b4e015f497ab', 4)} has arrived.`
    : b.transactions ? `Block ${blockNo(b.number)} with ${plural(b.transactions.length, 'transaction')} and all events.`
    : b.settlements ? `Block ${blockNo(b.number)} with ${plural(b.settlements.length, 'settlement')}.`
    : b.settlement ? `Block ${blockNo(b.number)} settles auction ${b.settlement.call.auctionId}.`
    : `Block ${blockNo(b.number)} touched something of yours.`,
  pools: (b) => `The pools after block ${blockNo(b.block)}: ${b.pools.map((p: any) => `${name(p.address)} ${Object.entries(p.reserves).map(([t, v]) => amount(v as string, t, 0)).join(' + ')}`).join('; ')}`,
  'GET /api/v2/solver_competition/by_tx_hash/{tx_hash}': (b) => `What was promised for transaction ${short(b.tx_hash)}?`,
  'answer GET /api/v2/solver_competition/by_tx_hash/{tx_hash}': (b) => `Auction ${b.auctionId}: ${b.solutions.map((s: any) => `${name(s.solverAddress)}${s.isWinner ? ' (won)' : ''}`).join(', ')}, with every promised amount.`,
  'place intents': (b) => `${plural(b.intents.length, 'intent')}: ${b.intents.map(trade).join('; ')}`,
  'set strategies': (b) => (b.strategies.length ? `Allowed from now on: ${b.strategies.map((s: Strategy) => STRATEGIES[s].title).join(', ')}` : 'No strategy is allowed from now on.'),
  inspect: (b) => {
    const said = new Map<string, any>(b.offchain.trades.map((t: any) => [t.order_uid ?? t.uid, t]))
    return `${b.onchain.trades.map((real: any, i: number) => {
      const s = said.get(real.order_uid ?? real.uid) ?? b.offchain.trades[i]
      return `Promised ${s ? amount(s.buy_amount, real.buy_token) : 'nothing'}, delivered ${amount(real.buy_amount, real.buy_token)}`
    }).join('; ')}. Is that right?`
  },
  'answer inspect': (b) => (b.valid ? 'Valid: all checks pass.' : `Invalid: ${b.error}`),
  'check the order': (b) => `How is order ${short(b.uid)} doing?`,
  'GET /api/v1/orders/{uid}': (b) => `How is order ${short(b.uid)} doing?`,
  'answer GET /api/v1/orders/{uid}': (b) => (b.status === 'fulfilled' ? `Filled. You received ${amount(b.executedBuyAmount, b.buyToken)}.` : `The order is ${b.status}.`),
  'the week is over': () => 'Collect the numbers and pay the solvers.',
  'run query: weekly settlements': (b) => `Who settled what from block ${blockNo(b.from)} to ${blockNo(b.to)}?`,
  'answer run query: weekly settlements': (b) => b.rows.map((r: any) => `${name(r.solver)}: ${plural(r.settlements, 'settlement')}`).join(', '),
  'set behaviour': (b, m) => `${solverOf(m.to)}, from now on: ${BEHAVIOURS[b.behaviour as keyof typeof BEHAVIOURS]}`,
  'propose transfers': (b) => b.transfers.map((t: any) => `${amount(t.amount, t.token, 4)} to ${name(t.to)}`).join(', '),
}
function pair(prices: Record<string, string>): string {
  const [[a, forA], [b, forB]] = Object.entries(prices) as [[string, string], [string, string]]
  return `${amount(forA, b)} for ${amount(forB, a)}`
}
function content(m: Message): string {
  const { body: b } = m
  if (m.status !== null && m.status >= 400) return `Refused: ${b.description ?? b.errorType ?? m.status}`
  if (m.name === 'POST /solve' && m.kind === 'http')
    return m.to.startsWith('engine') ? `${plural(b.orders.length, 'order')} and ${plural(b.liquidity.length, 'pool')}. What is the best route?` : `Auction ${b.id} with ${plural(b.orders.length, 'order')}. What do you bid?`
  if (m.name === 'POST /solve' && m.kind === 'reply') {
    if (!b.solutions.length) return 'No solution.'
    if (m.from.startsWith('engine')) return b.solutions.map((s: any) => s.interactions?.length ? s.interactions.map((i: any) => `${amount(i.inputAmount, i.inputToken)} in, ${amount(i.outputAmount, i.outputToken)} out`).join('; ') : `${plural(s.trades.length, 'order')} matched without a pool`).join('. ')
    return `My bid: ${b.solutions.map((s: any) => Object.values(s.orders).map((o: any) => amount(o.executedBuy, o.buyToken)).join(' + ')).join('. Or: ')}`
  }
  if (m.name === 'eth_sendRawTransaction') return `A transaction signed by ${name(b.from)}: call ${b.method}() on ${name(b.to)}.`
  if (m.kind === 'sql' && b.statements) return sqlContent(b.statements)
  if (m.kind === 'sql' && b.scores) return `This week: ${plural(b.scores.length, 'auction')}, with scores and what happened on-chain.`
  if (m.kind === 'reply' && b?.results) {
    const written = b.results.reduce((n: number, r: any) => n + (r?.inserted ?? r?.updated ?? 0), 0)
    return written ? `${plural(written, 'row')} written.` : b.results.map((r: any) => (r === null ? 'Nothing found.' : Array.isArray(r) ? `${plural(r.length, 'result')}.` : 'Found.')).join(' ')
  }
  return CONTENT[m.kind === 'reply' ? `answer ${m.name}` : m.name]?.(b, m) ?? fields(b)
}
const fields = (b: any) => (b && typeof b === 'object' ? Object.entries(b).filter(([, v]) => v === null || typeof v !== 'object').slice(0, 3).map(([k, v]) => `${k}: ${String(v).slice(0, 30)}`).join(', ') : b === null ? '' : String(b))

const overHttp = (m: Message) => /^[A-Z]+ \//.test(m.name)

/** For the box on the map. */
export function card(m: Message): { title: string; gist: string } {
  const title = m.kind === 'reply' ? `answer${overHttp(m) ? ` ${m.status}` : ''} · ${m.name}` : m.kind === 'timer' ? `alarm · ${m.name}` : m.kind === 'player' ? `you · ${m.name}` : m.kind === 'block' ? 'new block' : m.name
  let gist = ''
  try { gist = content(m) } catch { gist = fields(m.body) }
  return { title, gist }
}

/** The request as the real thing would send it. */
export function wire(m: Message): string {
  const { body: b } = m
  const [verb, path = ''] = m.name.split(' ')
  const host = (to: string) => (to === 'orderbook' ? 'https://api.cow.fi/mainnet' : to.startsWith('driver-') ? `http://driver/${solverOf(to)}` : to.startsWith('engine-') ? `http://${solverOf(to)}-engine` : `http://${to}`)
  if (m.kind === 'http') {
    if (m.name === 'inspect') return 'circuit_breaker_validator.check_tx.inspect(onchain_data, offchain_data)'
    if (m.name === 'pools') return `GET http://pool-indexer/api/v1/mainnet/uniswap/v3/pools`
    if (!/^[A-Z]+$/.test(verb!)) return `${host(m.to)}: ${m.name}`
    const filled = path.replace(/\{(\w+)\}/g, (_, k) => String(b?.[k] ?? k))
    const query = verb === 'GET' && path === '/quote' ? `?${Object.entries(b).map(([k, v]) => `${k}=${v}`).join('&')}` : ''
    return `${verb} ${host(m.to)}${filled}${query}`
  }
  if (m.kind === 'reply') return overHttp(m) ? `HTTP ${m.status}, in answer to ${m.name}` : `answer to ${m.name}`
  if (m.kind === 'sql') return (b.statements as Statement[] | undefined)?.map((s) => s.sql).join('; ') ?? m.name
  if (m.kind === 'notify') return `NOTIFY ${b.channel}, '${String(b.payload).replace(/^0x/, '')}'`
  if (m.kind === 'rpc') return JSON.stringify({ jsonrpc: '2.0', id: m.id, method: m.name, params: [b.raw ?? b] })
  if (m.kind === 'block') return JSON.stringify({ jsonrpc: '2.0', method: 'eth_subscription', params: { subscription: 'newHeads', result: { number: `0x${b.number.toString(16)}`, hash: b.hash, timestamp: `0x${b.timestamp.toString(16)}` } } })
  if (m.kind === 'timer') return `timer fires: ${m.name}`
  return `you: ${m.name}`
}

/** A message as its sender writes it down, before anybody has received it. */
export const sentLine = (m: Message) => ({
  now: m.sentAt, milestone: null, from: m.from, to: m.to, site: m.site, kind: m.kind, name: m.name, status: overHttp(m) ? m.status : null,
  wire: wire(m), ...card(m), place: realOf(m).places[0] ?? null,
})

/** One line of the log. A frame never changes, so its line is written once. */
export function line(frame: Frame) {
  let known = lines.get(frame)
  if (!known) lines.set(frame, known = write(frame))
  return known
}
const lines = new WeakMap<Frame, ReturnType<typeof write>>()
function write(frame: Frame) {
  const { message: m, ...t } = frame.tick!
  const tx = ran(frame)
  return {
    ...sentLine(m), now: t.now, milestone: t.milestone, lesson: t.lesson,
    ...(tx && {
      wire: `${name(tx.to)}.${tx.method}(${decodeCall(tx.input).args.map((a) => (Array.isArray(a) ? `[${a.length}]` : String(a))).join(', ')})`,
      gist: `The transaction of ${name(tx.from)} runs: ${plural(tx.trace.length, 'call')}, ${plural(tx.logs.length, 'event')}. ${tx.status === 'success' ? 'It goes through.' : `Refused: "${tx.revertReason}"`}`,
    }),
  }
}
/** The transaction that this tick executed, if it did. */
const ran = ({ tick, world }: Frame) => (tick!.message.name === 'execute' ? (world.services.chain as ChainState).building?.transactions.at(-1) : undefined)

/** Everything there is to know about one tick. */
export function detail(frames: Frame[], n: number) {
  const { tick, world } = frames[n]!
  const { message, service, headline, lesson, reads, sent } = tick!
  const tx = ran(frames[n]!)
  return {
    ...line(frames[n]!), n, headline, lesson, service, message, real: realOf(message),
    reads: reads.map((r) => ({ ...r, contract: name(r.to) })),
    changes: diff(frames[n - 1]!.world.services[service], world.services[service]),
    sent: sent.map((m) => ({ id: m.id, to: m.to, site: m.site, kind: m.kind, wire: wire(m), delay: m.arrivesAt - m.sentAt, ...card(m) })),
    calls: tx ? tx.trace.map(readable) : [],
    logs: tx?.logs ?? [],
    outcome: tx ? { status: tx.status, revertReason: tx.revertReason, gasUsed: tx.gasUsed, txHash: tx.txHash } : null,
  }
}

// ---- Calls between contracts.

const ABIS = [settlementAbi, allowlistAbi, poolAbi, tokenAbi, parseAbi(['function transferFromAccounts((address account, address token, uint256 amount, bytes32 balance)[] transfers)'])] as Abi[]
function decodeCall(input: string): { name: string; args: any[] } {
  for (const abi of ABIS) try {
    const { functionName, args } = decodeFunctionData({ abi, data: input as `0x${string}` })
    return { name: functionName, args: plain(args ?? []) }
  } catch { /* not in this one */ }
  return { name: input.length > 2 ? input.slice(0, 10) : 'plain transfer', args: [] }
}
export function readable(c: TraceCall) {
  const precompile = c.to && /^0x0{38}0[1-9a]$/.test(c.to)
  const { name: call, args } = precompile ? { name: 'ecrecover', args: [] } : decodeCall(c.input)
  // Numbers sent to a token contract are amounts of that token.
  const token = c.to && c.to in TOKENS ? c.to : call === 'swap' && typeof args[0] === 'string' && args[0] in TOKENS ? args[0] : null
  const brief = args.map((a, i) => (token && typeof a === 'string' && /^\d+$/.test(a) && (call !== 'swap' || i === 1) ? amount(a, token) : typeof a === 'string' ? (LABELS[a] ?? (a.length > 24 ? short(a) : a)) : Array.isArray(a) ? `[${a.length}]` : typeof a === 'object' ? '{…}' : String(a))).join(', ')
  return { depth: c.depth, from: name(c.from), to: precompile ? 'the EVM itself' : c.to ? name(c.to) : 'new contract', call, args: brief, delegate: c.delegate, ok: c.ok, place: CONTRACT_PLACES[call] ?? null }
}
