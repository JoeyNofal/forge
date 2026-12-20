// bankbalance.js - the incremental bank import, part 6: does the ledger still agree with the bank?
// Pure: reads copies, never writes. It compares the BANK-SOURCED entries of each account with what the bank itself says:
//   VAULT, FLEX, FUNDS  the bank's running balance after the last row of every day in the file
//   the cards           (optional) the amount you tell it you owe right now, e.g. from the card app
// Your own typed entries are left out of the comparison on purpose (they are not in the bank yet) and are reported
// separately, so they can never cause a false alarm. A difference is a WARNING for you to look at, never a refusal.
'use strict';
const L = require('./ledger.js'), I = require('./bankimport.js');

const BANKS = [['vault', 'vault'], ['flex', 'flex'], ['funds', 'funds']];   // [file, account id]
const CARDS = [['freedom', 'cc'], ['savor', 'cc2']];
const dateOk = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

// data: the tracker file AFTER the import. parsed: { vault, flex, funds, freedom, savor } (any subset).
// opts: { skip: Set of account ids to leave out (they still have undecided items), cardOwed: { cc: cents owed, cc2: cents owed } }
function check(data, parsed, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const skip = o.skip instanceof Set ? o.skip : new Set();
  const owed = o.cardOwed && typeof o.cardOwed === 'object' ? o.cardOwed : {};
  const out = { accounts: [] };
  const txns = data && Array.isArray(data.transactions) ? data.transactions.filter((t) => t && typeof t === 'object') : [];
  const accts = data && Array.isArray(data.accounts) ? data.accounts : [];
  const bankTxns = txns.filter((t) => t.source === 'bank');
  const bankOnlyOf = (id) => ({ accounts: accts, transactions: bankTxns.filter((t) => t.accountId === id) });
  const others = (id, upTo) => { let count = 0, net = 0; for (const t of txns) if (t.accountId === id && t.source !== 'bank' && Number.isSafeInteger(t.amountCents) && typeof t.date === 'string' && t.date <= upTo) { count++; net += t.amountCents; } return { count, netCents: net }; };
  const parsedOf = (file) => { const p = parsed && typeof parsed === 'object' ? parsed[file] : null; return p && typeof p === 'object' && Array.isArray(p.rows) ? p : null; };

  for (const [file, id] of BANKS) {
    const p = parsedOf(file);
    if (!p) continue;
    const r = { accountId: id, file, kind: 'bank', status: 'ok', days: 0, mismatchDays: 0, first: null, last: null, others: { count: 0, netCents: 0 }, reason: '' };
    out.accounts.push(r);
    const acct = accts.find((a) => a && a.id === id);
    if (!acct || acct.closed) { r.status = 'unavailable'; r.reason = acct ? 'the account is closed' : 'the account is not in the file'; continue; }
    if (skip.has(id)) { r.status = 'skipped'; r.reason = 'some of its rows are waiting for your decision'; continue; }
    const bankOnly = bankOnlyOf(id);
    const lastOfDay = new Map();
    for (const row of I.chrono(p.rows.filter((x) => x && typeof x === 'object'))) if (Number.isSafeInteger(row.balanceCents) && dateOk(row.date)) lastOfDay.set(row.date, row.balanceCents);
    const start = typeof acct.openingDate === 'string' ? acct.openingDate : '';
    let lastDate = '';
    for (const d of [...lastOfDay.keys()].sort()) {
      const bal = lastOfDay.get(d);
      if (d < start) continue;
      r.days++;
      lastDate = d;
      const mine = L.balanceCents(bankOnly, id, d);
      if (mine !== bal) { r.mismatchDays++; const m = { date: d, bankCents: bal, ledgerCents: mine, diffCents: mine - bal }; if (!r.first) r.first = m; r.last = m; }
    }
    if (r.days === 0) { r.status = 'unavailable'; r.reason = 'the file has no running balance to compare with'; continue; }
    if (r.mismatchDays) r.status = 'mismatch';
    r.others = others(id, lastDate);
  }
  for (const [file, id] of CARDS) {
    if (!Object.prototype.hasOwnProperty.call(owed, id)) continue;
    const p = parsedOf(file);
    if (!p) continue;
    const r = { accountId: id, file, kind: 'card', status: 'ok', days: 1, mismatchDays: 0, first: null, last: null, others: { count: 0, netCents: 0 }, reason: '' };
    out.accounts.push(r);
    const acct = accts.find((a) => a && a.id === id);
    if (!acct || acct.closed) { r.status = 'unavailable'; r.reason = acct ? 'the account is closed' : 'the account is not in the file'; continue; }
    if (!Number.isSafeInteger(owed[id])) { r.status = 'unavailable'; r.reason = 'the amount you owe must be a whole number of cents'; continue; }
    r.owedCents = owed[id];
    if (skip.has(id)) { r.status = 'skipped'; r.reason = 'some of its rows are waiting for your decision'; continue; }
    let lastDate = '';
    for (const row of p.rows) if (row && dateOk(row.date) && row.date > lastDate) lastDate = row.date;
    if (!lastDate) { r.status = 'unavailable'; r.reason = 'the file has no rows'; continue; }
    const mine = L.balanceCents(bankOnlyOf(id), id, lastDate);
    r.others = others(id, lastDate);
    if (mine !== owed[id]) { r.status = 'mismatch'; r.mismatchDays = 1; r.first = r.last = { date: lastDate, bankCents: owed[id], ledgerCents: mine, diffCents: mine - owed[id] }; }
  }
  return out;
}

const money = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toFixed(2);

// readable lines, numbers only - never a description
function lines(res) {
  const out = [];
  for (const a of res && Array.isArray(res.accounts) ? res.accounts : []) {
    const name = a.file + ' (' + a.accountId + ')';
    let s;
    if (a.status === 'skipped' || a.status === 'unavailable') s = name + ': balance not checked - ' + a.reason;
    else if (a.kind === 'card') s = a.status === 'ok' ? name + ': you owe ' + money(a.owedCents) + ' - matches' : name + ': the ledger says you owe ' + money(a.first.ledgerCents) + ' but you said ' + money(a.first.bankCents) + ' (off by ' + money(a.first.diffCents) + ')';
    else if (a.status === 'ok') s = name + ': matches the bank on all ' + a.days + ' days';
    else s = name + ': DIFFERS from the bank on ' + a.mismatchDays + ' of ' + a.days + ' days (first ' + a.first.date + ' by ' + money(a.first.diffCents) + ', latest ' + a.last.date + ' by ' + money(a.last.diffCents) + ')';
    if (a.others && a.others.count) s += '; ' + a.others.count + ' entr' + (a.others.count === 1 ? 'y' : 'ies') + ' of yours not in the bank yet (' + money(a.others.netCents) + ' in total) are not counted in this check';
    out.push(s);
  }
  return out;
}

module.exports = { check, lines, money };