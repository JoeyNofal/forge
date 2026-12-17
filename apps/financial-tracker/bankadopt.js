// bankadopt.js - the incremental bank import, part 2: which hand-typed entries match the NEW bank rows.
// Pure: it reads copies and never writes anything. It takes the result of bankimport.classify() and sorts the
// hand-typed entries of the accounts that have a bank file into:
//   merge   exactly one typed entry fits exactly one new bank row (same account, same amount, within 3 days)
//   review  anything unclear, for you to decide by hand: ambiguous (several fit), near-miss (swapped digits or up to
//           10 cents off), no-bank-row (typed 10+ days before the newest row of the file and nothing fits),
//           transfer-pair (the two halves of a typed transfer are matched TOGETHER: both fit, or you decide)
//   waiting typed entries too new to expect a bank row yet (left alone)
// New bank rows that belong to a merge or a review item are held back; the rest are "freshLeft" (plain new rows).
//   Run:  node bankadopt.js <v2-file.json> <csv-folder>      (prints COUNTS only)
'use strict';
const fs = require('fs'), path = require('path');
const B = require('./bankcsv.js'), I = require('./bankimport.js');

const NEAR_DAYS = 3, OLD_DAYS = 10, TYPO_CENTS = 10;
const dayNum = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : ''); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) : null; };
const digits = (c) => String(Math.abs(c)).split('').sort().join('');
// a bank row that is almost the typed amount: same sign, digits in another order, or a few cents off
const nearAmount = (a, b) => a !== b && Math.sign(a) === Math.sign(b) && (Math.abs(a - b) <= TYPO_CENTS || digits(a) === digits(b));
const SKIP_TYPES = new Set(['correction', 'migration_adjustment']);
const pairKey = (typedId, accountId, row) => typedId + '\u0000' + I.fingerprint(accountId, row.date, row.amountCents, row.description);

