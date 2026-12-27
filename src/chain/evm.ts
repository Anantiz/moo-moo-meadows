// The toy blockchain: one EVM, no node, no network, no clock.
//
// Nothing here remembers "the current state". Every call names the state root it starts from
// and gets a new root back. Old roots stay readable, so going back in time is just using an
// older root. That is what makes undo exact.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createBlock } from '@ethereumjs/block'
import { Common, Hardfork, Mainnet } from '@ethereumjs/common'
import { MerkleStateManager } from '@ethereumjs/statemanager'
import { createTxFromRLP } from '@ethereumjs/tx'
import { bytesToHex, createAddressFromString, hexToBytes } from '@ethereumjs/util'
import { createVM, runTx, type VM } from '@ethereumjs/vm'
import {
  decodeErrorResult, decodeFunctionResult, encodeAbiParameters, encodeFunctionData,
  maxUint256, parseAbi, stringToHex, type Abi, type Hex,
} from 'viem'
import { ACCOUNTS, ALLOWLIST, COW, DAI, POOLS, SETTLEMENT, TOKENS, USDC, WETH } from './addresses.ts'

const require = createRequire(import.meta.url)
const artifact = (name: string) => require(`@cowprotocol/contracts/deployments/mainnet/${name}.json`)

export const settlementAbi = artifact('GPv2Settlement').abi as Abi
export const allowlistAbi = artifact('GPv2AllowListAuthentication_Implementation').abi as Abi
const toy = JSON.parse(readFileSync(new URL('../../build/toy-contracts.json', import.meta.url), 'utf8'))
export const tokenAbi = toy.ToyToken.abi as Abi
export const poolAbi = toy.ToyPool.abi as Abi

/** One call made while a transaction ran, in the order it happened. */
export interface TraceCall {
  depth: number
  from: Hex
  to: Hex | null
  input: Hex
  gasLimit: string
  delegate: boolean
  ok: boolean
}
export interface Log { address: Hex; topics: Hex[]; data: Hex; logIndex: number }
export interface Receipt {
  txHash: Hex
  from: Hex
  to: Hex
  input: Hex
  status: 'success' | 'reverted'
  revertReason: string | null
  gasUsed: string
  logs: Log[]
  trace: TraceCall[]
}
export interface BlockContext { number: number; timestamp: number }

const PANIC_OR_ERROR = parseAbi(['error Error(string)', 'error Panic(uint256)'])
const CREATE2_FACTORY = '0x4e59b44847b379578588920ca78fbf26c0b4956c'
const GENESIS_CALLER = '0x000000000000000000000000000000000000c0de'
const FACTORY_CODE = '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3'
const SALT = stringToHex('Mattresses in Berlin!', { size: 32 })

export class Evm {
  private readonly vm: VM
  private readonly state: MerkleStateManager
  private readonly common: Common
  private constructor(vm: VM, state: MerkleStateManager, common: Common) {
    this.vm = vm
    this.state = state
    this.common = common
  }

  static async create(): Promise<{ evm: Evm; genesisRoot: Hex }> {
    const common = new Common({ chain: Mainnet, hardfork: Hardfork.Shanghai })
    const state = new MerkleStateManager({ common })
    const evm = new Evm(await createVM({ common, stateManager: state }), state, common)
    return { evm, genesisRoot: await evm.genesis() }
  }

