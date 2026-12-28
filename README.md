# moo-moo-meadows

One week of learning CoW Protocol from zero, for my application to the Solver team. It ends with a real
case: finding the CIP-65 incident with plain statistics.

![Every pair of measures for buy orders. The orange group far from the rest is the incident.](scripts_hunt/results/scatter_buy.png)

*Buy orders on Base, 25 February to 17 March 2025. One dot is one trade. The orange group, far from all the
others, is two orders.*

## The result

[CIP-65](https://forum.cow.fi/t/cip-65-updating-score-definition-for-buy-orders/2930) changed how buy orders are
scored. Before it, a buy order with an absurdly high limit gave its solver a huge score for trading almost
nothing. I wanted to know if someone who had never heard of it could have found it with ordinary analytics.

1. **Collect.** 1,476 trades over three weeks, from CoW's public API and a public Base node.
2. **Chart.** Surplus, fee, reward and five other measures, each against each other. The group stands out by itself.
3. **Detect.** Four classic outlier methods, with an alert when three of them agree.

| The alert learns what is normal from | Glitched trades caught | Others flagged |
|---|---|---|
| all the trades, glitch included | 0 of 546 | 0 |
| the week before only | 546 of 546 | 2 |

The first line is the lesson. Those two orders made 48% of all trades that week, so the glitch became the normal,
and the methods saw nothing. The 2 others flagged were settled together with a glitched order.

It was tested on one incident, and an extreme one. The details, the limits and the command that redoes everything
are in [`scripts_hunt/`](scripts_hunt/README.md).

## How I got here

1. **Learn the ecosystem.** I knew little about blockchains. My raw notes, day by day, are in
   [`my_notes/`](my_notes/brainlogs.md).
2. **Build a game.** To understand how the services talk to each other, I made
   [`browser_visualizer/`](browser_visualizer/README.md): a playable copy of the protocol, with CoW's own
   settlement contract and circuit-breaker validator running inside.
3. **Move to case studies.** The game taught me a lot, but it was far from the data work in the job posting.
   So I picked a real incident.
4. **Get lost in the data.** I struggled to see which API or table holds what. So I built
   [`analytics_fields/`](analytics_fields/README.md): a map of the tables, and of how they join.
5. **Work the case.** Collecting data under rate limits, cleaning it, charting it, then detecting the anomaly.

| Folder | What | Open it |
|---|---|---|
| `scripts_hunt/` | the case study | read `results/`, or run `python reproduce.py` |
| `analytics_fields/` | the map of the data | open `index.html` |
| `browser_visualizer/` | the game | run `./play` |
| `my_notes/` | my diary of the week | |
| `governance/` | what was decided and why, written as the work went | |

I worked with Claude, which wrote most of the code. The questions, the direction and the notes are mine.

## What's next

I'm already sending the application, but the work goes on. In the coming week I will investigate issues reported
by the community on Discord, then try to solve an issue on one of CoW's GitHub repositories.
