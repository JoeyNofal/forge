// banklink.js - links the two halves of a transfer between your own bank accounts and cards.
// Pure: it works on a copy of the data and never touches a file. It only looks at entries that came from the
// bank (source "bank"). Two rows are linked only when BOTH carry bank wording that names the other account,
// the amounts are equal and opposite, and the dates are within 5 days. Anything else is left alone and counted.
'use strict';

const WINDOW = 5;
const dayNum = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : ''); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) : null; };
const BANKS = ['vault', 'flex', 'funds'];

// what the bank's own wording says about the OTHER side, per account
const RULES = {
  vault: [[/\(Sofi Checking\)/i, ['flex']], [/Sofi Savings/i, ['funds']], [/SoFi Bank\s+TRANSFER/i, ['flex', 'funds']], [/Payment to Chase card ending in/i, ['cc']], [/CHASE CREDIT CRD/i, ['cc']], [/CAPITAL ONE/i, ['cc2']]],
  flex: [[/JPMORGAN CHASE/i, ['vault']], [/CHASE CREDIT CRD/i, ['cc']], [/CAPITAL ONE/i, ['cc2']]],
  funds: [[/JPMORGAN CHASE/i, ['vault']], [/CHASE CREDIT CRD/i, ['cc']], [/CAPITAL ONE/i, ['cc2']]],
  cc: [[/Payment Thank You/i, BANKS]],
  cc2: [[/MOBILE P(MT|YMT)/i, BANKS], [/\bPAYMENT\b/i, BANKS]],
};

// the accounts this entry says it is paired with, or null
function hint(e) {
  const rules = RULES[e.accountId];
  if (!rules) return null;
  const text = String(e.bankText || e.description || '');
  for (const [re, who] of rules) if (re.test(text)) return who;
  if (e.accountId === 'cc' && e.bankType === 'Payment') return BANKS;
  if (e.accountId === 'cc2' && e.category === 'Payment/Credit') return BANKS;
  return null;
}

function linkTransfers(data) {
  const nd = JSON.parse(JSON.stringify(data));
  const txns = Array.isArray(nd.transactions) ? nd.transactions : [];
  const els = [];
  txns.forEach((t, i) => {
    if (!t || t.source !== 'bank' || t.linkedId || !Number.isSafeInteger(t.amountCents) || t.amountCents === 0) return;
    const h = hint(t), d = dayNum(t.date);
    if (h && d !== null) els.push({ i, t, h, d });
  });
  const byAmount = new Map();
  els.forEach((x, k) => { const a = x.t.amountCents; if (!byAmount.has(a)) byAmount.set(a, []); byAmount.get(a).push(k); });
  const pairs = [];
  els.forEach((x, k) => {
    for (const k2 of byAmount.get(-x.t.amountCents) || []) {
      if (k2 <= k) continue;
      const y = els[k2];
      if (y.t.accountId === x.t.accountId) continue;
      if (!x.h.includes(y.t.accountId) || !y.h.includes(x.t.accountId)) continue;
      const g = Math.abs(x.d - y.d);
      if (g <= WINDOW) pairs.push({ k, k2, g });
    }
  });
  pairs.sort((a, b) => a.g - b.g || a.k - b.k || a.k2 - b.k2);
  const used = new Set(), cand = new Map(), chosen = [];
  for (const p of pairs) { cand.set(p.k, (cand.get(p.k) || 0) + 1); cand.set(p.k2, (cand.get(p.k2) || 0) + 1); }
  let ambiguous = 0;
  for (const p of pairs) {
    if (used.has(p.k) || used.has(p.k2)) continue;
    used.add(p.k); used.add(p.k2); chosen.push(p);
    if (cand.get(p.k) > 1 || cand.get(p.k2) > 1) ambiguous++;
  }
  const summary = {};
  for (const p of chosen) {
    const a = els[p.k].t, b = els[p.k2].t;
    const first = a.id < b.id ? a : b, second = first === a ? b : a;
    first.type = second.type = 'transfer';
    first.transferId = second.transferId = first.id;
    first.linkedId = second.id; second.linkedId = first.id;
    const key = [a.accountId, b.accountId].sort().join('-');
    summary[key] = (summary[key] || 0) + 1;
  }
  const unpaired = {}, unpairedRows = [];
  els.forEach((x, k) => { if (!used.has(k)) { unpaired[x.t.accountId] = (unpaired[x.t.accountId] || 0) + 1; unpairedRows.push(x.t); } });
  return { data: nd, pairs: chosen.length, summary, unpaired, unpairedRows, ambiguous };
}

module.exports = { linkTransfers, hint, WINDOW };