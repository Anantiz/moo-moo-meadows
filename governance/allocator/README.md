# gov task-number allocator

A Cloudflare Worker that hands out task numbers so agents on different branches and
machines never mint the same `NNNN-` prefix. `gov task <slug>` asks it for a number when
`governance/allocator.json` (or `GOV_ALLOCATOR_URL`) names a URL; without that, gov
numbers locally as before.

## Why it is shaped like this

- **Durable Object, not KV.** One object per namespace runs one request at a time, and
  its SQLite calls are synchronous, so read-increment-write cannot interleave. KV is
  eventually consistent: two simultaneous claims would both get the same number.
- **The counter only goes up, and the client sends a floor.** Every claim carries the
  claiming checkout's highest task + 1, and the server returns `max(counter, floor)`.
  No seeding step: the first claim from any checkout lifts the counter past everything it
  has on disk.
- **Unreachable means a stamped local number.** If the claim fails for any reason gov
  warns and writes `NNNN-<UTC stamp>-slug` (local highest + 1). The stamp keeps two
  offline branches apart; `gov check` treats number + stamp as the id.
- **Retries are idempotent.** Each claim carries a request id; a retry after a lost
  response gets the number already issued, not a second one. Numbers can still have gaps
  (a claim whose task file is never committed), which is harmless: they are chronology,
  never reused, never required to be dense.
- **Every claim is logged** (number, slug, branch, machine, time) so a gap or a strange
  number can be traced: `GET /v1/<ns>/claims`.

## API

All `/v1` routes need `Authorization: Bearer <ALLOCATOR_TOKEN>`. `<ns>` is
`[a-z0-9][a-z0-9._-]{0,63}`, one counter per value.

| route | does |
|---|---|
| `POST /v1/<ns>/claim` `{"slug", "floor", "branch"?, "who"?, "req"?}` | `{"number": n, ...}`, n = max(counter, floor); counter becomes n + 1 |
| `GET /v1/<ns>/peek?floor=n` | the number the next claim would get, without taking it |
| `GET /v1/<ns>/claims?limit=50` | the claim log, newest first |
| `GET /` | health, no auth |

## Deploy (one time, about ten minutes)

You need a Cloudflare account (the free plan is enough) and Node 18+.

1. From this folder: `npx wrangler@4 login` (opens a browser to authorize).
2. `npx wrangler@4 secret put ALLOCATOR_TOKEN` and paste a long random value, e.g. from
   `openssl rand -hex 32`. Keep it; every agent needs it.
3. `npx wrangler@4 deploy`. It prints a URL like
   `https://gov-allocator.<your-subdomain>.workers.dev`.
4. Check it: `curl https://gov-allocator.<...>.workers.dev/` prints `gov allocator`, and
   `curl -H "Authorization: Bearer $TOKEN" https://.../v1/<your-repo-name>/peek` prints
   `{"next":0}` (it lifts to the repo's floor on the first real claim).
5. Point the repo at it. Copy `governance/allocator.example.json` to `governance/allocator.json`
   and fill in both values. The URL carries your account subdomain, so in a public repo do
   not commit that file: add it to `.gitignore` and give every checkout `GOV_ALLOCATOR_URL`
   and `GOV_ALLOCATOR_NS` as environment variables instead.
6. Give every agent the token as the environment variable `GOV_ALLOCATOR_TOKEN`: in the
   cloud environment's environment variables for Claude Code on the web, and in
   `.env.local` (direnv) on a laptop.

From step 5 on, `gov task` without the token, or with the server down, falls back to a
stamped local number and says so.

## Local run

```sh
npm i wrangler@4
echo 'ALLOCATOR_TOKEN="devtoken"' > .dev.vars
npx wrangler dev --port 8787
GOV_ALLOCATOR_URL=http://127.0.0.1:8787 GOV_ALLOCATOR_TOKEN=devtoken python3 ../bin/gov.py task try-it
```

## What it costs

Task creation now depends on a server being up, and the counter's state lives outside
git. If the Worker or its Durable Object is ever lost, redeploying is enough: the first
claim lifts the new counter to the floor of whichever checkout makes it. The only
exposure in that window is a branch holding unmerged tasks above main's highest, which
`gov check` reports as `TASKNUM` once the two meet.
