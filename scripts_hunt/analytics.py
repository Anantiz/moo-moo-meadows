"""Scatter plots of CoW Protocol fills on Base, 25 February to 17 March 2025.

python analytics.py fetch      download a random sample of auctions, extra buy orders, and their orders, into cache/
python analytics.py process    turn cache/ into one table, out/fills.parquet
python analytics.py chart      draw every pair of measures, out/scatter_buy.png and out/scatter_sell.png
python analytics.py scan       look for outliers with four classic methods, out/alerts_*.csv

See README.md for what each column means. To redo the published results, use reproduce.py instead.
"""
import argparse
import itertools
import json
import math
import os
import pathlib
import random
import time
import urllib.error
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import UTC, datetime
from fractions import Fraction

import matplotlib

matplotlib.use("Agg")                         # draw to files, no window needed
import matplotlib.pyplot as plt
import numpy as np
import polars as pl
from sklearn.ensemble import IsolationForest

HERE = pathlib.Path(__file__).parent
CACHE, OUT = HERE / "cache", HERE / "out"
API = "https://api.cow.fi/base/api"
NODE = "https://mainnet.base.org"             # public Base node: token decimals, and transactions by hash
LOG_NODE = "https://base.api.pocket.network"  # free, no key. NODE refuses eth_getLogs, this one accepts it

# How many auction IDs to draw per week. About 4 in 10 exist. Raise a number and run fetch again:
# what is already in cache/ is not downloaded twice.
# Base makes a block every 2 s, so blocks are dates. The IDs are a bit wider than the blocks.
WEEKS = [
    # week               IDs to draw  auction IDs                blocks
    ("25 Feb - 3 Mar",   600,         (24_216_535, 24_269_200), (26_826_127, 27_128_526)),
    ("4 - 10 Mar",       2400,        (24_269_000, 24_325_000), (27_128_527, 27_430_926)),
    ("11 - 17 Mar",      600,         (24_321_895, 24_375_300), (27_430_927, 27_733_326)),
]

# Buy orders are rare, so extra ones are drawn on top of the sample above. Raise it and run fetch again.
EXTRA_BUYS_PER_WEEK = 20

SETTLEMENT = "0x9008d19f58aabd9ed0d60971565aa8510560ab41"      # the contract every CoW trade goes through
TRADE_EVENT = "0xa07a543ab8a018198e99ca0184c93fe9050a79400a0a723441f84de1d972cc17"
LOG_BLOCKS = 10_000                           # blocks per eth_getLogs request

# The two CIP-65 orders. Only scan uses them, to rebalance its input and to grade the result. They made
# 48% of all fills from 4 to 10 March, and what is that common can't be an outlier. See README.md.
GLITCHED_ORDERS = ("0x3971adfb", "0x3c8a1b22")
GLITCHED_FILLS_KEPT = 2                       # per order, drawn at random
ALERTS_SHOWN = 5                              # per run, the rest is in the CSV files

ETH, WETH = "0x" + "e" * 40, "0x4200000000000000000000000000000000000006"
WEI = 10**18


# --- 1. fetch -----------------------------------------------------------------------------------

def cache_file(path):
    return CACHE / (path.strip("/").replace("/", "_") + ".json")


def cached(path):
    if not cache_file(path).exists():
        raise SystemExit(f"{path} is not in cache/. Run: python analytics.py fetch")
    return json.loads(cache_file(path).read_text())


def save(file, data):
    """Write to a temporary file, then rename, so that Ctrl+C can't leave half a file."""
    temporary = file.with_name(file.name + ".tmp")
    temporary.write_bytes(data)
    os.replace(temporary, file)


def wait(attempt, who, problem):
    """Pause before a request: 0.5 s, then twice as long after each failure. Says so when it is a retry."""
    seconds = 0.5 * 2**attempt
    if attempt:
        if isinstance(problem, urllib.error.HTTPError):
            problem = "rate limit reached" if problem.code == 429 else f"HTTP error {problem.code}"
        print(f"  {who}: {problem}. Waiting {seconds:.0f} s, then retry {attempt}", flush=True)
    time.sleep(seconds)


