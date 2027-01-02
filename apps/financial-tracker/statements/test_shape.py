from shape import shape, layout, unique

results = []


def check(name, ok):
    results.append(ok)
    if not ok:
        print("FAIL", name)


check("L1 letters and digits are hidden", shape("Target") == "aaaaaa" and shape("$1,234.56") == "$9,999.99")
check("L1 dates and mixed text", shape("01/05") == "99/99" and shape("ACCT1234") == "aaaa9999")
check("L2 banking header words stay", shape("Balance:") == "Balance:" and shape("DATE") == "DATE")
lines = layout([(100, 10, "99.99"), (0, 11, "99/99"), (0, 30, "aaa")])
check("L2 rows and columns are kept", lines == ["99/99" + " " * 15 + "99.99", "aaa"])
check("L5 crowded words stay apart", layout([(0, 1, "aaaaaaaa"), (5, 1, "bb")]) == ["aaaaaaaa bb"])
check("L5 nothing gives nothing", layout([]) == [] and shape("") == "")
check("L5 repeats removed and output limited", unique(["a", "a", "b"]) == ["a", "b"] and len(unique([str(i) for i in range(500)])) == 70)

print(f"{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)