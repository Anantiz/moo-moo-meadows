# Analytics fields

Every CoW Protocol data field useful for analytics, in a page that looks like a table editor.
Tick the fields a question needs: the basket shows which tables have them and writes a starter query.

Open `index.html` in a browser. There is nothing to install.

| File | What |
|---|---|
| `index.html`, `style.css` | the page |
| `app.js` | the grid, the basket, the starter queries |
| `fields.js` | the data, one record per line |

## The data

`fields.js` holds three kinds of records:

- `chain`: sizes on that chain. `v` is rows a day, `b` is bytes per call.
- `table`: where it lives (`src`, `s`, `n`), its columns `c` (name, type, description), its docs and code links.
- `field`: one idea, like `order_uid`, and its places `p`: every `[table id, column]` that holds it.

To add a column, add it to its table's `c`, then to a field's `p`. To link two tables in the starter
queries, give them a shared field listed in `KEYS` in `app.js`.

## What to trust

- Names, types and descriptions come from CoW's API spec, database notes, subgraph schema and Dune's
  Spellbook. Some gaps were filled by hand.
- `solver_rewards`, `order_fees` and `fct_trades` have no published columns. The list is what CoW's
  public queries use, and may be incomplete.
- Sizes were measured on 28 December 2026 from public nodes and the CoW API. Some cover a few hours,
  scaled to a day. Those marked "estimate" were not measured directly.
- The Dune queries were never run.
- BNB Chain and Solana are missing.
