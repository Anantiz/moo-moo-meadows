# Analytics fields

A map of CoW Protocol's data: start from a table, see which tables you can reach from it, and through
which column. It writes no queries. It shows what can be joined, and what goes wrong when you do.

Open `index.html` in a browser. There is nothing to install.

- **paths**: a train of tables. Click a table to see its columns. The colored ones lead
  somewhere: amber is part of the key (PK), blue points elsewhere (FK). Click one to see where.
  Pick a table there and it joins the train. Only what you clicked is open. Picking from a table in the
  middle replaces what follows it.
- **The link between two tables**: click it for the full match, how many rows to expect and the traps.
- **Find a column**: search one, like `score`, to get the shortest way to it from the last table.
- **Other sources**: Dune only links to Dune at first. Tick it to add CoW's open API, the subgraph and CoW's
  private database, which you join on your computer.
- **all_fields**: every field in one list, compact or as a grid. Click a table name to start there.

| File | What |
|---|---|
| `index.html`, `style.css` | the page |
| `app.js` | the paths, the search, the list of fields |
| `graph.js` | the links between tables, and the shortest way from one to another |
| `fields.js` | the tables and columns, one record per line |

## How the links are made

Dune declares no keys, so the PK and FK labels are worked out here. `graph.js` says what each column holds (an order, a block, a token) and what
makes a row unique in each table. Two columns that hold the same thing make a link, and the unique columns say
whether a join returns one row or many. `SEEN` lists the joins found in CoW's public queries, with the lines.

To add a table: a record in `fields.js`, a line in `HOLDS` in `graph.js`, and its id in `GROUPS` in `app.js`.

## What to trust

- A link with a CoW query under it is one CoW uses. The others are matched by meaning, and never run.
- "One row" comes from primary keys in CoW's database, from the code of the Dune tables, or from how CoW
  joins them. On Dune nothing enforces it, so count the rows once.
- `solver_rewards`, `order_fees` and `fct_trades` have no published columns. The list is what CoW's
  public queries use, and may be incomplete.
- Names, types and descriptions come from CoW's API spec, database notes, subgraph schema and Dune's
  Spellbook. Some gaps were filled by hand.
- Sizes were measured on 28 December 2026 from public nodes and the CoW API. Some cover a few hours,
  scaled to a day. Those marked "estimate" were not measured directly.
- BNB Chain and Solana are missing.