def download(path):
    """Save one API answer. True if it worked."""
    problem = None
    for attempt in range(5):
        wait(attempt, "CoW API", problem)     # 4 workers x 2 a second = 8, the API allows 10
        try:
            request = urllib.request.Request(API + path, headers={"User-Agent": "analytics-sample"})
            body = urllib.request.urlopen(request, timeout=30).read()
            json.loads(body)
        except urllib.error.HTTPError as error:
            if error.code != 404:
                problem = error
                continue
            body = b"null"                    # normal: many IDs have no auction behind them
        except (OSError, ValueError) as error:
            problem = error
            continue
        save(cache_file(path), body)
        return True
    print(f"  CoW API: gave up on {path}", flush=True)
    return False


def download_all(what, paths):
    todo = [p for p in paths if not cache_file(p).exists()]
    print(f"{what}: {len(paths) - len(todo)} in cache, {len(todo)} to download", flush=True)
    failed, start = 0, time.monotonic()
    pool = ThreadPoolExecutor(4)
    try:
        for n, job in enumerate(as_completed([pool.submit(download, p) for p in todo]), 1):
            failed += not job.result()
            if failed == n == 20:
                raise SystemExit("The first 20 downloads all failed. Check the network, then run again.")
            if n % 100 == 0 or n == len(todo):
                left = (time.monotonic() - start) / n * (len(todo) - n)
                print(f"  {n}/{len(todo)}, about {left / 60:.1f} min left", flush=True)
    finally:
        pool.shutdown(cancel_futures=True)
    if failed:
        raise SystemExit(f"{failed} downloads failed. Run again to retry only those.")


def drawn_ids():
    """The random auction IDs of each week. Same IDs on every run."""
    for week, count, ids, blocks in WEEKS:
        for i in random.Random(65).sample(range(*ids), count):
            yield week, blocks, i


def extra_buys():
    """The extra buy fills chosen by find_buys, as (week, auction ID, order ID)."""
    file = CACHE / "extra_buys.json"
    return json.loads(file.read_text()) if file.exists() else []


def settled_solutions():
    """Winning solutions that reached the chain. A win that never settled traded nothing.

    The last value is None for the random sample. For an extra buy it is the order that was drawn:
    the other orders of that solution came along with it, they were not drawn.
    """
    def winners(auction):
        return [s for s in auction["solutions"] if s["isWinner"] and s.get("txHash")]

    for week, (first, last), i in drawn_ids():
        auction = cached(f"/v2/solver_competition/{i}")
        if auction and first <= auction["auctionStartBlock"] <= last:
            for solution in winners(auction):
                yield week, auction, solution, None
    for week, i, uid in extra_buys():
        if auction := cached(f"/v2/solver_competition/{i}"):
            for solution in winners(auction):
                if uid in {t["id"] for t in solution["orders"]}:
                    yield week, auction, solution, uid


def ask_node(node, calls):
    """Send calls, a list of (method, params), in one request. The results, in the same order."""
    body = json.dumps([{"jsonrpc": "2.0", "id": n, "method": method, "params": params}
                       for n, (method, params) in enumerate(calls)]).encode()
    problem = None
    for attempt in range(6):
        wait(attempt, node.removeprefix("https://"), problem)      # at most 2 requests a second
        try:
            request = urllib.request.Request(node, body, {
                "Content-Type": "application/json", "User-Agent": "analytics-sample"})
            answers = json.loads(urllib.request.urlopen(request, timeout=60).read())
            if isinstance(answers, dict):     # some nodes answer a list of one call without the list
                answers = [answers]
            results = {a["id"]: a["result"] for a in answers}
            if all(results[n] is not None for n in range(len(calls))):
                return [results[n] for n in range(len(calls))]
            problem = "part of the answer is missing"
        except (KeyError, TypeError):         # an error instead of a result
            problem = "it refused part of the request"
        except (OSError, ValueError) as error:                     # refused, or cut off
            problem = error
    raise SystemExit(f"{node} keeps refusing. Wait a little, then run again to carry on.")


