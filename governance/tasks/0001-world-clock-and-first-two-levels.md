---
task: 0001-world-clock-and-first-two-levels
status: open
---
INTENT: PR 1, cloud: the tick clock, the stack of transitions, and levels 1 and 2 with no screen, plus GitHub Actions for the golden test, lint and gov check. Done when the same seed gives a byte-identical history file twice, on Anvil 1.7.1 and 1.8.6, and undoing every tick gives back the starting state.
NEEDS:  PR 0 merged. Read the TigerBeetle post linked in the spec before writing the clock. Rewrite spike/ as modules but keep its four cases as the golden test. Set fees on every transaction, or hashes change with the Anvil version. The checker here is only the verdict function moved out of spike/check.py: leave the settlecheck command to PR 3. The lint rule blocks Date.now, setTimeout, setInterval and Math.random in services.
REFS:   [[playable-cow]] · [[world]] · [[services]] · [[checker]]
