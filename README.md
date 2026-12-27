# moo-moo-meadows

A playable copy of the CoW Protocol ecosystem. It looks like a factory. Every tick delivers one
message, every tick can be undone, and any building opens to show what it knows and what it was told.

CoW's own settlement contract and CoW's own circuit-breaker validator run inside. Everything runs on
this computer: no account, no key, no live network.

## Open it

```
git clone https://github.com/anantiz/moo-moo-meadows && cd moo-moo-meadows
./play
```

With Nix, that is all; the first start downloads Node and Python. Without Nix you need Node 22.18 or
newer, Python 3 and git. The page is at http://localhost:4680 (`PORT=…` changes it, `NO_OPEN=1` keeps
the browser closed). With direnv, run `direnv allow` once.

## Play it

| | |
|---|---|
| `→` `←` | one tick forward, one tick back |
| `space` | play or pause |
| `N` `A` | next block, next auction |
| `Home` | back to the start |
| click a building | look inside: numbers, messages, raw state |
| Levers | place an order, change how the solver Bramble behaves |

Start with **A broken promise** and ask yourself who could have noticed.

## Work on it

`npm ci && npm test` runs the stories, compares fingerprints and checks message shapes against CoW's
`openapi.yml`. `npm run check` checks types. What was asked and why it is built this way:
`governance/specs/`, `governance/devlog/`, `governance/modules/`.