  /** Runs a signed transaction on top of `root`. */
  async transact(root: Hex, rawTx: Hex, block: BlockContext): Promise<{ root: Hex; receipt: Receipt }> {
    await this.load(root)
    const tx = createTxFromRLP(hexToBytes(rawTx), { common: this.common })
    const trace: TraceCall[] = []
    const open: TraceCall[] = []
    const before = (m: any, resolve?: () => void) => {
      const call: TraceCall = {
        depth: m.depth,
        from: m.caller.toString() as Hex,
        to: m.to ? (m.to.toString() as Hex) : null,
        input: bytesToHex(m.data),
        gasLimit: m.gasLimit.toString(),
        delegate: m.delegatecall,
        ok: false,
      }
      trace.push(call)
      open.push(call)
      resolve?.()
    }
    const after = (r: any, resolve?: () => void) => {
      open.pop()!.ok = r.execResult.exceptionError === undefined
      resolve?.()
    }
    const events = this.vm.evm.events!
    events.on('beforeMessage', before)
    events.on('afterMessage', after)
    try {
      const result = await runTx(this.vm, { tx, block: this.header(block) })
      const failed = result.execResult.exceptionError !== undefined
      return {
        root: await this.save(),
        receipt: {
          txHash: bytesToHex(tx.hash()),
          from: tx.getSenderAddress().toString() as Hex,
          to: tx.to!.toString() as Hex,
          input: bytesToHex(tx.data),
          status: failed ? 'reverted' : 'success',
          revertReason: failed ? revertReason(bytesToHex(result.execResult.returnValue), result.execResult.exceptionError!.error) : null,
          gasUsed: result.totalGasSpent.toString(),
          logs: (result.execResult.logs ?? []).map(([address, topics, data], logIndex) => ({
            address: bytesToHex(address),
            topics: topics.map((t) => bytesToHex(t)),
            data: bytesToHex(data),
            logIndex,
          })),
          trace,
        },
      }
    } finally {
      events.off('beforeMessage', before)
      events.off('afterMessage', after)
    }
  }

  /** A read-only call. Whatever it changes is thrown away. */
  async call(root: Hex, block: BlockContext, req: { from?: Hex; to: Hex; data: Hex }): Promise<{ ok: boolean; data: Hex; error: string | null }> {
    await this.load(root)
    await this.state.checkpoint()
    try {
      const { execResult } = await this.vm.evm.runCall({
        caller: createAddressFromString(req.from ?? '0x0000000000000000000000000000000000000000'),
        to: createAddressFromString(req.to),
        data: hexToBytes(req.data),
        gasLimit: 30_000_000n,
        block: this.header(block),
      })
      const data = bytesToHex(execResult.returnValue)
      return execResult.exceptionError
        ? { ok: false, data, error: revertReason(data, execResult.exceptionError.error) }
        : { ok: true, data, error: null }
    } finally {
      await this.state.revert()
    }
  }

  async nonce(root: Hex, address: Hex): Promise<number> {
    await this.load(root)
    return Number((await this.state.getAccount(createAddressFromString(address)))?.nonce ?? 0n)
  }

  private header({ number, timestamp }: BlockContext) {
    return createBlock({ header: { number, timestamp, gasLimit: 30_000_000n, baseFeePerGas: 0n } }, { common: this.common })
  }
  private async load(root: Hex) {
    await this.state.setStateRoot(hexToBytes(root), true)
  }
  private async save(): Promise<Hex> {
    await this.state.flush()
    return bytesToHex(await this.state.getStateRoot())
  }

