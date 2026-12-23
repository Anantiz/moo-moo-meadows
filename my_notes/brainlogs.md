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