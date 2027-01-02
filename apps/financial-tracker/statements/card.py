"""Reads Chase card statements and proves each one: previous balance + rows = new balance."""
import re
import sys
from datetime import date, datetime
from pathlib import Path

from checking import MONEY, cents, joins
from shape import layout

ROW = re.compile(rf"^\s*(\d\d)/(\d\d)\s+(.*?)\s+({MONEY})\s*$")
PERIOD = re.compile(r"Opening/Closing Date\s+(\d\d/\d\d/\d\d)\s*-\s*(\d\d/\d\d/\d\d)")
AMOUNT = r"\s+([+-]?\$[\d,]*\.\d\d)"


def parse(lines):
    text = "\n".join(lines)
    out = {"start": None, "end": None, "rows": [], "problem": None}
    period = PERIOD.search(text)
    previous = re.search("Previous Balance" + AMOUNT, text)
    new = re.search("New Balance" + AMOUNT, text)
    if not (period and previous and new):
        out["problem"] = "period or balances not found"
        return out
    out["start"], out["end"] = (datetime.strptime(period.group(i), "%m/%d/%y").date() for i in (1, 2))
    out["begin"], out["finish"] = cents(previous.group(1).replace("+", "")), cents(new.group(1).replace("+", ""))
    for line in lines:
        row = ROW.match(line)
        if not row:
            continue
        month, number = int(row.group(1)), int(row.group(2))
        year = out["end"].year if month <= out["end"].month else out["end"].year - 1
        out["rows"].append({"date": date(year, month, number), "text": " ".join(row.group(3).split()),
                            "amount": cents(row.group(4))})
    difference = out["finish"] - out["begin"] - sum(r["amount"] for r in out["rows"])
    if difference:
        out["problem"] = f"rows do not add up (off by {difference / 100:.2f}, {len(out['rows'])} rows)"
    return out


def read(path):
    import pdfplumber
    lines = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            lines += layout([(w["x0"], w["top"], w["text"]) for w in page.extract_words()])
    return parse(lines)


def main(folder):
    results = [read(path) for path in sorted(Path(folder).glob("*.pdf"))]
    for number, result in enumerate(results, 1):
        if result["problem"]:
            print(f"file {number}: {result['problem']}")
    good = [s for s in results if not s["problem"]]
    rows = [r for s in good for r in s["rows"]]
    print(f"{len(good)} of {len(results)} statements proven, {len(rows)} rows, {joins(results)} gaps")
    if rows:
        print(f"from {min(r['date'] for r in rows)} to {max(r['date'] for r in rows)}")


if __name__ == "__main__":
    main(sys.argv[1])