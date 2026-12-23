#!/usr/bin/env python3
"""gov - governance, small enough to hold in your head.

Eight things exist. Nothing else.

    PHILOSOPHY.md   tenets that carry a real tradeoff. Human-only.
    COMMITMENTS.md  what Anantiz gave their word on, quoted. Stays until they drop it out loud.
    CONVENTIONS.md  mechanical rules. Agent edits freely.
    specs/          what was asked for, reconciled. Every claim carries a quote of the
                    human from a chat (see the `governance` skill). No human-written spec files.
    modules/        one contract per module: what it provides, needs, owns.
    tasks/          open work, three lines each. Moving the file is the status.
    devlog/         what happened and why. Append-only.
    evidence/       the measured numbers a decision rests on, each tied to the run that
                    produced them. Immutable: a newer measurement supersedes, never edits.

    gov init                 scaffold governance/
    gov next                 open tasks, so you can pick one
    gov brief <module>       what governs this module
    gov task <slug>          new task, numbered by the allocator if one is configured
                              (--done/--drop move the file)
    gov deprecate <module>   retire a contract, after naming who depended on it
    gov log <slug>           new devlog entry
    gov run <slug> -- <cmd>  run a measurement, store its manifest in evidence/runs/
    gov rerun <run>          run it again, say whether the numbers still come out the same
    gov evidence <slug>      new evidence record  (--run <run>)
    gov check                CI gate

No third-party dependencies. No index files. No scoring. No status vocabulary to
memorise - a task's folder is its status, and a devlog's filename is its date.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
import tempfile

# Who the quote rule protects: the owner's GitHub handle. Never an email or a real name.
OWNER = os.environ.get("GOV_OWNER", "Anantiz")

ROOT = os.environ.get("GOV_ROOT") or os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
STORE = os.path.join(ROOT, "governance")

CITE_RE = re.compile(r"\[\[([A-Za-z0-9][\w.-]*)\]\]")
# <...> is the universal placeholder marker in every template here. Stripping those spans
# before scanning citations is what stops a freshly-scaffolded file from failing `check`
# on its own placeholder text - a checker that fails on its own output gets muted, and a
# muted checker is worse than none.
PLACEHOLDER_RE = re.compile(r"<[^<>\n]*>")
SRC_EXCLUDE = re.compile(r"^(governance/|gov/|\.gov/|\.claude/|\.git/|node_modules/|dist/|build/)")


# ---------------------------------------------------------------- primitives
def sh(*args, cwd=ROOT) -> str:
    try:
        return subprocess.run(args, cwd=cwd, capture_output=True, text=True).stdout
    except Exception:
        return ""


def parse_front(text: str) -> tuple[dict, list[str]]:
    """Minimal frontmatter reader. Scalars and inline lists. Nothing nested -
    a nested list is a sign the format is growing a second brain; put it in the body."""
    if not text.startswith("---"):
        return {}, text.splitlines()
    end = text.find("\n---", 3)
    if end == -1:
        return {}, text.splitlines()
    fm: dict = {}
    for raw in text[3:end].splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        k, _, v = line.partition(":")
        fm[k.strip()] = _scalar(v.split("  #")[0].strip())
    return fm, text[end + 4:].lstrip("\n").splitlines()


def _scalar(v: str):
    if v.startswith("[") and v.endswith("]"):
        inner = v[1:-1].strip()
        return [x.strip() for x in inner.split(",")] if inner else []
    if v.lower() in ("null", "~", ""):
        return None
    return v.strip("'\"")


def clip(text: str, n: int) -> str:
    """Trim to n chars on a word boundary. Truncation is visible or it is a lie."""
    text = " ".join(text.split())
    if len(text) <= n:
        return text
    return text[:n].rsplit(" ", 1)[0] + f" ... (+{len(text) - n} chars)"


def bullets(body: list[str], heading: str) -> list[str]:
    """The '- ' lines under '## <heading>', up to the next '## '."""
    out, on = [], False
    for line in body:
        if line.startswith("## "):
            on = line[3:].strip().lower() == heading.lower()
            continue
        if on and line.strip().startswith("- "):
            out.append(line.strip()[2:].strip())
    return out


def labelled(body: list[str], name: str) -> str:
    """A 'LABEL: value' line, with its continuations."""
    out, on = [], False
    for line in body:
        m = re.match(r"^([A-Z]{3,8}):\s?(.*)$", line)
        if m:
            if on:
                break
            if m.group(1) == name:
                on, _ = True, out.append(m.group(2))
            continue
        if on:
            if not line.strip():
                break
            out.append(line.strip())
    return " ".join(x for x in out if x).strip()


def read(path: str) -> str:
    try:
        with open(path, encoding="utf-8") as fh:
            return fh.read()
    except OSError:
        return ""


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-") or "untitled"


TASK_NUM_RE = re.compile(r"^(\d{4})-(.+)$")
# A task numbered while the allocator was unreachable: local highest + 1, plus a UTC stamp
# that keeps it distinct from whatever another branch numbered locally at the same time.
TASK_PROV_RE = re.compile(r"^(\d{4})-(\d{8}T\d{6}Z)-(.+)$")


def next_task_number() -> int:
    """Tasks are numbered on creation, counted up across every task ever written -
    open, done, or discarded - so the number is chronology that survives a task moving
    folders, and never gets reused. Highest existing number + 1; 0 if none yet."""
    root = os.path.join(STORE, "tasks")
    best = -1
    for sub in ("", "_done", "_discarded"):
        d = os.path.join(root, sub) if sub else root
        if not os.path.isdir(d):
            continue
        for n in os.listdir(d):
            if not n.endswith(".md"):
                continue
            m = TASK_NUM_RE.match(n[:-3])
            if m:
                best = max(best, int(m.group(1)))
    return best + 1


ALLOCATOR_FILE = os.path.join(STORE, "allocator.json")


class AllocatorError(Exception):
    pass


def allocator_config() -> dict | None:
    """Where task numbers come from. No `governance/allocator.json` and no
    GOV_ALLOCATOR_URL means local numbering (highest on disk + 1), which is only safe
    while one branch at a time creates tasks. Once either names a URL, every number comes
    from that server and nothing else."""
    cfg = {}
    if os.path.isfile(ALLOCATOR_FILE):
        try:
            cfg = json.loads(read(ALLOCATOR_FILE))
        except ValueError as e:
            raise AllocatorError(f"governance/allocator.json is not JSON: {e}")
    url = os.environ.get("GOV_ALLOCATOR_URL") or cfg.get("url")
    if not url:
        return None
    return {"url": url.rstrip("/"),
            "namespace": os.environ.get("GOV_ALLOCATOR_NS") or cfg.get("namespace") or "default",
            "token": os.environ.get("GOV_ALLOCATOR_TOKEN", "")}


def claim_task_number(slug: str) -> int:
    """Ask the allocator for the next number. The local count goes along as `floor`, so
    the server never hands out a number that is already a file in this checkout.

    Any failure raises; the caller then falls back to a timestamped local number. A retry
    reuses the request id, so a response lost in transit does not burn a second number."""
    import platform
    import urllib.error
    import urllib.request
    import uuid

    floor = next_task_number()
    cfg = allocator_config()
    if cfg is None:
        return floor
    if not cfg["token"]:
        raise AllocatorError("GOV_ALLOCATOR_TOKEN is not set - the allocator at "
                             f"{cfg['url']} needs it.")
    branch = sh("git", "rev-parse", "--abbrev-ref", "HEAD").strip() or None
    body = json.dumps({"slug": slug, "floor": floor, "branch": branch,
                       "who": os.environ.get("GOV_WHO") or platform.node() or None,
                       "req": uuid.uuid4().hex}).encode()
    req = urllib.request.Request(f"{cfg['url']}/v1/{cfg['namespace']}/claim", data=body,
                                 method="POST",
                                 headers={"authorization": f"Bearer {cfg['token']}",
                                          "content-type": "application/json",
                                          "user-agent": "gov"})
    last = ""
    for _ in range(3):
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                n = json.loads(r.read())["number"]
            break
        except urllib.error.HTTPError as e:
            # The server answered and said no; asking again will not change its mind.
            raise AllocatorError(f"allocator refused ({e.code}): {e.read().decode(errors='replace').strip()}")
        except (urllib.error.URLError, OSError, ValueError, KeyError) as e:
            last = str(getattr(e, "reason", e))
    else:
        raise AllocatorError(f"allocator at {cfg['url']} unreachable ({last})")
    if not isinstance(n, int) or n < floor:
        raise AllocatorError(f"allocator returned {n!r}, below this checkout's floor {floor}")
    return n


def find_task_file(slug_or_stem: str) -> str | None:
    """Resolve a task argument that may or may not carry its number prefix - `gov next`
    prints the full numbered slug, but typing the bare name (as REFS and habit both do)
    should still work. Exact filename wins; otherwise the unique numbered file whose
    suffix after `NNNN-` matches."""
    td = os.path.join(STORE, "tasks")
    exact = os.path.join(td, slug_or_stem + ".md")
    if os.path.isfile(exact):
        return exact
    hits = []
    if os.path.isdir(td):
        for n in os.listdir(td):
            if not n.endswith(".md") or not os.path.isfile(os.path.join(td, n)):
                continue
            m = TASK_NUM_RE.match(n[:-3])
            p = TASK_PROV_RE.match(n[:-3])
            if (m and m.group(2) == slug_or_stem) or (p and p.group(3) == slug_or_stem):
                hits.append(n)
    return os.path.join(td, hits[0]) if len(hits) == 1 else None


def source_files() -> list[str]:
    out = sh("git", "ls-files", "--cached", "--others", "--exclude-standard").splitlines()
    return [p for p in out if p and not SRC_EXCLUDE.match(p)]


# ---------------------------------------------------------------- loaders
class Module:
    __slots__ = ("name", "fm", "body", "path", "file")

    def __init__(self, file: str, raw: str):
        self.file = file
        self.fm, self.body = parse_front(raw)
        self.name = self.fm.get("module") or os.path.splitext(os.path.basename(file))[0]
        self.path = self.fm.get("path") or ""

    @property
    def status(self) -> str:
        return self.fm.get("status") or "active"

    @property
    def depends(self) -> list[str]:
        d = self.fm.get("depends") or []
        return d if isinstance(d, list) else [d]

    @property
    def owns(self) -> list[str]:
        o = self.fm.get("owns") or []
        return o if isinstance(o, list) else [o]

    @property
    def what(self) -> str:
        return labelled(self.body, "WHAT") or "(no WHAT line)"

    def provides(self) -> list[str]:
        return bullets(self.body, "Provides")


def modules(include_deprecated: bool = False) -> list[Module]:
    d = os.path.join(STORE, "modules")
    out = []
    if os.path.isdir(d):
        for n in sorted(os.listdir(d)):
            if n.endswith(".md") and not n.startswith("_"):
                out.append(Module(os.path.join(d, n), read(os.path.join(d, n))))
    if include_deprecated:
        dd = os.path.join(d, "_deprecated")
        if os.path.isdir(dd):
            for n in sorted(os.listdir(dd)):
                if n.endswith(".md"):
                    out.append(Module(os.path.join(dd, n), read(os.path.join(dd, n))))
    return out


# ---------------------------------------------------------------- actors (the accountability graph)
# actors.md is hand-authored and stays that way. Nothing generates it, nothing syncs it -
# a generator here would cost more to keep honest than the record costs to maintain (P1).
ACTORS_FILE = os.path.join(STORE, "actors.md")
ACTOR_TYPES = ("service", "module", "automation", "store", "human", "party")
FREQS = ("constant", "often", "sometimes", "rare")
RECORD_FLAGS = ("manual", "volatile")
KV_RE = re.compile(r"^[a-z][a-z0-9-]*=")
ARROW_RE = re.compile(r"^(\S+)\s*(<->|->)\s*(\S+)$")
# A bare actor id. `accountable:` holding one of these is resolved against the registry;
# anything with a space in it is prose and is left alone - see CONVENTIONS.
ACTOR_ID_RE = re.compile(r"^[a-z0-9][a-z0-9.-]*$")


def _tail(parts: list[str]) -> tuple[dict, set, str]:
    """Trailing record fields: k=v, a bare flag, or prose. Order does not matter."""
    kv: dict = {}
    flags: set = set()
    notes: list[str] = []
    for f in parts:
        if KV_RE.match(f):
            k, _, v = f.partition("=")
            kv[k] = v.strip()
        elif f in RECORD_FLAGS:
            flags.add(f)
        elif f:
            notes.append(f)
    return kv, flags, " · ".join(notes)


def actor_records() -> tuple[list[dict], list[dict], list[str]]:
    """actors.md -> (actors, flows, errors). Never raises: a half-typed line is an
    error in the list, not an exception, because a browser watches this file live."""
    raw = read(ACTORS_FILE)
    if not raw.strip():
        return [], [], []
    _fm, body = parse_front(raw)
    actors: list[dict] = []
    flows: list[dict] = []
    errs: list[str] = []
    for i, line in enumerate(bullets(body, "Actors")):
        p = [x.strip() for x in line.split("|")]
        if len(p) < 3 or not p[0]:
            errs.append(f"actor line needs 'id | type | Label': {line[:60]}")
            continue
        kv, flags, note = _tail(p[3:])
        actors.append({"id": p[0], "type": p[1], "label": p[2], "order": i,
                       "parent": p[0].split(".")[0] if "." in p[0] else None,
                       "at": kv.get("at"), "holds": kv.get("holds"),
                       "manual": "manual" in flags, "note": note})
    for i, line in enumerate(bullets(body, "Flows")):
        p = [x.strip() for x in line.split("|")]
        m = ARROW_RE.match(p[0]) if p else None
        if not m or len(p) < 3:
            errs.append(f"flow line needs '<a> -> <b> | freq | action': {line[:60]}")
            continue
        kv, flags, note = _tail(p[3:])
        flows.append({"from": m.group(1), "to": m.group(3), "bidi": m.group(2) == "<->",
                      "freq": p[1], "action": p[2], "order": i,
                      "via": kv.get("via"), "auth": kv.get("auth"),
                      "manual": "manual" in flags, "volatile": "volatile" in flags,
                      "note": note})
    return actors, flows, errs


def open_tasks() -> list[tuple[str, dict, list[str]]]:
    d = os.path.join(STORE, "tasks")
    out = []
    if os.path.isdir(d):
        for n in sorted(os.listdir(d)):
            p = os.path.join(d, n)
            if n.endswith(".md") and os.path.isfile(p):
                fm, body = parse_front(read(p))
                out.append((n[:-3], fm, body))
    return out


def all_task_slugs() -> set[str]:
    """Every task ever written, whatever folder it now sits in. A task's folder is its status,
    so finishing one must not turn every devlog citation of it into a dangling reference -
    a check that fails when you complete work gets muted, and a muted check is worse than none."""
    root = os.path.join(STORE, "tasks")
    out: set[str] = set()
    for sub in ("", "_done", "_discarded"):
        d = os.path.join(root, sub) if sub else root
        if os.path.isdir(d):
            out |= {n[:-3] for n in os.listdir(d)
                    if n.endswith(".md") and os.path.isfile(os.path.join(d, n))}
    return out


def devlogs() -> list[str]:
    d = os.path.join(STORE, "devlog")
    if not os.path.isdir(d):
        return []
    return sorted(n for n in os.listdir(d) if n.endswith(".md") and not n.startswith("_"))


def evidence() -> list[str]:
    d = os.path.join(STORE, "evidence")
    if not os.path.isdir(d):
        return []
    return sorted(n for n in os.listdir(d) if n.endswith(".md") and not n.startswith("_"))


def run_path(run: str) -> str:
    return os.path.join(STORE, "evidence", "runs", f"{run}.json")


def load_run(run: str) -> dict | None:
    try:
        with open(run_path(run), encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return None


def flatten(v, prefix: str = "") -> dict:
    """{"a": {"b": [7]}} -> {"a.b.0": 7}. The key an evidence record quotes a number by."""
    if isinstance(v, dict):
        items = v.items()
    elif isinstance(v, list):
        items = ((str(i), x) for i, x in enumerate(v))
    else:
        return {prefix: v}
    out: dict = {}
    for k, x in items:
        out.update(flatten(x, f"{prefix}.{k}" if prefix else str(k)))
    return out


# A quoted number in an evidence record: "- `overlap.both` = 121", anything after is prose.
QUOTE_RE = re.compile(r'^- `([^`]+)` = ("[^"]*"|\S+)')


def same_value(quoted: str, actual) -> bool:
    if quoted == json.dumps(actual, ensure_ascii=False) or quoted == str(actual):
        return True
    try:
        return float(quoted) == float(actual)
    except (TypeError, ValueError):
        return False


def specs() -> list[str]:
    d = os.path.join(STORE, "specs")
    if not os.path.isdir(d):
        return []
    return sorted(n[:-3] for n in os.listdir(d) if n.endswith(".md"))


# ---------------------------------------------------------------- templates
PHILOSOPHY = """# Philosophy