def list_trades():
    """Every fill of the three weeks, from the chain: (block, transaction, place in it, order ID)."""
    first, last = WEEKS[0][3][0], WEEKS[-1][3][1]
    starts = range(first, last + 1, LOG_BLOCKS)
    files = {start: CACHE / f"trades_{start}_{min(start + LOG_BLOCKS - 1, last)}.json" for start in starts}
    todo = [start for start in starts if not files[start].exists()]
    print(f"lists of trades: {len(starts) - len(todo)} in cache, {len(todo)} to download", flush=True)
    for n, start in enumerate(todo, 1):
        logs, = ask_node(LOG_NODE, [("eth_getLogs", [{
            "address": SETTLEMENT, "topics": [TRADE_EVENT],
            "fromBlock": hex(start), "toBlock": hex(min(start + LOG_BLOCKS - 1, last))}])])
        if not logs:
            raise SystemExit(f"{LOG_NODE} found no trade from block {start}. That can't be right, run again later.")
        place, trades = Counter(), []
        for log in sorted(logs, key=lambda log: (int(log["blockNumber"], 16), int(log["logIndex"], 16))):
            tx = log["transactionHash"]
            # The order ID, 56 bytes, comes last in the event, padded to 64.
            trades.append((int(log["blockNumber"], 16), tx, place[tx], "0x" + log["data"][-128:-16]))
            place[tx] += 1
        save(files[start], json.dumps(trades).encode())
        if n % 10 == 0 or n == len(todo):
            print(f"  {n}/{len(todo)} lists downloaded", flush=True)
    return [trade for start in starts for trade in json.loads(files[start].read_text())]


def decode_settlement(calldata):
    """The auction ID and the kind of each trade. None if the contract was called through another one."""
    raw = bytes.fromhex(calldata[2:])
    if raw[:4].hex() != "13d79a0b":           # settle(tokens, clearingPrices, trades, interactions)
        return None
    args = raw[4:]

    def word(at):
        return int.from_bytes(args[at:at + 32], "big")

    trades, kinds = word(64), []
    for n in range(word(trades)):
        trade = trades + 32 + word(trades + 32 + 32 * n)
        kinds.append("buy" if word(trade + 32 * 8) & 1 else "sell")     # lowest bit of the trade's flags
    return int.from_bytes(raw[-8:], "big"), kinds


def find_buys():
    """Choose the extra buy fills: one random fill per order, then random orders until there are enough.

    One fill per order, so an order filled thousands of times has the same chance as any other.
    """
    fills = {}
    for block, tx, place, uid in list_trades():
        fills.setdefault(uid, []).append((block, tx, place))
    draw = random.Random(65)
    one_each = [(uid, *draw.choice(fills[uid])) for uid in sorted(fills)]
    draw.shuffle(one_each)

    file = CACHE / "settlements.json"
    settlements = json.loads(file.read_text()) if file.exists() else {}
    sampled = {i for _, _, i in drawn_ids()}  # a fill already in the random sample is not added twice
    chosen = []
    try:
        for week, _, _, (first, last) in WEEKS:
            candidates, buys, read = [c for c in one_each if first <= c[1] <= last], [], 0
            for batch in itertools.batched(candidates, 10):
                if len(buys) >= EXTRA_BUYS_PER_WEEK:
                    break
                todo = sorted({tx for _, _, tx, _ in batch} - settlements.keys())
                if todo:
                    answers = ask_node(NODE, [("eth_getTransactionByHash", [tx]) for tx in todo])
                    settlements.update({tx: decode_settlement(a["input"]) for tx, a in zip(todo, answers)})
                for uid, _, tx, place in batch:
                    if settlements[tx]:
                        auction, kinds = settlements[tx]
                        if kinds[place] == "buy" and auction not in sampled:
                            buys.append((week, auction, uid))
                read += len(batch)
                if read % 100 == 0:
                    save(file, json.dumps(settlements).encode())
                    print(f"  {week}: {len(buys)} buy orders among {read} orders", flush=True)
            chosen += buys[:EXTRA_BUYS_PER_WEEK]
            print(f"{week}: {len(buys[:EXTRA_BUYS_PER_WEEK])} extra buy orders, after reading {read} orders "
                  f"of {len(candidates)}", flush=True)
    finally:                                  # also after Ctrl+C: keep what was read
        save(file, json.dumps(settlements).encode())
    save(CACHE / "extra_buys.json", json.dumps(chosen).encode())


