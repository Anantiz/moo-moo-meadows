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
- GameMap.show(view, direction, ms) -> ms · one tick or one step, and how long its animation needs
- Board · drafts of several intents, what each strategy would make of them, and sending them
- the panels: steps, scoreboard, caption, console, inspector, levers

## Invariants
- it holds no world state: reloading the page changes nothing in the world. Drafts on the board are lost
- nothing is drawn while nothing moves
- the camera never travels: a new view replaces the old one in place, at the zoom the viewer chose
- a box can be read before it moves and after it lands
- a building always stands in the same place
