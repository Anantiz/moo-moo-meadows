---
module: server
path: src/server.ts
status: mvp
depends: [kernel, services, chain, solver]
owns: [current_game]
accountable: server
---
WHAT: holds the one running game and answers the browser (with src/story.ts, src/console.ts, src/atlas.ts, src/real.ts, src/explain.ts, src/main.ts, src/build.ts)

## Provides
- GET /api/view · POST /api/move {to} · POST /api/story {story} · POST /api/act {kind, ...}
- POST /api/preview {intents, strategies} · what the house solver would do. Changes nothing
- GET /api/inspect/<building> · raw state, messages, what is on its way
- GET /api/log/<tick> · the messages of one major step · GET /api/tick/<tick> · everything about one
- console.ts · a message in a developer's words: the request, its content, calls and events
- real.ts · the file, line and documentation page behind every message and building, at pinned commits
- explain.ts · what every field means
- atlas.ts · every building: place, owner, what it does, knows and cannot see, and how real it is
- story.ts · the major steps and the scoreboard, derived from the world

## Invariants
- listens on 127.0.0.1 only and refuses other host names
- one request at a time
- no field without an explanation, no message without a counterpart or the reason why there is none
- nothing derived for the viewer flows back into the world