def fetch_decimals(tokens):
    """The API gives prices per 10^18 raw units. Decimals turn that into the price of 1 token."""
    file = CACHE / "decimals.json"
    known = json.loads(file.read_text()) if file.exists() else {ETH: 18}
    todo = sorted(tokens - known.keys())
    print(f"token decimals: {len(tokens) - len(todo)} in cache, {len(todo)} to download", flush=True)
    for batch in itertools.batched(todo, 10):
        calls = [{"jsonrpc": "2.0", "id": n, "method": "eth_call",
                  "params": [{"to": token, "data": "0x313ce567"}, "latest"]}      # decimals()
                 for n, token in enumerate(batch)]
        request = urllib.request.Request(NODE, json.dumps(calls).encode(), {
            "Content-Type": "application/json", "User-Agent": "analytics-sample"})
        for answer in json.loads(urllib.request.urlopen(request, timeout=30).read()):
            if len(answer.get("result", "")) > 2:
                known[batch[answer["id"]]] = int(answer["result"], 16)
        save(file, json.dumps(known, indent=1).encode())
        time.sleep(0.5)
    if missing := tokens - known.keys():
        print(f"  no decimals for {len(missing)} tokens. Run again to retry.")


def describe_orders(new, solutions):
    """Write cache/orders_meta.json: what the cached orders are. Recounted from the files each time."""
    weeks = {}
    for week, _, solution, _ in solutions:
        weeks.setdefault(week, set()).update(t["id"] for t in solution["orders"])
    files = list(CACHE.glob("v1_orders_*.json"))
    orders = [order for file in files if (order := json.loads(file.read_text()))]
    kinds = {order["uid"]: order["kind"] for order in orders}
    created = sorted(order["creationDate"] for order in orders)

    def count(values):
        return dict(sorted(Counter(values).items()))

    meta = {
        "updated": datetime.now(UTC).isoformat(timespec="seconds"),
        "new_in_last_pull": new,
        "orders": len(orders),
        "unknown_to_the_api": len(files) - len(orders),
        "created_first": created[0] if created else None,
        "created_last": created[-1] if created else None,
        "kind": count(kinds.values()),
        "kind_per_week_filled": {week: count(kinds[uid] for uid in uids if uid in kinds)
                                 for week, uids in weeks.items()},
        "class": count(order["class"] for order in orders),
        "status": count(order["status"] for order in orders),
        "partially_fillable": sum(order["partiallyFillable"] for order in orders),
        "different_owners": len({order["owner"] for order in orders}),
    }
    save(CACHE / "orders_meta.json", json.dumps(meta, indent=1).encode())
    print(f"{new} new orders, {len(orders)} in total -> cache/orders_meta.json")


def fetch():
    CACHE.mkdir(exist_ok=True)
    download_all("auctions", [f"/v2/solver_competition/{i}" for _, _, i in drawn_ids()])
    find_buys()
    download_all("auctions of the extra buy orders",
                 sorted({f"/v2/solver_competition/{i}" for _, i, _ in extra_buys()}))
    fetch_orders(list(settled_solutions()))


def fetch_orders(solutions):
    trades = [t for _, _, solution, _ in solutions for t in solution["orders"]]
    # The auction lacks the order's limits and its kind (buy or sell), so ask for each order once.
    before = len(list(CACHE.glob("v1_orders_*.json")))
    try:
        download_all("orders", sorted({f"/v1/orders/{t['id']}" for t in trades}))
    finally:                                  # also after Ctrl+C: some orders may have arrived
        new = len(list(CACHE.glob("v1_orders_*.json"))) - before
        if new or not (CACHE / "orders_meta.json").exists():
            describe_orders(new, solutions)
    fetch_decimals({t[side].lower() for t in trades for side in ("sellToken", "buyToken")})


# --- 2. process ---------------------------------------------------------------------------------

def price(prices, token):
    """Native ETH has no price of its own in the API. WETH is worth the same."""
    return prices.get(token) or (prices.get(WETH) if token == ETH else None)


