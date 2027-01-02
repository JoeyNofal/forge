// Works out grocery totals from bank entries. Pure: no files, no screen.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FTGroceries = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const LABELS = ['groceries', 'shopping', 'merchandise'];
  const SKIP_TYPES = ['transfer', 'correction', 'migration_adjustment'];
  const FIRST_MONTH = '2024-09';
  const FIRST_WEIGHT = 7 / 30; // Sep 24 to Sep 30

  const low = v => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();

  // { "YYYY-MM": cents }. Money out counts up, refunds count down, never below 0.
  function totalsByMonth(accounts, transactions, stores, today) {
    const kinds = new Map((accounts || []).map(a => [a.id, a.kind]));
    const names = (stores || []).map(low).filter(s => s.length >= 3);
    const out = {};
    for (const t of transactions || []) {
      if (!t || SKIP_TYPES.includes(t.type)) continue;
      const kind = kinds.get(t.accountId);
      if (!kind || kind === 'loan' || kind === 'receivable') continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date) || t.date > today) continue;
      if (t.date.slice(0, 7) < FIRST_MONTH || !Number.isInteger(t.amountCents)) continue;
      const category = low(t.category);
      const text = low(t.bankText || t.description);
      const counts = category ? LABELS.includes(category) : names.some(n => text.includes(n));
      if (!counts) continue;
      const month = t.date.slice(0, 7);
      out[month] = (out[month] || 0) - t.amountCents;
    }
    for (const month of Object.keys(out)) out[month] = Math.max(0, out[month]);
    return out;
  }

  // Keeps the higher of the saved number (dollars) and the worked-out one (cents).
  function merge(existing, totals) {
    const groceries = Object.assign({}, existing);
    const changes = [];
    for (const month of Object.keys(totals).sort()) {
      const from = Number(groceries[month]) || 0;
      const to = totals[month] / 100;
      if (to > from) {
        groceries[month] = to;
        changes.push({ month, from, to });
      }
    }
    return { groceries, changes };
  }

  // Average per month in dollars. The unfinished month is left out.
  function average(groceries, today) {
    let sum = 0;
    let months = 0;
    for (const [month, value] of Object.entries(groceries || {})) {
      if (!/^\d{4}-\d{2}$/.test(month) || month >= today.slice(0, 7)) continue;
      if (!Number.isFinite(value)) continue;
      sum += value;
      months += month === FIRST_MONTH ? FIRST_WEIGHT : 1;
    }
    return months ? sum / months : 0;
  }

  return { totalsByMonth, merge, average };
});