Tenets that carry a real design tradeoff. Small on purpose: this is the file that binds
everything else. **Human-only** - the agent may propose in a devlog entry, never edit here.

Test before adding one: would violating this require a real design tradeoff, or just a
different formatter setting? Only the former belongs here. The rest goes in CONVENTIONS.md.

---

## P1 - Prefer an hour of manual fixing over machinery built to prevent manual fixing

> since: bootstrap-{date} · guards: tooling that costs more to maintain than the problem
> costs to suffer

A checker, a generator, or an index earns its place only if the work it saves exceeds the
work of keeping it honest. When in doubt, do it by hand and see whether the pain recurs.
Recurrence is evidence; anticipation is not.

## P2 - A mechanism must be explicable to a human in one sentence, or it does not ship

> since: bootstrap-{date} · guards: systems that are correct but unusable by their owner

If describing a rule needs a paragraph, a diagram, or a glossary, it will be routed around
within a week - and a governance layer that gets routed around is worse than none, because
it still costs. Vocabulary is a cost paid on every future read.
"""

CONVENTIONS = """# Conventions

Mechanical rules. No ratchet, no ratification, no recurrence requirement - the agent edits
this file directly and freely. It exists so mechanical rules do not have to fight the
Philosophy ratchet to change, and so Philosophy stays small.

