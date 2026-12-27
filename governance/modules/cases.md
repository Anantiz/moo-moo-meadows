---
module: cases
path: <cases/>
status: planned
depends: [services, checker]
owns: [case_files]
accountable: CoW's API files, read by Prism
---
WHAT: a folder of valid and invalid messages, and the commands that make, check and use them

## Provides
- `just case new <service> <endpoint>`
- `just case check`  · every case behaves as its `kind` says
- `just run-alone <service> --case <name>`

One file per case, `cases/<service>/<endpoint>/<name>.json`:

```
{ "why": "bid promises more than it delivers",
  "kind": "valid" | "bad-shape" | "bad-meaning",
  "request": {...}, "response": {...}, "expect": "validator:orders" }
```

- `valid`: the API file and the service both accept it.
- `bad-shape`: the API file rejects it. Missing field, number instead of string, short order ID.
- `bad-meaning`: the API file accepts it, but it is wrong. 1 wei less than promised, expired order,
  unknown auction. Spend most of the effort here.

The mock server is Prism (`@stoplight/prism-cli`) reading CoW's API files. Don't write one.

## Invariants
- none yet: nothing is built.
