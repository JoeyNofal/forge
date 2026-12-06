// ledger.js - money math for the Financial Tracker (data format v2).
// Pure functions: no clock, no files, no page. Money is whole CENTS (integers).
//
// SIGN RULE (one rule for every account): a transaction's amountCents is
// CASH FLOW. Negative = money going out, positive = money coming in.
//   bank / savings : balance = opening + sum(amounts)
//   credit_card / loan (AMOUNT OWED, positive = owed):
//                    balance = opening - sum(amounts)
//   (spending on a card is negative, so the debt grows; a payment is positive,
//    so the debt shrinks.)
//   receivable (money someone owes YOU, e.g. a friend you lent to) behaves like
//    a bank account and counts as an asset: lending more is positive, a
//    repayment is negative.
// A transaction counts from its own date onward (date <= asOf), and only if its
// date is on or after the account's openingDate (the opening balance already
// includes anything older).
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./dates.js'));
  else root.FTLedger = factory(root.FTDates);
})(typeof self !== 'undefined' ? self : this, function (D) {

const KINDS = ['bank', 'savings', 'credit_card', 'loan', 'receivable'];
const ROLES = ['vault', 'flex', 'funds', 'none'];
const MAX_CENTS = 9e13; // $900 billion: anything larger is a typo, not money
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDebt(kind) { return kind === 'credit_card' || kind === 'loan'; }
function validDate(s) { return typeof s === 'string' && DATE_RE.test(s) && D.parseDate(s) !== null && D.fmtDateInput(D.parseDate(s)) === s; }

// "12.34", "$1,234.5", 12.345 -> cents (rounded to the nearest cent). Bad input -> null.
function toCents(x) {
  let n;
  if (typeof x === 'number') n = x;
  else if (typeof x === 'string') {
    const t = x.trim().replace(/[$,\s]/g, '');
    if (!/^-?\d+(\.\d+)?$|^-?\.\d+$/.test(t)) return null;
    n = Number(t);
  } else return null;
  if (!Number.isFinite(n)) return null;
  const c = Math.round(Math.abs(n) * 100 + 1e-9) * (n < 0 ? -1 : 1);
  if (Math.abs(c) > MAX_CENTS) return null;
  return c === 0 ? 0 : c;
}
function fromCents(c) { return Number.isSafeInteger(c) ? c / 100 : NaN; }

// What one transaction does to its account's balance.
function effectCents(kind, amountCents) { return isDebt(kind) ? -amountCents : amountCents; }

function findAccount(data, id) {
  const list = data && Array.isArray(data.accounts) ? data.accounts : [];
  for (const a of list) if (a && typeof a === 'object' && a.id === id) return a;
  return null;
}

// Balance of one account on a day (asOf 'YYYY-MM-DD'). Malformed rows are ignored.
function balanceCents(data, accountId, asOf) {
  const acct = findAccount(data, accountId);
  if (!acct || !validDate(asOf)) return null;
  let sum = Number.isSafeInteger(acct.openingCents) ? acct.openingCents : 0;
  const open = validDate(acct.openingDate) ? acct.openingDate : '0000-00-00';
  const txns = Array.isArray(data.transactions) ? data.transactions : [];
  for (const t of txns) {
    if (!t || typeof t !== 'object' || t.accountId !== accountId) continue;
    if (!Number.isSafeInteger(t.amountCents) || !validDate(t.date)) continue;
    if (t.date > asOf || t.date < open) continue;
    sum += effectCents(acct.kind, t.amountCents);
  }
  return sum;
}

function allBalances(data, asOf) {
  const out = {};
  const list = data && Array.isArray(data.accounts) ? data.accounts : [];
  for (const a of list) if (a && typeof a.id === 'string') out[a.id] = balanceCents(data, a.id, asOf);
  return out;
}

// Net worth = what you hold minus what you owe (closed accounts count too: they should be 0).
function netWorthCents(data, asOf) {
  let total = 0;
  const list = data && Array.isArray(data.accounts) ? data.accounts : [];
  for (const a of list) {
    if (!a || typeof a.id !== 'string') continue;
    const b = balanceCents(data, a.id, asOf);
    if (b === null) return null;
    total += isDebt(a.kind) ? -b : b;
  }
  return total;
}

// The same total as netWorthCents, split in two for display: assets (banks, savings, money owed to you)
// and owed (credit cards and loans, as the amount owed). net = assets - owed. Bad date -> null.
function netWorthParts(data, asOf) {
  let assets = 0, owed = 0;
  const list = data && Array.isArray(data.accounts) ? data.accounts : [];
  for (const a of list) {
    if (!a || typeof a.id !== 'string') continue;
    const b = balanceCents(data, a.id, asOf);
    if (b === null) return null;
    if (isDebt(a.kind)) owed += b; else assets += b;
  }
  return { assetsCents: assets, owedCents: owed, netCents: assets - owed };
}

let counter = 0;
function defaultId() { counter++; return 't' + Date.now().toString(36) + counter.toString(36) + Math.random().toString(36).slice(2, 8); }

// Two linked entries sharing a transfer id. Returns { ok:true, data } (a NEW data
// object; the input is untouched) or { ok:false, error }.
function addTransfer(data, opts) {
  const o = opts || {};
  const from = findAccount(data, o.fromId), to = findAccount(data, o.toId);
  if (!from || !to) return { ok: false, error: 'unknown account' };
  if (from.id === to.id) return { ok: false, error: 'cannot transfer to the same account' };
  if (from.closed || to.closed) return { ok: false, error: 'account is closed' };
  if (!Number.isSafeInteger(o.amountCents) || o.amountCents <= 0 || o.amountCents > MAX_CENTS) return { ok: false, error: 'amount must be a positive number of cents' };
  if (!validDate(o.date)) return { ok: false, error: 'bad date' };
  const mk = typeof o.makeId === 'function' ? o.makeId : defaultId;
  const early = [from, to].find(x => validDate(x.openingDate) && o.date < x.openingDate);
  if (early) return { ok: false, error: early.name + ' started on ' + early.openingDate + ': that date is earlier, so the entry would not count' };
  const id1 = mk(), id2 = mk();
  if (!id1 || !id2 || id1 === id2) return { ok: false, error: 'could not make ids' };
  const desc = typeof o.description === 'string' ? o.description.slice(0, 200) : '';
  const base = { date: o.date, description: desc, type: 'transfer', transferId: id1 };
  const out = Object.assign({}, data, { transactions: (Array.isArray(data.transactions) ? data.transactions : []).concat([
    Object.assign({ id: id1, accountId: from.id, amountCents: -o.amountCents, linkedId: id2 }, base),
    Object.assign({ id: id2, accountId: to.id, amountCents: o.amountCents, linkedId: id1 }, base),
  ]) });
  return { ok: true, data: out };
}

// One ordinary entry typed by amount only (cash flow: + money in, - money out). Returns
// { ok:true, data, id } (a NEW data object; the input is untouched) or { ok:false, error }.
function addTransaction(data, opts) {
  const o = opts || {};
  const a = findAccount(data, o.accountId);
  if (!a) return { ok: false, error: 'unknown account' };
  if (a.closed) return { ok: false, error: 'account is closed' };
  if (!Number.isSafeInteger(o.amountCents) || o.amountCents === 0 || Math.abs(o.amountCents) > MAX_CENTS) return { ok: false, error: 'amount must be a non-zero number of cents' };
  if (!validDate(o.date)) return { ok: false, error: 'bad date' };
  if (validDate(a.openingDate) && o.date < a.openingDate) return { ok: false, error: a.name + ' started on ' + a.openingDate + ': that date is earlier, so the entry would not count' };
  const desc = typeof o.description === 'string' ? o.description.trim().slice(0, 200) : '';
  if (!desc) return { ok: false, error: 'description is empty' };
  const txns = Array.isArray(data.transactions) ? data.transactions : [];
  const mk = typeof o.makeId === 'function' ? o.makeId : defaultId;
  const id = mk();
  if (typeof id !== 'string' || !id || txns.some(x => x && x.id === id)) return { ok: false, error: 'could not make a unique id' };
  const t = { id, accountId: a.id, date: o.date, description: desc, amountCents: o.amountCents, type: 'transaction' };
  return { ok: true, id, data: Object.assign({}, data, { transactions: txns.concat([t]) }) };
}

// Manual balance correction: set one or several accounts to the balance the user typed (as of one day).
// targets = [{ accountId, balanceCents }] where balanceCents is the account's balance in the ledger's own
// meaning (AMOUNT OWED for a card or loan). An account already on its number gets no entry. All or nothing:
// one bad target means nothing is added. Each correction is an ordinary visible entry (type "correction").
function correctBalances(data, targets, date, opts) {
  const o = opts || {};
  if (!validDate(date)) return { ok: false, error: 'bad date' };
  if (!Array.isArray(targets) || !targets.length) return { ok: false, error: 'nothing to correct' };
  const txns = Array.isArray(data && data.transactions) ? data.transactions : [];
  const mk = typeof o.makeId === 'function' ? o.makeId : defaultId;
  const seen = new Set(), used = new Set(txns.map(x => x && x.id)), added = [];
  for (const tg of targets) {
    if (!tg || typeof tg !== 'object') return { ok: false, error: 'bad target' };
    const a = findAccount(data, tg.accountId);
    if (!a) return { ok: false, error: 'unknown account' };
    if (seen.has(a.id)) return { ok: false, error: 'account listed twice: ' + a.id };
    seen.add(a.id);
    if (!Number.isSafeInteger(tg.balanceCents) || Math.abs(tg.balanceCents) > MAX_CENTS) return { ok: false, error: a.id + ': balance must be a number of cents' };
    const now = balanceCents(data, a.id, date);
    if (now === null) return { ok: false, error: 'bad date' };
    const diff = tg.balanceCents - now;
    if (diff === 0) continue;
    if (a.closed) return { ok: false, error: a.id + ': account is closed' };
    const amountCents = isDebt(a.kind) ? -diff : diff;
    if (Math.abs(amountCents) > MAX_CENTS) return { ok: false, error: a.id + ': change is too large' };
    const id = mk();
    if (typeof id !== 'string' || !id || used.has(id)) return { ok: false, error: 'could not make a unique id' };
    used.add(id);
    added.push({ id, accountId: a.id, date, description: 'Manual Balance Correction', amountCents, type: 'correction' });
  }
  if (!added.length) return { ok: true, data, changed: 0 };
  const out = Object.assign({}, data, { transactions: txns.concat(added) });
  for (const tg of targets) {
    if (balanceCents(out, tg.accountId, date) !== tg.balanceCents) return { ok: false, error: tg.accountId + ': the entry would not reach that balance (is the date before the account opened?)' };
  }
  if (validate(out).length) return { ok: false, error: 'the result would not be a valid file' };
  return { ok: true, data: out, changed: added.length };
}

// Delete one entry. If it is half of a transfer, bothHalves:true removes the partner too.
function deleteTransaction(data, id, bothHalves) {
  const txns = Array.isArray(data.transactions) ? data.transactions : [];
  const t = txns.find(x => x && x.id === id);
  if (!t) return { ok: false, error: 'not found' };
  const gone = new Set([id]);
  if (bothHalves && t.linkedId) gone.add(t.linkedId);
  return { ok: true, data: Object.assign({}, data, { transactions: txns.filter(x => !(x && gone.has(x.id))) }), removed: gone.size, partner: t.linkedId || null };
}

// Delete several entries in one go (all or nothing). If one is half of a transfer: bothHalves:true
// removes its partner too; otherwise the partner stays and becomes an ordinary entry (its link is
// cleared, so the file stays valid). Returns { ok:true, data, removed } or { ok:false, error }.
function deleteTransactions(data, ids, bothHalves) {
  const txns = data && Array.isArray(data.transactions) ? data.transactions : [];
  if (!Array.isArray(ids) || !ids.length) return { ok: false, error: 'nothing selected' };
  const gone = new Set();
  for (const id of ids) {
    const t = txns.find(x => x && x.id === id);
    if (!t) return { ok: false, error: 'not found: ' + String(id).slice(0, 40) };
    if (t.type === 'migration_adjustment') return { ok: false, error: 'a migration adjustment cannot be deleted here' };
    gone.add(id);
    if (bothHalves && t.linkedId && txns.some(x => x && x.id === t.linkedId)) gone.add(t.linkedId);
  }
  const kept = txns.filter(x => !(x && gone.has(x.id))).map(x => {
    if (!x || !x.linkedId || !gone.has(x.linkedId)) return x;
    const y = Object.assign({}, x); delete y.linkedId; delete y.transferId; return y;
  });
  return { ok: true, data: Object.assign({}, data, { transactions: kept }), removed: gone.size };
}

// Rename an entry: its description only. Both halves of a linked transfer are renamed together.
// The first time an entry is renamed by hand its old text is kept (bankText if it has one, otherwise
// originalDescription) and renamedByHand is set, so a later nickname pass or rebuild never overwrites a
// name typed by hand. Amounts, dates, accounts and links are never touched.
function tidyDescription(s) {
  if (typeof s !== 'string') return null;
  const t = s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return t && t.length <= 200 ? t : null;
}
function renameTransaction(data, id, newText) {
  const txns = data && Array.isArray(data.transactions) ? data.transactions : [];
  const t = txns.find(x => x && x.id === id);
  if (!t) return { ok: false, error: 'entry not found' };
  if (t.type === 'migration_adjustment') return { ok: false, error: 'a migration adjustment cannot be renamed' };
  const text = tidyDescription(newText);
  if (!text) return { ok: false, error: 'the name must be 1 to 200 characters' };
  const targets = new Set([t.id]);
  const p = t.linkedId ? txns.find(x => x && x.id === t.linkedId && x.linkedId === t.id) : null;
  if (p && p.type !== 'migration_adjustment') targets.add(p.id);
  let changed = 0;
  const out = txns.map(x => {
    if (!x || !targets.has(x.id) || x.description === text) return x;
    changed++;
    const y = Object.assign({}, x, { description: text, renamedByHand: true });
    if (!y.bankText && !y.originalDescription && typeof x.description === 'string' && x.description) y.originalDescription = x.description;
    return y;
  });
  if (!changed) return { ok: true, data, changed: 0 };
  return { ok: true, data: Object.assign({}, data, { transactions: out }), changed };
}

// Close an account: only if it is not VAULT/FLEX/FUNDS and its balance is exactly 0.
function closeAccount(data, id, asOf) {
  const a = findAccount(data, id);
  if (!a) return { ok: false, error: 'unknown account' };
  if (a.role && a.role !== 'none') return { ok: false, error: 'this account has a special role and cannot be closed' };
  const b = balanceCents(data, id, asOf);
  if (b === null) return { ok: false, error: 'bad date' };
  if (b !== 0) return { ok: false, error: 'balance is not zero' };
  const txns0 = Array.isArray(data.transactions) ? data.transactions : [];
  if (txns0.some(t => t && t.accountId === id && typeof t.date === 'string' && t.date > asOf)) return { ok: false, error: 'it has entries dated after that day' };
  return { ok: true, data: Object.assign({}, data, { accounts: data.accounts.map(x => x === a ? Object.assign({}, x, { closed: true }) : x) }) };
}

// Account names: one tidy line of 1 to 40 characters; no two accounts share a name (ignoring case).
function tidyName(s) {
  if (typeof s !== 'string') return null;
  const t = s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return t && t.length <= 40 ? t : null;
}
function nameTaken(data, name, exceptId) {
  const list = data && Array.isArray(data.accounts) ? data.accounts : [];
  return list.some(a => a && a.id !== exceptId && typeof a.name === 'string' && a.name.toLowerCase() === name.toLowerCase());
}

// Rename any account (VAULT, FLEX and FUNDS too: their roles and ids stay).
function renameAccount(data, id, newName) {
  const a = findAccount(data, id);
  if (!a) return { ok: false, error: 'unknown account' };
  const name = tidyName(newName);
  if (!name) return { ok: false, error: 'the name must be 1 to 40 characters' };
  if (nameTaken(data, name, id)) return { ok: false, error: 'another account already has that name' };
  if (a.name === name) return { ok: true, data, changed: false };
  return { ok: true, changed: true, data: Object.assign({}, data, { accounts: data.accounts.map(x => x === a ? Object.assign({}, x, { name }) : x) }) };
}

// Add a credit card or a loan. owedCents = what is owed on `date` (that day is the start of its history:
// entries dated before it do not count). Returns { ok:true, id, data } or { ok:false, error }.
function addAccount(data, opts) {
  const o = opts || {};
  if (!data || !Array.isArray(data.accounts)) return { ok: false, error: 'no accounts list' };
  if (o.kind !== 'credit_card' && o.kind !== 'loan') return { ok: false, error: 'only a credit card or a loan can be added' };
  const name = tidyName(o.name);
  if (!name) return { ok: false, error: 'the name must be 1 to 40 characters' };
  if (nameTaken(data, name, null)) return { ok: false, error: 'another account already has that name' };
  if (!Number.isSafeInteger(o.owedCents) || o.owedCents < 0 || o.owedCents > MAX_CENTS) return { ok: false, error: 'what is owed must be 0 or more' };
  if (!validDate(o.date)) return { ok: false, error: 'bad date' };
  const mk = typeof o.makeId === 'function' ? o.makeId : () => 'acct' + defaultId();
  const id = mk();
  if (typeof id !== 'string' || !id || data.accounts.some(x => x && x.id === id)) return { ok: false, error: 'could not make a unique id' };
  const acct = { id, name, kind: o.kind, role: 'none', openingCents: o.owedCents, openingDate: o.date, closed: false };
  const out = Object.assign({}, data, { accounts: data.accounts.concat([acct]) });
  if (validate(out).length) return { ok: false, error: 'the result would not be a valid file' };
  return { ok: true, id, data: out };
}

// Open a closed account again (its history was never touched).
function reopenAccount(data, id) {
  const a = findAccount(data, id);
  if (!a) return { ok: false, error: 'unknown account' };
  if (!a.closed) return { ok: false, error: 'the account is not closed' };
  return { ok: true, data: Object.assign({}, data, { accounts: data.accounts.map(x => x === a ? Object.assign({}, x, { closed: false }) : x) }) };
}

// Problems with the file's shape (empty list = fine).
function validate(data) {
  const p = [];
  if (!data || typeof data !== 'object') return ['data is not an object'];
  if (!Array.isArray(data.accounts)) return ['accounts is not a list'];
  const ids = new Set(), roles = {};
  for (const a of data.accounts) {
    if (!a || typeof a !== 'object' || typeof a.id !== 'string' || !a.id) { p.push('account without an id'); continue; }
    if (ids.has(a.id)) p.push('duplicate account id ' + a.id);
    ids.add(a.id);
    if (!KINDS.includes(a.kind)) p.push(a.id + ': bad kind');
    if (!ROLES.includes(a.role || 'none')) p.push(a.id + ': bad role');
    if (a.role && a.role !== 'none') { if (roles[a.role]) p.push('role used twice: ' + a.role); roles[a.role] = 1; }
    if (!Number.isSafeInteger(a.openingCents)) p.push(a.id + ': openingCents is not whole cents');
    if (!validDate(a.openingDate)) p.push(a.id + ': bad openingDate');
  }
  for (const r of ['vault', 'flex', 'funds']) if (!roles[r]) p.push('missing role ' + r);
  const txns = Array.isArray(data.transactions) ? data.transactions : [];
  const tids = new Set();
  for (const t of txns) {
    if (!t || typeof t !== 'object' || typeof t.id !== 'string') { p.push('transaction without an id'); continue; }
    if (tids.has(t.id)) p.push('duplicate transaction id ' + t.id);
    tids.add(t.id);
    if (!ids.has(t.accountId)) p.push(t.id + ': unknown account');
    if (!Number.isSafeInteger(t.amountCents)) p.push(t.id + ': amountCents is not whole cents');
    if (!validDate(t.date)) p.push(t.id + ': bad date');
  }
  for (const t of txns) if (t && t.linkedId) {
    const q = txns.find(x => x && x.id === t.linkedId);
    if (!q || q.linkedId !== t.id) p.push(t.id + ': transfer partner missing');
    else if (q.amountCents + t.amountCents !== 0) p.push(t.id + ': transfer halves do not cancel');
  }
  return p;
}

return { KINDS, ROLES, MAX_CENTS, isDebt, toCents, fromCents, effectCents, findAccount, balanceCents, allBalances, netWorthCents, netWorthParts, addTransfer, addTransaction, correctBalances, renameAccount, renameTransaction, tidyDescription, addAccount, reopenAccount, deleteTransaction, deleteTransactions, closeAccount, validate };
});