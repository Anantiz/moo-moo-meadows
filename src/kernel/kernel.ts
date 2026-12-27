// Turns one world into the next. There is no other way for anything to happen.
import { createHash } from 'node:crypto'
import type { Context, Message, Service, Tick, World } from './types.ts'

/** Time a message spends on the road when the sender does not say otherwise. */
const FLIGHT_MS = 40

export type Read = (world: World, call: { from?: string; to: string; data: string }) => Promise<{ ok: boolean; data: string; error: string | null }>

export class Kernel {
  private readonly services: Map<string, Service>
  private readonly readChain: Read
  constructor(services: Service[], readChain: Read) {
    this.services = new Map(services.map((s) => [s.id, s]))
    this.readChain = readChain
  }

  /** Delivers the next message in the queue. */
  async step(world: World): Promise<{ world: World; tick: Tick }> {
    const [next, ...rest] = world.queue
    if (!next) throw new Error('nothing left to happen')
    return this.deliver({ ...world, now: next.arrivesAt, queue: rest }, next)
  }

  /** A lever pulled by the player. It is a tick like any other, so undo covers it too. */
  async act(world: World, to: string, name: string, body: any): Promise<{ world: World; tick: Tick }> {
    const id = world.nextMessageId
    const message: Message = {
      id, from: 'player', to, kind: 'player', name, body, status: null, replyTo: null,
      cause: world.tick, sentAt: world.now, arrivesAt: world.now, site: null,
    }
    return this.deliver({ ...world, nextMessageId: id + 1 }, message)
  }

  private async deliver(world: World, message: Message): Promise<{ world: World; tick: Tick }> {
    const service = this.services.get(message.to)
    if (!service) throw new Error(`no service called ${message.to}`)
    const n = world.tick + 1
    const state = structuredClone(world.services[service.id])
    const sent: Message[] = []
    const reads: Tick['reads'] = []
    let headline = `${message.to} handles ${message.name}`
    let lesson: string | null = null
    let milestone = message.kind === 'player' ? 'You pull a lever' : null
    let nextId = world.nextMessageId

    const post = (m: Pick<Message, 'to' | 'kind' | 'name' | 'body'> & Partial<Message>, delay: number) => {
      const full: Message = {
        id: nextId++, from: service.id, status: null, replyTo: null, cause: n,
        sentAt: world.now, arrivesAt: world.now + delay, site: null,
        ...m, body: structuredClone(m.body),
      }
      sent.push(full)
      return full.id
    }
    const ctx: Context = {
      now: world.now,
      message,
      send: (to, kind, name, body, opts = {}) => post({ to, kind, name, body, site: opts.site ?? null }, opts.delay ?? FLIGHT_MS),
      reply: (body, opts = {}) => {
        const to = opts.to ?? message
        post({ to: to.from, kind: 'reply', name: to.name, body, status: opts.status ?? 200, replyTo: to.id }, opts.delay ?? FLIGHT_MS)
      },
      timer: (delay, name, body = null) => { post({ to: service.id, kind: 'timer', name, body }, delay) },
      say: (h, l) => { headline = h; lesson = l ?? null },
      milestone: (title) => { milestone = title },
      read: async (what, call) => {
        const result = await this.readChain(world, call)
        reads.push({ to: call.to, what, result: result.ok ? result.data : `reverted: ${result.error}` })
        return result
      },
    }
    await service.handle(state, ctx)

    const queue = [...world.queue, ...sent].sort((a, b) => a.arrivesAt - b.arrivesAt || a.id - b.id)
    return {
      world: { ...world, tick: n, nextMessageId: nextId, queue, services: { ...world.services, [service.id]: state } },
      tick: { n, now: world.now, service: service.id, message, headline, lesson, reads, sent, milestone },
    }
  }
}

/** JSON with sorted keys, so that equal worlds always give equal text. */
export function canonical(value: any): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object')
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`
  return JSON.stringify(value)
}

/** A short name for a whole world. Two worlds share it only if every part is identical. */
export const fingerprint = (world: World): string => createHash('sha256').update(canonical(world)).digest('hex').slice(0, 16)

export interface Change { path: string; before: any; after: any }

/** Lists what differs between two states, down to the smallest part that explains it. */
export function diff(before: any, after: any, path = ''): Change[] {
  if (before === after) return []
  const plain = (v: any) => v !== null && typeof v === 'object'
  if (!plain(before) || !plain(after) || Array.isArray(before) !== Array.isArray(after)) return [{ path, before, after }]
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].flatMap((k) => {
    const p = Array.isArray(after) ? `${path}[${k}]` : path ? `${path}.${k}` : k
    if (!(k in before)) return [{ path: p, before: undefined, after: after[k] }]
    if (!(k in after)) return [{ path: p, before: before[k], after: undefined }]
    return diff(before[k], after[k], p)
  })
}
