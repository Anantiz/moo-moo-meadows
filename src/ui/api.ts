// The questions the browser can ask the world. The types are the server's own.
import type { Game } from '../server.ts'

export type View = ReturnType<Game['view']>
export type Preview = Awaited<ReturnType<Game['preview']>>
export type Entry = ReturnType<Game['logs']>['entries'][number]
export type Detail = ReturnType<Game['detail']>
export type Inside = Awaited<ReturnType<Game['inspect']>>

async function call(path: string, body?: unknown) {
  const res = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const answer = await res.json()
  if (!res.ok) throw new Error(answer.error)
  return answer
}
export const api = {
  view: (): Promise<View> => call('view'),
  move: (to: string): Promise<View> => call('move', { to }),
  story: (story: string): Promise<View> => call('story', { story }),
  act: (kind: string, rest: object): Promise<View> => call('act', { kind, ...rest }),
  preview: (intents: object[], strategies: string[]): Promise<Preview> => call('preview', { intents, strategies }),
  logs: (id: string): Promise<ReturnType<Game['logs']>> => call(`logs/${id}`),
  tick: (n: number): Promise<Detail> => call(`tick/${n}`),
  inspect: (id: string): Promise<Inside> => call(`inspect/${id}`),
}
