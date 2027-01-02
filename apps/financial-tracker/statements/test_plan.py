from datetime import date

from plan import plan

results = []


def check(name, ok):
    results.append(ok)
    if not ok:
        print("FAIL", name)


def data(kind, opening, entry=None) -> dict:
    return {"accounts": [{"id": "x", "kind": kind, "openingCents": opening}],
            "transactions": [{"accountId": "x", "date": "2024-02-01", "amountCents": entry or (50 if kind == "bank" else -50)}]}


def statement(problem=None):
    rows = [{"date": date(2024, 1, 5), "amount": 300, "text": "a"},
            {"date": date(2024, 2, 1), "amount": 50, "text": "b"}]
    return {"start": date(2024, 1, 2), "end": date(2024, 2, 2), "begin": 1000, "finish": 1350,
            "rows": rows, "problem": problem}


bank = plan(data("bank", 1300), "x", [statement()])
check("L1 only older rows are added", [r["text"] for r in bank["add"]] == ["a"])
check("L2 bank balances join", bank["difference"] == 0 and bank["add"][0]["amountCents"] == 300)
check("L2 opening moves back", bank["openingDate"] == "2024-01-02" and bank["openingCents"] == 1000)
owed = plan(data("credit_card", 1300), "x", [statement()])
check("L2 card rows flip sign and still join", owed["add"][0]["amountCents"] == -300 and owed["difference"] == 0)
check("L5 a mismatch is reported", plan(data("bank", 900), "x", [statement()])["difference"] == 400)
check("L5 an unproven statement stops it", plan(data("bank", 1300), "x", [statement("bad")])["problem"] is not None)
check("L5 no statements stops it", plan(data("bank", 1300), "x", [])["problem"] is not None)

edge = plan(data("bank", 1350, -1), "x", [statement()])
check("L2 a row the bank file lacks is added", [r["text"] for r in edge["add"]] == ["a", "b"] and edge["edge"] == 1 and edge["difference"] == 0)

print(f"{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)