Which file: would violating it require a real design tradeoff (-> PHILOSOPHY.md), or is it
purely mechanical (-> here)? Unsure -> here. A misplaced convention costs an edit; a
misplaced tenet bloats the file that binds everything.

---

## Idempotence is declared, not assumed

An operation safe to re-run says so on its own `## Provides` line
(`· idempotent by <key>`). Unmarked means unknown, not safe.

## Module boundaries

Reach another module only through its `## Provides` list. If you need something that is not
there, the contract is wrong - change the contract, do not reach around it.
"""

TASK_TMPL = """---
task: {slug}
status: open
---
INTENT: {intent}
NEEDS:  {needs}
REFS:   {refs}
"""

DEVLOG_TMPL = """---
title: {title}
date: {date}
scope: []
kind: decision
git: {sha}
---

## Context
<what was true before this>

## Options considered
- **A** - <option> (rejected because <reason>)
- **B** - <option, chosen>

## Decision
<what was done>

## Accountable
- **Trigger** - <who/what starts this - a module, a human role, an external service>
- **Failure** - <who/what, if it breaks, this breaks with it>

## Consequences
<what is now true, including what got worse>
"""

EVIDENCE_TMPL = """---
evidence: {name}
run: {run}
scope: []
supersedes: none
---

## Claim
<one sentence a cold reader can check against the numbers below>

## Supports
<the [[devlog]] or [[task]] this was measured for>

## Numbers
<one line per number: - `key.in.the.run` = value  - what it means. `gov check` compares
each against evidence/runs/{run}.json, so a line that drifts from the run fails CI.>

## Method
<how the run got there, and what it cannot see>

