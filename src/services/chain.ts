// The blockchain as the services see it: a mempool, a block every 12 seconds, and listeners.
// The contracts themselves run in src/chain/evm.ts.
import { keccak256, parseTransaction, stringToHex, type Hex } from 'viem'
import { ACCOUNTS, ALLOWLIST, COW, LABELS, POOLS, SETTLEMENT, TRADERS, type Trader } from '../chain/addresses.ts'
import { decodeLog, decodeSettle, type DecodedLog, type SettleCall } from '../chain/decode.ts'
import type { Evm, Receipt } from '../chain/evm.ts'
import type { Context, Service } from '../kernel/types.ts'
import { blockNo, amount, does, driverOf, listing, plural, SOLVERS } from './common.ts'

export const BLOCK_MS = 12_000

export interface MinedTx extends Omit<Receipt, 'logs'> { method: string; logs: DecodedLog[]; settle: SettleCall | null }
interface Block { number: number; timestamp: number; hash: string; stateRoot: Hex; transactions: MinedTx[] }
export interface ChainState {
  /** Sums up every balance and every contract. An older root is an older chain. */
  stateRoot: Hex
  height: number
  mempool: { hash: Hex; raw: Hex; from: string; to: string; method: string }[]
  building: { number: number; timestamp: number; transactions: MinedTx[] } | null
  blocks: Block[]
}

const who = (address: string) => LABELS[address] ?? 'somebody'

export const makeChain = (evm: Evm): Service<ChainState> => ({
  id: 'chain',
  init: (g) => ({
    stateRoot: g.stateRoot as Hex, height: g.block, mempool: [], building: null,
    blocks: [{ number: g.block, timestamp: g.now / 1000, hash: blockHash(g.block, g.stateRoot), stateRoot: g.stateRoot as Hex, transactions: [] }],
  }),
  async handle(state, ctx) {
    const { message: m } = ctx
    if (m.name === 'eth_sendRawTransaction') {
      const { raw, method, from, to } = m.body
      if (parseTransaction(raw).to?.toLowerCase() !== to) throw new Error('transaction does not match its description')
      state.mempool.push({ hash: keccak256(raw), raw, from, to, method })
      return ctx.say(`A signed transaction from ${who(from)} waits for the next block.`, 'From here on it is public, and nobody can change it.')
    }
    if (m.name === 'slot') {
      ctx.timer(BLOCK_MS, 'slot')
      state.building = { number: state.height + 1, timestamp: ctx.now / 1000, transactions: [] }
      if (!state.mempool.length) return seal(state, ctx)
      ctx.timer(0, 'execute')
      return ctx.say(`Time for block ${blockNo(state.height + 1)}. ${plural(state.mempool.length, 'transaction')} will go in.`)
    }
    if (m.name === 'execute') {
      const tx = state.mempool.shift()!
      const block = state.building!
      const { root, receipt } = await evm.transact(state.stateRoot, tx.raw, block)
      state.stateRoot = root
      const mined: MinedTx = { ...receipt, method: tx.method, logs: receipt.logs.map(decodeLog), settle: tx.to === SETTLEMENT ? decodeSettle(receipt.input) : null }
      block.transactions.push(mined)
      ctx.timer(0, state.mempool.length ? 'execute' : 'seal')
      return describe(mined, ctx)
    }
    if (m.name === 'seal') return seal(state, ctx)
  },
  face: (s) => ({
    doing: s.building ? `making block ${blockNo(s.building.number)}` : `block ${blockNo(s.height)}`,
    facts: [['height', String(s.height)], ['waiting transactions', String(s.mempool.length)], ['state', `${s.stateRoot.slice(0, 12)}…`]],
  }),
})

