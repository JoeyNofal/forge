// importrunner.js - the incremental bank import, part 7: read the five bank files of a folder and run the import on them.
// The only thing it touches on disk is READING vault.csv, flex.csv, funds.csv, freedom.csv and savor.csv in the folder you give it.
// It never writes anything: the answer is handed back and the app decides (after you confirm) what to save.
//   run({ folder, data, decisions, today, cardOwed, includeData }) -> the bankapply.apply() answer plus { files, summary }
// The new data is left out of the answer unless includeData is true (a preview does not need it).
'use strict';
const fs = require('fs'), path = require('path');
const B = require('./bankcsv.js'), I = require('./bankimport.js'), P = require('./bankapply.js');

const MAX_FILE_BYTES = 20 * 1024 * 1024;

// Reads and parses the five files. A missing file is simply not provided; anything unreadable is reported by name.
function readFolder(folder, maxBytes) {
  const out = { parsed: {}, files: [], errors: [] };
  const limit = Number.isSafeInteger(maxBytes) && maxBytes > 0 ? maxBytes : MAX_FILE_BYTES;
  if (typeof folder !== 'string' || folder === '') { out.errors.push('no folder was chosen'); return out; }
  let st;
  try { st = fs.statSync(folder); } catch (e) { out.errors.push('that folder cannot be read'); return out; }
  if (!st.isDirectory()) { out.errors.push('that is not a folder'); return out; }
  for (const [file] of I.FILES) {
    const fp = path.join(folder, file + '.csv');
    let s;
    try { s = fs.statSync(fp); } catch (e) { out.files.push({ file, status: 'missing' }); continue; }
    if (!s.isFile()) { out.files.push({ file, status: 'missing' }); continue; }
    if (s.size > limit) { out.files.push({ file, status: 'too big' }); out.errors.push(file + '.csv is too big to be a bank file'); continue; }
    let text;
    try { text = fs.readFileSync(fp, 'utf8'); } catch (e) { out.files.push({ file, status: 'unreadable' }); out.errors.push(file + '.csv could not be read'); continue; }
    const p = B.parseBankCsv(text);
    out.parsed[file] = p;
    out.files.push({ file, status: 'found', rows: p.rows.length, problems: Array.isArray(p.problems) ? p.problems.length : 0, layout: p.format || null });
  }
  return out;
}

// The entries an import would ADD, for the preview list: grouped in the accounts' order, newest first.
function newRows(before, after) {
  const had = new Set(before.transactions.filter(Boolean).map((t) => t.id));
  const order = new Map(after.accounts.map((a, i) => [a.id, { i, name: String(a.name || a.id) }]));
  return after.transactions.filter((t) => t && !had.has(t.id))
    .sort((a, b) => order.get(a.accountId).i - order.get(b.accountId).i || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .map((t) => ({ account: order.get(t.accountId).name, date: t.date, description: String(t.description || ''), amountCents: t.amountCents, transfer: !!t.transferId }));
}

// The unclear items in plain form: your entries, the bank rows, and which row numbers fit each entry.
function reviews(res) {
  const name = new Map(res.data.accounts.map((a) => [a.id, String(a.name || a.id)]));
  const plain = (e, id) => ({ account: name.get(id) || String(id), date: e.date, description: String(e.description || ''), amountCents: e.amountCents });
  const open = new Set(res.open.map((o) => o.key));
  return res.items.filter((it) => open.has(it.key)).map((it) => ({
    type: it.type,
    key: it.key,
    entries: it.typed.map((t) => Object.assign(plain(t, t.accountId), { id: t.id, fits: ((it.candidates.find((c) => c.typedId === t.id) || {}).rows || []).map((i) => i + 1) })),
    rows: it.rows.map((r) => plain(r, r.accountId || it.accountIds[0])),
  }));
}

function run(o) {
  const opts = o && typeof o === 'object' ? o : {};
  const rf = readFolder(opts.folder, opts.maxBytes);
  const fail = (errors) => ({ ok: false, errors, warnings: [], files: rf.files, changed: false, accounts: [], open: [], log: null, balance: null, balanceLines: [], summary: errors.map((e) => 'ERROR ' + e).join('\n') });
  if (rf.errors.length) return fail(rf.errors);
  if (!rf.files.some((f) => f.status === 'found')) return fail(['none of the five bank files (vault.csv, flex.csv, funds.csv, freedom.csv, savor.csv) was found in that folder']);
  const res = P.apply(opts.data, rf.parsed, opts.decisions, { today: opts.today, cardOwed: opts.cardOwed });
  const out = Object.assign({}, res, { files: rf.files, summary: P.summarize(res) });
  out.newRows = res.ok ? newRows(opts.data, res.data) : [];
  out.reviews = res.ok ? reviews(res) : [];
  delete out.items;
  if (!opts.includeData) delete out.data;
  return out;
}

module.exports = { readFolder, run, MAX_FILE_BYTES };