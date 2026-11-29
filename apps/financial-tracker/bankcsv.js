// bankcsv.js - READ-ONLY reader for the CSV files downloaded from Chase, SoFi and Capital One.
// Turns each bank's own layout into one common row shape. It never writes anything.
//   Run:  node bankcsv.js <file.csv>     (prints counts, date range and checks - NO descriptions)
// Row: { line, date 'YYYY-MM-DD', postDate|null, amountCents (negative = money out),
//        description, category|null, type|null, balanceCents|null, status|null }
'use strict';
const fs = require('fs');

// Splits CSV text into rows of fields. Handles quotes, commas and line breaks inside quotes, a BOM, CRLF.
function parseCsv(text) {
  const rows = []; let row = [], field = '', q = false, any = false;
  const s = String(text == null ? '' : text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
    } else if (c === '"') { q = true; any = true; }
    else if (c === ',') { row.push(field); field = ''; any = true; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      if (any || field !== '') { row.push(field); rows.push(row); }
      row = []; field = ''; any = false;
    } else { field += c; any = true; }
  }
  if (any || field !== '') { row.push(field); rows.push(row); }
  return rows;
}

// "1,234.56" / "-1.7" / "$20" -> whole cents. Anything else (3 decimals, text, empty) -> null.
function toCents(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/^\$/, '').replace(/^-\$/, '-').replace(/,/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null;
  const neg = t[0] === '-'; const [w, f = ''] = t.replace('-', '').split('.');
  const c = parseInt(w, 10) * 100 + parseInt((f + '00').slice(0, 2), 10);
  if (!Number.isSafeInteger(c) || c > 99999999999) return null;
  return neg ? (c === 0 ? 0 : -c) : c;
}

