// bankapply.js - the incremental bank import, part 4: build the new data.
// Pure: apply() NEVER changes what it is given and never writes a file; it returns a NEW copy of the data (the page
// or the app saves it, after you confirm). The date is passed in (no clock in here).
//   apply(data, parsed, decisions, { today })
//     data       the tracker file (v2)            parsed    { vault, flex, funds, freedom, savor } = bankcsv.parseBankCsv() results
//     decisions  { <review item key>: [ { typedId, action: 'merge'|'different'|'keep'|'remove', rowIndex? } ] }  (see bankchoices.resolve)
// What it does, in this order:
//   1  work out which rows are known / new (bankimport), match hand-typed entries (bankadopt) and find bank entries the bank REWORDED
//      (bankchanged: one clear fit is updated, unclear ones become review items), using the choices you made before
//   2  apply your decisions on the review items (bankchoices.resolve); items you did not decide stay open and their rows are held back
//   3  remove the entries you chose to remove; merge matched typed entries with their bank row (the bank's date and amount win,
//      your typed name stays); add the plain new rows (new ids after the highest one of that account), with your nicknames
//   4  link new transfers between your own accounts (a new row may pair with an older unlinked one; old pairs are never touched)
//   5  remember the choices you made, record an undo log, and refuse the whole import if it would make the file invalid
//   6  compare the bank-sourced entries with the bank's own balances (bankbalance): a difference is a WARNING, never a refusal;
//      accounts that still have undecided items are skipped. opts.cardOwed = { cc: cents, cc2: cents } adds the optional card check
// Run:  node bankapply.js <v2-file.json> <csv-folder> <YYYY-MM-DD>     (a dry run: prints COUNTS only, writes nothing)
'use strict';
const fs = require('fs'), path = require('path');
const B = require('./bankcsv.js'), I = require('./bankimport.js'), A = require('./bankadopt.js'), C = require('./bankchoices.js'), CH = require('./bankchanged.js');
const L = require('./ledger.js'), NK = require('./nicknames.js'), LK = require('./banklink.js'), BAL = require('./bankbalance.js'), { cleanDescription } = require('./bankdesc.js'), G = require('./core/groceries.js');

const LOG_KEEP = 3;
const dateOk = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const clone = (x) => JSON.parse(JSON.stringify(x));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pad = (n) => String(n).padStart(5, '0');

function makeEntry(id, accountId, r, rules) {
  const bankText = String(r.description).slice(0, 300);
  const nick = rules ? NK.pick(rules, bankText, r.amountCents) : null;
  const e = { id, accountId, date: r.date, amountCents: r.amountCents, description: nick ? nick.show : cleanDescription(r.description), bankText, type: 'transaction', source: 'bank' };
  if (r.type) e.bankType = r.type;
  if (r.category) e.category = r.category;
  return e;
}

// link new transfers only: a new row may pair with an older unlinked entry, but two OLD entries are never paired with each other
function linkNew(nd, newIds) {
  const before = new Map(nd.transactions.filter((t) => t && typeof t === 'object').map((t) => [t.id, t]));
  const settled = new Set();
  let out = nd, pairs = 0;
  for (let round = 0; round < 6; round++) {
    const probe = clone(nd);
    for (const t of probe.transactions) if (t && settled.has(t.id)) t.source = 'settled';
    const r = LK.linkTransfers(probe);
    const oldOld = [];
    for (const t of r.data.transactions) {
      if (!t || !t.linkedId || (before.get(t.id) && before.get(t.id).linkedId)) continue;
      if (!newIds.has(t.id) && !newIds.has(t.linkedId)) oldOld.push(t.id);
    }
    if (oldOld.length) { oldOld.forEach((id) => settled.add(id)); continue; }
    for (const t of r.data.transactions) if (t && settled.has(t.id)) t.source = before.get(t.id).source;
    out = r.data; pairs = r.pairs;
    break;
  }
  return { data: out, pairs };
}