// data: the tracker file. cls: the result of bankimport.classify(). opts: { ignoreTyped: Set of typed ids you said are
// real, excludePairs: Set of pairKey() strings you said are different }
function adopt(data, cls, opts) {
  const o = opts || {}, ignore = o.ignoreTyped instanceof Set ? o.ignoreTyped : new Set(), excl = o.excludePairs instanceof Set ? o.excludePairs : new Set();
  const txns = data && Array.isArray(data.transactions) ? data.transactions : [];
  const scope = new Map((cls && Array.isArray(cls.accounts) ? cls.accounts : []).filter((a) => a && typeof a.accountId === 'string' && Array.isArray(a.fresh)).map((a) => [a.accountId, a]));
  const byId = new Map();
  for (const t of txns) if (t && typeof t === 'object' && t.id !== undefined && !byId.has(t.id)) byId.set(t.id, t);
  const out = { merges: [], review: [], waiting: 0, outOfRange: 0, accounts: [] };

  // 1. the typed entries we can judge
  const typed = new Map();
  for (const t of txns) {
    if (!t || typeof t !== 'object' || typeof t.id !== 'string' || t.id === '' || !scope.has(t.accountId) || t.source === 'bank' || SKIP_TYPES.has(t.type) || ignore.has(t.id)) continue;
    if (!Number.isSafeInteger(t.amountCents) || dayNum(t.date) === null) continue;
    const a = scope.get(t.accountId);
    if (a.from === null || t.date < a.from) { out.outOfRange++; continue; }
    typed.set(t.id, t);
  }

  // 2. exact edges (same amount, within 3 days), grouped into components
  const rowsOf = (accountId) => scope.get(accountId).fresh;
  const byAmount = new Map();
  for (const [accountId, a] of scope) { const m = new Map(); a.fresh.forEach((r, i) => { if (!m.has(r.amountCents)) m.set(r.amountCents, []); m.get(r.amountCents).push(i); }); byAmount.set(accountId, m); }
  const rowDays = new Map([...scope].map(([id, a]) => [id, a.fresh.map((r) => dayNum(r.date))]));
  const exact = new Map();   // typed id -> [row index] that fit exactly
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const add = (x) => { if (!parent.has(x)) parent.set(x, x); };
  const union = (x, y) => { add(x); add(y); parent.set(find(x), find(y)); };
  for (const t of typed.values()) {
    const list = [];
    for (const i of (byAmount.get(t.accountId).get(t.amountCents) || [])) {
      const r = rowsOf(t.accountId)[i];
      if (Math.abs(dayNum(r.date) - dayNum(t.date)) <= NEAR_DAYS && !excl.has(pairKey(t.id, t.accountId, r))) list.push(i);
    }
    add('t:' + t.id);
    exact.set(t.id, list);
    for (const i of list) union('t:' + t.id, 'r:' + t.accountId + ':' + i);
  }
  const comps = new Map();   // root -> { typed:[ids], rows:[{accountId,i}] }
  for (const x of parent.keys()) {
    const root = find(x);
    if (!comps.has(root)) comps.set(root, { typed: [], rows: [] });
    const c = comps.get(root);
    if (x.startsWith('t:')) c.typed.push(x.slice(2)); else { const [, acc, i] = /^r:(.*):(\d+)$/.exec(x); c.rows.push({ accountId: acc, i: +i }); }
  }
  const status = new Map();   // typed id -> { s: 'clear'|'ambiguous'|'near'|'none', rows: [...] }
  const compOf = new Map();
  const inExact = new Set();
  for (const c of comps.values()) for (const r of c.rows) inExact.add(r.accountId + ':' + r.i);
  for (const t of typed.values()) {
    const root = find('t:' + t.id); const c = comps.get(root); compOf.set(t.id, root);
    if (c.rows.length === 0) {
      const near = [];
      const days = rowDays.get(t.accountId), tn = dayNum(t.date);
      rowsOf(t.accountId).forEach((r, i) => { if (Math.abs(days[i] - tn) <= NEAR_DAYS && !inExact.has(t.accountId + ':' + i) && nearAmount(t.amountCents, r.amountCents) && !excl.has(pairKey(t.id, t.accountId, r))) near.push({ accountId: t.accountId, i }); });
      status.set(t.id, near.length ? { s: 'near', rows: near } : { s: 'none', rows: [] });
    } else if (c.typed.length === 1 && c.rows.length === 1) status.set(t.id, { s: 'clear', rows: c.rows });
    else status.set(t.id, { s: 'ambiguous', rows: c.rows });
  }

  // typed entries that are only near misses of the same row belong to ONE item (a row is never offered twice)
  const nparent = new Map();
  const nfind = (x) => { while (nparent.get(x) !== x) { nparent.set(x, nparent.get(nparent.get(x))); x = nparent.get(x); } return x; };
  const nadd = (x) => { if (!nparent.has(x)) nparent.set(x, x); };
  for (const t of typed.values()) if (status.get(t.id).s === 'near') { nadd('t:' + t.id); for (const r of status.get(t.id).rows) { nadd('r:' + r.accountId + ':' + r.i); nparent.set(nfind('t:' + t.id), nfind('r:' + r.accountId + ':' + r.i)); } }
  const ngroups = new Map(), nearGroupOf = new Map();
  for (const x of nparent.keys()) { const root = nfind(x); if (!ngroups.has(root)) ngroups.set(root, { typed: [], rows: [] }); const g = ngroups.get(root); if (x.startsWith('t:')) g.typed.push(x.slice(2)); else { const [, acc, i] = /^r:(.*):(\d+)$/.exec(x); g.rows.push({ accountId: acc, i: +i }); } }
  for (const g of ngroups.values()) for (const id of g.typed) nearGroupOf.set(id, g);
  const partnerOf = (id) => { const t = typed.get(id); if (!t || t.linkedId === undefined || t.linkedId === null) return null; const q = byId.get(t.linkedId); return q && q.linkedId === t.id && q.id !== t.id && typed.has(q.id) ? q.id : null; };

  // 3. decide
  const held = new Set();   // "accountId:i" of rows that belong to a merge or a review item
  const rowObj = (r) => rowsOf(r.accountId)[r.i];
  const isOld = (t) => dayNum(scope.get(t.accountId).to) - dayNum(t.date) >= OLD_DAYS;
  const done = new Set();
  const mergeOne = (t, partner) => { const r = status.get(t.id).rows[0]; out.merges.push({ typedId: t.id, accountId: t.accountId, row: rowObj(r), pairedWith: partner ? partner.id : null }); held.add(r.accountId + ':' + r.i); };
  // one item holds everything that is tied together: the entries, the rows they could fit, and the other half of any typed transfer
  const item = (type, members) => {
    const ids = new Set(), rows = new Map(), queue = members.map((m) => m.id);
    while (queue.length) {
      const id = queue.pop();
      if (ids.has(id)) continue;
      ids.add(id);
      const pid = partnerOf(id); if (pid) queue.push(pid);
      const root = compOf.get(id);
      for (const x of comps.get(root).typed) queue.push(x);
      for (const r of comps.get(root).rows) rows.set(r.accountId + ':' + r.i, r);
      const ng = nearGroupOf.get(id);
      if (ng) { for (const x of ng.typed) queue.push(x); for (const r of ng.rows) rows.set(r.accountId + ':' + r.i, r); }
    }
    const typedList = [...ids].map((id) => typed.get(id)).filter(Boolean), rowList = [...rows.values()];
    for (const t of typedList) done.add(t.id);
    for (const r of rowList) held.add(r.accountId + ':' + r.i);
    const kind = type !== 'no-bank-row' && typedList.some((t) => partnerOf(t.id)) ? 'transfer-pair' : type;
    const typedIds = typedList.map((t) => t.id).sort(), rowKeys = rowList.map((r) => I.fingerprint(r.accountId, rowObj(r).date, rowObj(r).amountCents, rowObj(r).description)).sort();
    const key = JSON.stringify([kind, typedIds, rowKeys]);
    // which of the item's rows fit which typed entry (positions in rows): an exact fit, or a near miss
    const pos = new Map(rowList.map((r, k) => [r.accountId + ':' + r.i, k]));
    const candidates = typedList.map((t) => {
      const c = new Set();
      for (const i of exact.get(t.id) || []) { const k = pos.get(t.accountId + ':' + i); if (k !== undefined) c.add(k); }
      if (status.get(t.id).s === 'near') for (const r of status.get(t.id).rows) { const k = pos.get(r.accountId + ':' + r.i); if (k !== undefined) c.add(k); }
      return { typedId: t.id, rows: [...c].sort((x, y) => x - y) };
    });
    out.review.push({ key, type: kind, candidates, accountIds: [...new Set(typedList.map((t) => t.accountId))].sort(), typed: typedList, rows: rowList.map(rowObj), linked: typedList.some((t) => t.linkedId !== undefined && t.linkedId !== null) });
  };
  // the two halves of a typed transfer are decided together
  for (const t of typed.values()) {
    if (done.has(t.id)) continue;
    const pid = partnerOf(t.id);
    if (!pid || done.has(pid)) continue;
    const p = typed.get(pid), st = [status.get(t.id).s, status.get(p.id).s];
    if (st[0] === 'clear' && st[1] === 'clear') { done.add(t.id); done.add(p.id); mergeOne(t, p); mergeOne(p, t); }
    else if (st[0] === 'none' && st[1] === 'none') { done.add(t.id); done.add(p.id); if (isOld(t) && isOld(p)) item('no-bank-row', [t, p]); else out.waiting += 2; }
    else item('transfer-pair', [t, p]);
  }
  // everything else, one tied-together group at a time
  for (const t of typed.values()) {
    if (done.has(t.id)) continue;
    const s = status.get(t.id).s;
    if (s === 'clear') { done.add(t.id); mergeOne(t, null); }
    else if (s === 'near' || s === 'ambiguous') item(s === 'near' ? 'near-miss' : 'ambiguous', [t]);
    else { done.add(t.id); if (isOld(t)) item('no-bank-row', [t]); else out.waiting++; }
  }

  // 4. what is left to import as plain new rows
  const mergeCount = new Map(), reviewCount = new Map();
  for (const m of out.merges) mergeCount.set(m.accountId, (mergeCount.get(m.accountId) || 0) + 1);
  for (const x of out.review) for (const id of x.accountIds) reviewCount.set(id, (reviewCount.get(id) || 0) + 1);
  for (const [accountId, a] of scope) {
    const left = a.fresh.filter((r, i) => !held.has(accountId + ':' + i));
    out.accounts.push({ accountId, file: a.file, merges: mergeCount.get(accountId) || 0, review: reviewCount.get(accountId) || 0, held: a.fresh.length - left.length, freshLeft: left });
  }
  return out;
}

