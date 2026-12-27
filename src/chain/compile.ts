// Compiles the two invented contracts. CoW's own contracts are never compiled here:
// their bytecode comes ready-made from the pinned @cowprotocol/contracts package.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'

const NAMES = ['ToyToken', 'ToyPool']
const root = new URL('../../', import.meta.url)

export function compileToyContracts(): void {
  const solc = createRequire(import.meta.url)('solc')
  const sources = Object.fromEntries(
    NAMES.map((n) => [n, { content: readFileSync(new URL(`src/chain/contracts/${n}.sol`, root), 'utf8') }]),
  )
  const input = {
    language: 'Solidity',
    sources,
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'paris',
      outputSelection: { '*': { '*': ['abi', 'evm.deployedBytecode.object'] } },
    },
  }
  const out = JSON.parse(solc.compile(JSON.stringify(input)))
  const errors = (out.errors ?? []).filter((e: any) => e.severity === 'error')
  if (errors.length) throw new Error(errors.map((e: any) => e.formattedMessage).join('\n'))
  const built = Object.fromEntries(
    NAMES.map((n) => {
      const c = out.contracts[n][n]
      return [n, { abi: c.abi, code: `0x${c.evm.deployedBytecode.object}` }]
    }),
  )
  mkdirSync(new URL('build/', root), { recursive: true })
  writeFileSync(new URL('build/toy-contracts.json', root), JSON.stringify(built))
}
