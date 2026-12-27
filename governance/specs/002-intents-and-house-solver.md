---
spec: 002-intents-and-house-solver
---
## Asked
- a fancier way to set up several intents
- a small solver of our own that shows the strategies solvers can use, coincidence of wants among them
- mock data in the exchange pools

## Sources
- Anantiz, 2026-12-27, chat: "for the intent system: I want you to make it more "fancy" and allows me to
  setup several Intents to and make a Micro-solver on house. And add mock data to the Exchanges pools."
- Anantiz, 2026-12-27, chat: "And I want the micro-solver to reflect/demonstrate the different strategies
  they can implement (CoW) etc..."
  context: feedback after playing the first version, [[001-playable-world]]

## Implications
- a coincidence of wants needs a second person => three neighbours with wallets, who only want
  something when the player says so
- several intents => auctions with several orders and several winners, and CoW's fairness rule
- showing a strategy => it can be switched off, and the difference is visible before anything is sent
- rings and detours need tokens in between => a fourth token, DAI, and six pools instead of two
- "verdicts not written to agree" still holds => whatever the house solver proposes goes through the
  same contract and validator as every other bid

## Modules
[[solver]] · [[services]] · [[chain]] · [[server]] · [[map]]

## Open questions
- Should the house solver also take part in the two scripted trades? Now it sleeps there, so that the
  two-solver duel stays easy to follow.

## Non-goals
- real pools or real prices
- the best possible solution: the search is simple and says so