def one_fill(trade, order, prices, clearing):
    """The measures that belong to one order. None if the API lacks a price or the order."""
    if order is None:
        return None
    sold, bought = int(trade["sellAmount"]), int(trade["buyAmount"])
    limit_sell, limit_buy = int(order["sellAmount"]), int(order["buyAmount"])
    sell_token, buy_token = order["sellToken"].lower(), order["buyToken"].lower()

    # A fill can cover only part of the order, so the limit is scaled down to the fill.
    if order["kind"] == "buy":                # "I want this much, and pay AT MOST the limit"
        surplus = Fraction(bought * limit_sell, limit_buy) - sold
        executed, token, filled = sold, sell_token, bought / limit_buy
    else:                                     # "I sell this much, and want AT LEAST the limit"
        surplus = bought - Fraction(sold * limit_buy, limit_sell)
        executed, token, filled = bought, buy_token, sold / limit_sell

    token_price = price(prices, token)
    clear_sell, clear_buy = price(clearing, sell_token), price(clearing, buy_token)
    if not (token_price and clear_sell and clear_buy and executed and sold):
        return None
    # The API gives no total fee per fill. This is what was paid beyond the clearing price.
    fee = sold - Fraction(bought * clear_buy, clear_sell)
    return {
        "order_uid": trade["id"], "kind": order["kind"], "token": token,
        "token_price_raw": token_price / WEI,
        "volume_eth": executed * token_price / WEI**2,
        "surplus_ratio": float(surplus / executed),
        "fee_ratio": float(fee / sold),
        "filled_ratio": filled,
    }


def process(solutions=None):
    rows, skipped = [], 0
    for week, auction, solution, drawn in solutions or settled_solutions():
        prices = {t.lower(): int(p) for t, p in auction["auction"]["prices"].items()}
        clearing = {t.lower(): int(p) for t, p in solution["clearingPrices"].items()}
        fills = [one_fill(t, cached(f"/v1/orders/{t['id']}"), prices, clearing) for t in solution["orders"]]
        if None in fills:                     # without all its fills, the solution's volume is wrong
            skipped += 1
            continue
        # Reward before the protocol's cap: all winning scores, minus the score without this solver.
        reference = int(solution["referenceScore"] or 0)
        reward = sum(int(s["score"]) for s in auction["solutions"] if s["isWinner"]) - reference
        rows += [{
            "week": week, "auction_id": auction["auctionId"], "block": auction["auctionStartBlock"],
            "transaction": solution["txHash"], "solver": solution["solverAddress"], "extra_buy": drawn is not None, **fill,
            "score_eth": int(solution["score"]) / WEI, "reference_score_eth": reference / WEI,
            "reward_ratio": reward / WEI / sum(f["volume_eth"] for f in fills),
        } for fill in fills if drawn in (None, fill["order_uid"])]

    decimals = json.loads((CACHE / "decimals.json").read_text())
    table = pl.DataFrame(rows, infer_schema_length=None).with_columns(
        decimals=pl.col("token").replace_strict(decimals, default=None, return_dtype=pl.Int64))
    table = table.with_columns(
        token_price_eth=pl.col("token_price_raw") * 10.0 ** (pl.col("decimals") - 18)).drop("token_price_raw")
    OUT.mkdir(exist_ok=True)
    table.write_parquet(OUT / "fills.parquet")
    table.select("transaction", "auction_id", "order_uid", "extra_buy").write_csv(OUT / "ids.csv")
    print(table.group_by("week", "kind", maintain_order=True).agg(
        pl.col("auction_id").n_unique().alias("auctions"), pl.len().alias("fills"),
        pl.col("order_uid").n_unique().alias("orders")))
    print(f"{len(table)} fills -> out/fills.parquet, out/ids.csv ({skipped} solutions skipped, a price or order is missing)")


# --- 3. chart -----------------------------------------------------------------------------------

MEASURES = {                                  # column: (name, unit)
    "surplus_ratio": ("Surplus", "% of volume"),
    "fee_ratio": ("Fee", "% of amount sold"),
    "filled_ratio": ("Filled", "% of order"),
    "reward_ratio": ("Uncapped reward", "% of volume"),
    "volume_eth": ("Volume", "ETH"),
    "score_eth": ("Score", "ETH"),
    "reference_score_eth": ("Reference score", "ETH"),
    "token_price_eth": ("Token price", "ETH per token"),
}
WEEK_COLOUR = {week: colour for (week, *_), colour in zip(WEEKS, ["#257de0", "#f47230", "#1f9d6b"])}
HIGHLIGHTS = [                                # title, x, y: the few pairs shown in the main README
    ("Tiny trades, huge surplus", "surplus_ratio", "volume_eth"),
    ("High score for almost no trade", "volume_eth", "score_eth"),
    ("Orders that barely get filled", "filled_ratio", "reward_ratio"),
]
INK, MUTED, GRID = "#191919", "#666666", "#e8e8e8"


