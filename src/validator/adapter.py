"""Runs CoW's own circuit-breaker-validator on the JSON it is given, one request per line.

This file only translates: JSON in, the library's dataclasses, the library's verdict, JSON out.
It holds no rule of its own and keeps nothing between two requests.
"""

import json
import logging
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
sys.path.insert(0, os.path.join(ROOT, "vendor", "circuit-breaker-validator"))

# The library logs to stdout when it is imported. Stdout is our reply channel, so move it first.
replies = sys.stdout
sys.stdout = sys.stderr

from hexbytes import HexBytes  # noqa: E402  pylint: disable=wrong-import-position
from circuit_breaker_validator import check_tx  # noqa: E402  pylint: disable=wrong-import-position
from circuit_breaker_validator.exceptions import InvalidSettlement  # noqa: E402
from circuit_breaker_validator.logger import logger  # noqa: E402
from circuit_breaker_validator.models import (  # noqa: E402
    Hook, Hooks, OffchainSettlementData, OffchainTrade, OnchainSettlementData, OnchainTrade,
)


class Collect(logging.Handler):
    """Keeps the library's own log lines, without their wall-clock timestamps."""

    def __init__(self):
        super().__init__()
        self.lines = []

    def emit(self, record):
        self.lines.append({"level": record.levelname, "message": record.getMessage()})


collect = Collect()
logger.handlers = [collect]


def hooks(data):
    def one(h):
        return Hook(HexBytes(h["target"]), HexBytes(h["calldata"]), int(h["gas_limit"]))
    return Hooks([one(h) for h in data["pre_hooks"]], [one(h) for h in data["post_hooks"]])


def onchain(d):
    trades = [
        OnchainTrade(
            order_uid=HexBytes(t["order_uid"]), sell_amount=int(t["sell_amount"]), buy_amount=int(t["buy_amount"]),
            owner=HexBytes(t["owner"]), sell_token=HexBytes(t["sell_token"]), buy_token=HexBytes(t["buy_token"]),
            limit_sell_amount=int(t["limit_sell_amount"]), limit_buy_amount=int(t["limit_buy_amount"]), kind=t["kind"],
        )
        for t in d["trades"]
    ]
    return OnchainSettlementData(
        d["auction_id"], HexBytes(d["tx_hash"]), d["block_number"], HexBytes(d["solver"]), trades, hooks(d["hook_candidates"])
    )


def offchain(d):
    trades = [
        OffchainTrade(
            HexBytes(t["order_uid"]), int(t["sell_amount"]), int(t["buy_amount"]), int(t["already_executed_amount"])
        )
        for t in d["trades"]
    ]
    return OffchainSettlementData(
        d["auction_id"], HexBytes(d["solver"]), trades,
        {HexBytes(uid): hooks(h) for uid, h in d["order_hooks"].items()}, HexBytes(d["tx_hash"]),
    )


def verdict(request):
    collect.lines = []
    a, b = onchain(request["onchain"]), offchain(request["offchain"])
    checks = {
        name: getattr(check_tx, name)(a, b)
        for name in ("check_solver", "check_execution", "check_orders", "check_hooks")
    }
    collect.lines = []
    try:
        check_tx.inspect(a, b)
        return {"valid": True, "error": None, "checks": checks, "log": collect.lines}
    except InvalidSettlement as error:
        return {"valid": False, "error": str(error), "checks": checks, "log": collect.lines}


for line in sys.stdin:
    try:
        answer = verdict(json.loads(line))
    except Exception as error:  # pylint: disable=broad-except
        answer = {"crash": f"{type(error).__name__}: {error}"}
    replies.write(json.dumps(answer) + "\n")
    replies.flush()