## Reverse if
<the measurement that would undo the decision this supports>
"""

# Module contracts and agent specs have no template here on purpose: they carry real
# judgment, are written rarely, and their shape lives in the `modules-and-tasks` skill
# where the agent reads it anyway. Tasks and devlogs are frequent and mechanical, so
# they get a command. A template nobody calls is dead code.


# ---------------------------------------------------------------- verbs
def cmd_init(a) -> int:
    made = []
    for d in ("specs", "modules/_deprecated",
              "tasks/_done", "tasks/_discarded", "devlog", "evidence/runs"):
        os.makedirs(os.path.join(STORE, d), exist_ok=True)
    today = dt.date.today().isoformat()
    for name, text in (("PHILOSOPHY.md", PHILOSOPHY.format(date=today)),
                       ("CONVENTIONS.md", CONVENTIONS)):
        p = os.path.join(STORE, name)
        if not os.path.exists(p):
            with open(p, "w", encoding="utf-8") as fh:
                fh.write(text)
            made.append(name)
    print(f"governance/ ready" + (f"; wrote {', '.join(made)}" if made else ""))
    print("next: when a chat settles an ask, write governance/specs/<slug>.md - each claim backed by a quote")
    return 0


def cmd_next(a) -> int:
    tasks = open_tasks()
    if a.json:
        print(json.dumps({"tasks": [{"slug": s, "intent": labelled(b, "INTENT"),
                                     "needs": labelled(b, "NEEDS")} for s, _, b in tasks]}, indent=2))
        return 0
    if not tasks:
        print("no open tasks." + " Write a spec, or `gov task <slug>`.")
        return 0
    print(f"{len(tasks)} open task(s) - read the NEEDS and pick one:\n")
    for slug, _, body in tasks:
        print(f"  {slug}")
        print(f"    {clip(labelled(body, 'INTENT'), 160) or '(no INTENT)'}")
        needs = labelled(body, "NEEDS")
        if needs and not needs.startswith("<"):
            # The blocker, not the essay. Some NEEDS run 800 chars; the whole point of this
            # list is picking one task, and the file is one `cat` away once you have.
            print(f"    needs: {clip(needs, 120)}")
    print(f"\nfull text: governance/tasks/<slug>.md · `gov next --json` for all of it")
    return 0


BRIEF_SECTIONS = ("what", "provides", "invariants", "impacts", "devlog", "evidence")


def brief_data(m, name: str) -> dict:
    """Everything `brief` knows about one module, as data. One builder, two renderers -
    so --json cannot drift from what the prose prints."""
    _acts, flws, _errs = actor_records()
    rank = lambda f: (FREQS.index(f["freq"]) if f["freq"] in FREQS else len(FREQS))

    def side(rows, other_key):
        out = []
        for f in sorted(rows, key=rank):
            other = f[other_key] if f[other_key] != name else (
                f["to"] if other_key == "from" else f["from"])
            out.append({"other": other, "freq": f["freq"], "action": f["action"],
                        "manual": f["manual"], "volatile": f["volatile"], "auth": f["auth"]})
        return out

    return {
        "module": name,
        "status": m.status,
        "path": m.path,
        "what": m.what,
        "depends": m.depends,
        "owns": m.owns,
        "accountable": m.fm.get("accountable"),
        "provides": m.provides(),
        "invariants": bullets(m.body, "Invariants"),
        "impacts": {
            "in": side([f for f in flws if f["to"] == name or (f["bidi"] and f["from"] == name)], "from"),
            "out": side([f for f in flws if f["from"] == name or (f["bidi"] and f["to"] == name)], "to"),
        },
        "devlog": [d for d in devlogs() if name in read(os.path.join(STORE, "devlog", d))][-6:],
        "evidence": [e for e in evidence()
                     if name in (parse_front(read(os.path.join(STORE, "evidence", e)))[0]
                                 .get("scope") or [])][-8:],
    }


def cmd_brief(a) -> int:
    mods = {m.name: m for m in modules()}
    m = mods.get(a.module)
    if not m:
        print(f"no module contract for {a.module!r}. Have: "
              f"{', '.join(sorted(mods)) or '(none)'}", file=sys.stderr)
        return 2
    d = brief_data(m, a.module)

    want = BRIEF_SECTIONS
    if a.sections:
        want = tuple(x.strip() for x in a.sections.split(",") if x.strip())
        bad = [x for x in want if x not in BRIEF_SECTIONS]
        if bad:
            print(f"unknown section(s) {', '.join(bad)}. Have: {', '.join(BRIEF_SECTIONS)}",
                  file=sys.stderr)
            return 2

    if a.json:
        out = {k: v for k, v in d.items() if k in want or k not in BRIEF_SECTIONS}
        print(json.dumps(out, indent=2))
        return 0

    out: list[str] = []
    # The tenets are not reprinted per module. The SessionStart spine runs every session and
    # the two skills carry the rules; this was a third copy, 9.5KB of it, on every call.
    if a.full:
        out += [read(os.path.join(STORE, "PHILOSOPHY.md")).strip(),
                "\n" + "=" * 70,
                read(os.path.join(STORE, "CONVENTIONS.md")).strip(),
                "\n" + "=" * 70, ""]
    out.append(f"# module: {d['module']}  [{d['status']}]  {d['path']}")
    if "what" in want:
        out.append(f"WHAT: {d['what']}")
        out.append(f"depends: {', '.join(d['depends']) or '(none)'}")
        out.append(f"owns:    {', '.join(d['owns']) or '(none)'}")
        if d["accountable"]:
            out.append(f"accountable: {d['accountable']}")
    if "provides" in want:
        out.append("\n## Provides")
        out += [f"  - {x}" for x in d["provides"]] or ["  (nothing declared - the contract is empty)"]
    if "invariants" in want and d["invariants"]:
        out.append("\n## Invariants")
        out += [f"  - {x}" for x in d["invariants"]]
    if "impacts" in want and (d["impacts"]["in"] or d["impacts"]["out"]):
        out.append("\n## Impacts  (actors.md - what you move when you touch this)")
        for arrow, rows in (("<-", d["impacts"]["in"]), ("->", d["impacts"]["out"])):
            for f in rows:
                marks = ("  [manual]" if f["manual"] else "") \
                    + ("  [volatile]" if f["volatile"] else "") \
                    + (f"  [auth={f['auth']}]" if f["auth"] else "")
                out.append(f"  {arrow} {f['other']:<26} {f['freq']:<10} {f['action']}{marks}")
    if "devlog" in want:
        out.append(f"\n## Devlog touching {d['module']} ({len(d['devlog'])})")
        out += [f"  {x}" for x in d["devlog"]] or ["  (none - nothing has been recorded about it)"]
    if "evidence" in want and d["evidence"]:
        out.append(f"\n## Evidence scoped to {d['module']} ({len(d['evidence'])})")
        out += [f"  {x}" for x in d["evidence"]]
    if not a.full:
        out.append("\nrules: governance/PHILOSOPHY.md + CONVENTIONS.md, and the `governance` "
                   "/ `modules-and-tasks` skills.\n       `gov brief " + d["module"] +
                   " --full` prepends both.")
    print("\n".join(out))
    return 0


def cmd_task(a) -> int:
    td = os.path.join(STORE, "tasks")
    if a.done or a.drop:
        arg = a.done or a.drop
        src = find_task_file(arg)
        if not src:
            print(f"no open task {arg!r}", file=sys.stderr)
            return 2
        slug = os.path.basename(src)[:-3]
        sub = "_done" if a.done else "_discarded"
        os.makedirs(os.path.join(td, sub), exist_ok=True)
        raw = read(src)
        raw = re.sub(r"^status:.*$", f"status: {sub[1:]}", raw, count=1, flags=re.M)
        if a.why:
            raw = raw.rstrip("\n") + f"\nWHY:    {a.why}\n"
        with open(os.path.join(td, sub, slug + ".md"), "w", encoding="utf-8") as fh:
            fh.write(raw)
        os.remove(src)
        print(f"{slug} -> tasks/{sub}/")
        return 0
    if not a.slug:
        print("gov task <slug> | --done <slug> | --drop <slug> [--why ...]", file=sys.stderr)
        return 2
    try:
        slug = f"{claim_task_number(slugify(a.slug)):04d}-{slugify(a.slug)}"
    except AllocatorError as e:
        # Offline fallback: still a file, never a guess passed off as a claimed number.
        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        slug = f"{next_task_number():04d}-{stamp}-{slugify(a.slug)}"
        print(f"gov task: {e}\ngov task: numbered locally with a timestamp instead",
              file=sys.stderr)
    os.makedirs(td, exist_ok=True)
    p = os.path.join(td, slug + ".md")
    if os.path.exists(p):
        print(f"tasks/{slug}.md already exists", file=sys.stderr)
        return 2
    with open(p, "w", encoding="utf-8") as fh:
        fh.write(TASK_TMPL.format(slug=slug, intent=a.intent or "<one line>",
                                  needs=a.needs or "<what must be true first - plain prose, nobody parses this>",
                                  refs=a.refs or "<[[spec]] · [[devlog]] · or nothing>"))
    print(f"tasks/{slug}.md")
    return 0


def cmd_deprecate(a) -> int:
    mods = {m.name: m for m in modules()}
    m = mods.get(a.module)
    if not m:
        print(f"no module contract for {a.module!r}", file=sys.stderr)
        return 2
    dependents = [x.name for x in mods.values() if a.module in x.depends]
    if dependents and not a.force:
        print(f"{a.module} is depended on by: {', '.join(dependents)}")
        print(f"owns (orphaned if you proceed): {', '.join(m.owns) or '(nothing declared)'}")
        print("\nfix those contracts first, or re-run with --force")
        return 1
    dd = os.path.join(STORE, "modules", "_deprecated")
    os.makedirs(dd, exist_ok=True)
    raw = re.sub(r"^status:.*$", "status: deprecated", read(m.file), count=1, flags=re.M)
    with open(os.path.join(dd, os.path.basename(m.file)), "w", encoding="utf-8") as fh:
        fh.write(raw)
    os.remove(m.file)
    print(f"{a.module} -> modules/_deprecated/" +
          (f"  (still depended on by {', '.join(dependents)})" if dependents else ""))
    return 0


def cmd_log(a) -> int:
    d = os.path.join(STORE, "devlog")
    os.makedirs(d, exist_ok=True)
    slug = slugify(a.slug)
    now = dt.datetime.now()
    name = f"{now.strftime('%Y-%m-%d-%H%M')}-{slug}.md"
    p = os.path.join(d, name)
    with open(p, "w", encoding="utf-8") as fh:
        fh.write(DEVLOG_TMPL.format(title=a.slug, date=now.isoformat(timespec="minutes"),
                                    sha=sh("git", "rev-parse", "--short", "HEAD").strip() or "none"))
    print(f"devlog/{name}")
    return 0


def _measure(cmd: list[str]) -> tuple[int, dict | None]:
    """Run a measuring tool with GOV_RUN pointing at a scratch file. The tool writes
    {inputs: {path: sha256}, caches: [path], values: {...}} there; gov adds the rest."""
    with tempfile.TemporaryDirectory() as tmp:
        out = os.path.join(tmp, "run.json")
        code = subprocess.run(cmd, cwd=ROOT, env={**os.environ, "GOV_RUN": out}).returncode
        try:
            with open(out, encoding="utf-8") as fh:
                return code, json.load(fh)
        except (OSError, ValueError):
            return code, None


def cmd_run(a) -> int:
    cmd = a.command[1:] if a.command[:1] == ["--"] else a.command
    if not cmd:
        print("usage: gov run <slug> -- <command...>", file=sys.stderr)
        return 2
    name = f"{dt.date.today().isoformat()}-{slugify(a.slug)}"
    p = run_path(name)
    if os.path.exists(p):
        print(f"evidence/runs/{name}.json exists. Runs are immutable: pick another slug.",
              file=sys.stderr)
        return 2
    started = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    code, got = _measure(cmd)
    if code or got is None:
        print(f"run failed (exit {code})" + ("" if got else "; the tool wrote no GOV_RUN manifest"),
              file=sys.stderr)
        return 1
    os.makedirs(os.path.dirname(p), exist_ok=True)
    dirty = [l[3:] for l in sh("git", "status", "--porcelain").splitlines()
             if not l[3:].startswith("governance/")]
    with open(p, "w", encoding="utf-8") as fh:
        json.dump({"run": name, "command": cmd,
                   "commit": sh("git", "rev-parse", "HEAD").strip() or None,
                   "uncommitted": dirty, "started": started,
                   "finished": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                   **got}, fh, indent=1, ensure_ascii=False)
        fh.write("\n")
    print(f"evidence/runs/{name}.json  ({len(flatten(got.get('values', {})))} values, "
          f"{len(got.get('inputs', {}))} inputs)" +
          (f"  [uncommitted: {', '.join(dirty[:3])}]" if dirty else ""))
    return 0


def cmd_rerun(a) -> int:
    run = load_run(a.run)
    if run is None:
        print(f"no evidence/runs/{a.run}.json", file=sys.stderr)
        return 2
    code, got = _measure(run["command"])
    if code or got is None:
        print(f"rerun failed (exit {code})", file=sys.stderr)
        return 1
    diffs = []
    caches = set(run.get("caches", []))
    old_in, new_in = run.get("inputs", {}), got.get("inputs", {})
    for k in sorted(old_in):
        if k not in caches and old_in[k] != new_in.get(k):
            diffs.append(f"INPUT  {k}: {str(old_in.get(k))[:12]} -> {str(new_in.get(k))[:12]}")
    old_v, new_v = flatten(run.get("values", {})), flatten(got.get("values", {}))
    for k in sorted(old_v):
        if old_v[k] != new_v.get(k, "<gone>"):
            diffs.append(f"VALUE  {k}: {old_v[k]!r} -> {new_v.get(k, '<gone>')!r}")
    # A tool that learned to measure more still reproduces the old numbers.
    added = sorted(set(new_v) - set(old_v))
    for line in diffs[:a.limit]:
        print(line)
    if len(diffs) > a.limit:
        print(f"... (+{len(diffs) - a.limit} more)")
    print(f"{a.run}: " + (f"{len(diffs)} difference(s)" if diffs else
                          f"identical ({len(old_v)} values, {len(old_in)} inputs)") +
          (f"; {len(added)} new value(s) the run did not have: {', '.join(added[:5])}"
           if added else ""))
    return 1 if diffs else 0


def cmd_evidence(a) -> int:
    if a.run and load_run(a.run) is None:
        print(f"no evidence/runs/{a.run}.json - `gov run` it first", file=sys.stderr)
        return 2
    name = f"{dt.date.today().isoformat()}-{slugify(a.slug)}"
    p = os.path.join(STORE, "evidence", f"{name}.md")
    if os.path.exists(p):
        print(f"evidence/{name}.md exists. Records are immutable: supersede it.", file=sys.stderr)
        return 2
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as fh:
        fh.write(EVIDENCE_TMPL.format(name=name, run=a.run or "<run>"))
    print(f"evidence/{name}.md")
    return 0


def branch_base() -> str | None:
    """The commit this branch is judged against: its merge-base with $GOV_BASE (CI sets it to
    the PR's base) or else origin/main. None when that does not resolve (no remote, no history)."""
    return sh("git", "merge-base", "HEAD", os.environ.get("GOV_BASE") or "origin/main").strip() or None


_CHANGES: dict = {}


def branch_changes(prefix: str) -> dict:
    """{path: A|M|D|R} for files under prefix that this branch changed, committed or not.
    Without a base, only what is not committed yet."""
    if prefix not in _CHANGES:
        out: dict = {}
        base = branch_base()
        for line in (sh("git", "diff", "--name-status", "-M", base, "--", prefix) if base else "").splitlines():
            parts = line.split("\t")
            if len(parts) >= 2:
                out[parts[1]] = parts[0][0]
        for line in sh("git", "status", "--porcelain", "-uall", "--", prefix).splitlines():
            st, path = line[:2], line[3:]
            out[path.split(" -> ")[0]] = "A" if st == "??" else (st.strip() or "M")[0]
        _CHANGES[prefix] = out
    return _CHANGES[prefix]


# Devlogs from here on quote numbers through evidence records. Older ones are left as written.
EVIDENCE_SINCE = "0000"
FIGURE_RE = re.compile(r"\d[\d,.]*\s?%|\b\d{1,3}(?:,\d{3})+\b|\b\d{3,}\b")


def check_evidence(bad: list[str], warn: list[str]) -> set[str]:
    ids = set()
    for e in evidence():
        f = os.path.join(STORE, "evidence", e)
        fm, body = parse_front(read(f))
        ids.add(e[:-3])
        if fm.get("evidence") != e[:-3]:
            bad.append(f"EVIDENCE {e}: front matter says evidence: {fm.get('evidence')!r}")
        run = load_run(str(fm.get("run")))
        if run is None:
            bad.append(f"EVIDENCE {e}: run {fm.get('run')!r} has no evidence/runs/ manifest")
            continue
        values = flatten(run.get("values", {}))
        quoted = [QUOTE_RE.match(l.strip()) for l in body]
        quoted = [q for q in quoted if q]
        if not quoted:
            warn.append(f"EVIDENCE {e}: quotes no number from its run")
        for q in quoted:
            k, v = q.group(1), q.group(2).rstrip(",;")
            if k not in values:
                bad.append(f"EVIDENCE {e}: `{k}` is not in run {fm['run']}")
            elif not same_value(v, values[k]):
                bad.append(f"EVIDENCE {e}: `{k}` = {v}, run {fm['run']} says {values[k]!r}")
        sup = fm.get("supersedes")
        if sup and sup != "none" and not os.path.exists(os.path.join(STORE, "evidence", f"{sup}.md")):
            bad.append(f"EVIDENCE {e}: supersedes {sup!r}, which does not exist")
    # Immutable once committed: a correction is a new record that supersedes the old one.
    # Judged on this branch's own changes (see branch_changes): an edit that already merged
    # cannot be restored by anyone now, so flagging it forever only teaches people to ignore red.
    for f in sorted(p for p, st in branch_changes("governance/evidence").items() if st in "MDR"):
        bad.append(f"IMMUTABLE {f} was edited after commit - restore it and supersede instead")
    fresh = branch_changes("governance/devlog") if branch_base() else None
    for d in devlogs():
        # Devlog is append-only: a warning on a merged entry can never be acted on, so it is
        # raised only for an entry this branch adds (all of them when there is no base to diff).
        if d[:15] < EVIDENCE_SINCE or (fresh is not None and f"governance/devlog/{d}" not in fresh):
            continue
        _, body = parse_front(read(os.path.join(STORE, "devlog", d)))
        text, on = [], False
        for line in body:
            if line.startswith("## "):
                on = line[3:].strip().lower() == "decision"
            elif on:
                text.append(line)
        decision = "\n".join(text)
        cites = set(CITE_RE.findall(decision))
        stripped = re.sub(r"`[^`]*`|\[\[[^\]]*\]\]|\d{4}-\d{2}-\d{2}", "", decision)
        if FIGURE_RE.search(stripped) and not cites & ids:
            warn.append(f"NUMBERS  devlog/{d}: Decision quotes figures but cites no [[evidence]]")
    return ids


QUOTE_SINCE = "0000"  # devlog slug prefix: every entry. Raise it only to grandfather old ones.
# "Anantiz, 4 Nov" / "Anantiz, 2026-11-04" / "Anantiz said|asked|decided|..." - a line that speaks for Anantiz.
ATTRIB_RE = re.compile(
    r"\b" + re.escape(OWNER) + r"(?:, \d{1,2} [A-Z][a-z]{2}\b|, \d{4}-\d\d-\d\d"
    r"| (?:said|says|asked|asks|decided|decides|confirmed|confirms|approved|approves|validated|"
    r"wants|wanted|chose|answered|told|ruled|rejected|declared)\b)")
QUOTE_TASK_FROM = 0
# A quoted span: an opening quote, no quote inside, a closing one. Linear on purpose: the old
# `(?:[^"]*\s){2,}` form backtracked exponentially on a stray quote followed by a long sentence
# (x4 per two words) and hung CI's `gov check` for 15 minutes on PR #114.
QUOTED_RE = re.compile(r"[\"“]([^\"”]*)[\"”]")


def quotes_owner(p: str) -> bool:
    """A quote of three words or more somewhere in the paragraph."""
    return any(len(q.split()) >= 3 for q in QUOTED_RE.findall(p))
DATE_RE = re.compile(r"\b\d{1,2} [A-Z][a-z]{2}\b|\b\d{4}-\d\d-\d\d\b")
INFERRED_RE = re.compile(r"\binferred\b", re.I)


def paragraphs(lines: list[str]) -> list[str]:
    """Blank lines, headings and list bullets start a paragraph; continuation lines join."""
    out: list[str] = []
    for line in lines:
        if not line.strip():
            out.append("")
        elif line.startswith(("#", "- ", "* ", "> ")) or re.match(r"\d+\. |[A-Z]+: ", line) \
                or not out or not out[-1] or out[-1].startswith("#"):
            out.append(line.strip())
        else:
            out[-1] += " " + line.strip()
    return [p for p in out if p]


def check_quotes(bad: list[str], warn: list[str]) -> None:
    """Anantiz's words are quoted, dated, or marked inferred - never paraphrased as fact.
    Hard from QUOTE_SINCE in devlog and from task QUOTE_TASK_FROM; a warning in specs/agent
    until those are rewritten under the rule. COMMITMENTS.md has its own, stricter rule."""
    def scan(rel: str, lines: list[str], sink: list[str]) -> None:
        for p in paragraphs(lines):
            if not ATTRIB_RE.search(p) or INFERRED_RE.search(p):
                continue
            if not quotes_owner(p):
                sink.append(f"QUOTE    {rel}: speaks for {OWNER} without quoting them: {p[:70]!r}")
            elif not DATE_RE.search(p):
                sink.append(f"QUOTE    {rel}: quotes {OWNER} without a date: {p[:70]!r}")

    for d in devlogs():
        if d[:15] >= QUOTE_SINCE:
            scan(f"devlog/{d}", read(os.path.join(STORE, "devlog", d)).splitlines(), bad)
    for slug, _, body in open_tasks():
        m = TASK_NUM_RE.match(slug)
        if m and int(m.group(1)) >= QUOTE_TASK_FROM:
            scan(f"tasks/{slug}.md", body, bad)
    for s in specs():
        scan(f"specs/{s}.md", read(os.path.join(STORE, "specs", s + ".md")).splitlines(), bad)


SOURCES_RE = re.compile(r"^## Sources\s*\n(.*?)(?=^## |\Z)", re.M | re.S)


def check_spec_sources(slug: str, bad: list[str]) -> None:
    """A spec is the agent's reading of what a human said in a chat, so it has to show the
    words. `## Sources` must hold at least one quote of three words or more with a date; when a
    single message would not stand alone, the lines around it ride along. No quote, no spec."""
    body = SOURCES_RE.search(read(os.path.join(STORE, "specs", slug + ".md")))
    if not body:
        bad.append(f"SOURCE   specs/{slug}.md has no `## Sources` section")
        return
    text = PLACEHOLDER_RE.sub("", body.group(1))
    if not quotes_owner(text):
        bad.append(f"SOURCE   specs/{slug}.md: `## Sources` has no verbatim chat quote (3+ words)")
    elif not DATE_RE.search(text):
        bad.append(f"SOURCE   specs/{slug}.md: `## Sources` quotes carry no date")


def philosophy_tenets() -> list[tuple[str, str]]:
    """Each `## Pn - title` of PHILOSOPHY.md with its whole body, uncut."""
    path = os.path.join(STORE, "PHILOSOPHY.md")
    if not os.path.exists(path):
        return []
    out = []
    for m in re.finditer(r"^## (P\d+ - [^\n]+)\n(.*?)(?=^## |\Z)", read(path), re.M | re.S):
        body = " ".join(l.strip() for l in m.group(2).splitlines()
                        if l.strip() and not l.startswith(">"))
        out.append((m.group(1).strip(), body))
    return out


COMMIT_RE = re.compile(r"^## (C\d+ - [^\n]+)\n+> ([^\n]*)", re.M)


def commitments() -> list[tuple[str, dict]]:
    """Each `## Cn - title` of COMMITMENTS.md with its `> since: · due: · status:` line."""
    path = os.path.join(STORE, "COMMITMENTS.md")
    if not os.path.exists(path):
        return []
    out = []
    for m in COMMIT_RE.finditer(read(path)):
        meta = {}
        for part in m.group(2).split("·"):
            k, _, v = part.partition(":")
            meta[k.strip()] = v.strip()
        out.append((m.group(1).strip(), meta))
    return out


def commitment_line(title: str, meta: dict, today: str) -> str:
    due, status = meta.get("due", "?"), meta.get("status", "?")
    late = status == "open" and re.match(r"\d{4}-\d\d-\d\d$", due) and due < today
    return f"- **{title}** · due {due} · {status}" + (" · OVERDUE" if late else "")


def cmd_session(a) -> int:
    """Internal, called by the SessionStart hook. Lives here rather than in the shell so
    'what is an open task' has exactly one definition - the loaders above."""
    if not os.path.isdir(STORE):
        return 0
    tasks = open_tasks()
    logs = devlogs()[-3:]
    out: list[str] = []
    tenets = philosophy_tenets()
    if tenets:
        out.append("## Philosophy (binding tenets; PHILOSOPHY.md)")
        out += [f"- **{t}** {d}" for t, d in tenets]
        out.append("")
    promises = commitments()
    if promises:
        today = dt.date.today().isoformat()
        out.append("## Commitments (Anantiz's word, kept until they drop it; COMMITMENTS.md)")
        out += [commitment_line(t, m, today) for t, m in promises]
        out.append("")
    if tasks:
        out.append(f"## Open tasks ({len(tasks)})")
        for slug, _, body in tasks[:5]:
            out.append(f"- {slug} — {(labelled(body, 'INTENT') or '')[:70]}")
        if len(tasks) > 5:
            out.append(f"  (+{len(tasks) - 5} more — `gov next`)")
    smells = re.findall(r"^- \*\*(.+?)\*\*", read(os.path.join(STORE, "SMELLS.md")), re.M) \
        if os.path.exists(os.path.join(STORE, "SMELLS.md")) else []
    if smells:
        out.append("\n## Smells (paths that cost time before; SMELLS.md)")
        out += [f"- {s}" for s in smells]
    if logs:
        out.append("\n## Recent devlog")
        out += [f"- {d[:-3]}" for d in logs]
    if not out:
        return 0
    out.append("\n`gov next` to pick work · `gov brief <module>` before touching one.")
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "SessionStart",
        "additionalContext": "\n".join(out)[:8000]}}))
    return 0


