// bankchanged.js - the incremental bank import, part 5: the bank REWORDED a row it already gave you.
// Pure: reads copies, never writes. A bank entry the new file no longer lists (bankimport "vanished") plus a new row with the
// same account and amount, at most 3 days apart, is most likely the same transaction under a new wording or date.
//   exactly one entry and exactly one row fit each other  -> "auto": the entry is updated (no duplicate)
//   anything less clear (several fit, or several compete)   -> a review item of type "bank-changed" for you to decide
//   an entry with no new row that fits                      -> only counted (it stays as it is)
// Entries you said are fine (stale choices) are left out.
'use strict';

const NEAR_DAYS = 3;
const dayNum = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : ''); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) : null; };
const fingerprint = (accountId, r) => JSON.stringify([accountId, r.date, r.amountCents, String(r.description)]);

// cls: bankimport.classify() result. ad: bankadopt.adopt() result (its freshLeft rows are the plain new rows).
// opts: { ignoreStale: Set of entry ids you said are fine }
function detect(cls, ad, opts) {
  const stale = opts && opts.ignoreStale instanceof Set ? opts.ignoreStale : new Set();
  const out = { auto: [], items: [], claimed: new Set(), byAccount: {} };
  const freshBy = new Map((ad && Array.isArray(ad.accounts) ? ad.accounts : []).filter((a) => a && Array.isArray(a.freshLeft)).map((a) => [a.accountId, a.freshLeft]));
  for (const a of cls && Array.isArray(cls.accounts) ? cls.accounts : []) {
    if (!a || typeof a.accountId !== 'string') continue;
    const rows = freshBy.get(a.accountId) || [];
    const ents = (Array.isArray(a.vanished) ? a.vanished : []).filter((e) => e && typeof e === 'object' && typeof e.id === 'string' && e.id !== '' && Number.isSafeInteger(e.amountCents) && dayNum(e.date) !== null && !stale.has(e.id));
    const info = { vanished: ents.length, auto: 0, items: 0, leftover: 0 };
    out.byAccount[a.accountId] = info;
    const byAmount = new Map();
    rows.forEach((r, i) => { if (!byAmount.has(r.amountCents)) byAmount.set(r.amountCents, []); byAmount.get(r.amountCents).push(i); });
    const days = rows.map((r) => dayNum(r.date));
    const parent = new Map();
    const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const add = (x) => { if (!parent.has(x)) parent.set(x, x); };
    const edges = new Map();   // entry id -> [row index]
    for (const e of ents) {
      const list = (byAmount.get(e.amountCents) || []).filter((i) => Math.abs(days[i] - dayNum(e.date)) <= NEAR_DAYS);
      edges.set(e.id, list);
      add('e:' + e.id);
      for (const i of list) { add('r:' + i); parent.set(find('e:' + e.id), find('r:' + i)); }
    }
    const comps = new Map();
    for (const x of parent.keys()) { const root = find(x); if (!comps.has(root)) comps.set(root, { ents: [], rows: [] }); const c = comps.get(root); if (x.startsWith('e:')) c.ents.push(x.slice(2)); else c.rows.push(+x.slice(2)); }
    const entById = new Map(ents.map((e) => [e.id, e]));
    for (const c of comps.values()) {
      if (c.rows.length === 0) { info.leftover += c.ents.length; continue; }
      if (c.ents.length === 1 && c.rows.length === 1) { out.auto.push({ entryId: c.ents[0], accountId: a.accountId, row: rows[c.rows[0]] }); out.claimed.add(rows[c.rows[0]]); info.auto++; continue; }
      const rowIdx = c.rows.slice().sort((x, y) => x - y), entIds = c.ents.slice().sort();
      const itemRows = rowIdx.map((i) => rows[i]), pos = new Map(rowIdx.map((i, k) => [i, k]));
      const typed = entIds.map((id) => entById.get(id));
      const key = JSON.stringify(['bank-changed', entIds, itemRows.map((r) => fingerprint(a.accountId, r)).sort()]);
      out.items.push({ key, type: 'bank-changed', accountIds: [a.accountId], typed, rows: itemRows, candidates: entIds.map((id) => ({ typedId: id, rows: edges.get(id).map((i) => pos.get(i)).sort((x, y) => x - y) })), linked: typed.some((t) => t.linkedId !== undefined && t.linkedId !== null) });
      itemRows.forEach((r) => out.claimed.add(r));
      info.items += entIds.length;
    }
  }
  return out;
}

module.exports = { detect, NEAR_DAYS };