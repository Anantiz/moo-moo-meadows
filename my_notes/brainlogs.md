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
I'll probably try to look at Github Issue$s and do PRs on Repos more than build something myself here, will surely have more depth/use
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