// 'MM/DD/YYYY' or 'YYYY-MM-DD' -> 'YYYY-MM-DD' (real calendar dates only), else null.
function toDate(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim(); let y, m, d, x;
  if ((x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) { y = +x[1]; m = +x[2]; d = +x[3]; }
  else if ((x = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) { m = +x[1]; d = +x[2]; y = +x[3]; }
  else return null;
  if (y < 1990 || y > 2199 || m < 1 || m > 12 || d < 1) return null;
  const dim = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  if (d > dim) return null;
  return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

const tidy = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const FORMATS = [
  { id: 'chase_checking', need: ['details', 'posting date', 'description', 'amount', 'type', 'balance'] },
  { id: 'chase_card', need: ['transaction date', 'post date', 'description', 'category', 'type', 'amount'] },
  { id: 'sofi', need: ['date', 'description', 'type', 'amount', 'current balance', 'status'] },
  { id: 'capital_one', need: ['transaction date', 'posted date', 'description', 'category', 'debit', 'credit'] },
];

function detectFormat(header) {
  const h = header.map((x) => tidy(x).toLowerCase());
  for (const f of FORMATS) if (f.need.every((n) => h.includes(n))) return f.id;
  return null;
}

function parseBankCsv(text) {
  const out = { format: null, rows: [], skipped: [], problems: [] };
  const all = parseCsv(text);
  if (all.length === 0) { out.problems.push({ line: 0, reason: 'the file is empty' }); return out; }
  const header = all[0].map((x) => tidy(x).toLowerCase());
  out.format = detectFormat(all[0]);
  if (!out.format) { out.problems.push({ line: 1, reason: 'unknown column layout: ' + header.join(' | ') }); return out; }
  const ix = (n) => header.indexOf(n);
  for (let i = 1; i < all.length; i++) {
    const r = all[i], line = i + 1, g = (n) => (ix(n) >= 0 ? (r[ix(n)] == null ? '' : r[ix(n)]) : '');
    if (r.every((x) => tidy(x) === '')) continue;
    const bad = (reason) => out.problems.push({ line, reason });
    let date, post = null, cents, cat = null, type = null, bal = null, status = null;
    if (out.format === 'chase_checking') {
      date = toDate(g('posting date')); cents = toCents(g('amount')); type = tidy(g('type')) || null;
      if (tidy(g('balance')) !== '') { bal = toCents(g('balance')); if (bal === null) { bad('bad balance'); continue; } }
    } else if (out.format === 'chase_card') {
      date = toDate(g('transaction date')); post = toDate(g('post date')); cents = toCents(g('amount'));
      cat = tidy(g('category')) || null; type = tidy(g('type')) || null;
    } else if (out.format === 'sofi') {
      date = toDate(g('date')); cents = toCents(g('amount')); type = tidy(g('type')) || null; status = tidy(g('status'));
      if (tidy(g('current balance')) !== '') { bal = toCents(g('current balance')); if (bal === null) { bad('bad balance'); continue; } }
    } else {
      date = toDate(g('transaction date')); post = toDate(g('posted date')); cat = tidy(g('category')) || null;
      const d = tidy(g('debit')), c = tidy(g('credit'));
      if ((d === '') === (c === '')) { bad('needs exactly one of Debit and Credit'); continue; }
      const v = toCents(d !== '' ? d : c);
      if (v === null || v < 0) { bad('bad Debit/Credit amount'); continue; }
      cents = d !== '' ? (v === 0 ? 0 : -v) : v;
    }
    if (date === null) { bad('bad date'); continue; }
    if (cents === null) { bad('bad amount'); continue; }
    if (tidy(g('posted date') + g('post date')) !== '' && post === null) { bad('bad posted date'); continue; }
    const row = { line, date, postDate: post, amountCents: cents, description: tidy(g('description')), category: cat, type, balanceCents: bal, status };
    if (out.format === 'sofi' && status.toLowerCase() !== 'posted') { out.skipped.push(Object.assign(row, { why: 'not posted: ' + (status || 'blank') })); continue; }
    out.rows.push(row);
  }
  return out;
}

// For files with a running balance: counts rows where the balance does not follow from the neighbouring row.
// Chase and SoFi list newest first. A break usually means rows are missing (or a pending row was skipped).
function balanceChainBreaks(rows) {
  const w = rows.filter((r) => r.balanceCents !== null);
  if (w.length < 2) return { checked: 0, breaks: 0 };
  const list = w[0].date < w[w.length - 1].date ? w.slice().reverse() : w;
  let breaks = 0;
  for (let i = 0; i + 1 < list.length; i++) if (list[i].balanceCents - list[i].amountCents !== list[i + 1].balanceCents) breaks++;
  return { checked: list.length - 1, breaks };
}

const money = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toFixed(2);
function summary(p) {
  const L = [];
  L.push('Layout: ' + (p.format || 'NOT RECOGNISED'));
  L.push('Rows read: ' + p.rows.length + '   skipped (not posted): ' + p.skipped.length + '   problems: ' + p.problems.length);
  if (p.rows.length) {
    const ds = p.rows.map((r) => r.date).sort();
    const sum = p.rows.reduce((a, r) => a + r.amountCents, 0);
    L.push('Dates: ' + ds[0] + ' to ' + ds[ds.length - 1] + '   net of all rows: ' + money(sum));
    const ch = balanceChainBreaks(p.rows);
    if (ch.checked) L.push('Running balance check: ' + ch.breaks + ' break(s) in ' + ch.checked + ' links');
  }
  p.problems.slice(0, 10).forEach((x) => L.push('  problem line ' + x.line + ': ' + x.reason));
  return L.join('\n');
}

module.exports = { parseCsv, toCents, toDate, detectFormat, parseBankCsv, balanceChainBreaks, summary };

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.log('Usage: node bankcsv.js <file.csv>'); process.exit(2); }
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { console.log('Could not read ' + file + ': ' + e.message); process.exit(1); }
  console.log(summary(parseBankCsv(text)));
}