def tick_label(power):
    if -3 <= power <= 3:
        return f"{10.0**power:,.{max(0, -power)}f}"
    if 4 <= power <= 8:
        return f"{10**(power - 3):,}k" if power < 6 else f"{10**(power - 6):,}M"
    return f"$10^{{{power}}}$"


def axis_scale(values):
    """Log positions for one measure, with a separate "0" line, since zero has no logarithm."""
    positive = values.filter(values > 0).log10()
    low, high = math.floor(positive.min()), math.ceil(positive.max())
    step = max(1, math.ceil((high - low) / 5))
    powers = list(range(high, low - 1, -step))[::-1]
    zero = low - max(1, (high - low) * 0.2) if (values <= 0).any() else None
    positions = [math.log10(v) if v > 0 else zero for v in values]
    ticks = ([zero] if zero is not None else []) + powers
    labels = (["≤ 0"] if zero is not None else []) + [tick_label(p) for p in powers]
    margin = (high - low) * 0.05
    return positions, ticks, labels, (ticks[0] - margin if zero is not None else low - margin, high + margin), zero


def chart():
    table = pl.read_parquet(OUT / "fills.parquet")
    missing = table.filter(pl.col("token_price_eth").is_null())["kind"]
    # Shuffled, so that neither colour is always drawn on top of the other.
    table = table.drop_nulls(list(MEASURES)).sample(fraction=1, shuffle=True, seed=65)
    scales = {}
    for column, (_, unit) in MEASURES.items():
        positions, *scales[column] = axis_scale(table[column] * (100 if unit.startswith("%") else 1))
        table = table.with_columns(pl.Series(f"{column}_position", positions, dtype=pl.Float64))
    plt.rcParams.update({"font.size": 15, "xtick.labelsize": 12, "text.color": INK, "axes.labelcolor": INK,
                         "xtick.color": MUTED, "ytick.color": MUTED, "axes.edgecolor": "#c8c8c8"})
    draw_highlights(table, scales)
    for kind in ("buy", "sell"):              # same axes on both images, so that they can be compared
        draw_matrix(kind, table.filter(pl.col("kind") == kind), scales, (missing == kind).sum())


def draw_pair(axis, table, scales, x, y, colours):
    """One scatter plot: measure x against measure y."""
    for name, which in ((x, "x"), (y, "y")):
        ticks, labels, limits, zero = scales[name]
        title, unit = MEASURES[name]
        axis.set(**{f"{which}ticks": ticks, f"{which}ticklabels": labels,
                    f"{which}lim": limits, f"{which}label": f"{title} ({unit})"})
        if zero is not None:
            (axis.axvline if which == "x" else axis.axhline)(zero, color="#b0b0b0", lw=1, ls=":", zorder=1)
    axis.scatter(table[f"{x}_position"], table[f"{y}_position"], c=colours, s=24, alpha=0.4, linewidths=0, zorder=2)
    axis.grid(color=GRID, lw=0.8)
    axis.set_axisbelow(True)
    axis.spines[["top", "right"]].set_visible(False)
    axis.tick_params(length=0)


def draw_highlights(table, scales):
    """A few pairs, large enough to read in a web page."""
    figure, axes = plt.subplots(1, len(HIGHLIGHTS), figsize=(16, 6.2))
    for axis, (title, x, y) in zip(axes, HIGHLIGHTS):
        draw_pair(axis, table, scales, x, y, [WEEK_COLOUR[week] for week in table["week"]])
        axis.set_title(title, fontsize=17, weight="bold", loc="left", pad=12)
    handles = [plt.Line2D([], [], marker="o", ls="", ms=11, color=colour, label=week)
               for week, colour in WEEK_COLOUR.items()]
    figure.legend(handles=handles, loc="lower center", fontsize=16, frameon=False, ncols=3, handletextpad=0.2)
    figure.tight_layout(rect=(0, 0.08, 1, 1), w_pad=2.5)
    figure.savefig(OUT / "highlights.png", dpi=130, facecolor="white")
    plt.close(figure)
    print(f"{len(HIGHLIGHTS)} charts, {len(table)} fills -> out/highlights.png")