// Counts only - never a description.
function summarize(res) {
  const L = [];
  for (const a of res.accounts) L.push(a.file + ' (' + a.accountId + '): ' + a.freshLeft.length + ' new rows to import, ' + a.merges + ' typed entr' + (a.merges === 1 ? 'y' : 'ies') + ' matched, ' + a.review + ' for you to review, ' + a.held + ' bank row(s) held back');
  const by = {};
  for (const r of res.review) by[r.type] = (by[r.type] || 0) + 1;
  L.push('Review: ' + (res.review.length ? Object.keys(by).sort().map((k) => by[k] + ' ' + k).join(', ') : 'nothing to review') + '   waiting (too new for a bank row): ' + res.waiting + '   outside the file dates: ' + res.outOfRange);
  return L.join('\n');
}

module.exports = { adopt, summarize, pairKey, nearAmount, NEAR_DAYS, OLD_DAYS };

if (require.main === module) {
  const [dataFile, folder] = process.argv.slice(2);
  if (!dataFile || !folder) { console.log('Usage: node bankadopt.js <v2-file.json> <csv-folder>'); process.exit(2); }
  let data;
  try { data = JSON.parse(fs.readFileSync(dataFile, 'utf8')); } catch (e) { console.log('Could not read the tracker file: ' + e.message); process.exit(1); }
  const parsed = {};
  for (const [file] of I.FILES) { try { parsed[file] = B.parseBankCsv(fs.readFileSync(path.join(folder, file + '.csv'), 'utf8')); } catch (e) { /* a missing file is simply not provided */ } }
  const cls = I.classify(data, parsed);
  for (const e of cls.errors) console.log('ERROR ' + e);
  console.log(summarize(adopt(data, cls)));
}