## Tuesday 22 Dec

### 16:04

Hello people, so like, Job posting seemed fire, I don't know that much about block-chain details tho.

So today we're going Deep into learning it and the relevant stuff, then I'll build something to show off.

Tbf I like being a Tech nerd, being a Hustle-Bro isn't really my thing afterall,
I like to build cool stuff more than just getting dumb-money, so back to tech :D

### 16:39

Well, I guess that's a way to get started.
[From the UN to DeFi: How CowSwap's CEO Ended Up Running a Crypto Protocol | Anna George](https://www.youtube.com/watch?v=AdJC7JOesYA)
[The Future Of Dex's W/ Cow Protocol's Felix Leupold](https://www.youtube.com/watch?v=UPRoz4I2QIA)

### 16:49
I could make a wallet somewhere, I believe I did a meta-mask thingy 2 years ago but forgor. A fun task could be to create a new wallet somewhere and transfer tokens from my Kraken account to it. Will consider.

### 18:00
Got an overall grasp of the enivornment and stakes from a few videos and searches. Now I'm going to browser reddit & co for insider mindset and jokes & all and pick up on recurring themes. Well nevermind reddit seems like a graveyardfor that. Let's go youtube.

### 18:25

Well: https://cow.fi/learn/, that might be handy lol. To MMA class now, I'll check it afterwards.

### 22:00
Back from MMA, sparring was tough today, Will watch a few videos about MEV before sleep, seems like it's the main Topic.

## Wednesday 23 Dec

### 4:20
Unsurprisingly, can't sleep anymore now that I've started this.

### 5:20
We really ain't sleeping now fck it lol, coffee
The whole MEV things seems quite funny to game
Front-runing works because on some blockchains you can pay higher fees to have your transaction happen first

Btw, job posted on Dec 18, that's 5 days ago, we can reasonably expect to still be up until Jan 4th because of year-ends context, that would give me over a week to develop something. To not risk getting front-runned :) I'll get something done by the 28th already and send the application, and still work on it until the 4th or so, waiting until 28th is greedy tho maybe ?

### 7:00
Gonna try to sleep again, knowledge ingested

### 12:30
Did a few familly obligation, am really tired :/ bad start; Anyways "We are hiring a generalist Software Engineer for our Solver team" Let's dive into solvers now that I've got a grasp of the ecosystem

### 14:30
Real tired I'm looping and my mind isn't there. what a shit night bruh. Taking a break cuz I'm just wasting time now

### 16:00
Back to work, nevermind the Solvers, let's just map the Landscape of the ecosystem and Infrastructure first

CoW Swap: It's the brand for a Front-end Interface/"web-app" and it just hitting the CoW-Protocol servers API, anyone can also use that API
Opened the Dune Link and it's a whole world I didn't know of, not just a data library lul.
; Trying to understand how Auth/Perms work for the Api with wallets and all, like ... will be evident once I'll figure out, but for now I ain't grasping it too much what exact kind of protocol is being used "ECDSA on the secp256k1 curve"

Private: d
Public: Q = d·G

with G as a Global constant

a point R = k·G; r is X of the coordinate,
 k is random for diluting d with a degree of liberty (can't be retrieved in a lone equation, but a system of equation would)

Arithmetic is mod(n)
s = k⁻¹ · (z + r·d)
signature: (r, s)

Verifying:
u1 = z · s⁻¹
u2 = r · s⁻¹

P = u1·G + u2·Q
  = s⁻¹·z·G + s⁻¹·r·d·G        (Q = d·G)
  = s⁻¹·(z + r·d)·G
  = s⁻¹·(k·s)·G                (since z + r·d = k·s)
  = k·G
  = R

If P's x coordinate == r, the signature is valid.


Wallet address is a hash of Q:
 Q is a pair of two 32bytes (64bytes total), the hash is a single 32bytes number
 the the last 20bytes are the adress
ecrecover Algorithm runs the equation backward on the signature to solve for Q, since Q and d are binded, if it finds Q is the same adress that sent the request then it means you also know d. There is also something about 'v' ... for some other day huh.

Fancy maths, I didn't try them myself. But now it makes sense

### 17:00
MMA class again, then gym, will probably resume work at like 8pm

### 22:00
well well well, it was a bit longer; Shit day overall concerning this project, had bad sleep and too many other stuff to do

### 23:30
I'll probably try to look at Github Issues and do PRs on Repos more than build something myself here, will surely have more depth/use
Tomorrow: I'll check what is Dune first thing, then see what kind of "accounting" and "rule violations" there is there.
Going to sleep now.

## Thursday 24 Dec

### 12:15
Bruh, Dune is paid... there is a free trial tho

### 17:00
Resuming work: Time to actually do due diligence and open the official ressources and doc.
Roughly how a batch works:

Something kinda like this:
a: BUY 3 ETH max=$3004
b: BUY 1 ETH max=$1000
c: SELL 2 ETH min=$1980
d: SELL 4 ETH min=$4005
==
a: BUY at most $1,001.33
b: BUY at most $1,000
c: SELL at least $990
d: SELL at least $1,001.25

**Batch goal:**
GET 4 ETH
REMOVE 6 ETH
NET: -2 ETH

spend_budget min($4004)
profit_max($5985)
NET: +$1981

e.g: Could buy 2 ETH for $1994 -> Excess: $13;


Summing everything in a single goal isn't actually how that work cuz people might have incompatible orders/incentives, and instead of averaging the winn/loss the Batch will drop the worst-loosers, cuz even if the average is an overall win, the win would have been bigger without these worst-actor

Go to external liquidity pool and sell 2 ETH for at least 1981$
After execution everyone gets back exactly what they first asked for, then the excess gets redistributed via Paying-for-less/Selling-for-more
The Solver that wins the batch is scored roughly by how much surplus they generate, so they have de-facto incentives to drop bad orders.
So instead of doing "an average of all orders": they solver for what combinations of orders will unlock the Higher surplus.
Solvers can submit several solutions, different solutions with non-overlapping constraint can be choosen, so different pocket of "winners" can exist and get rewarded with their own respective Win, instead of an average tanking them more. Stuff like that.
If an order can't get solved for within it's limit it's excluded from the batch.
I Could add digger deeper until I actually get the exact way it works, but I already got what I needed for now. It's not exact but it's a sufficient mental model


### 19:00
Note: I'm self aware that so far it seems like I'm over-learning/too-much in theory or not doing much: not actually shipping/building: I had quite a few external obligation/scheduled-things + It's actually complex duh, building something just for the sake of it isn't clever.
Since the job listing is about the system that tracks the protocol for safety settlements and fairness & co: Better understand the stakes & shit about it.
"Wait and Save" is a feature that people can opt in so their order (intent) goes on a waiting list for a scheduled batch round every ~5min (instead of ASAP on the current regular batch). It makes said batch MUCH larger so higher chances for Coincidence of Wants
COW token lives on existing chains it's not a chain of it's own, Solver rewards are paid in COW token,# holders can redeem them against the DAO treasury (that earns Dollars/ETH/etc through fees), the tokens also hold voting right for the DAO. They don't server other that these 2 purposes yet.
Analogy: A chain is a DB volume, a token is a table inside that DB, where the EVM is "postgress" and UTXO would be "MySQL" or something

## Friday 25 Dec

### 11:00
Still going to learn about cross-chain swaps afterall.
"""Ownership Token Framework
COW has also been added to Aragon's Ownership Token Framework dashboard, which independently maps governance tokens across onchain control, value accrual, verifiability, and token distribution. """
Let's investigate.

;CoW Foundation, CoW Core Limited, CoW Hosting Limited and CoW Business Limited (together, the “Legal Entities”);


"""
[2027 priorities:](https://snapshot.org/#/s:cow.eth/proposal/0x0c082f3beadef6fe30f0571774f89652b8e5774e0f4496f455d9c30db763234d)
- Refine and continued development of the Solana SVM instance
- Evaluate further network deployments
- Expansion of smart order offerings (e.g. DCA orders; stop loss orders; etc)
- Support of new asset types
- **Decentralise solver acceptance and remove solver bonds**
- **Continuously optimize the solver competition and associated rules to drive improved price offerings.**
"""
I guess these last 2 points are what I'd be doing.
"by Nomev Labs, Lda" (The Lisbon people)

## Saturday 26 Dec

### 16:00
Back to work
genuienly so much out there it's hard to find where to start, so I fetched all repos of the GitHub Organization sent to AI to pinpoint relevant ones.
These come on top:

[circuit-breaker-validator](https://github.com/cowprotocol/circuit-breaker-validator)
[solver-rewards](https://github.com/cowprotocol/solver-rewards)
[dune-queries](https://github.com/cowprotocol/dune-queries)

### 18:00
Cloned circuit-breaker-validator repo; digging into it.

### 20:00
I'm going to do a big-big drawing of the entire CoW-Protocol/CoW-swap Ecosystem/Infra phisycally, cuz spatial reasoning is just so useful and intutive. And also: visualizing how things interact together Exactly (which git-repo/Service sits where and is triggered by what) Is essential.

[image](./Cow-Protocol-Map.png)

https://github.com/cowprotocol/services Seems very relevant to the whole op.

## Sunday 27 Dec

## 9:00
Familly gathering and all did scrape off much of my time these last days and I've been quite distracted, but today is the day things get real. I'm a man of my word, so watch.

## 10:00
OffchainSet"tlementData: The thing the Solver said it would do
OnchainSettlementData: What actually happened
The validator compares promise and delivery

GPv2Settlement is a "contract" written in solidity, has a 'settle()' function

"""
Order (user signs) → bid (solver promises) → transaction (solver signs) → settlement (it executes in a block).
"""

Cloning the contracts Repo to inspect all that.

etherscan: "explore and search the Ethereum blockchain for transactions, addresses, tokens, prices and other activities"

Dune is for Big-Data and etherscan for per-case.

[competition_rules](https://github.com/cowprotocol/docs/blob/main/docs/cow-protocol/reference/core/auctions/competition_rules.md)

## 14:00
You might notice that I now comitted to make a "Pedagogical overview sandbox" of the whole ecosystem to explore in a browser. Which is somewhat beyond the scope of "solvers team and data analysis", and definitely not solving any Issues/Pull-requests.
I took the freedom to wander off the job-posting core cuz there is Time honestly, the January 4 deadline is more probabilistic. And like, all that is interesting, I got nothing better to do this week beside working on this application or others ones but I don't even wanna try other ones cuz like, I'm having fun now, CoW/BlockChain Ecosystem as discovered here hooked me. I'm sulking AI/ML nowadays.


## 15:30

Reading that blog among other things: [one-year-on-at-cow-dao](https://paragraph.com/@mfw78/one-year-on-at-cow-dao)
Dates from end of 2024 so a bit dated but still a good insider insight.
"""
When first starting at CoW DAO, it was very difficult to understand what the priorities were, which projects were underway, and what their status was. It kind of didn't help that I was working somewhat in isolation as my smart contract team member was on extended leave, so I ended up "tagging onto the backend team". The lack of being able to see the "trees from the forest" was raised, as I pushed an effort to encourage better project management efforts (notably using the pm repository and associated epics / milestones to define priorities).

Now with some visibility on what projects were in progress, it was time to study the system - end-to-end. Reading and studying manuals / documentation was a normal endeavour."""
Bahaha, Same bro. Lots of stuff, hard to get an initial hold.

___

By now I grasped the eco-system but I am still quite unsure about the "typical day" I would have working on there, nor really what I would do.
When I read the description

"""for our Solver team to build the critical infrastructure behind the scenes: the accounting systems that track protocol activity, the safeguards that catch rule violations, and the automations that lets our support engineers resolve issues without waiting on a developer."""

At first glance it already is in place and it's trivial, but then they say "roughly half of your work will involve data engineering,"
So *I* used a "profesional" Lense to see it *(asked Ai obviously)* and it told me about Monzo and other payment processing stuff and as per my request did a "a day working at..." scenario that went like that:
"""
Payout Tuesday, December 22

9:30. The accounting week closed at midnight UTC. Before anyone gets paid, we look for numbers that make no sense.

10:15. One solver seems to have lost a fortune on a tiny trade. It didn't: Dune has the wrong price for an obscure token. I look at the swap itself to find a sane one.

12:00. On Solana, withdrawing our own fees was being counted as solver losses. A teammate's fix goes in.

14:00. Support asks why a trade never settled. The solver won, but there's no transaction. I write the answer, then a query so they can check it themselves next time.

16:20. Two fixes land: a wrong token price on Base, and wrong column names in the noon fix.

20:40. The dashboard now shows debts withheld from solvers' payouts.

Wednesday. More bad prices, more transactions excluded by hand. At 16:46, one more.
"""
And now the job makes sense to me, maybe. Like: Basically it's about hunting case-per-case **odd** stuff that sits in analytics or reports.

It's both about building internal tools to Hunt oddities, and then back-tracking it to the Root, and fix it or refer it to the appropriate team.

If that's what it is, the Job is like ... a privilege/honor lol: doing the fun part and not a code-monkey chore.
"Coherence checks are rules that trigger when an object is in an invalid state."

So basically the Map/Game/App built by Claude in the repo right now is a gamified/interactive version of the Doc.
Not necesserally what I intended to do, but it's more adapted actually.

I kinda wandered off into the general ecosystem instead of focusing on the data and analytics stuff. And I still don't have any deliverable right now even tho in theory the repo project started like 5 days ago ... I underestimated the time spent on christmass familly-stuff, I expected to learn what I know as of now by like 1.5 days in the project.

I find it not easy to 'isolate the job role' because most of the Doc tutorials & co is about everything but the Analytics.
actually nevermind, the doc has lots of good stuff already. I just ... had to look at it for real. I EVEN damn said "let's look at official doc" yesteday or like 2 days ago I don't remember then got distracted, ugh :(

## 17:30
Need a brain break now.
I'll analayze these case-studies/post-mortem after dinner.

## 20:00
1. Intent (user): CowSwap
2. Quote (Solvers): Orderbook & Drivers
3. Sign (user): CoWSwap
4. Auction (Autopilot): Autopilot Reads from PostGress/Order-book and creates Batches and start Auctions on them.
5. Bids (Solvers): Drivers & Solvers-backend
6. Verification: Autopilot, Computes Fairness and Feasability
7. Settlement (Winner): Drivers then Executed by Gpv2Setllement Contract (solidity on chain); Execution, Cryptographic magic singing/IDs etc...
8. Block creation: Autopilot Reads the New Block on chain, get the Relevant Transaction Results, and stores them together with the Auction.
9. Circuit Breaker Reads the Settled Auction data (quotes, bids, results), Resolve them into a "diff", and Asks the validator if settlement is valid


Well well well. I just re-wrote the same thing I've been studying for the hundredth time in a row again.
Feels like I'm understandting depth and also going nowhere.

Reading this now: https://forum.cow.fi/t/cip-65-updating-score-definition-for-buy-orders/2930
Then I'll find how the incident got reflected in the codebase or so. Then look at Issues/PRs in repos that look similar.

## 21:00

Claude really went on with bullshit and expanding scope in my chat with him I gotta reset this one, but basically I ended up asking a fair well-scoped task and we got this:

> What you should build is what you wrote in your notes today: "building internal tools to Hunt oddities".
>
> A small Python script that pulls real CoW auctions, compares each winner's score with the value it really traded, and lists the strangest ones.
>
> CIP-65 is why it exists: a huge score on almost no trading. Your script looks for that same pattern in live data, and you can say: "I studied this incident, then built the check that would have caught it."

So let's try that with the CIP-65.

Fill-or-kill: one-shot
Partially fillable: can be filled through many auctions

DAMN; Just figured out a way to do something actually "real", on the Discord server, looking at Get-Help, and like investigate peoples problem, and then check my results against what happened there

## 23:00

Claude Keeps yapping to me about some Exclusion list in dune-queries repo, so I'm finally going to check it ugh.
"dune-queries/cowprotocol/accounting/rewards/excluded_auctions_from_rewards_query_4842868.sql", this is what they did afer CIP-65 to hide stuff or smthing

Btw CIP-65 has TERRIBLE copywritting/prose.
Lost the plot, back to the oddities finder script. Basically I'm thinking "The Glitch/Loop-hole got discovered by people doing analytics, so Let's try to run analytics myself to highlight said orders from the archived/hisotry book"
The current Analytics tool finds the Abusive Trades by computing the Ratios, but I imagine that before incident said ratio wasn't tracked so how would such issues be found without the ratio ?; I'll try to read the Dune query PR that added the file something like this one but not exactly that one

https://github.com/cowprotocol/dune-queries/pull/150

## Monday 28 Dec

## 10:00
Bruh, missed the alarm at 7am; Todays plan: Finish the small analytics/visualizer thing into something "real" aking to DSLR project charts
Then polish the Git Repo to be Presentable in the cover letter. And sent the application. I said 28 was the Deadline
I asked Claude to build me a Cheat-sheet/Overview of All the API/routes for which I can find data, cuz reading the doc would take 300 years

## 11:00
Ngl reading back the GitHub PRs and the comments/docs, a "Governance" framework where people write down notes/dumps and chain of thought and consideration, and AI agents making them clean, similar to what I've used for my personal projects could be REALLY damn useful. I don't even know why it isn't some standard practice that exists since the dawn of Software Engineering
https://github.com/cowprotocol/solver-rewards/pull/504

> harisang: @fhenneke A quick and somewhat sloppy way to test the code is to look at
> 3cbe5be
> and then look at the follow-up commits that add a corrected price at the auction_prices_corrections.sql file, so that the test passes again.
> Not the best way to test things, but at least it shows some things
>
> fhenneke: At some point we need reasonable test. Leaking test code into production is quite sketchy.

Come on guys :/

## 16:00

I'm kinda stuck resource wise now and I have to be creative.
I can't get GBs of Orders from cow API (rate limit) and even then processing all of it might be heavy (but would work locally).
Dune has a "Free trial" that looks scary not like a free-trial when about to pay. And I barely know what data do I want. I had in my to reproduce charts/analysis that would have highligthed CIP-65 raised issues. That means I would want to run analytics on all Auctions/Settlements/Rewards that happened over said period. Cow API doesn't allow fancy queries, and Dune, well might try it I guess ...

Starting from these primitives:

The order stated limit, Fees Absolute, Fees as Percentage of transaction volume, Surplus Absolute, surplus in percent, transaction volume Absolute, transaction volume relative to order limits; And also token price in ETH, if it's a buy/sell, and the score/refrence score

Then for each unbounded "ratios/relative", compute a distribution and the squared deviation, or do K-cluster or shit like that (I know that from ML, idk how it transfers to Finance lol)

Been working with Opus 5.6 instea dof 5.5 and It shows: Opus 5.6 is REALLY having a shit character wanting to play Dora the explorer and over-deliver and do stuff we didn't ask. Fine here but must really be cuffed in more important settings. Anthropic PLS stop tuning your models to act like Terminator, thx.

Asked claude to write a python script fetching these from APIs and load it in polars. Cuz figuring out how to get the data in API would take me over an hour, and it decided to run the script on his own environment and give me the Zip result and a "trust me bro" fck u. I asked for the script, not for the whole data thing. smh.

Models: Looks doesn't matter
Bilionaires: Money doesn't matter
People with Dune credits: Credits don't matter
Me without credits:
> 17:46:01 INFO      0 of 2400 already downloaded
> 17:46:17 INFO      100/2400 downloaded, **about 6 min left**

### 19:00

For real the cloud agent context so shit and his attitude, now I'm using a local agent and made them distrust each others, screw you cloud claude

## 21:00

I hacked together data from the CoW API. The two glitchy orders turn out to be almost half of all trades that week, so they become part of the baseline and outlier detection no longer sees them. I can't get a full year of data, so I artificially keep only a few of their transactions to demonstrate the rest of the procedure.

## 2:10
Bro is over-engineering his cover letter lol