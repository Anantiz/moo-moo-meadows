// Shows a JSON value that opens level by level. Next to the raw value it puts what a person wants
// to know: whose address this is, how much an amount is worth in tokens, and, on request, what the
// field means.
import { explain } from '../explain.ts'
import { units } from '../units.ts'
import { h } from './dom.ts'

export interface Reading {
  /** Names for addresses. */
  labels: Record<string, string>
  /** Tokens by address. */
  tokens: Record<string, { symbol: string; decimals: number }>
  /** Whether to write the explanation under each field. */
  explain: boolean
}
/** The objects and the names above a value, the outermost first. */
export interface Above { path: string[]; objects: any[] }

const camel = (key: string) => key.replace(/_+([a-z\d])/g, (_, c: string) => c.toUpperCase())
const shorten = (key: string) => (/^0x[\da-f]{20,}$/i.test(key) ? `${key.slice(0, 8)}…${key.slice(-4)}` : key)

const SELL = /^(sellAmount|sellAmountBeforeFee|fullSellAmount|limitSell|limitSellAmount|executedSell|executedSellAmount|executedSellAmountBeforeFees|sold|executedAmount)$/
const BUY = /^(buyAmount|fullBuyAmount|limitBuy|limitBuyAmount|executedBuy|executedBuyAmount|quotedBuy|receivedBuy|bought)$/
const ETH = /^(score|referenceScore|penaltyCapNative|rawEth|cappedEth)$/
const COW = /^(cow|cowEarned|cowReceived)$/
const SECONDS = /^(validTo|trueValidTo|created|timestamp|now)$/

/** An amount in tokens, or a time as a date, if the surroundings say what it is. */
export function human(key: string, value: unknown, above: Above, tokens: Reading['tokens']): string | null {
  const name = camel(key)
  if (typeof value === 'number' && SECONDS.test(name) && value > 1e9 && value < 4e9) return `${new Date(value * 1000).toISOString().slice(0, 19).replace('T', ' ')} UTC`
  if (typeof value !== 'string' || !/^-?\d+$/.test(value)) return null
  const find = (...names: string[]) => above.objects.findLast((o) => names.some((n) => typeof o?.[n] === 'string')) as any
  const pick = (...names: string[]) => { const o = find(...names); return o && names.map((n) => o[n]).find((v) => typeof v === 'string') }
  const parent = camel(above.path.at(-1) ?? '')
  const token =
    SELL.test(name) ? pick('sellToken', 'sell_token')
    : BUY.test(name) ? pick('buyToken', 'buy_token')
    : name === 'inputAmount' ? pick('inputToken') : name === 'outputAmount' ? pick('outputToken') : name === 'amountIn' ? pick('tokenIn')
    : name === 'amount' ? pick('token', 'sellToken')
    : name === 'value' ? pick('token', 'address')
    : name === 'balance' ? above.path.at(-1)
    : name === 'delivered' || name === 'promised' ? pick('buyToken')
    : parent === 'balances' || parent === 'reserves' ? key
    : null
  const known = token ? tokens[String(token).toLowerCase()] : ETH.test(name) || parent === 'referenceScores' ? { symbol: 'ETH', decimals: 18 } : COW.test(name) ? { symbol: 'COW', decimals: 18 } : null
  return known ? `${units(value, known.decimals, known.symbol === 'ETH' ? 6 : 4)} ${known.symbol}` : null
}

const chip = (text: string, cls = 'who') => h('span', { className: cls }, text)
const meaning = (key: string, above: Above, read: Reading) => {
  const text = read.explain && !/^\d+$/.test(key) ? explain(key, above.path) : null
  return text && h('div', { className: 'why' }, text)
}

export function tree(value: any, key: string, read: Reading, above: Above = { path: [], objects: [] }, open = false): HTMLElement {
  const name = h('span', { className: 'k', title: key }, `${shorten(key)}`)
  const who = read.labels[key.toLowerCase()]
  const head = [name, who && chip(who), ': ']
  if (value === null || typeof value !== 'object') {
    const text = typeof value === 'string' ? value : JSON.stringify(value) ?? 'undefined'
    const long = text.length > 90
    const span = h('span', { className: typeof value === 'string' ? 's' : value === null ? 't' : 'n', title: long ? 'Click to see all of it' : undefined }, long ? `${text.slice(0, 42)}… (${text.length} characters)` : text)
    if (long) { span.style.cursor = 'pointer'; span.addEventListener('click', () => { span.textContent = text }, { once: true }) }
    const whose = typeof value === 'string' ? read.labels[value.toLowerCase()] : undefined
    const amount = human(key, value, above, read.tokens)
    return h('div', { className: 'leaf' }, ...head, span, whose && chip(whose), amount && chip(`= ${amount}`, 'amount'), meaning(key, above, read))
  }
  const entries = Object.entries(value)
  const list = Array.isArray(value)
  if (!entries.length) return h('div', { className: 'leaf' }, ...head, h('span', { className: 't' }, list ? '[] empty' : '{} empty'), meaning(key, above, read))
  const inside = { path: [...above.path, key], objects: [...above.objects, value] }
  const hint = list ? `[${entries.length}]` : `{ ${entries.slice(0, 4).map(([k]) => read.labels[k.toLowerCase()] ?? shorten(k)).join(', ')}${entries.length > 4 ? ', …' : ''} }`
  const box = h('details', {}, h('summary', {}, ...head, h('span', { className: 't' }, hint), meaning(key, above, read)))
  const fill = () => { if (box.childElementCount === 1) for (const [k, v] of entries) box.append(tree(v, k, read, inside, open && (entries.length === 1 || (list && k === '0')))) }
  box.addEventListener('toggle', () => { if (box.open) fill() })
  if (open) { fill(); box.open = true }
  return box
}

/** The fields of a message or a state, without a heading of their own. `root` is where they are found. */
export function fieldsOf(value: any, root: string, read: Reading, open = false): HTMLElement {
  const above = { path: [root], objects: [value] }
  return h('div', { className: 'tree' }, ...(value !== null && typeof value === 'object' ? Object.entries(value).map(([k, v]) => tree(v, k, read, above, open)) : [h('div', { className: 'leaf' }, h('span', { className: 's' }, value === null ? 'nothing else' : String(value)))]))
}
