// Compares every message that has a public schema with CoW's own openapi.yml files (vendor/services).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Ajv } from 'ajv'
import { parse } from 'yaml'
import type { Message } from '../src/kernel/types.ts'
import { ALL } from '../src/solver/strategies.ts'
import { intentsOf, open, until } from './helpers.ts'

const root = new URL('../', import.meta.url)
if (!existsSync(new URL('vendor/services/crates', root))) execFileSync('git', ['submodule', 'update', '--init', '--checkout', '--depth', '1', 'vendor/services'], { cwd: root })
const ajv = new Ajv({ strict: false, validateFormats: false, allErrors: true })
const docs: Record<string, any> = {}
/** OpenAPI says `nullable` where JSON Schema wants a second type. And CoW's `oneOf` lists overlap
 *  (a hash is also a string), so they only make sense as "at least one of". */
const readable = (x: any): any => {
  if (Array.isArray(x)) return x.map(readable)
  if (!x || typeof x !== 'object') return x
  const { nullable: maybe, ...rest } = Object.fromEntries(Object.entries(x).map(([k, v]) => [k === 'oneOf' ? 'anyOf' : k, k === 'example' ? v : readable(v)]))
  return maybe === true ? { anyOf: [rest, { type: 'null' }] } : rest
}
for (const name of ['orderbook', 'driver', 'solvers']) ajv.addSchema((docs[name] = readable(parse(readFileSync(new URL(`vendor/services/crates/${name}/openapi.yml`, root), 'utf8')))), name)

const at = (doc: string, path: string, verb: string, part: 'request' | string) => {
  const from = docs[doc].paths[path][verb]
  const where = part === 'request' ? 'requestBody' : `responses/${part}`
  const content = part === 'request' ? from.requestBody.content : from.responses[part].content
  assert.ok(content['application/json'])
  return `${doc}#/paths/${path.replaceAll('/', '~1').replaceAll('{', '%7B').replaceAll('}', '%7D')}/${verb}/${where}/content/application~1json/schema`
}
const orders = '/api/v1/orders'
const competition = '/api/v2/solver_competition/by_tx_hash/{tx_hash}'
const SCHEMAS: [to: RegExp, kind: string, name: string, schema: () => string][] = [
  [/^orderbook$/, 'http', 'POST /api/v1/quote', () => at('orderbook', '/api/v1/quote', 'post', 'request')],
  [/^cowswap$/, 'reply', 'POST /api/v1/quote', () => at('orderbook', '/api/v1/quote', 'post', '200')],
  [/^orderbook$/, 'http', 'POST /api/v1/orders', () => at('orderbook', orders, 'post', 'request')],
  [/^cowswap$/, 'reply', 'POST /api/v1/orders', () => at('orderbook', orders, 'post', '201')],
  [/^cowswap$/, 'reply', 'GET /api/v1/orders/{uid}', () => 'orderbook#/components/schemas/Order'],
  [/^breaker$/, 'reply', `GET ${competition}`, () => at('orderbook', competition, 'get', '200')],
  [/^orderbook$/, 'reply', 'GET /quote', () => at('driver', '/quote', 'get', '200')],
  [/^driver-/, 'http', 'POST /solve', () => at('driver', '/solve', 'post', 'request')],
  [/^autopilot$/, 'reply', 'POST /solve', () => at('driver', '/solve', 'post', '200')],
  [/^driver-/, 'http', 'POST /settle', () => at('driver', '/settle', 'post', 'request')],
  [/^engine-/, 'http', 'POST /solve', () => at('solvers', '/solve', 'post', 'request')],
  [/^driver-/, 'reply', 'POST /solve', () => at('solvers', '/solve', 'post', '200')],
]

test("messages have the shape of CoW's public APIs", async (t) => {
  const { game } = await open(t, 'broken')
  const sent: Message[] = []
  const collect = async () => { await until(game, (v) => v.idle, 300); sent.push(...game.timeline.frames.flatMap((f) => f.tick?.sent ?? [])) }
  await collect()
  await game.start('free')
  await game.act('intents', { intents: intentsOf('market', game), strategies: ALL })
  await collect()
  const problems: string[] = []
  for (const [to, kind, name, schema] of SCHEMAS) {
    const found = sent.filter((m) => to.test(m.to) && m.kind === kind && m.name === name)
    if (!found.length) problems.push(`${kind} ${name} to ${to} was never sent`)
    for (const m of found) {
      const check = ajv.getSchema(schema()) ?? ajv.compile({ $ref: schema() })
      if (!check(m.body)) problems.push(`${kind} ${name} to ${m.to}: ${ajv.errorsText(check.errors)}`)
    }
  }
  assert.deepEqual([...new Set(problems)], [])
})
