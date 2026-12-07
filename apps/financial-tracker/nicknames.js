// nicknames.js - "when the bank text contains ___ show ___" rules for entry names.
// Pure functions: no clock, no files, no page. Used by the bank rebuild, and later by the Settings page.
//
// A rule is { match, show } plus an optional amountCents (a positive whole number of cents):
//   match        words to look for in the ORIGINAL bank text (ignores upper/lower case and extra spaces)
//   show         the name the entry gets
//   amountCents  only when the entry is exactly this amount (money in or out, the sign is ignored)
// If several rules fit one entry: the longest match wins; if equal, the one with an amount wins;
// if still equal, the one earlier in the list. Entries named by hand (renamedByHand) are never touched,
// and entries without bank text (typed by hand) are skipped. The bank text itself is never changed.
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./ledger.js'));
  else root.FTNicknames = factory(root.FTLedger);
})(typeof self !== 'undefined' ? self : this, function (L) {

const MAX_RULES = 200, MAX_MATCH = 100, MAX_CENTS = 9e13;

function norm(s) { return String(s).toLowerCase().replace(/\s+/g, ' ').trim(); }
function oneLine(s) { return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : null; }

// Check and tidy a whole list. All or nothing: { ok:true, rules } or { ok:false, errors:[{ index, error }] }.
// index is the rule's position in the list (1 = the first). Rule contents are never copied into errors.
function tidyRules(list) {
  if (!Array.isArray(list)) return { ok: false, errors: [{ index: 0, error: 'the nickname list is not a list' }] };
  if (list.length > MAX_RULES) return { ok: false, errors: [{ index: 0, error: 'more than ' + MAX_RULES + ' nicknames' }] };
  const errors = [], rules = [], seen = new Map();
  list.forEach((r, i) => {
    const index = i + 1, bad = (error) => errors.push({ index, error });
    if (!r || typeof r !== 'object' || Array.isArray(r)) return bad('not a nickname');
    const match = oneLine(r.match), show = L.tidyDescription(r.show);
    if (!match) return bad('the bank text to look for is empty');
    if (match.length > MAX_MATCH) return bad('the bank text to look for is longer than ' + MAX_MATCH + ' characters');
    if (!show) return bad('the name to show must be 1 to 200 characters');
    let amountCents;
    if (r.amountCents !== undefined && r.amountCents !== null) {
      if (!Number.isSafeInteger(r.amountCents) || r.amountCents <= 0 || r.amountCents > MAX_CENTS) return bad('the amount must be a positive number of cents');
      amountCents = r.amountCents;
    }
    const key = norm(match) + '|' + (amountCents === undefined ? '' : amountCents);
    if (seen.has(key)) return bad('same as nickname ' + seen.get(key));
    seen.set(key, index);
    const out = { match, show };
    if (amountCents !== undefined) out.amountCents = amountCents;
    rules.push(out);
  });
  return errors.length ? { ok: false, errors } : { ok: true, rules };
}

// The best rule for one entry, or null. `rules` should already be tidied; odd entries are skipped, never thrown on.
function pick(rules, bankText, amountCents) {
  if (!Array.isArray(rules) || typeof bankText !== 'string') return null;
  const text = norm(bankText);
  if (!text) return null;
  let best = null, bestLen = -1, bestAmt = false;
  for (const r of rules) {
    if (!r || typeof r !== 'object' || typeof r.match !== 'string' || typeof r.show !== 'string') continue;
    const m = norm(r.match);
    if (!m || !text.includes(m)) continue;
    const hasAmt = r.amountCents !== undefined && r.amountCents !== null;
    if (hasAmt && (!Number.isSafeInteger(amountCents) || Math.abs(amountCents) !== r.amountCents)) continue;
    if (m.length > bestLen || (m.length === bestLen && hasAmt && !bestAmt)) { best = r; bestLen = m.length; bestAmt = hasAmt; }
  }
  return best;
}

function nicknameFor(rules, bankText, amountCents) { const r = pick(rules, bankText, amountCents); return r ? r.show : null; }

// Give every eligible entry its nickname. Returns { ok:true, data, changed, byHand, unused } (a NEW data object when
// something changed; the input is never touched), or { ok:false, errors } when the rules are not valid.
//   changed = entries whose name was set, byHand = entries that fit a rule but were named by hand (left alone),
//   unused  = rules that fit no entry at all.
function applyToTransactions(data, rules) {
  const t = tidyRules(rules);
  if (!t.ok) return { ok: false, errors: t.errors };
  const txns = data && Array.isArray(data.transactions) ? data.transactions : [];
  const used = new Set();
  let changed = 0, byHand = 0;
  const out = txns.map((x) => {
    if (!x || typeof x !== 'object' || typeof x.bankText !== 'string' || !x.bankText || x.type === 'migration_adjustment') return x;
    const r = pick(t.rules, x.bankText, x.amountCents);
    if (!r) return x;
    used.add(r);
    if (x.renamedByHand === true) { byHand++; return x; }
    if (x.description === r.show) return x;
    changed++;
    return Object.assign({}, x, { description: r.show });
  });
  const unused = t.rules.filter((r) => !used.has(r)).length;
  if (!changed) return { ok: true, data, changed: 0, byHand, unused };
  return { ok: true, data: Object.assign({}, data, { transactions: out }), changed, byHand, unused };
}

return { MAX_RULES, MAX_MATCH, tidyRules, pick, nicknameFor, applyToTransactions };
});