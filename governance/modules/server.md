---
module: server
path: src/server.ts
status: mvp
depends: [kernel, services, chain]
owns: [current_game]
accountable: server
---
WHAT: holds the one running game and answers the browser (with src/story.ts, src/atlas.ts, src/main.ts, src/build.ts)

## Provides
- GET /api/view · POST /api/move {to} · POST /api/story {story} · POST /api/act {kind, ...}
- GET /api/inspect/<building> · raw state, messages, what is on its way
- atlas.ts · every building: place, owner, what it does, knows and cannot see, and how real it is
- story.ts · the twelve steps of a trade and the scoreboard, derived from the world

## Invariants
- listens on 127.0.0.1 only and refuses other host names
- one request at a time
- nothing derived for the viewer flows back into the world
