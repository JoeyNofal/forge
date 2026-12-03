// bankloan.js - links bank rows to accounts that have no bank file of their own (a loan, money lent to a friend).
// Pure: it works on a copy of the data and never touches a file.
//  - applyLoanPayments: a payment you name (loan, date, amount) is linked to the matching row in the paying
//    account. An entry already on the loan for that payment is converted (balance unchanged); otherwise one is added.
//  - linkExternal: entries of one account (for example money lent) are linked to bank rows with the exact opposite
//    amount within 3 days. Entries with no such row stay as they are.
'use strict';
const B = require('./bankcsv.js');

const WINDOW = 3;
const dayNum = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : ''); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) : null; };
const money = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toFixed(2);

function join(a, b) {
  const first = a.id < b.id ? a : b;
  a.type = b.type = 'transfer';
  a.transferId = b.transferId = first.id;
  a.linkedId = b.id; b.linkedId = a.id;
}

// the nearest free entry that satisfies `ok`, or null (ties: smaller id)
function nearest(list, d, ok) {
  let best = null, bg = Infinity;
  for (const t of list) {
    if (!t || t.linkedId || !ok(t)) continue;
    const dt = dayNum(t.date);
    if (dt === null) continue;
    const g = Math.abs(dt - d);
    if (g <= WINDOW && (g < bg || (g === bg && t.id < best.id))) { best = t; bg = g; }
  }
  return best;
}

function applyLoanPayments(data, payments) {
  const nd = JSON.parse(JSON.stringify(data));
  const out = { data: nd, applied: [], errors: [] };
  const txns = Array.isArray(nd.transactions) ? nd.transactions : (nd.transactions = []);
  for (const p of Array.isArray(payments) ? payments : []) {
    const d = p && B.toDate(p.date) === p.date ? dayNum(p.date) : null;
    const acct = (nd.accounts || []).find((a) => a && a.id === (p && p.loanId));
    const fromId = (p && p.fromId) || 'vault';
    if (!acct || acct.kind !== 'loan') { out.errors.push('no loan account "' + (p && p.loanId) + '"'); continue; }
    if (d === null || !Number.isSafeInteger(p.cents) || p.cents <= 0) { out.errors.push('bad loan payment ' + JSON.stringify(p)); continue; }
    const src = nearest(txns, d, (t) => t.accountId === fromId && t.source === 'bank' && t.amountCents === -p.cents);
    if (!src) { out.errors.push('no ' + fromId + ' bank row of ' + money(-p.cents) + ' within ' + WINDOW + ' days of ' + p.date); continue; }
    let entry = nearest(txns, d, (t) => t.accountId === p.loanId && t.amountCents === p.cents);
    let created = false;
    if (entry) {
      if (/correction/i.test(String(entry.description || '')) || entry.type === 'correction') { entry.note = (entry.note ? entry.note + ' | ' : '') + 'was a ' + String(entry.description || 'correction'); entry.description = 'Loan payment'; }
    } else {
      entry = { id: 'lp-' + p.loanId + '-' + src.date, accountId: p.loanId, date: src.date, amountCents: p.cents, description: 'Loan payment', type: 'transfer', source: 'loan-payment' };
      while (txns.some((t) => t && t.id === entry.id)) entry.id += 'x';
      txns.push(entry); created = true;
    }
    join(src, entry);
    out.applied.push({ loanId: p.loanId, date: src.date, cents: p.cents, created });
  }
  return out;
}

function linkExternal(data, accountId, fromIds) {
  const nd = JSON.parse(JSON.stringify(data));
  const txns = Array.isArray(nd.transactions) ? nd.transactions : [];
  const from = Array.isArray(fromIds) ? fromIds : ['vault', 'flex', 'funds'];
  const res = { data: nd, pairs: 0, left: [] };
  const mine = txns.filter((t) => t && t.accountId === accountId && !t.linkedId && Number.isSafeInteger(t.amountCents) && t.type !== 'correction' && dayNum(t.date) !== null && t.amountCents !== 0);
  const cands = [];
  for (const e of mine) {
    const de = dayNum(e.date);
    for (const r of txns) {
      if (!r || r.source !== 'bank' || r.linkedId || !from.includes(r.accountId) || r.amountCents !== -e.amountCents) continue;
      const dr = dayNum(r.date);
      if (dr !== null && Math.abs(de - dr) <= WINDOW) cands.push({ e, r, g: Math.abs(de - dr) });
    }
  }
  cands.sort((a, b) => a.g - b.g || (a.e.id < b.e.id ? -1 : a.e.id > b.e.id ? 1 : 0) || (a.r.id < b.r.id ? -1 : a.r.id > b.r.id ? 1 : 0));
  const usedE = new Set(), usedR = new Set();
  for (const c of cands) {
    if (usedE.has(c.e) || usedR.has(c.r)) continue;
    usedE.add(c.e); usedR.add(c.r); join(c.e, c.r); res.pairs++;
  }
  res.left = mine.filter((e) => !usedE.has(e));
  return res;
}

module.exports = { applyLoanPayments, linkExternal, WINDOW };