# moo-moo-meadows

A playable copy of the CoW Protocol ecosystem. It looks like a factory. Every tick delivers one
message, every tick can be undone, and any building opens to show what it knows and what it was told.

CoW's own settlement contract and CoW's own circuit-breaker validator run inside. Everything runs on
this computer: no account, no key, no live network.

## Open it

```
git clone https://github.com/anantiz/moo-moo-meadows && cd moo-moo-meadows/browser_visualizer
./play
```

With Nix, that is all; the first start downloads Node and Python. Without Nix you need Node 22.18 or
newer, Python 3 and git. The page is at http://localhost:4680 (`PORT=…` changes it, `NO_OPEN=1` keeps
the browser closed). With direnv, run `direnv allow` once.

## Play it

| | |
|---|---|
| `→` `←` | next step, previous step |
| `M` | switch between major steps and single messages (`Shift` + arrow borrows the other for one move) |
| `space` | play or pause |
| `N` `A` | next block, next auction |
| `Home` | back to the start |
| `L` | open or close the levers |
| `Esc` | close everything and go back to the logs of all services |
| Explanation | say what every field is |
| click a building | its own logs; next to them its numbers, its raw state, and a link to the real code |
| drag the edge of the logs | make them wider or narrower (60 to 200 characters, double click for 120) |
| Intents | in the open meadow: write several intents, try strategies, send them |
| Levers | place an order, change how the solver Bramble behaves |

Start with **A broken promise** and ask yourself who could have noticed.

In the **Open meadow**, you and three neighbours can each want something at the same time. The house
solver, Buttercup, shows what a solver can do with that: one pool, a split, a detour, a coincidence of
wants, a ring, or a shared middle. Switch a strategy off to see what it was worth. The six pools hold
made-up amounts.

The logs on the right work like those of `docker compose`: all services in one stream, each in its own
colour, with the major steps in between. Click a service for its log alone. Click a line for the
request, the answer, the calls between contracts, and the file and line in CoW's repositories that
does the same job.

The menu on the left keeps score and lists every step, behind you and ahead; click one to go there.
On the map, left of the town, tables show what the world remembers: balances, queues, rows, pools. What
the last move changed is gold, and a click on a table opens the logs of its service.

## Work on it

A new field gets its sentence in `src/explain.ts`. A new kind of message gets its one-line content in
`src/console.ts` and its counterpart in CoW's code in `src/real.ts`. The tests name what is missing.

`npm ci && npm test` runs the stories, compares fingerprints and checks message shapes against CoW's
`openapi.yml`. `npm run check` checks types. What was asked and why it is built this way:
`../governance/specs/`, `../governance/devlog/`, `../governance/modules/`.
