// bankundo.js - takes back the newest import, using the record the import left in the file (importLog).
// Pure: nothing is read or written here. All or nothing.
'use strict';
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./ledger.js'));
  else root.FTBankUndo = factory(root.FTLedger);
})(typeof window !== 'undefined' ? window : this, function (L) {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

  function lastLog(data) {
    const log = isObj(data) && Array.isArray(data.importLog) ? data.importLog[data.importLog.length - 1] : null;
    return isObj(log) && ['added', 'touched', 'removed', 'choices'].every((k) => Array.isArray(log[k])) ? log : null;
  }

  // What the newest import did, as counts, or null when there is nothing to take back.
  function describe(data) {
    const l = lastLog(data);
    return l ? { date: String(l.date), added: l.added.length, changed: l.touched.length, removed: l.removed.length } : null;
  }

  function undo(data) {
    const fail = (e) => ({ ok: false, data, errors: [e] });
    const log = lastLog(data);
    if (!log || !Array.isArray(data.transactions)) return fail('there is no import to take back');
    const added = new Set(log.added), before = new Map(log.touched.filter(isObj).map((t) => [t.id, t]));
    const out = clone(data);
    // entries you deleted yourself since the import stay deleted
    out.transactions = out.transactions.filter((t) => !(t && added.has(t.id))).map((t) => (t && before.has(t.id) ? clone(before.get(t.id)) : t));
    const have = new Set(out.transactions.filter(Boolean).map((t) => t.id));
    for (const t of log.removed) if (isObj(t) && !have.has(t.id)) out.transactions.push(clone(t));
    const choices = new Set(log.choices);
    if (Array.isArray(out.importChoices)) out.importChoices = out.importChoices.filter((c) => !(c && choices.has(c.id)));
    for (const g of (Array.isArray(log.groceries) ? log.groceries : [])) {
      if (!isObj(out.groceries) || out.groceries[g.month] !== g.to) continue;
      if (g.from) out.groceries[g.month] = g.from; else delete out.groceries[g.month];
    }
    out.importLog = out.importLog.slice(0, -1);
    const old = L.validate(data);
    const fresh = L.validate(out).filter((p) => !old.includes(p));
    if (fresh.length) return fail('something changed since that import, so it cannot be undone safely: ' + fresh.slice(0, 3).join('; '));
    return { ok: true, data: out, errors: [] };
  }

  return { describe, undo };
});