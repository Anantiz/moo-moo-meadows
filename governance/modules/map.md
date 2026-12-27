---
module: map
path: src/ui/
status: mvp
depends: [server]
owns: [camera, open_panels]
accountable: map
---
WHAT: the game screen

## Provides
- GameMap.show(view, direction, ms) · one tick, forward or back
- the panels: chapters, scoreboard, caption, inspector, levers

## Invariants
- it holds no world state: reloading the page changes nothing in the world
- nothing is drawn while nothing moves
- a building always stands in the same place