def draw_matrix(kind, table, scales, missing):
    colours = [WEEK_COLOUR[week] for week in table["week"]]
    columns, size = list(MEASURES), len(MEASURES) - 1
    figure, axes = plt.subplots(size, size, figsize=(32, 28))
    for row, column in itertools.product(range(size), range(size)):
        axis = axes[row][column]
        if column > row:                      # the same pair again, with its axes swapped
            axis.axis("off")
            continue
        draw_pair(axis, table, scales, columns[column], columns[row + 1], colours)

    extra = table["extra_buy"].sum()
    zeros = [f"{MEASURES[c][0].lower()} {(table[c] <= 0).sum()}" for c in columns if (table[c] <= 0).any()]
    notes = [f"One dot = one fill: one order executed in one auction. {len(table):,} {kind} fills."]
    if extra:
        notes += [
            f"{len(table) - extra:,} come from random auctions, where one order can have many dots.",
            f"{extra:,} were added, each from a different order, even if that order was filled many times.",
        ]
    notes += [
        "Weeks are not sampled equally: compare where dots are, not how many each week has.",
        "All axes are logarithmic: equal distances multiply the value, they don't add to it.",
    ]
    if zeros:
        notes.append(f"Dotted line = fills at zero or below ({', '.join(zeros)}).")
    if missing:
        notes.append(f"Not drawn: {missing} fills whose token has no known decimals.")
    figure.tight_layout(h_pad=1.5, w_pad=1.5)
    figure.text(0.47, 0.975, f"CoW Protocol {kind} orders on Base, 25 February to 17 March 2025",
                fontsize=30, weight="bold", va="top")
    figure.text(0.47, 0.945, "\n".join(notes), fontsize=18, color=MUTED, va="top", linespacing=1.6)
    handles = [plt.Line2D([], [], marker="o", ls="", ms=14, color=colour,
                          label=f"{week} ({(table['week'] == week).sum():,} fills)")
               for week, colour in WEEK_COLOUR.items()]
    figure.legend(handles=handles, loc="upper left", bbox_to_anchor=(0.465, 0.83), fontsize=20,
                  frameon=False, ncols=3, handletextpad=0.2)
    figure.savefig(OUT / f"scatter_{kind}.png", dpi=130, facecolor="white")
    plt.close(figure)
    print(f"{size * (size + 1) // 2} charts, {len(table)} {kind} fills -> out/scatter_{kind}.png")


# --- 4. scan ------------------------------------------------------------------------------------

RATIOS = ["surplus_ratio", "fee_ratio", "filled_ratio", "reward_ratio"]     # comparable between any two orders


def outliers(table, normal):
    """For each method, one True or False per fill of table. What is usual is learned from normal only.

    The methods never see which orders are glitched. Ratios cover many powers of ten, so all of this
    is done on their log10.
    """
    def log_ratios(fills):
        values = fills.select(RATIOS).to_numpy()
        return np.log10(np.where(values > 0, values, np.nan))    # zero has no log: that ratio is not tested

    past, logs = log_ratios(normal), log_ratios(table)
    centre, spread = np.nanmean(past, axis=0), np.nanstd(past, axis=0)
    median = np.nanmedian(past, axis=0)
    mad = 1.4826 * np.nanmedian(np.abs(past - median), axis=0)   # 1.4826 puts it on the scale of spread
    low, high = np.nanpercentile(past, [25, 75], axis=0)
    box = high - low
    # Most orders are filled at 100%, so the usual distance of "filled" is 0: MAD and IQR can't judge it.
    mad, box = np.where(mad > 1e-9, mad, np.inf), np.where(box > 1e-9, box, np.inf)

    # The forest looks at the four ratios together. It has no threshold of its own: take what is odder
    # than 99% of the normal fills.
    empty = np.nanmin(past, axis=0) - 1
    past, filled = np.where(np.isnan(past), empty, past), np.where(np.isnan(logs), empty, logs)
    forest = IsolationForest(n_estimators=300, random_state=65).fit(past)
    limit = np.quantile(-forest.score_samples(past), 0.99)
    return {
        "z-score": (np.abs(logs - centre) > 3 * spread).any(axis=1),
        "MAD": (np.abs(logs - median) > 3.5 * mad).any(axis=1),
        "IQR": ((logs < low - 3 * box) | (logs > high + 3 * box)).any(axis=1),
        "isolation forest": -forest.score_samples(filled) > limit,
    }