function apply(data, parsed, decisions, opts) {
  const errors = [], warnings = [];
  const fail = () => ({ ok: false, errors, warnings, data, changed: false, accounts: [], open: [], log: null, balance: null, balanceLines: [] });
  const today = opts && typeof opts === 'object' ? opts.today : undefined;
  if (!dateOk(today)) errors.push('a valid date is needed');
  if (!data || typeof data !== 'object' || !Array.isArray(data.transactions) || !Array.isArray(data.accounts)) errors.push('this is not a tracker file');
  const dec = decisions === undefined || decisions === null ? {} : decisions;
  if (typeof dec !== 'object' || Array.isArray(dec)) errors.push('the decisions must be an object with one entry per review item');
  if (errors.length) return fail();

  // 1. known / new, typed matches
  const cls = I.classify(data, parsed);
  if (cls.errors.length) { errors.push(...cls.errors); return fail(); }
  const co = C.toOptions(data);
  const ad = A.adopt(data, cls, co);
  const ch = CH.detect(cls, ad, { ignoreStale: co.ignoreStale });
  const items = ad.review.concat(ch.items);
  const where = new Map();   // row object -> { accountId, pos }
  for (const a of cls.accounts) a.fresh.forEach((r, i) => where.set(r, { accountId: a.accountId, pos: i }));

  // 2. your decisions
  const keys = new Set(items.map((x) => x.key));
  for (const k of Object.keys(dec)) if (!keys.has(k)) errors.push('a decision was given for a review item that is not (or no longer) part of this import');
  const merges = ad.merges.concat(ch.auto.map((x) => ({ typedId: x.entryId, accountId: x.accountId, row: x.row, pairedWith: null }))), remember = [], removeIds = new Set(), freed = [], open = [], heldRows = new Set();
  for (const item of items) {
    if (!Object.prototype.hasOwnProperty.call(dec, item.key)) { open.push({ key: item.key, type: item.type, accountIds: item.accountIds, openTyped: item.typed.map((t) => t.id) }); item.rows.forEach((r) => heldRows.add(r)); continue; }
    const r = C.resolve(data, item, dec[item.key]);
    if (!r.ok) { errors.push(...r.errors.map((e) => item.type + ': ' + e)); continue; }
    if (item.type === 'bank-changed' && dec[item.key].some((d) => d && d.action === 'different')) { errors.push('bank-changed: "none of these" does not apply to an entry the bank reworded (keep it, merge it or remove it)'); continue; }
    merges.push(...r.merges); remember.push(...(item.type === 'bank-changed' ? r.remember.map((x) => ({ kind: 'stale', typedId: x.typedId })) : r.remember)); r.removeTyped.forEach((id) => removeIds.add(id)); freed.push(...r.freedRows); r.heldRows.forEach((x) => heldRows.add(x));
    if (r.openTyped.length) open.push({ key: item.key, type: item.type, accountIds: item.accountIds, openTyped: r.openTyped });
  }
  if (errors.length) return fail();

  // 3. build the new data
  const nd = clone(data);
  const byId = new Map(nd.transactions.filter((t) => t && typeof t === 'object').map((t) => [t.id, t]));
  const rules = Array.isArray(nd.nicknames) && nd.nicknames.length ? (() => { const t = NK.tidyRules(nd.nicknames); if (!t.ok) { warnings.push('your nickname list has a problem, so new rows keep the bank wording'); return null; } return t.rules; })() : null;
  nd.transactions = nd.transactions.filter((t) => !(t && removeIds.has(t.id)));
  const reworded = new Set();
  for (const m of merges) {
    const e = byId.get(m.typedId), r = m.row;
    if (e.source === 'bank') {   // the bank reworded a row we already had: update it, no duplicate
      e.date = r.date; e.bankText = String(r.description).slice(0, 300);
      if (r.type) e.bankType = r.type; else delete e.bankType;
      if (r.category) e.category = r.category; else delete e.category;
      if (!e.renamedByHand) { const nick = rules ? NK.pick(rules, e.bankText, e.amountCents) : null; e.description = nick ? nick.show : cleanDescription(r.description); }
      reworded.add(m.typedId);
      continue;
    }
    e.date = r.date; e.amountCents = r.amountCents; e.bankText = String(r.description).slice(0, 300); e.source = 'bank'; e.renamedByHand = true;
    if (r.type) e.bankType = r.type; else delete e.bankType;
    if (r.category) e.category = r.category; else delete e.category;
  }
  const newIds = new Set(merges.map((m) => m.typedId));   // entries that just became bank entries may link too
  const plain = new Map();   // accountId -> rows
  const addPlain = (r) => { const w = where.get(r); if (!w) return; if (!plain.has(w.accountId)) plain.set(w.accountId, []); plain.get(w.accountId).push(r); };
  for (const a of ad.accounts) a.freshLeft.filter((r) => !ch.claimed.has(r)).forEach(addPlain);
  freed.forEach(addPlain);
  const perAccount = new Map();
  for (const [accountId, rows] of plain) {
    rows.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : where.get(x).pos - where.get(y).pos));
    let next = 1;
    const re = new RegExp('^b-' + accountId.replace(/[^A-Za-z0-9_]/g, '\\$&') + '-(\\d+)$');
    for (const t of nd.transactions) { const m = t && typeof t.id === 'string' ? re.exec(t.id) : null; if (m && +m[1] >= next) next = +m[1] + 1; }
    for (const r of rows) {
      const id = 'b-' + accountId + '-' + pad(next++);
      newIds.add(id);
      nd.transactions.push(makeEntry(id, accountId, r, rules));
    }
    perAccount.set(accountId, rows.length);
  }

  // 4. link new transfers
  let linked = 0, out = nd;
  if (newIds.size) { const l = linkNew(nd, newIds); out = l.data; linked = l.pairs; }

  // 5. remember the choices, check the result, write the undo record
  let final = out;
  if (remember.length) { const rr = C.remember(final, remember, today); if (!rr.ok) { errors.push(...rr.errors); return fail(); } final = rr.data; }
  const before = L.validate(data), after = L.validate(final);
  const fresh = after.filter((p) => !before.includes(p));
  if (fresh.length) { errors.push('the import would make the file invalid, so nothing was changed: ' + fresh.slice(0, 3).join('; ')); return fail(); }

  const origById = new Map(data.transactions.filter((t) => t && typeof t === 'object').map((t) => [t.id, t]));
  const finalById = new Map(final.transactions.filter((t) => t && typeof t === 'object').map((t) => [t.id, t]));
  const added = final.transactions.filter((t) => t && typeof t === 'object' && !origById.has(t.id)).map((t) => t.id);
  const removed = data.transactions.filter((t) => t && !finalById.has(t.id)).map(clone);
  const touched = [];
  for (const [id, t] of origById) if (finalById.has(id) && !same(t, finalById.get(id))) touched.push(clone(t));
  const oldChoiceIds = new Set((Array.isArray(data.importChoices) ? data.importChoices : []).map((c) => c && c.id));
  const choiceIds = (Array.isArray(final.importChoices) ? final.importChoices : []).filter((c) => c && !oldChoiceIds.has(c.id)).map((c) => c.id);
  const gro = G.merge(data.groceries, G.totalsByMonth(final.accounts, final.transactions, final.groceryStores, today));
  const changed = added.length + removed.length + touched.length + choiceIds.length + gro.changes.length > 0;
  let log = null;
  if (!changed) final = data;
  else {
    const old = Array.isArray(final.importLog) ? final.importLog : [];
    let n = 1; for (const x of old) { const m = x && typeof x.id === 'string' ? /^imp-(\d+)$/.exec(x.id) : null; if (m && +m[1] >= n) n = +m[1] + 1; }
    log = { id: 'imp-' + n, date: today, added, touched, removed, choices: choiceIds };
    if (gro.changes.length) { log.groceries = gro.changes; final = Object.assign({}, final, { groceries: gro.groceries }); }
    final = Object.assign({}, final, { importLog: old.concat([log]).slice(-LOG_KEEP) });
  }

  const accounts = ad.accounts.map((a) => {
    const c = cls.accounts.find((x) => x.accountId === a.accountId);
    return { accountId: a.accountId, file: a.file, total: c.total, known: c.known, added: perAccount.get(a.accountId) || 0, merged: merges.filter((m) => m.accountId === a.accountId && !reworded.has(m.typedId)).length, reworded: [...reworded].filter((id) => (origById.get(id) || {}).accountId === a.accountId).length,
      removed: [...removeIds].filter((id) => (origById.get(id) || {}).accountId === a.accountId).length, held: [...heldRows].filter((r) => (where.get(r) || {}).accountId === a.accountId).length,
      pending: c.pending, beforeStart: c.beforeStart.length, vanished: (ch.byAccount[a.accountId] || { leftover: 0 }).leftover };
  });
  const skip = new Set();
  for (const o of open) for (const id of o.accountIds) skip.add(id);
  const balance = BAL.check(final, parsed, { skip, cardOwed: opts.cardOwed });
  const balanceLines = BAL.lines(balance);
  balance.accounts.forEach((b, i) => { if (b.status === 'mismatch') warnings.push('balance check: ' + balanceLines[i]); });
  return { ok: true, errors: [], warnings, data: final, changed, accounts, open, items, log, linked, waiting: ad.waiting, outOfRange: ad.outOfRange, balance, balanceLines, groceries: gro.changes };
}

