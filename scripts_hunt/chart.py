import csv
import matplotlib.pyplot as plt

rows = [r for r in csv.DictReader(open("auctions.csv")) if float(r["reward_uncapped_eth"]) > 0]
BAD = ("0x3971adfb", "0x3c8a1b22")   # the two CIP-65 orders

for label, color, bad in (("normal", "tab:blue", False), ("CIP-65 orders", "tab:red", True)):
    pts = [r for r in rows if r["order"].startswith(BAD) == bad]
    plt.scatter([float(r["traded_eth"]) for r in pts],
                [float(r["reward_uncapped_eth"]) for r in pts], c=color, label=label)

plt.xscale("log"); plt.yscale("log")
plt.xlabel("value traded (ETH)"); plt.ylabel("reward before cap (ETH)")
plt.legend(); plt.savefig("chart.png", dpi=150)