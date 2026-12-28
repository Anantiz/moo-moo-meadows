// Writes the Polars script for the fields that come from CoW's open API.
// It only uses plain data from app.js: which table holds a field, and under which name.
'use strict';

// How each API table is read: the loop that makes its rows, the keys that link it to the
// others, and the value of a column. Keys start with _ and are dropped at the end.
const READ = {
  ao: { name: 'bid_orders', rows: b => `for a in auctions for i, s in enumerate(a["solutions"])${b ? ' if s.get("isWinner")' : ''} for o in s["orders"]`,
        keys: { _auction: 'a["auctionId"]', _bid: 'i', _order: 'o["id"]', _token: 'o.get("buyToken")' }, v: 'o' },
  as: { name: 'bids', rows: () => 'for a in auctions for i, s in enumerate(a["solutions"])',
        keys: { _auction: 'a["auctionId"]', _bid: 'i' }, v: 's' },
  aa: { name: 'auctions_info', rows: () => 'for a in auctions', keys: { _auction: 'a["auctionId"]' }, v: 'a' },
  at: { name: 'trades', rows: () => 'for u in uids for t in get(f"v2/trades?orderUid={u}") or [] if t.get("txHash") in auction_of',
        keys: { _auction: 'auction_of[t["txHash"]]', _order: 't["orderUid"]' }, v: 't', uids: 1, txs: 1 },
  oo: { name: 'orders', rows: () => 'for u in uids if (r := get(f"v1/orders/{u}"))',
        keys: { _order: 'r["uid"]', _trader: 'r["owner"]' }, v: 'r', uids: 1 },
  an: { name: 'native_prices', rows: () => 'for t in bid_orders["_token"].unique() if (r := get(f"v1/token/{t}/native_price"))',
        keys: { _token: 't' }, v: 'r' },
  us: { name: 'surplus', rows: () => 'for w in orders["_trader"].unique() if (r := get(f"v1/users/{w}/total_surplus"))',
        keys: { _trader: 'w' }, v: 'r' },
};
const KEYTYPE = { _auction: 'pl.Int64', _bid: 'pl.Int64', _order: 'pl.String', _token: 'pl.String', _trader: 'pl.String' };

function value(id, n) {
  if (n === 'auctionId') return 'a["auctionId"]';
  if (n === 'auction.orders[]') return 'len(a["auction"]["orders"])';
  if (n === 'auction.prices{}') return 'len(a["auction"]["prices"])';
  if (n === 'executedProtocolFees') return 'json.dumps(t.get("executedProtocolFees"))';
  if (n.startsWith('quote.')) return `(r.get("quote") or {}).get("${n.slice(6)}")`;
  return `${READ[id].v}.get("${n.split('.').pop().replace(/\[\]|\{\}/g, '')}")`;
}
// Amounts and scores arrive as text, because they can be larger than a normal whole number.
const isNumber = c => /^(BigUint|TokenAmount)$/.test(c.t) || /^(totalSurplus|quote\.(gasAmount|gasPrice|sellTokenPrice))$/.test(c.n);

