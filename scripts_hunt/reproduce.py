"""Redo the published results from the list of IDs, results/ids.csv.

python reproduce.py

It downloads only the auctions and orders in that list. analytics.py fetch has to search for them first:
most of its requests find nothing. After that, the code is the same. The results go to out/.
"""
import csv

import analytics

IDS = analytics.HERE / "results" / "ids.csv"


def listed_solutions(ids):
    """Same as analytics.settled_solutions, but from the list."""
    seen = set()
    for row in ids:
        extra = row["extra_buy"] == "true"
        if not extra and row["transaction"] in seen:
            continue                          # another order of a solution we already have
        seen.add(row["transaction"])
        auction = analytics.cached(f"/v2/solver_competition/{row['auction_id']}")
        solution = next(s for s in auction["solutions"] if s.get("txHash") == row["transaction"])
        week = next(week for week, _, _, (first, last) in analytics.WEEKS
                    if first <= auction["auctionStartBlock"] <= last)
        yield week, auction, solution, row["order_uid"] if extra else None


def main():
    ids = list(csv.DictReader(IDS.open()))
    analytics.CACHE.mkdir(exist_ok=True)
    analytics.download_all("auctions", sorted({f"/v2/solver_competition/{row['auction_id']}" for row in ids}))
    solutions = list(listed_solutions(ids))
    analytics.fetch_orders(solutions)
    analytics.process(solutions)
    analytics.chart()
    analytics.scan()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        raise SystemExit("\nStopped. Run the same command to carry on.")
