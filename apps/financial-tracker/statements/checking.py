"""Reads Chase checking statements and proves each one against its own balances."""
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

from shape import layout

MONEY = r"-?\$?-?[\d,]*\.\d\d"
ROW = re.compile(rf"^\s*(\d\d)/(\d\d)\s+(.*?)\s+({MONEY})\s+({MONEY})\s*$")
PERIOD = re.compile(r"([A-Z][a-z]+ \d{1,2}, ?\d{4}) ?through ?([A-Z][a-z]+ \d{1,2}, ?\d{4})")
STOP = ("balance", "*", "page", "date", "transaction detail", "through")


def cents(text):
    return round(float(text.replace("$", "").replace(",", "")) * 100)


def day(text):
    return datetime.strptime(" ".join(text.replace(",", ", ").split()), "%B %d, %Y").date()


def parse(lines):
    out = {"start": None, "end": None, "rows": [], "problem": None}
    begin = finish = None
    can_extend = False
    for line in lines:
        flat = " ".join(line.split())
        period = PERIOD.search(flat)
        if period and not out["end"]:
            out["start"], out["end"] = day(period.group(1)), day(period.group(2))
        balance = re.match(rf"^(Beginning|Ending) Balance ({MONEY})$", flat)
        if balance:
            if balance.group(1) == "Beginning" and begin is None:
                begin = cents(balance.group(2))
            if balance.group(1) == "Ending":
                finish = cents(balance.group(2))
        row = ROW.match(line)
        if row and out["end"]:
            month, number = int(row.group(1)), int(row.group(2))
            year = out["end"].year if month <= out["end"].month else out["end"].year - 1
            out["rows"].append({"date": date(year, month, number), "text": " ".join(row.group(3).split()),
                                "amount": cents(row.group(4)), "balance": cents(row.group(5))})
            can_extend = True
            continue
        if can_extend and flat and not any(word in flat.lower() for word in STOP):
            out["rows"][-1]["text"] += " " + flat
        can_extend = False
    if not out["end"] or begin is None or finish is None:
        out["problem"] = "period or balances not found"
        return out
    out["begin"], out["finish"] = begin, finish
    running = begin
    for number, item in enumerate(out["rows"], 1):
        running += item["amount"]
        if running != item["balance"]:
            out["problem"] = f"balance does not add up at row {number}"
            return out
    if running != finish:
        out["problem"] = "ending balance does not match"
    return out


def read(path):
    import pdfplumber
    lines = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            lines += layout([(w["x0"], w["top"], w["text"]) for w in page.extract_words()])
    return parse(lines)


def joins(statements):
    """Counts places where one statement does not continue into the next."""
    good = sorted((s for s in statements if not s["problem"]), key=lambda s: s["end"])
    return sum(1 for a, b in zip(good, good[1:])
               if b["start"] - a["end"] > timedelta(days=1) or a["finish"] != b["begin"])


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