// items: [{k: field, id: table, c: column record}] · dune: {on: [shared fields]} or null
function polarsScript(items, api, dune) {
  const chosen = new Set(items.map(x => x.id)), need = new Set(chosen);
  if (need.has('us')) need.add('oo');
  const perOrder = ['at', 'oo', 'an', 'us'].some(i => need.has(i));
  if (need.has('an') || (perOrder && (need.has('as') || need.has('aa')))) need.add('ao');
  const winnersOnly = !chosen.has('ao') && !chosen.has('as');
  const ids = Object.keys(READ).filter(i => need.has(i)), used = new Set(), names = new Map(), numbers = [];
  for (const x of items) {
    let n = x.k; if (used.has(n)) n += '_' + READ[x.id].name;
    used.add(n); names.set(x, n); if (isNumber(x.c)) numbers.push(n);
  }
  const order = items.map(x => `"${names.get(x)}"`);
  let out = `"""${items.map(x => names.get(x)).join(', ')}

Reads CoW's open API and builds one Polars table, saved as basket.parquet.
Every answer is kept in cache/, so a second run is instant. Delete cache/ to refresh.
"""
import json
import pathlib
import time
import urllib.error
import urllib.request

import polars as pl

API = "https://api.cow.fi/${api}/api/"
COUNT = 60    # how many auction numbers to go back. Many are empty: nobody bid.
LAST = None   # newest auction to read. None means the latest one.
CACHE = pathlib.Path("cache/${api}")


def get(path, keep=True):
    """One API answer, or None if there is nothing there."""
    file = CACHE / (path.replace("/", "_").replace("?", "_") + ".json")
    if keep and file.exists():
        return json.loads(file.read_text())
    for wait in (1, 30, 60, 120):   # stay polite, and wait when told to slow down
        time.sleep(wait)
        try:
            request = urllib.request.Request(API + path, headers={"User-Agent": "analytics"})
            data = json.load(urllib.request.urlopen(request, timeout=30))
            break
        except urllib.error.HTTPError as e:
            if e.code == 404:
                data = None
                break
            if e.code != 429:
                raise
        except (TimeoutError, urllib.error.URLError):   # some wallets take too long to answer
            print("no answer, skipped:", path)
            return None
    else:
        raise SystemExit("CoW's API still says to slow down. Try again in a few minutes.")
    if keep:
        CACHE.mkdir(parents=True, exist_ok=True)
        file.write_text(json.dumps(data))
    return data


last = LAST or get("v2/solver_competition/latest", keep=False)["auctionId"]
auctions = [a for i in range(last, last - COUNT, -1) if (a := get(f"v2/solver_competition/{i}"))]
if not auctions:
    raise SystemExit("Nobody bid in these auctions. Raise COUNT.")
print(len(auctions), "auctions with bids")
`;
  if (ids.some(i => READ[i].uids)) out += `
# The orders that were part of a winning bid
uids = sorted({o["id"] for a in auctions for s in a["solutions"] if s.get("isWinner") for o in s["orders"]})
`;
  if (ids.some(i => READ[i].txs)) out += `auction_of = {tx: a["auctionId"] for a in auctions for tx in a.get("transactionHashes") or []}
`;
  // an needs bid_orders and us needs orders, and both come later in READ, so this order works
  for (const id of ids) {
    const r = READ[id], cells = Object.entries(r.keys).concat(items.filter(x => x.id === id).map(x => [names.get(x), value(id, x.c.n)]));
    const schema = cells.map(([n]) => `"${n}": ${KEYTYPE[n] || 'None'}`).join(', ');
    out += `
${r.name} = pl.DataFrame(
    [(${cells.map(c => c[1]).join(', ')},)
     ${r.rows(id === 'ao' && winnersOnly)}],
    schema={${schema}},
    orient="row", infer_schema_length=None,
)
`;
  }
  let have = new Set(Object.keys(READ[ids[0]].keys));
  out += `\ndf = ${READ[ids[0]].name}\n`;
  for (const id of ids.slice(1)) {
    const k = Object.keys(READ[id].keys), on = k.filter(x => have.has(x));
    out += `df = df.join(${READ[id].name}, on=[${on.map(x => `"${x}"`).join(', ')}], how="left")\n`;
    k.forEach(x => have.add(x));
  }
  out += `df = df.select(${order.join(', ')})`;
  if (numbers.length) out += `

# Close enough to analyse. Not for exact accounting: a Float64 keeps about 16 digits.
df = df.with_columns(pl.col(${numbers.map(n => `"${n}"`).join(', ')}).cast(pl.Float64))`;
  if (dune) out += `

# Run the Dune SQL, download the result as CSV and save it here as dune.csv.
dune = pl.read_csv("dune.csv", infer_schema_length=None)
df = df.join(dune, on=[${dune.on.map(k => `"${k}"`).join(', ')}], how="left", suffix="_dune")`;
  return out + `

df.write_parquet("basket.parquet")
print(df)
`;
}
