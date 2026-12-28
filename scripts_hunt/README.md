# Analytics on CoW Protocol fills

Plain scatter plots of CoW Protocol trades on Base, from 25 February to 17 March 2025. No order is
marked as special: if something is odd, it should show up on a chart by itself.

## Run it

```sh
cd scripts_hunt
nix develop                    # Python with polars and matplotlib

python analytics.py fetch      # 1. download raw answers      -> cache/
python analytics.py process    # 2. turn them into one table  -> out/fills.parquet
python analytics.py chart      # 3. draw all the charts       -> out/scatter_buy.png, out/scatter_sell.png
```

Buy and sell orders have separate images, with the same axes. The colour of a dot is its week.

Only `fetch` uses the network. From an empty `cache/` it takes 30 to 50 minutes, mostly to find the extra
buy orders. Stop it with Ctrl+C
whenever you like: the next run carries on. After changing a formula, rerun `process` and `chart`. After
changing the look, only `chart`.

## Choose how much to download

`fetch` draws auction IDs at random, week by week. The numbers are in `WEEKS`, at the top of the script:

| Week | IDs drawn |
|---|---|
| 25 February to 3 March | 600 |
| 4 to 10 March | 2,400 |
| 11 to 17 March | 600 |

About 4 IDs in 10 are real auctions. Raise a number and run `fetch` again: it keeps the IDs it already
has and downloads only the new ones (up to about 5,000 per week, beyond that the draw changes).

Weeks are not sampled equally, so don't compare how many dots each has.

## The extra buy orders

Only 1 to 3 orders in 100 are buys, so a random sample has almost none. `fetch` adds 100 per week
(`EXTRA_BUYS_PER_WEEK`), found on the chain instead of in the CoW API:

1. List every trade of the three weeks with `eth_getLogs` on `base.api.pocket.network`, a free node that
   needs no key. 91 requests of 10,000 blocks. Each trade comes with its order ID.
2. Draw one random fill per order, then put the orders in random order. An order can be executed in many
   auctions, a bit each time, and each execution is a fill. Here each order keeps only one of them.
3. Read their transactions, 10 at a time, on `mainnet.base.org`. The calldata of a settlement says buy or
   sell, and ends with the auction ID. Stop at 100 buys in each week.
4. Download only those auctions and orders from the CoW API.

What it does to the charts:

- **The number of buys against sells is not real.** Buys were added on purpose, sells were not.
- **An added dot stands for an order, not for a fill.** An order filled 5,000 times has the same chance as
  one filled once, so repeated filling only shows in the random sample.

The column `extra_buy` in the table is true for the added fills. Filter on it to get the random sample back.

## What is in the cache

`cache/orders_meta.json` describes the orders downloaded so far: how many, buy or sell, per week, class,
status, and when they were created. `fetch` rewrites it each time it pulls new orders. It counts each
order once, however many times it was filled.

## The table

One row per fill: one order executed in one auction.

| Column | Meaning |
|---|---|
| `volume_eth` | amount executed, in ETH |
| `surplus_ratio` | how much better than the order's limit, divided by the volume |
| `fee_ratio` | amount paid beyond the clearing price, divided by the amount sold. Inferred, the API doesn't give it |
| `filled_ratio` | share of the order executed by this fill |
| `score_eth` | score of the winning solution |
| `reference_score_eth` | score the auction would have had without that solver |
| `reward_ratio` | (score - reference score) / volume, before the protocol's cap on rewards |
| `token_price_eth` | price of one token: the one bought for a sell order, the one sold for a buy order |

Good to know when reading the charts:

- Score, reference score and reward belong to a whole solution. A solution with 3 orders gives 3 dots
  with the same score.
- Some pairs line up by construction: the surplus and reward ratios are both divided by the volume.
- Wins that never settled are left out, because nothing was traded.