// Counts only - never a description.
function summarize(res) {
  const L2 = [];
  for (const e of res.errors) L2.push('ERROR ' + e);
  if (!res.ok) return L2.join('\n');
  for (const w of res.warnings) L2.push('WARNING ' + w);
  for (const a of res.accounts) L2.push(a.file + ' (' + a.accountId + '): ' + a.total + ' rows in the file - ' + a.known + ' already known, ' + a.added + ' added, ' + a.merged + ' matched to your typed entries, ' + a.reworded + ' reworded by the bank (updated), ' + a.removed + ' removed, ' + a.held + ' held back'
    + (a.pending ? ', ' + a.pending + ' pending skipped' : '') + (a.beforeStart ? ', ' + a.beforeStart + ' older than the account (set aside)' : '') + (a.vanished ? ', ' + a.vanished + ' entr' + (a.vanished === 1 ? 'y' : 'ies') + ' the file no longer lists (kept)' : ''));
  res.balance.accounts.forEach((b, i) => { if (b.status !== 'mismatch') L2.push('Balance: ' + res.balanceLines[i]); });
  if ((res.groceries || []).length) L2.push('Grocery months filled: ' + res.groceries.length);
  L2.push('Transfers linked: ' + res.linked + '   open review items: ' + res.open.length + '   waiting (too new for a bank row): ' + res.waiting + '   outside the file dates: ' + res.outOfRange + '   ' + (res.changed ? 'the file WOULD change' : 'nothing would change'));
  return L2.join('\n');
}

module.exports = { apply, summarize, makeEntry, linkNew, LOG_KEEP };

if (require.main === module) {
  const [dataFile, folder, today] = process.argv.slice(2);
  if (!dataFile || !folder || !today) { console.log('Usage: node bankapply.js <v2-file.json> <csv-folder> <YYYY-MM-DD>   (a dry run: nothing is written)'); process.exit(2); }
  let data;
  try { data = JSON.parse(fs.readFileSync(dataFile, 'utf8')); } catch (e) { console.log('Could not read the tracker file: ' + e.message); process.exit(1); }
  const parsed = {};
  for (const [file] of I.FILES) { try { parsed[file] = B.parseBankCsv(fs.readFileSync(path.join(folder, file + '.csv'), 'utf8')); } catch (e) { /* a missing file is simply not provided */ } }
  console.log(summarize(apply(data, parsed, {}, { today })));
}