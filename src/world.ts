// Puts the pieces together: block zero, every service in its starting state, and the clocks.
import { Evm } from './chain/evm.ts'
import { Kernel, type Read } from './kernel/kernel.ts'
import type { Genesis, Message, Service, World } from './kernel/types.ts'
import { accountingServices, PERIOD_MS } from './services/accounting.ts'
import { autopilot } from './services/autopilot.ts'
import { BLOCK_MS, makeChain, type ChainState } from './services/chain.ts'
import { postgres } from './services/database.ts'
import type { Solver } from './services/common.ts'
import { orderbook } from './services/orderbook.ts'
import { breaker, makeValidator } from './services/oversight.ts'
import { readPools, solverServices, type Pool } from './services/solvers.ts'
import { cowswap, wallet } from './services/users.ts'
import { Validator } from './validator/bridge.ts'

/** Tuesday 5 January 2027, midnight UTC: the start of an accounting week. */
const START = Date.UTC(2027, 0, 5)
const START_BLOCK = 24_000_000

export interface Setup { kernel: Kernel; services: Map<string, Service>; genesis: World; /** The same start with other solvers in play. */ startWith: (drivers: Solver[]) => World; validator: Validator; read: Read; readPools: (world: World) => Promise<Pool[]> }

export async function createSetup(): Promise<Setup> {
  const { evm, genesisRoot } = await Evm.create()
  const validator = new Validator()
  const list: Service[] = [wallet, cowswap, orderbook, postgres, autopilot, ...solverServices, makeChain(evm), breaker, makeValidator(validator), ...accountingServices]

  const read: Read = (world, call) => {
    const chain = world.services.chain as ChainState
    // Asked of the latest block, answered as if in the next one: that is where a transaction would land.
    return evm.call(chain.stateRoot, { number: chain.height + 1, timestamp: Math.floor(world.now / 1000) }, call as any)
  }
  const g: Genesis = {
    now: START, block: START_BLOCK, stateRoot: genesisRoot,
    read: (call) => evm.call(genesisRoot, { number: START_BLOCK, timestamp: START / 1000 }, call as any),
  }
  const states: Record<string, any> = {}
  for (const s of list) states[s.id] = await s.init(g)

  const clock = (id: number, to: string, name: string, delay: number): Message => ({
    id, from: to, to, kind: 'timer', name, body: null, status: null, replyTo: null, cause: 0, sentAt: START, arrivesAt: START + delay, site: null,
  })
  const genesis: World = {
    tick: 0, now: START, nextMessageId: 3, services: states,
    queue: [clock(1, 'chain', 'slot', BLOCK_MS), clock(2, 'scheduler', 'the week is over', PERIOD_MS)],
  }
  // Who takes part is configuration, written in the state of the three services that need to know.
  const startWith = (drivers: Solver[]): World => ({
    ...genesis, services: { ...states, ...Object.fromEntries(['orderbook', 'autopilot', 'pool-indexer'].map((id) => [id, { ...states[id], drivers }])) },
  })
  return { startWith, kernel: new Kernel(list, read), services: new Map(list.map((s) => [s.id, s])), genesis, validator, read, readPools: (world) => readPools((_, call) => read(world, call)) }
}
