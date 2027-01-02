from card import parse

results = []


def check(name, ok):
    results.append(ok)
    if not ok:
        print("FAIL", name)


def sample(new="$1,060.00"):
    return ["   Previous Balance                $100.00",
            f"   New Balance                   {new}      some side text",
            "   Opening/Closing Date     12/11/23 - 01/10/24",
            "      New Balance:     $5.00",
            "   12/20      Payment Thank You          -40.00",
            "   01/03      Shop One                 1,000.00",
            "                 order number 123",
            "   01/04      Small thing                   .00"]


good = parse(sample())
check("L1 rows are read and proven", good["problem"] is None and len(good["rows"]) == 3)
check("L2 years across New Year", [str(r["date"]) for r in good["rows"]][:2] == ["2023-12-20", "2024-01-03"])
check("L2 credits are negative", [r["amount"] for r in good["rows"]] == [-4000, 100000, 0])
check("L2 description is tidy", good["rows"][0]["text"] == "Payment Thank You")
check("L5 a missing row is caught", parse(sample("$1,070.00"))["problem"] == "rows do not add up (off by 10.00, 3 rows)")
check("L5 a credit balance is read", parse(sample("-$5.00"))["finish"] == -500)
check("L5 empty file is a problem", parse([])["problem"] is not None)

print(f"{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)