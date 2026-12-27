type Child = Node | string | number | null | false | undefined
/** Builds an element. Text always goes in as text, never as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k in el && k !== 'list') (el as any)[k] = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  el.append(...children.filter((c) => c !== null && c !== false && c !== undefined).map((c) => (typeof c === 'number' ? String(c) : (c as Node | string))))
  return el
}
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

/** A JSON value that opens level by level. Branches are only built when opened. */
export function tree(value: any, key: string | null, labels: Record<string, string>, open = false): HTMLElement {
  const name = key === null ? '' : h('span', { className: 'k' }, `${key}: `)
  if (value === null || typeof value !== 'object') {
    const text = typeof value === 'string' ? value : JSON.stringify(value) ?? 'undefined'
    const long = text.length > 90
    const span = h('span', { className: typeof value === 'string' ? 's' : value === null ? 't' : 'n', title: long ? 'Click to see all of it' : undefined }, long ? `${text.slice(0, 42)}… (${text.length} characters)` : text)
    if (long) { span.style.cursor = 'pointer'; span.addEventListener('click', () => { span.textContent = text }, { once: true }) }
    const who = typeof value === 'string' ? labels[value.toLowerCase()] : undefined
    return h('div', {}, name, span, who && h('span', { className: 'who' }, who))
  }
  const entries = Object.entries(value)
  const list = Array.isArray(value)
  if (!entries.length) return h('div', {}, name, h('span', { className: 't' }, list ? '[] empty' : '{} empty'))
  const who = key ? labels[key.toLowerCase()] : undefined
  const hint = list ? `[${entries.length}]` : `{ ${entries.slice(0, 4).map(([k]) => k).join(', ').slice(0, 60)}${entries.length > 4 ? ', …' : ''} }`
  const box = h('details', {}, h('summary', {}, name, h('span', { className: 't' }, hint), who && h('span', { className: 'who' }, who)))
  const fill = () => { if (box.childElementCount === 1) for (const [k, v] of entries) box.append(tree(v, k, labels, entries.length === 1 && open)) }
  box.addEventListener('toggle', () => box.open && fill())
  if (open) { fill(); box.open = true }
  return box
}
