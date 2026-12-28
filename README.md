# moo-moo-meadows

Hello people.

The job listing seemed fire, so I felt like giving it a real shot instead of spamming a generic application.

Behold, *moo-moo-meadows*, my flavor of a cover letter.

## The thought process

- A recruiter needs proof of two things: **capability** and **commitment**.
- So if I want to get in, I'd better demonstrate both.
- Onboarding myself before anyone asks shows commitment.
- Doing it well shows capability.

## The plan

**Understand the place**

1. Learn the context the organization operates in: why it exists, and how it was born.
2. Place the product in its ecosystem.
3. Research the tech stack, and spot the gaps I need to fill.
4. Build an accurate mental model of how things run, and of who operates what.

**Then do the job**

5. Pin down the technical role behind this listing, and what it worries about.
6. Find real problems from the past that this role could have faced.
7. Replicate and solve them, as a way to learn.
8. Find current issues that fit the role, and start working on them independently.

## How it went

### 1. Due diligence

I went through the official site, interviews, articles, tutorials and lessons.

My findings are in [`acronyms_and_things_I_dont_know.md`](my_notes/acronyms_and_things_I_dont_know.md).

### 2. Getting my hands on it

Once that was digested, I moved on to the more solid stuff: the GitHub repos, the docs and Dune. I cloned and
tried to run whatever I could figure out.

Taken raw, it was heavy, noisy and opaque. So I built
[a simplified local simulation](browser_visualizer/README.md) of an order's life cycle through all the services.
That is what made my separate bits of understanding converge into one unified model.

### 3. Shipping something

At some point, one must actually ship something.

I searched for post-mortems and case studies to replicate, and settled on
[the CIP-65 glitch](#the-case-study-cip-65), about solver rewards. To make it an exercise, I wanted to expose
the anomaly from the real data, using what I know of data science and feature engineering.

### 4. What's next

I'm submitting my application already, so it stops here for now (28/12/2026, 23:50). (*Imagine going through all this trouble, only to find the listing gone the day you finally apply.*)

I will keep working on this project over the coming week, and hopefully submit a PR for an issue on GitHub.

---

## What's in the repo

| Folder | What | Open it |
|---|---|---|
| [`scripts_hunt/`](scripts_hunt/README.md) | the CIP-65 case study | read `results/`, or run `python reproduce.py` |
| [`browser_visualizer/`](browser_visualizer/README.md) | the simulation, as a playable game. CoW's own settlement contract and circuit-breaker validator run inside | run `./play` |
| [`analytics_fields/`](analytics_fields/README.md) | a map of which API or table holds what, and how they join | open `index.html` |
| [`my_notes/`](my_notes/brainlogs.md) | my raw notes, day by day | |
| `governance/` | what was decided and why, written as the work went; Overkill for this repo but a work-horse paradigm for larger scale | |

I worked with Claude, which wrote most of the code. The questions, the direction and the notes are mine.

## The case study: CIP-65

[CIP-65](https://forum.cow.fi/t/cip-65-updating-score-definition-for-buy-orders/2930) changed how buy orders are
scored. Before it, a buy order with an absurdly high limit gave its solver a huge score for trading almost
nothing. The question: could someone who had never heard of it have found it with ordinary analytics?

![Three scatter plots. In each, one orange group sits far from all the other trades.](scripts_hunt/results/highlights.png)

*Trades on Base, 25 February to 17 March 2025. One dot is one trade. The orange group on its own, in all three
charts, is only two orders. I picked these 3 pairs out of 28 because they show it best. See them all for
[buy orders](scripts_hunt/results/scatter_buy.png) and [sell orders](scripts_hunt/results/scatter_sell.png).*

### What was done

1. **Collect.** 1,476 trades over three weeks, from CoW's public API and public Base nodes. Buy orders are rare,
   so I added extra ones, found from the settlements on the chain.
2. **Process.** Raw amounts become comparable measures: volume, surplus, fee, share filled, score, reference score,
   reward and token price.
3. **Chart.** Every measure against every other, with no order marked as special.
4. **Detect.** Four classic outlier methods (z-score, MAD, IQR, isolation forest) on the surplus, fee, filled and
   reward ratios. An alert is raised when at least three agree.

### What came out

| The alert learns what is normal from | Glitched trades caught | Others flagged |
|---|---|---|
| all the trades, glitch included | 0 of 546 | 0 |
| the week before only | 546 of 546 | 2 |

The first line is the lesson. Those two orders made 48% of all trades from 4 to 10 March, so the glitch became the
normal, and the methods saw nothing. The 2 others flagged were settled together with a glitched order.

It was tested on one incident, and an extreme one.

### Redo it

With [Nix](https://nixos.org/download/) installed, about 6 minutes:

```sh
cd scripts_hunt
nix develop
python reproduce.py            # results go to out/
```

It starts from the [list of trade IDs](scripts_hunt/results/ids.csv) and downloads the rest again. The method, the
limits and the full scan are in [`scripts_hunt/`](scripts_hunt/README.md).
