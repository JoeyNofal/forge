"""Shows the LAYOUT of statement PDFs without their contents: letters become a, digits become 9."""
import sys
from pathlib import Path

WORDS = {"date", "description", "type", "amount", "balance", "beginning", "ending", "deposits", "additions",
         "withdrawals", "purchases", "purchase", "payments", "payment", "credits", "fees", "charged", "interest",
         "transaction", "transactions", "statement", "period", "opening", "closing", "account", "summary",
         "previous", "new", "checking", "through", "total", "activity", "detail", "posting"}


def shape(word):
    if word.strip(".,:;()*").lower() in WORDS:
        return word
    return "".join("9" if c.isdigit() else "a" if c.isalpha() else c for c in word)


def layout(words, scale=5.0):
    """words = (x, top, text). Returns one text line per row, keeping the columns."""
    rows = []
    for x, top, text in sorted(words, key=lambda w: (w[1], w[0])):
        if not rows or top - rows[-1][0] > 3:
            rows.append((top, []))
        rows[-1][1].append((x, text))
    lines = []
    for _, row in rows:
        line = ""
        for x, text in sorted(row):
            column = int(x / scale)
            if column <= len(line) and line:
                line += " "
            else:
                line = line.ljust(column)
            line += text
        lines.append(line)
    return lines


def unique(lines, limit=70):
    return list(dict.fromkeys(lines))[:limit]


def main(folder):
    import pdfplumber
    files = sorted(Path(folder).glob("*.pdf"))
    if not files:
        print("no PDF files in that folder")
        return
    picks = [files[0]] if len(files) == 1 else [files[0], files[-1]]
    for number, path in enumerate(picks, 1):
        lines = []
        with pdfplumber.open(path) as pdf:
            print(f"=== sample {number} of {len(files)} files, {len(pdf.pages)} pages ===")
            for page in pdf.pages:
                lines += layout([(w["x0"], w["top"], shape(w["text"])) for w in page.extract_words()])
        print("\n".join(unique(lines)))


if __name__ == "__main__":
    main(sys.argv[1])