# A hung check prints where it hangs and fails, instead of spinning until CI's job timeout.
CHECK_WATCHDOG_S = 60


def cmd_check(a) -> int:
    import faulthandler
    import time
    faulthandler.dump_traceback_later(CHECK_WATCHDOG_S, exit=True)
    timed = bool(os.environ.get("GITHUB_ACTIONS") or os.environ.get("GOV_TIMINGS"))
    clock = [time.monotonic(), time.monotonic()]

    def lap(phase: str) -> None:
        """One stderr line per phase in CI: the log shows what ran and how long it took."""
        now = time.monotonic()
        if timed:
            print(f"gov check: {phase:<10} {1000 * (now - clock[0]):6.0f} ms", file=sys.stderr, flush=True)
        clock[0] = now

    bad: list[str] = []
    warn: list[str] = []
    mods = {m.name: m for m in modules()}

    for m in mods.values():
        if m.path and not m.path.startswith("<"):
            if not os.path.exists(os.path.join(ROOT, m.path.rstrip("/"))):
                bad.append(f"PATH     {m.name} declares path {m.path!r} which does not exist")
        for d in m.depends:
            if d and d not in mods:
                bad.append(f"DEPS     {m.name} depends on {d!r} which has no contract")
        if not m.provides():
            warn.append(f"EMPTY    {m.name} declares nothing in ## Provides")

    lap("modules")
    acts, flws, aerrs = actor_records()
    by_id = {}
    for a_ in acts:
        if a_["id"] in by_id:
            # A duplicate id silently merges two nodes into one. That corrupts the graph
            # rather than annoying anyone, so it is the one actor rule that fails.
            bad.append(f"ACTOR    duplicate actor id {a_['id']!r} in actors.md")
        by_id[a_["id"]] = a_
    for e in aerrs:
        warn.append(f"ACTOR    {e}")
    for a_ in acts:
        if a_["type"] not in ACTOR_TYPES:
            warn.append(f"ACTOR    {a_['id']} has type {a_['type']!r}, not one of "
                        f"{'/'.join(ACTOR_TYPES)}")
        if a_["parent"] and a_["parent"] not in by_id:
            warn.append(f"ACTOR    {a_['id']} is a sub of {a_['parent']!r}, which is not declared")
        if a_["at"] and a_["at"] not in by_id:
            warn.append(f"ACTOR    {a_['id']} declares at={a_['at']!r}, which is not an actor")
        if a_["type"] == "module" and a_["id"] not in mods:
            warn.append(f"ACTOR    {a_['id']} is typed module but has no contract in modules/")
    for f_ in flws:
        for end in ("from", "to"):
            if f_[end] not in by_id:
                warn.append(f"ACTOR    flow {f_['from']} -> {f_['to']} names {f_[end]!r}, "
                            f"which is not an actor")
        if f_["freq"] not in FREQS:
            warn.append(f"ACTOR    flow {f_['from']} -> {f_['to']} has freq {f_['freq']!r}, "
                        f"not one of {'/'.join(FREQS)}")
        if f_["via"] and f_["via"] not in by_id:
            warn.append(f"ACTOR    flow {f_['from']} -> {f_['to']} declares via={f_['via']!r}, "
                        f"which is not an actor")
    # An app is a location by definition; a package is not. Only apps are nagged about.
    for m in mods.values():
        if m.path.startswith("apps/") and m.name not in by_id:
            warn.append(f"ACTOR    {m.name} runs at {m.path} but has no line in actors.md")
        # Opt-in: prose is accepted as-is, a bare actor id is resolved. This is what keeps
        # the rule from firing ten times on its first run and getting itself muted.
        acc = m.fm.get("accountable")
        if acc and ACTOR_ID_RE.match(str(acc)) and str(acc) not in by_id:
            bad.append(f"ACTOR    {m.name} is accountable to {acc!r}, which is not an actor")

    lap("actors")
    colour: dict = {}

    def walk(n: str, trail: list[str]) -> None:
        colour[n] = 1
        for d in (mods[n].depends if n in mods else []):
            if d not in mods:
                continue
            if colour.get(d) == 1:
                bad.append(f"CYCLE    {' -> '.join(trail + [d])}")
            elif colour.get(d, 0) == 0:
                walk(d, trail + [d])
        colour[n] = 2

    for n in mods:
        if colour.get(n, 0) == 0:
            walk(n, [n])

    # Two branches that each numbered a task locally meet here. The allocator stops new
    # ones; this catches whatever was numbered before it, or around it.
    seen: dict[int, str] = {}
    for sub in ("", "_done", "_discarded"):
        d = os.path.join(STORE, "tasks", sub) if sub else os.path.join(STORE, "tasks")
        for n in sorted(os.listdir(d)) if os.path.isdir(d) else []:
            m = TASK_NUM_RE.match(n[:-3]) if n.endswith(".md") else None
            if not m:
                continue
            rel = os.path.join("tasks", sub, n) if sub else os.path.join("tasks", n)
            p = TASK_PROV_RE.match(n[:-3])
            k = f"{m.group(1)}-{p.group(2)}" if p else m.group(1)
            if k in seen:
                bad.append(f"TASKNUM  {rel} reuses number {k} - already {seen[k]}")
            else:
                seen[k] = rel

    for s in specs():
        check_spec_sources(s, bad)
    lap("graph")

    check_quotes(bad, warn)
    lap("quotes")
    ids = check_evidence(bad, warn)
    lap("evidence")
    # A retired module stays citable: old devlog entries are immutable and still name it.
    known = set(mods) | {m.name for m in modules(True)} | set(specs()) \
        | {d[:-3] for d in devlogs()} | all_task_slugs() | {"actors"} | ids
    for sub, files in (("modules", [m.file for m in modules(True)]),
                       ("devlog", [os.path.join(STORE, "devlog", d) for d in devlogs()]),
                       ("evidence", [os.path.join(STORE, "evidence", e) for e in evidence()]),
                       ("specs", [os.path.join(STORE, "specs", s + ".md") for s in specs()]),
                       ("tasks", [os.path.join(STORE, "tasks", t[0] + ".md") for t in open_tasks()]),
                       ("", [ACTORS_FILE, os.path.join(STORE, "COMMITMENTS.md")])):
        for f in files:
            for cite in CITE_RE.findall(PLACEHOLDER_RE.sub("", read(f))):
                if cite not in known:
                    bad.append(f"DANGLE   {sub}/{os.path.basename(f)} cites [[{cite}]] - no such thing")

    lap("citations")
    faulthandler.cancel_dump_traceback_later()
    if timed:
        print(f"gov check: total      {1000 * (time.monotonic() - clock[1]):6.0f} ms", file=sys.stderr, flush=True)
    if a.json:
        print(json.dumps({"violations": bad, "warnings": warn}, indent=2))
    else:
        for line in bad + warn:
            print(line)
        if not bad and not warn:
            print(f"clean - {len(mods)} module(s), {len(open_tasks())} open task(s), "
                  f"{len(devlogs())} devlog entr(ies), {len(evidence())} evidence record(s)")
    return 1 if bad else 0


