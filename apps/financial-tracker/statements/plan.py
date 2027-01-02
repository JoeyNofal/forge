"""Preview: which statement rows are missing from before the bank entries, and do the balances join? Writes nothing."""
import json
import sys
from datetime import date
from pathlib import Path
from typing import Any

import card
import checking


def plan(data, account_id, statements) -> dict[str, Any]:
    account = next(a for a in data["accounts"] if a["id"] == account_id)
    direction = -1 if account["kind"] in ("credit_card", "loan") else 1
    good = sorted((s for s in statements if not s["problem"]), key=lambda s: s["end"])
    if not good or len(good) != len(statements) or checking.joins(good):
        return {"problem": "statements are not all proven and joined"}
    mine = [(date.fromisoformat(t["date"]), t["amountCents"])
            for t in data["transactions"] if t["accountId"] == account_id]
    cutoff = min((day for day, _ in mine), default=date.max)
    add: list[dict[str, Any]] = []
    edge = 0
    for row in sorted((r for s in good for r in s["rows"]), key=lambda r: r["date"]):
        amount = row["amount"] * direction
        if row["date"] >= cutoff:
            # the first 30 days of the bank file: add only what it does not already have
            if (row["date"] - cutoff).days > 30:
                continue
            hit = next((i for i, (day, cents) in enumerate(mine)
                        if cents == amount and abs((day - row["date"]).days) <= 3), None)
            if hit is not None:
                mine.pop(hit)
                continue
            edge += 1
        add.append({"date": str(row["date"]), "amountCents": amount, "text": row["text"]})
    result: dict[str, Any] = {"problem": None, "cutoff": str(cutoff), "add": add, "edge": edge, "difference": 0}
    if add:
        result["openingDate"] = min(str(good[0]["start"]), add[0]["date"])
        result["openingCents"] = good[0]["begin"]
        joined = good[0]["begin"] + direction * sum(r["amountCents"] for r in add)
        result["difference"] = joined - account["openingCents"]
    return result


def main(data_path, root):
    data = json.loads(Path(data_path).read_text(encoding="utf-8-sig"))
    for folder, account_id, reader in (("vault", "vault", checking), ("freedom", "cc", card)):
        statements = [reader.read(p) for p in sorted(Path(root, folder).glob("*.pdf"))]
        result = plan(data, account_id, statements)
        if result["problem"]:
            print(f"{folder}: {result['problem']}")
            continue
        add = result["add"]
        print(f"{folder}: bank entries start {result['cutoff']}, {len(add)} rows to add"
              f" ({result['edge']} from the first 30 days)")
        if add:
            joins = "OK" if not result["difference"] else f"OFF by {result['difference'] / 100:.2f}"
            print(f"  from {add[0]['date']} to {add[-1]['date']}, balances join: {joins}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])