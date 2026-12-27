// The vocabulary of the world. Everything that happens is a message being delivered.

export type Kind =
  | 'http' // a request to an HTTP API
  | 'reply' // the answer to a request
  | 'sql' // statements sent to a database
  | 'notify' // Postgres telling a listener that something changed
  | 'rpc' // a call to the blockchain node
  | 'block' // the chain telling a listener about a new block
  | 'timer' // a service waking itself up
  | 'player' // you, pulling a lever

export interface Message {
  id: number
  from: string
  to: string
  kind: Kind
  /** What a developer would call it: `POST /api/v1/orders`, `INSERT`, `eth_sendRawTransaction`. */
  name: string
  body: any
  /** For a reply: the HTTP status, and the request it answers. */
  status: number | null
  replyTo: number | null
  /** The tick that sent it. */
  cause: number
  sentAt: number
  arrivesAt: number
  /** Where it lands on the map, when that is not `to` itself: the chain has several buildings. */
  site: string | null
}

/** The whole world. Plain data: this and nothing else decides what happens next. */
export interface World {
  tick: number
  /** Simulated time in milliseconds since 1970. It only moves when a tick moves it. */
  now: number
  nextMessageId: number
  /** Messages in transit and timers not yet due, in the order they will arrive. */
  queue: Message[]
  services: Record<string, any>
}

/** What one tick did. Derived from the world, never read back by it. */
export interface Tick {
  n: number
  now: number
  service: string
  message: Message
  /** One sentence for the caption. */
  headline: string
  /** An optional second sentence: why this matters. */
  lesson: string | null
  /** Read-only looks at the chain made while handling the message. */
  reads: { to: string; what: string; result: string }[]
  sent: Message[]
  /** The name of the step this tick completes, when it is one worth stopping at. */
  milestone: string | null
}

export interface Context {
  /** Simulated time, in milliseconds. */
  now: number
  message: Message
  /** Sends a message and returns its id, so that the reply can be matched to it. */
  send(to: string, kind: Kind, name: string, body: any, opts?: { delay?: number; site?: string }): number
  /** Answers the message being handled, or an older request by its envelope. */
  reply(body: any, opts?: { status?: number; delay?: number; to?: Envelope }): void
  /** Wakes the same service later. */
  timer(delay: number, name: string, body?: any): void
  say(headline: string, lesson?: string): void
  /** Marks this tick as a major step. Use it once per tick at most, for what a newcomer must not miss. */
  milestone(title: string): void
  /** Reads the chain as of the latest block. `what` is for the viewer. */
  read(what: string, call: { from?: string; to: string; data: string }): Promise<{ ok: boolean; data: string; error: string | null }>
}

/** Enough of a request to answer it later. */
export interface Envelope { id: number; from: string; name: string }
export const envelope = (m: Message): Envelope => ({ id: m.id, from: m.from, name: m.name })

/** How a building introduces itself on the map, worked out from its state. */
export interface Face {
  /** A few words: what it is doing right now. */
  doing: string
  /** Up to a handful of facts shown when you zoom in. */
  facts: [string, string][]
}

export interface Service<S = any> {
  id: string
  init(genesis: Genesis): S | Promise<S>
  /** Handles one message. May change `state` in place: the kernel hands it a private copy. */
  handle(state: S, ctx: Context): void | Promise<void>
  face(state: S, now: number): Face
}

export interface Genesis {
  now: number
  block: number
  stateRoot: string
  read: (call: { from?: string; to: string; data: string }) => Promise<{ ok: boolean; data: string; error: string | null }>
}
