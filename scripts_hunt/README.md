# Analytics on CoW Protocol fills

Plain scatter plots of CoW Protocol trades on Base, from 25 February to 17 March 2025. No order is
marked as special: if something is odd, it should show up on a chart by itself.

## Run it

```sh
cd scripts_hunt
nix develop                    # Python with polars and matplotlib

python analytics.py fetch      # 1. download raw answers      -> cache/
python analytics.py process    # 2. turn them into one table  -> out/fills.parquet
python analytics.py chart      # 3. draw all the charts       -> out/scatter_matrix.png
```

Only `fetch` uses the network. From an empty `cache/` it takes about 15 minutes. Stop it with Ctrl+C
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
