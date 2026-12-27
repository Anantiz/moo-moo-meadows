#!/usr/bin/env python3
"""Compare what CoW auctions paid out with what they really traded.

python odd_auctions.py                 # 200 auctions from the CIP-65 week on Base
python odd_auctions.py 24275833 24275834
"""
import csv, json, pathlib, sys, time, urllib.error, urllib.request

API = "https://api.cow.fi/base/api/v2/solver_competition/"
FIRST, LAST = 24271290, 24288421        # range of CoW's first exclusion list (dune-queries de4e47c)
CACHE = pathlib.Path("cache")


def fetch(auction_id):
    """One auction as JSON. Saved on disk, so a rerun asks the API nothing."""
    path = CACHE / f"{auction_id}.json"
    if not path.exists():
        req = urllib.request.Request(f"{API}{auction_id}", headers={"User-Agent": "odd-auctions"})
        try:
            body = urllib.request.urlopen(req, timeout=30).read()
        except urllib.error.HTTPError as e:
            if e.code == 404:           # nobody bid in this auction
                return None
            raise
        CACHE.mkdir(exist_ok=True)
        path.write_bytes(body)
        time.sleep(0.3)                 # be polite, it's their production API
    return json.loads(path.read_text())


def analyse(auction):
    """One row per winning solution. All values in ETH."""
    prices = {token.lower(): int(p) for token, p in auction["auction"]["prices"].items()}
    winners = [s for s in auction["solutions"] if s["isWinner"]]
    total = sum(int(s["score"]) for s in winners)
    for s in winners:
        if any(o["buyToken"].lower() not in prices for o in s["orders"]):
            continue
        traded = sum(int(o["buyAmount"]) * prices[o["buyToken"].lower()] / 10**18 for o in s["orders"])
        if not traded:
            continue
        # Reward BEFORE the cap: all winning scores, minus the score the auction
        # would have reached without this solver.
        reward = total - int(s["referenceScore"] or 0)
        yield {
            "auction": auction["auctionId"],
            "order": s["orders"][0]["id"],
            "buy_token": s["orders"][0]["buyToken"],
            "traded_eth": traded / 10**18,
            "score_eth": int(s["score"]) / 10**18,
            "reward_uncapped_eth": reward / 10**18,
            "ratio": reward / traded,
        }


def main():
    ids = [int(a) for a in sys.argv[1:]] or range(FIRST, LAST, (LAST - FIRST) // 200)
    rows = [row for i in ids if (auction := fetch(i)) for row in analyse(auction)]
    if not rows:
        sys.exit("no winners found")
    rows.sort(key=lambda r: r["ratio"], reverse=True)
    with open("auctions.csv", "w", newline="") as f:
        out = csv.DictWriter(f, rows[0].keys())
        out.writeheader()
        out.writerows(rows)
    print(f"{len(rows)} winners -> auctions.csv, highest ratio first\n")
    for r in rows[:15]:
        print(f"{r['auction']}  {r['order'][:10]}  traded {r['traded_eth']:.3g} ETH  "
              f"reward {r['reward_uncapped_eth']:.3g} ETH  ratio {r['ratio']:.3g}")


if __name__ == "__main__":
    main()