  /**
   * Block zero. CoW's contracts are created by running their real mainnet creation code through
   * the same factory with the same salt and arguments, so they come out at their mainnet
   * addresses, byte for byte. The tokens and pools are ours, placed at fixed addresses.
   */
  private async genesis(): Promise<Hex> {
    const sm = this.state
    const at = createAddressFromString
    const exec = async (to: Hex, data: Hex, caller: Hex = GENESIS_CALLER) => {
      const r = await this.vm.evm.runCall({ caller: at(caller), to: at(to), data: hexToBytes(data), gasLimit: 30_000_000n, block: this.header({ number: 1, timestamp: 1 }) })
      if (r.execResult.exceptionError) throw new Error(`genesis call to ${to} failed: ${revertReason(bytesToHex(r.execResult.returnValue), r.execResult.exceptionError.error)}`)
      return bytesToHex(r.execResult.returnValue)
    }
    await sm.checkpoint()
    await sm.putCode(at(CREATE2_FACTORY), hexToBytes(FACTORY_CODE))

    for (const name of ['GPv2AllowListAuthentication_Implementation', 'GPv2AllowListAuthentication_Proxy', 'GPv2Settlement']) {
      const { abi, bytecode, args, address } = artifact(name)
      const inputs = (abi as any[]).find((x) => x.type === 'constructor')?.inputs ?? []
      const code = `${SALT}${bytecode.slice(2)}${encodeAbiParameters(inputs, args).slice(2)}` as Hex
      await exec(CREATE2_FACTORY, code)
      if (!(await sm.getCode(at(address))).length) throw new Error(`${name} did not land at its mainnet address ${address}`)
    }

    for (const [token, { symbol, decimals }] of Object.entries(TOKENS)) {
      await sm.putCode(at(token), hexToBytes(toy.ToyToken.code))
      await exec(token as Hex, encodeFunctionData({ abi: tokenAbi, functionName: 'init', args: [symbol, decimals] }))
    }
    const mint = (token: Hex, to: Hex, whole: number) => exec(token, encodeFunctionData({ abi: tokenAbi, functionName: 'mint', args: [to, BigInt(whole) * 10n ** BigInt(TOKENS[token]!.decimals)] }))
    const approve = (token: Hex, spender: Hex, owner: Hex) => exec(token, encodeFunctionData({ abi: tokenAbi, functionName: 'approve', args: [spender, maxUint256] }), owner)
    for (const { address, tokens, holds, feeBps } of POOLS) {
      await sm.putCode(at(address), hexToBytes(toy.ToyPool.code))
      await exec(address, encodeFunctionData({ abi: poolAbi, functionName: 'init', args: [...tokens, feeBps] }))
      for (const i of [0, 1] as const) {
        await mint(tokens[i], address, holds[i])
        // A solver normally sends this approval inside its first settlement. Done once here instead.
        await approve(tokens[i], address, SETTLEMENT)
      }
    }

    const relayer = decodeFunctionResult({ abi: settlementAbi, functionName: 'vaultRelayer', data: await exec(SETTLEMENT, encodeFunctionData({ abi: settlementAbi, functionName: 'vaultRelayer' })) }) as Hex
    const purse = (weth: number, usdc: number, cow: number, dai: number): [Hex, number][] => [[WETH, weth], [USDC, usdc], [COW, cow], [DAI, dai]]
    const rich = purse(150, 400_000, 1_000_000, 400_000)
    for (const [who, holds] of [[ACCOUNTS.user, purse(5, 1_000, 20_000, 1_000)], [ACCOUNTS.goat, rich], [ACCOUNTS.hen, rich], [ACCOUNTS.duck, rich]] as const)
      for (const [token, whole] of holds) {
        await mint(token, who.address, whole)
        await approve(token, relayer, who.address)
      }
    // The buffers: fees of earlier trades that still lie in the settlement contract. They absorb small slippage.
    for (const [token, whole] of purse(2, 6_000, 20_000, 6_000)) await mint(token, SETTLEMENT, whole)
    await mint(COW, ACCOUNTS.safe.address, 1_000_000)

    // The mainnet deployment names CoW's multisig as manager. Hand that role to the toy breaker.
    const originalManager = artifact('GPv2AllowListAuthentication_Proxy').args[1] as Hex
    for (const solver of [ACCOUNTS.daisy, ACCOUNTS.bramble, ACCOUNTS.buttercup])
      await exec(ALLOWLIST, encodeFunctionData({ abi: allowlistAbi, functionName: 'addSolver', args: [solver.address] }), originalManager)
    await exec(ALLOWLIST, encodeFunctionData({ abi: allowlistAbi, functionName: 'setManager', args: [ACCOUNTS.breaker.address] }), originalManager)

    await sm.commit()
    return this.save()
  }
}

function revertReason(data: Hex, fallback: string): string {
  try {
    const { args } = decodeErrorResult({ abi: PANIC_OR_ERROR, data })
    return String(args[0])
  } catch {
    return fallback
  }
}
