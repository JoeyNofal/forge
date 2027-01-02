from checking import parse, joins

results = []


def check(name, ok):
    results.append(ok)
    if not ok:
        print("FAIL", name)


def sample(second_balance="1,090.50", ending="1,090.50"):
    return ["          December 20, 2021 through January 19, 2022",
            "   Beginning Balance          $100.00",
            f"   Ending Balance          ${ending}",
            "   Beginning Balance          $100.00",
            "   12/22   Shop One      -10.00      90.00",
            "           more words",
            f"   01/05   01/04 Card Purchase    1,000.50    {second_balance}",
            f"   Ending Balance          ${ending}",
            "   some footer"]


good = parse(sample())
check("L1 rows are read and proven", good["problem"] is None and len(good["rows"]) == 2)
check("L2 years across New Year", [str(r["date"]) for r in good["rows"]] == ["2021-12-22", "2022-01-05"])
check("L2 amounts in cents", [r["amount"] for r in good["rows"]] == [-1000, 100050])
check("L2 second line joins the description", good["rows"][0]["text"] == "Shop One more words")
check("L2 footer is not added", good["rows"][1]["text"] == "01/04 Card Purchase")
check("L5 wrong row balance is caught", parse(sample("1,091.50"))["problem"] == "balance does not add up at row 2")
check("L5 wrong ending is caught", parse(sample(ending="5.00"))["problem"] == "ending balance does not match")
check("L5 empty file is a problem", parse([])["problem"] is not None)
check("L2 a gap between statements is counted", joins([good, good]) == 1)

print(f"{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)