from write import apply, balances, finish

results = []


def check(name, ok):
    results.append(ok)
    if not ok:
        print("FAIL", name)


data = {"accounts": [{"id": "vault", "name": "VAULT", "kind": "bank", "role": "vault",
                      "openingCents": 1300, "openingDate": "2024-02-01", "closed": False}],
        "transactions": [{"id": "b-1", "accountId": "vault", "date": "2024-02-01", "amountCents": 50,
                          "description": "b", "bankText": "b", "type": "transaction", "source": "bank"}]}
good = {"problem": None, "difference": 0, "openingDate": "2024-01-02", "openingCents": 1000,
        "add": [{"date": "2024-01-05", "amountCents": 300, "text": "Shop One"}]}

new = apply(data, {"vault": good})
check("L1 the row is added", len(new["transactions"]) == 2 and new["accounts"][0]["openingCents"] == 1000)
check("L2 current balance is unchanged", balances(new, "2024-03-01") == balances(data, "2024-03-01") == {"vault": 1350})
check("L2 the input is not changed", len(data["transactions"]) == 1 and data["accounts"][0]["openingCents"] == 1300)
try:
    apply(data, {"vault": dict(good, difference=5)})
    check("L5 a mismatch is refused", False)
except ValueError:
    check("L5 a mismatch is refused", True)
try:
    apply(new, {"vault": good})
    check("L5 adding twice is refused", False)
except ValueError:
    check("L5 adding twice is refused", True)
done = finish(new)
check("L3 tidy and link keep every row and amount",
      [t["amountCents"] for t in done["transactions"]] == [50, 300] and bool(done["transactions"][1]["description"]))

print(f"{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)