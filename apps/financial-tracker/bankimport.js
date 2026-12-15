// bankimport.js - the incremental bank import, part 1: which bank rows are already in the tracker and which are new.
// Pure: it reads a copy of the data and the parsed CSV files and never writes anything.
//   Run:  node bankimport.js <v2-file.json> <csv-folder>      (prints COUNTS only, never descriptions)
// A bank row is "known" when the tracker already has a bank entry with the same account, date, amount and bank
// text. Identical rows (same day, same amount, same text) are counted one by one, so two coffees on one day
// are two rows, not one. Rows with no account entry are "fresh" (new). Rows dated before the account's start
// cannot count in its balance, so they are set aside. Entries the file no longer lists are reported, never deleted.
'use strict';
const fs = require('fs'), path = require('path');
const B = require('./bankcsv.js');

// file name -> [tracker account id, the layout that file must have]
const FILES = [['vault', 'vault', 'chase_checking'], ['flex', 'flex', 'sofi'], ['funds', 'funds', 'sofi'], ['freedom', 'cc', 'chase_card'], ['savor', 'cc2', 'capital_one']];

const tidy = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 300);
const fingerprint = (accountId, date, amountCents, text) => JSON.stringify([accountId, date, amountCents, tidy(text)]);

// oldest first, same-day rows keep their order (the files list newest first)
function chrono(rows) {
  const newestFirst = rows.length < 2 || rows[0].date >= rows[rows.length - 1].date;
  return newestFirst ? rows.slice().reverse() : rows.slice();
}

// data: the tracker file. parsed: { vault, flex, funds, freedom, savor } (any subset) = results of parseBankCsv.
function classify(data, parsed) {
  const out = { accounts: [], errors: [] };
  const txns = data && Array.isArray(data.transactions) ? data.transactions : [];
  const accts = data && Array.isArray(data.accounts) ? data.accounts : [];
  for (const [file, id, layout] of FILES) {
    const p = parsed ? parsed[file] : null;
    if (p === null || p === undefined) continue;
    const err = (m) => out.errors.push(file + '.csv: ' + m);
    if (typeof p !== 'object' || !Array.isArray(p.rows)) { err('this is not a parsed bank file'); continue; }
    if (p.format && p.format !== layout) { err('this looks like the wrong file for this slot (its layout is ' + p.format + ', expected ' + layout + ')'); continue; }
    if (!p.format || (Array.isArray(p.problems) && p.problems.length)) { err('the file has ' + (Array.isArray(p.problems) ? p.problems.length : 1) + ' problem row(s) - fix these first'); continue; }
    const acct = accts.find((x) => x && x.id === id);
    if (!acct) { err('the tracker file has no account "' + id + '"'); continue; }
    if (acct.closed) { err('the account "' + id + '" is closed'); continue; }

    const have = new Map();
    for (const t of txns) {
      if (!t || t.accountId !== id || t.source !== 'bank' || !Number.isSafeInteger(t.amountCents) || typeof t.date !== 'string') continue;
      const k = fingerprint(id, t.date, t.amountCents, t.bankText != null ? t.bankText : t.description);
      if (!have.has(k)) have.set(k, []);
      have.get(k).push(t);
    }
    const rows = chrono(p.rows);
    const inFile = new Map(), used = new Map();
    for (const r of rows) { const k = fingerprint(id, r.date, r.amountCents, r.description); inFile.set(k, (inFile.get(k) || 0) + 1); }
    const fresh = [], beforeStart = [];
    let known = 0;
    for (const r of rows) {
      const k = fingerprint(id, r.date, r.amountCents, r.description);
      const u = used.get(k) || 0; used.set(k, u + 1);
      if (u < (have.has(k) ? have.get(k).length : 0)) { known++; continue; }
      if (typeof acct.openingDate === 'string' && r.date < acct.openingDate) beforeStart.push(r); else fresh.push(r);
    }
    const dates = rows.map((r) => r.date).sort();
    const from = dates.length ? dates[0] : null, to = dates.length ? dates[dates.length - 1] : null;
    const vanished = [];
    if (from !== null) for (const [k, list] of have) {
      const extra = list.length - (inFile.get(k) || 0);
      if (extra > 0) for (const t of list.slice(list.length - extra)) if (t.date >= from && t.date <= to) vanished.push(t);
    }
    out.accounts.push({ file, accountId: id, layout, total: rows.length, known, fresh, beforeStart, vanished, pending: Array.isArray(p.skipped) ? p.skipped.length : 0, from, to });
  }
  return out;
}

// Counts only - never a description.
function summarize(res) {
  const L = [];
  for (const e of res.errors) L.push('ERROR ' + e);
  for (const a of res.accounts) {
    L.push(a.file + ' (' + a.accountId + '): ' + a.total + ' rows in the file' + (a.from ? ' (' + a.from + ' to ' + a.to + ')' : '') + ' - ' + a.known + ' already known, ' + a.fresh.length + ' new'
      + (a.pending ? ', ' + a.pending + ' pending skipped' : '') + (a.beforeStart.length ? ', ' + a.beforeStart.length + ' dated before the account starts (set aside)' : '')
      + (a.vanished.length ? ', ' + a.vanished.length + ' tracker entr' + (a.vanished.length === 1 ? 'y' : 'ies') + ' the file no longer lists (kept)' : ''));
  }
  if (!res.accounts.length && !res.errors.length) L.push('No bank files were provided.');
  return L.join('\n');
}

module.exports = { classify, summarize, fingerprint, chrono, FILES };

if (require.main === module) {
  const [dataFile, folder] = process.argv.slice(2);
  if (!dataFile || !folder) { console.log('Usage: node bankimport.js <v2-file.json> <csv-folder>'); process.exit(2); }
  let data;
  try { data = JSON.parse(fs.readFileSync(dataFile, 'utf8')); } catch (e) { console.log('Could not read the tracker file: ' + e.message); process.exit(1); }
  const parsed = {};
  for (const [file] of FILES) { try { parsed[file] = B.parseBankCsv(fs.readFileSync(path.join(folder, file + '.csv'), 'utf8')); } catch (e) { /* a missing file is simply not provided */ } }
  console.log(summarize(classify(data, parsed)));
}