# ---------------------------------------------------------------- entrypoint
def main() -> int:
    p = argparse.ArgumentParser(prog="gov", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    def add(name, fn, json_flag=True, **kw):
        s = sub.add_parser(name, **kw)
        s.set_defaults(fn=fn, json=False)
        if json_flag:
            s.add_argument("--json", action="store_true")
        return s

    add("init", cmd_init, json_flag=False, help="scaffold governance/")
    add("next", cmd_next, help="open tasks, so you can pick one")

    s = add("brief", cmd_brief, help="what governs this module")
    s.add_argument("module")
    s.add_argument("--full", action="store_true",
                   help="prepend PHILOSOPHY + CONVENTIONS (the old default)")
    s.add_argument("--sections", default="",
                   help="comma-separated: " + ",".join(BRIEF_SECTIONS))

    s = add("task", cmd_task, help="new task; --done/--drop move the file")
    s.add_argument("slug", nargs="?", default="")
    s.add_argument("--intent", default="")
    s.add_argument("--needs", default="")
    s.add_argument("--refs", default="")
    s.add_argument("--done", default="")
    s.add_argument("--drop", default="")
    s.add_argument("--why", default="")

    s = add("deprecate", cmd_deprecate, help="retire a module contract")
    s.add_argument("module")
    s.add_argument("--force", action="store_true")

    s = add("log", cmd_log, help="new devlog entry")
    s.add_argument("slug")

    s = add("run", cmd_run, json_flag=False, help="run a measurement into evidence/runs/")
    s.add_argument("slug")
    s.add_argument("command", nargs=argparse.REMAINDER)

    s = add("rerun", cmd_rerun, json_flag=False, help="rerun a stored measurement and diff it")
    s.add_argument("run")
    s.add_argument("--limit", type=int, default=40)

    s = add("evidence", cmd_evidence, json_flag=False, help="new evidence record")
    s.add_argument("slug")
    s.add_argument("--run", default="")

    add("check", cmd_check, help="CI gate")
    add("_session", cmd_session, help=argparse.SUPPRESS)

    a = p.parse_args()
    return a.fn(a)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except BrokenPipeError:
        sys.exit(0)
