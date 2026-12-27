---
module: map
path: <src/map/>
status: planned
depends: [world]
owns: [player_state]
accountable: Anantiz, by playing it in Firefox
---
WHAT: the factory map in the browser; it plays the history of ticks and decides nothing about CoW

## Provides
- play(Tick[]) -> void  · uses the world's apply and undo to go forward and back
- controls: play or pause (space), one tick forward or back (right and left arrows), one block forward or back (with shift), speed 0.5x to 50x, timeline of ticks
- detail level: the player shows or hides detail
- building panel: job in one sentence, state, last message in and out as raw JSON, the repo it copies, real or ours
- the current tick's sentence, always visible
- item panel: the payload of the item clicked on a belt

## Invariants
- none yet: nothing is built. To meet:
  look at `design/factory-map.png` first, then build from `design/map.json`, not by eye;
  it feels like a city builder, not a transaction dashboard: the map fills the screen, panels open on click;
  when the validator fails a settlement, the circuit breaker building raises an alarm and shows both numbers, promised 2985 and delivered 2920;
  Vite and Canvas 2D: paint the static map once to an offscreen canvas, redraw only what moves, stop drawing when paused;
  target Firefox on a ThinkPad T490s with 16 GB of RAM;
  all canvas text is also in a normal HTML panel, reachable with the keyboard.

## What design/map.json does not have
26 buildings and 14 numbered arrow segments. The seven "Helpers" buildings, the zones, the belts,
the signs and the train are only in `design/factory_map.py`. That includes the belts for "pull
tokens", "swap" and "removes the solver", which levels 1, 2 and 7 need. Add them to the JSON from
the script's coordinates. The script needs cairocffi, numpy and the Fira Sans font.
