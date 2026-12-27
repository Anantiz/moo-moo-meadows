type Child = Node | string | number | null | false | undefined | Child[]
/** Builds an element. Text always goes in as text, never as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k in el && k !== 'list') (el as any)[k] = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  el.append(...(children.flat(3) as Exclude<Child, Child[]>[]).filter((c) => c !== null && c !== false && c !== undefined).map((c) => (typeof c === 'number' ? String(c) : (c as Node | string))))
  return el
}
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
