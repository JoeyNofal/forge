"""Preview: which statement rows are older than the bank entries, and do the balances join? Writes nothing."""
import json
import sys
from pathlib import Path

import card
import checking


def plan(data, account_id, statements):
    account = next(a for a in data["accounts"] if a["id"] == account_id)
    direction = -1 if account["kind"] in ("credit_card", "loan") else 1
    good = sorted((s for s in statements if not s["problem"]), key=lambda s: s["end"])
    if not good or len(good) != len(statements) or checking.joins(good):
        return {"problem": "statements are not all proven and joined"}
    dates = [t["date"] for t in data["transactions"] if t["accountId"] == account_id]
    cutoff = min(dates) if dates else "9999-99-99"
    add = [{"date": str(r["date"]), "amountCents": r["amount"] * direction, "text": r["text"]}
           for s in good for r in s["rows"] if str(r["date"]) < cutoff]
    result = {"problem": None, "cutoff": cutoff, "add": add, "difference": 0}
    if add:
        result["openingDate"] = min(str(good[0]["start"]), min(r["date"] for r in add))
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
        print(f"{folder}: bank entries start {result['cutoff']}, {len(add)} older rows to add")
        if add:
            joins = "OK" if not result["difference"] else f"OFF by {result['difference'] / 100:.2f}"
            print(f"  from {min(r['date'] for r in add)} to {max(r['date'] for r in add)}, balances join: {joins}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])