function describe(tx: MinedTx, ctx: Context) {
  if (tx.to === SETTLEMENT) {
    ctx.milestone('The contract decides')
    if (tx.status === 'reverted')
      return ctx.say(
        `The settlement contract refuses ${who(tx.from)}'s transaction: "${tx.revertReason}". Everything it did is undone.`,
        tx.revertReason?.includes('limit') ? 'The minimum you signed is enforced by the contract itself. Nobody can go below it.'
          : tx.revertReason?.startsWith('pool') ? 'An earlier transaction in this block already used that pool, so its price was no longer the one the solver counted on. The orders go to the next auction.'
          : 'The contract itself checks who may settle.',
      )
    const trades = tx.logs.filter((l) => l.event === 'Trade')
    const [trade] = trades
    const alone = trades.length === 1 && who(trade!.args.owner) === 'You'
    const swaps = tx.logs.filter((l) => l.event === 'Swap').length
    return ctx.say(
      alone
        ? `The settlement contract accepts ${who(tx.from)}'s transaction. ${amount(trade!.args.sellAmount, trade!.args.sellToken)} out of your wallet, ${amount(trade!.args.buyAmount, trade!.args.buyToken)} in.`
        : `The settlement contract accepts ${who(tx.from)}'s transaction, with ${plural(trades.length, 'order')} and ${swaps ? plural(swaps, 'pool swap') : 'no pool at all'}: ${listing(trades.map((t) => `${does(t.args.owner, 'get')} ${amount(t.args.buyAmount, t.args.buyToken)}`))}.`,
      alone
        ? 'It checked the solver, your signature and your minimum. It did not check the bid: the contract is never told what was promised.'
        : 'All of it happens at once or not at all. It checked the solver, every signature and every minimum. It never heard of the bid.',
    )
  }
  if (tx.to === ALLOWLIST) {
    const removed = tx.logs.find((l) => l.event === 'SolverRemoved')
    if (removed) ctx.milestone('The solver loses its place')
    return ctx.say(removed ? `${who(removed.args.solver)} is taken off the solver allowlist.` : 'The allowlist changed.', 'From now on the settlement contract refuses every transaction it sends.')
  }
  const transfer = tx.logs.find((l) => l.event === 'Transfer')
  if (tx.from === ACCOUNTS.safe.address.toLowerCase()) ctx.milestone('The reward arrives')
  ctx.say(transfer ? `${who(tx.from)} sends ${amount(transfer.args.value, transfer.address, 4)} to ${who(transfer.args.to)}.` : 'A transaction is executed.')
}

function seal(state: ChainState, ctx: Context) {
  const { number, timestamp, transactions } = state.building!
  const hash = blockHash(number, state.stateRoot)
  state.blocks.push({ number, timestamp, hash, stateRoot: state.stateRoot, transactions })
  state.height = number
  state.building = null

  // Tell the listeners. Each gets what it would have asked the node for.
  const head = { number, timestamp, hash }
  const settled = transactions.filter((t) => t.to === SETTLEMENT && t.status === 'success')
  const settlements = settled.map((t) => ({ txHash: t.txHash, gasUsed: t.gasUsed, call: t.settle!, logs: t.logs }))
  const logs = transactions.flatMap((t) => t.logs)
  const moves = (address: string, token?: string) => logs.filter((l) => l.event === 'Transfer' && (!token || l.address === token) && [l.args.from, l.args.to].includes(address))
  const tell = (to: string, body: any, delay: number) => ctx.send(to, 'block', transactions.length ? 'new block' : 'empty block', { ...head, ...body }, { delay })

  for (const solver of SOLVERS) {
    const address = ACCOUNTS[solver].address.toLowerCase()
    for (const t of transactions.filter((t) => t.from === address && t.settle))
      tell(driverOf(solver), { receipt: { txHash: t.txHash, status: t.status, revertReason: t.revertReason, blockNumber: number, auctionId: t.settle!.auctionId } }, 120)
    const cow = moves(address, COW).reduce((s, l) => s + BigInt(l.args.value), 0n)
    if (cow > 0n) tell(driverOf(solver), { cowReceived: cow.toString() }, 900)
  }
  const moved = (Object.keys(TRADERS) as Trader[]).filter((t) => moves(ACCOUNTS[t].address.toLowerCase()).length)
  if (moved.length) tell('wallet', { moved }, 200)
  tell('autopilot', { settlements }, 250)
  if (logs.some((l) => l.event === 'Swap' && POOLS.some((p) => p.address === l.address))) tell('pool-indexer', {}, 300)
  for (const s of settlements) {
    const { trace } = settled.find((t) => t.txHash === s.txHash)!
    tell('breaker', { settlement: s, trace }, 1500)
  }
  if (transactions.length) tell('dune', { transactions: transactions.map(({ trace, input, ...t }) => t) }, 2500)
  ctx.say(transactions.length ? `Block ${blockNo(number)} is sealed with ${plural(transactions.length, 'transaction')}. Everyone who is listening hears about it.` : `Block ${blockNo(number)} passes, empty.`)
}

/** Invented: a real block hash covers a header this toy chain does not have. */
const blockHash = (number: number, root: string) => keccak256(stringToHex(`${number}:${root}`))