def markdown_table(header, rows):
    """Print a Markdown table, padded so that it also reads well in a terminal."""
    rows = [[str(cell) for cell in row] for row in rows]
    widths = [max(len(row[n]) for row in [header, *rows]) for n in range(len(header))]
    for row in [header, ["-" * width for width in widths], *rows]:
        print("| " + " | ".join(cell.ljust(width) for cell, width in zip(row, widths)) + " |")


def report(title, table, normal, file):
    """Print how each method did, then the first alerts, as Markdown. Save every flagged fill."""
    truth, methods = table["glitched"].to_numpy(), outliers(table, normal)
    votes = np.sum(list(methods.values()), axis=0)
    print(f"\n## {title}\n\n{len(table)} fills, {truth.sum()} of them glitched.\n")
    markdown_table(["Method", "Glitched fills caught", "Others flagged"], [
        [method, f"{(flagged & truth).sum()} of {truth.sum()}", (flagged & ~truth).sum()]
        for method, flagged in [*methods.items(), ("**at least 3 methods**", votes >= 3)]])

    flagged = table.with_columns(pl.Series(name, values) for name, values in methods.items()).with_columns(
        votes=pl.Series(votes)).filter(pl.col("votes") > 0).sort("votes", "reward_ratio", descending=True)
    flagged.write_csv(OUT / file)
    alerts = flagged.filter(pl.col("votes") >= 3)
    if len(alerts):
        print(f"\n**ALERT**, at least 3 of 4 methods agree ({len(alerts)} fills):\n")
        markdown_table(["Votes", "Kind", "Auction", "Order", "Surplus", "Reward (of volume)"], [
            [f"{fill['votes']}/4", fill["kind"], fill["auction_id"], f"`{fill['order_uid'][:10]}`",
             f"{fill['surplus_ratio']:,.2%}", f"{fill['reward_ratio']:,.2%}"]
            for fill in alerts.head(ALERTS_SHOWN).iter_rows(named=True)])
    if len(alerts) > ALERTS_SHOWN:
        print(f"\n... and {len(alerts) - ALERTS_SHOWN} more.")
    print(f"\nAll {len(flagged)} fills flagged by at least one method: `out/{file}`")


def scan():
    table = pl.read_parquet(OUT / "fills.parquet").with_columns(
        glitched=pl.any_horizontal(pl.col("order_uid").str.starts_with(order) for order in GLITCHED_ORDERS))
    glitched = table.filter("glitched").sample(fraction=1, shuffle=True, seed=65)
    kept = glitched.group_by("order_uid", maintain_order=True).head(GLITCHED_FILLS_KEPT)
    safe = table.filter(~pl.col("glitched"))
    balanced = pl.concat([safe, kept.select(table.columns)])
    first_week = WEEKS[0][0]
    past, later = table.filter(pl.col("week") == first_week), table.filter(pl.col("week") != first_week)

    print("# Outlier scan")
    report("1. Learn from all fills, check the same fills", table, table, "alerts_all.csv")
    report("2. Same, but rebalanced", balanced, balanced, "alerts_rebalanced.csv")
    report(f"3. Learn from {first_week} only ({len(past)} fills), check all later fills", later, past,
           "alerts_learned.csv")
    report(f"4. Perfect model: learn from all {len(safe)} safe fills, check everything", table, safe, "alerts_perfect.csv")


if __name__ == "__main__":
    steps = {"fetch": fetch, "process": process, "chart": chart, "scan": scan}
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("step", choices=steps)
    try:
        steps[parser.parse_args().step]()
    except KeyboardInterrupt:
        raise SystemExit("\nStopped. Run the same command to carry on.")
