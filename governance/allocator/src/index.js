// gov task-number allocator.
//
// One Durable Object per namespace holds the counter. A Durable Object runs one request at
// a time and SQLite calls inside it are synchronous, so read-increment-write cannot
// interleave: two agents claiming at the same instant get two different numbers. That is
// the whole point, and the reason this is not KV (eventually consistent, so both would
// read 17 and both would write 18).
//
// The counter never goes down. Every claim carries the client's `floor` (its own highest
// task on disk + 1) and the server hands out max(counter, floor), so the store seeds
// itself from whichever checkout is furthest ahead and can never issue a number that is
// already a file somewhere it has been told about.
import { DurableObject } from "cloudflare:workers";

const NS_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const MAX_FIELD = 200;

export class Counter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS claims (
        n      INTEGER PRIMARY KEY,
        slug   TEXT NOT NULL,
        branch TEXT,
        who    TEXT,
        req    TEXT UNIQUE,
        at     TEXT NOT NULL
      );`);
  }

  counter() {
    const row = this.sql.exec("SELECT v FROM meta WHERE k = 'next'").toArray()[0];
    return row ? row.v : 0;
  }

  // `req` makes a retry after a lost response return the number already issued instead
  // of burning a second one.
  claim({ slug, floor = 0, branch = null, who = null, req = null }) {
    return this.ctx.storage.transactionSync(() => {
      if (req) {
        const prior = this.sql.exec("SELECT n AS number, slug, branch, who, at FROM claims " +
          "WHERE req = ?", req).toArray()[0];
        if (prior) return { ...prior, replay: true };
      }
      const n = Math.max(this.counter(), floor);
      const at = new Date().toISOString();
      this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('next', ?)", n + 1);
      this.sql.exec("INSERT INTO claims (n, slug, branch, who, req, at) VALUES (?, ?, ?, ?, ?, ?)",
        n, slug, branch, who, req, at);
      return { number: n, slug, branch, who, at, replay: false };
    });
  }

  peek(floor = 0) {
    return { next: Math.max(this.counter(), floor) };
  }

  claims(limit = 50) {
    return { claims: this.sql.exec("SELECT n AS number, slug, branch, who, at FROM claims " +
      "ORDER BY n DESC LIMIT ?", limit).toArray() };
  }
}

const json = (body, status = 200) => new Response(JSON.stringify(body) + "\n", {
  status, headers: { "content-type": "application/json" },
});

// Compares digests rather than the strings, so the time taken leaks nothing about how
// many leading characters of a guess were right.
async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}

function field(v) {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string" || v.length > MAX_FIELD) throw new Error("bad field");
  return v;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") return new Response("gov allocator\n");

    const m = url.pathname.match(/^\/v1\/([^/]+)\/(claim|peek|claims)$/);
    if (!m) return json({ error: "not found" }, 404);
    // Fail closed: an allocator deployed without its secret refuses everyone.
    if (!env.ALLOCATOR_TOKEN) return json({ error: "server has no ALLOCATOR_TOKEN set" }, 500);
    const auth = request.headers.get("authorization") || "";
    if (!auth.startsWith("Bearer ") || !(await sameSecret(auth.slice(7), env.ALLOCATOR_TOKEN))) {
      return json({ error: "unauthorized" }, 401);
    }
    const [, ns, verb] = m;
    if (!NS_RE.test(ns)) return json({ error: "bad namespace" }, 400);
    const stub = env.COUNTER.get(env.COUNTER.idFromName(ns));
    const floor = Number(url.searchParams.get("floor") || 0);

    if (verb === "peek" && request.method === "GET") {
      if (!Number.isInteger(floor) || floor < 0) return json({ error: "bad floor" }, 400);
      return json(await stub.peek(floor));
    }
    if (verb === "claims" && request.method === "GET") {
      const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50) | 0, 1), 500);
      return json(await stub.claims(limit));
    }
    if (verb === "claim" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
        body = {
          slug: field(body.slug), floor: body.floor ?? 0,
          branch: field(body.branch), who: field(body.who), req: field(body.req),
        };
      } catch {
        return json({ error: "body must be JSON {slug, floor, branch?, who?, req?}" }, 400);
      }
      if (!body.slug) return json({ error: "slug required" }, 400);
      if (!Number.isInteger(body.floor) || body.floor < 0) return json({ error: "bad floor" }, 400);
      return json(await stub.claim(body));
    }
    return json({ error: "method not allowed" }, 405);
  },
};
