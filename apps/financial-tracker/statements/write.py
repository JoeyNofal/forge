"""Adds the older statement rows to the data file. Preview unless --write is given."""
import json
import os
import shutil
import subprocess
import sys
from datetime import date, datetime
from pathlib import Path
from typing import Any

import card
import checking
from plan import plan

APP = Path(__file__).resolve().parent.parent
TIDY_AND_LINK = """
const path = require('path'), app = process.argv[1];
const { linkTransfers } = require(path.join(app, 'banklink.js'));
const { cleanDescription } = require(path.join(app, 'bankdesc.js'));
let s = ''; process.stdin.setEncoding('utf8');
process.stdin.on('data', d => s += d).on('end', () => {
  const data = JSON.parse(s);
  for (const t of data.transactions) if (t.origin === 'statement') t.description = cleanDescription(t.bankText) || t.bankText;
  process.stdout.write(JSON.stringify(linkTransfers(data).data));
});
"""


def apply(data, plans) -> dict[str, Any]:
    new: dict[str, Any] = json.loads(json.dumps(data))
    for account_id, result in plans.items():
        if result["problem"] or result["difference"]:
            raise ValueError(f"{account_id}: statements do not join the bank entries")
        if not result["add"]:
            continue
        account = next(a for a in new["accounts"] if a["id"] == account_id)
        for number, row in enumerate(result["add"], 1):
            new["transactions"].append({
                "id": f"st-{account_id}-{number:05d}", "accountId": account_id, "date": row["date"],
                "amountCents": row["amountCents"], "description": row["text"], "bankText": row["text"],
                "type": "transaction", "source": "bank", "origin": "statement"})
        account["openingDate"] = result["openingDate"]
        account["openingCents"] = result["openingCents"]
    ids = [t["id"] for t in new["transactions"]]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate entry ids")
    return new


def balances(data, today):
    out = {}
    for a in data["accounts"]:
        direction = -1 if a["kind"] in ("credit_card", "loan") else 1
        total = sum(t["amountCents"] for t in data["transactions"]
                    if t["accountId"] == a["id"] and a["openingDate"] <= t["date"] <= today)
        out[a["id"]] = a["openingCents"] + direction * total
    return out


def finish(data) -> dict[str, Any]:
    done = subprocess.run(["node", "-e", TIDY_AND_LINK, str(APP)], input=json.dumps(data),
                          capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(done.stdout)


def main(data_path, root, write):
    path = Path(data_path)
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    plans = {}
    for folder, account_id, reader in (("vault", "vault", checking), ("freedom", "cc", card)):
        statements = [reader.read(p) for p in sorted(Path(root, folder).glob("*.pdf"))]
        plans[account_id] = plan(data, account_id, statements)
    new = finish(apply(data, plans))
    today = date.today().isoformat()
    if balances(new, today) != balances(data, today):
        raise ValueError("a current balance would change, so nothing was written")
    added = len(new["transactions"]) - len(data["transactions"])
    linked = sum(1 for t in new["transactions"] if t.get("origin") == "statement" and t.get("type") == "transfer")
    print(f"{added} rows to add, {linked} of them linked as transfers, current balances unchanged")
    if not write or not added:
        print("nothing was written")
        return
    backups = path.parent / "backups"
    backups.mkdir(exist_ok=True)
    backup = backups / f"{path.stem}.{datetime.now():%Y%m%d-%H%M%S}.before-statements.json"
    shutil.copy2(path, backup)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(new, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(temporary, path)
    print(f"written. Backup: {backup}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], "--write" in sys.argv)