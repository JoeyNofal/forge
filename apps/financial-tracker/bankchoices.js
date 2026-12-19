// bankchoices.js - the incremental bank import, part 3: what you decided, remembered.
// Pure: every function returns a NEW copy of the data and never writes a file or reads the clock (the date is passed in).
// Remembered choices live in the data file as a top-level list "importChoices":
//   keep       "this typed entry is real, it is just not in the bank: never ask about it again"
//   different  "this typed entry and this bank row are NOT the same: never offer that pair again"
//   stale      "this bank entry is fine even though the bank file no longer lists it: never flag it again"
// A "same" decision is not remembered: the entry becomes a bank entry once, and that is the end of it.
// There is no AI model in here and nothing is generalised: only what you decided, one entry or pair at a time.
//   resolve()  turns your decisions on ONE review item (from bankadopt.adopt) into a plan; it changes nothing
//   remember() / forget() / prune() / list() / describe() / toOptions()  keep, remove and read the stored choices
'use strict';
const I = require('./bankimport.js');

const MAX_CHOICES = 5000;
const KINDS = ['keep', 'different', 'stale'];
const ACTIONS = ['merge', 'different', 'keep', 'remove'];
const dateOk = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const idOk = (v) => (typeof v === 'string' && v !== '') || (typeof v === 'number' && Number.isFinite(v));
const validChoice = (c) => !!c && typeof c === 'object' && typeof c.id === 'string' && KINDS.includes(c.kind) && idOk(c.typedId) && typeof c.accountId === 'string' && dateOk(c.made) && (c.kind !== 'different' || (typeof c.rowKey === 'string' && c.rowKey !== ''));
const sig = (kind, typedId, rowKey) => JSON.stringify([kind, typedId, rowKey === undefined ? null : rowKey]);
const txnsOf = (data) => (data && typeof data === 'object' && Array.isArray(data.transactions) ? data.transactions : []);
const byIdMap = (data) => { const m = new Map(); for (const t of txnsOf(data)) if (t && typeof t === 'object' && idOk(t.id) && !m.has(t.id)) m.set(t.id, t); return m; };
const storedOf = (data) => (data && typeof data === 'object' && Array.isArray(data.importChoices) ? data.importChoices : []);

// the stored choices that are well formed, each once
function list(data) {
  const seen = new Set(), out = [];
  for (const c of storedOf(data)) { if (!validChoice(c)) continue; const k = sig(c.kind, c.typedId, c.rowKey); if (seen.has(k)) continue; seen.add(k); out.push(c); }
  return out;
}

// what bankadopt.adopt() needs: the entries you said are real, and the pairs you said are different
function toOptions(data) {
  const ignoreTyped = new Set(), excludePairs = new Set(), ignoreStale = new Set();
  for (const c of list(data)) { if (c.kind === 'keep') ignoreTyped.add(c.typedId); else if (c.kind === 'stale') ignoreStale.add(c.typedId); else excludePairs.add(c.typedId + '\u0000' + c.rowKey); }
  return { ignoreTyped, excludePairs, ignoreStale };
}

// for showing the choices in the review window: the typed entry (null if it is gone) and the bank row they were about
function describe(data) {
  const byId = byIdMap(data);
  return list(data).map((c) => {
    const typed = byId.get(c.typedId) || null;
    let row = null;
    if (c.kind === 'different') { try { const [, date, amountCents, text] = JSON.parse(c.rowKey); row = { date, amountCents, text }; } catch (e) { row = null; } }
    return { id: c.id, kind: c.kind, typedId: c.typedId, accountId: c.accountId, made: c.made, typed, row, orphan: !typed || (c.kind === 'stale' ? typed.source !== 'bank' : typed.source === 'bank') };
  });
}

// add choices. choices: [{ kind:'keep', typedId } | { kind:'different', typedId, row:{date, amountCents, description} }]. All or nothing.
function remember(data, choices, today) {
  const errors = [], fail = () => ({ ok: false, data, added: 0, already: 0, errors });
  if (!data || typeof data !== 'object' || !Array.isArray(data.transactions)) { errors.push('this is not a tracker file'); return fail(); }
  if (data.importChoices !== undefined && !Array.isArray(data.importChoices)) { errors.push('the remembered choices in the file are damaged, nothing was changed'); return fail(); }
  if (!dateOk(today)) { errors.push('a valid date is needed'); return fail(); }
  if (!Array.isArray(choices)) { errors.push('the choices must be a list'); return fail(); }
  const existing = storedOf(data), byId = byIdMap(data);
  const have = new Set(list(data).map((c) => sig(c.kind, c.typedId, c.rowKey)));
  let next = 1;
  for (const c of existing) { const m = c && typeof c.id === 'string' ? /^ic-(\d+)$/.exec(c.id) : null; if (m && +m[1] >= next) next = +m[1] + 1; }
  const added = []; let already = 0;
  choices.forEach((c, n) => {
    const label = 'choice ' + (n + 1);
    if (!c || typeof c !== 'object' || !KINDS.includes(c.kind)) { errors.push(label + ': unknown kind'); return; }
    const typed = idOk(c.typedId) ? byId.get(c.typedId) : undefined;
    if (!typed) { errors.push(label + ': that entry is not in the file'); return; }
    if (c.kind === 'stale' ? typed.source !== 'bank' : typed.source === 'bank') { errors.push(label + (c.kind === 'stale' ? ': only an entry that came from the bank can be marked as stale' : ': that entry already came from the bank')); return; }
    let rowKey;
    if (c.kind === 'different') {
      const r = c.row;
      if (!r || typeof r !== 'object' || !dateOk(r.date) || !Number.isSafeInteger(r.amountCents) || typeof r.description !== 'string') { errors.push(label + ': the bank row is missing or damaged'); return; }
      rowKey = I.fingerprint(typed.accountId, r.date, r.amountCents, r.description);
    }
    const k = sig(c.kind, typed.id, rowKey);
    if (have.has(k)) { already++; return; }
    have.add(k);
    const entry = { id: 'ic-' + (next++), kind: c.kind, typedId: typed.id, accountId: String(typed.accountId), made: today };
    if (rowKey !== undefined) entry.rowKey = rowKey;
    added.push(entry);
  });
  if (!errors.length && existing.length + added.length > MAX_CHOICES) errors.push('too many remembered choices (the limit is ' + MAX_CHOICES + ')');
  if (errors.length) return fail();
  return { ok: true, data: Object.assign({}, data, { importChoices: existing.concat(added) }), added: added.length, already, errors: [] };
}

// remove one remembered choice
function forget(data, id) {
  const stored = storedOf(data);
  const at = typeof id === 'string' && id !== '' ? stored.findIndex((c) => c && typeof c === 'object' && c.id === id) : -1;
  if (at < 0) return { ok: false, data, errors: ['that remembered choice does not exist'] };
  return { ok: true, data: Object.assign({}, data, { importChoices: stored.filter((c, i) => i !== at) }), errors: [] };
}

// remove choices about entries that no longer exist or are now bank entries (anything damaged is left alone)
function prune(data) {
  const byId = byIdMap(data), stored = storedOf(data);
  const keep = stored.filter((c) => { if (!validChoice(c)) return true; const t = byId.get(c.typedId); return !!t && (c.kind === 'stale' ? t.source === 'bank' : t.source !== 'bank'); });
  if (keep.length === stored.length) return { data, removed: 0 };
  return { data: Object.assign({}, data, { importChoices: keep }), removed: stored.length - keep.length };
}

// Your decisions on ONE review item -> a plan. Nothing is changed here.
// decisions: [{ typedId, action: 'merge', rowIndex } | { typedId, action: 'different' } | { typedId, action: 'keep' } | { typedId, action: 'remove' }]
// An entry with no decision stays open (and the bank rows that could fit it stay held back). All or nothing.
function resolve(data, item, decisions) {
  const errors = [];
  const fail = () => ({ ok: false, errors, merges: [], remember: [], removeTyped: [], freedRows: [], openTyped: [], heldRows: [] });
  if (!item || typeof item !== 'object' || !Array.isArray(item.typed) || !Array.isArray(item.rows) || !Array.isArray(item.candidates)) { errors.push('this is not a review item'); return fail(); }
  if (!Array.isArray(decisions)) { errors.push('the decisions must be a list'); return fail(); }
  const tById = new Map(item.typed.filter((t) => t && typeof t === 'object' && idOk(t.id)).map((t) => [t.id, t]));
  const cand = new Map(item.candidates.filter((c) => c && Array.isArray(c.rows)).map((c) => [c.typedId, c.rows]));
  const byId = byIdMap(data);
  const partnerOf = (t) => { if (t.linkedId === undefined || t.linkedId === null) return null; const q = byId.get(t.linkedId); return q && q.linkedId === t.id && q.id !== t.id ? q : null; };
  const dec = new Map();
  decisions.forEach((d, n) => {
    const label = 'decision ' + (n + 1);
    if (!d || typeof d !== 'object') { errors.push(label + ': not a decision'); return; }
    if (!tById.has(d.typedId)) { errors.push(label + ': that entry is not in this item'); return; }
    if (dec.has(d.typedId)) { errors.push(label + ': that entry already has a decision'); return; }
    if (!ACTIONS.includes(d.action)) { errors.push(label + ': unknown action'); return; }
    const rows = cand.get(d.typedId) || [];
    if (d.action === 'merge' && (!rows.includes(d.rowIndex) || !item.rows[d.rowIndex] || typeof item.rows[d.rowIndex] !== 'object')) { errors.push(label + ': that bank row does not fit this entry'); return; }
    if (d.action === 'different' && rows.length === 0) { errors.push(label + ': there is no bank row to mark as different'); return; }
    dec.set(d.typedId, d);
  });
  const used = new Set();
  for (const d of dec.values()) if (d.action === 'merge') { if (used.has(d.rowIndex)) errors.push('two entries are merged with the same bank row'); used.add(d.rowIndex); }
  // the two halves of a transfer must stay equal and opposite
  for (const [id, d] of dec) {
    const t = tById.get(id), q = partnerOf(t);
    if (!q) continue;
    const qd = dec.get(q.id);
    if (d.action === 'merge') {
      const row = item.rows[d.rowIndex];
      const cancels = !!qd && qd.action === 'merge' && !!item.rows[qd.rowIndex] && item.rows[qd.rowIndex].amountCents === -row.amountCents;
      if (row.amountCents !== t.amountCents && !cancels) errors.push('an entry that is half of a transfer can only be merged with a bank row of the same amount (or together with its other half)');
    }
    if (d.action === 'remove' && !(qd && qd.action === 'remove')) errors.push('an entry that is half of a transfer can only be removed together with its other half');
  }
  if (errors.length) return fail();

  const merges = [], remember = [], removeTyped = [];
  for (const [id, d] of dec) {
    const t = tById.get(id);
    if (d.action === 'merge') { const q = partnerOf(t), qd = q ? dec.get(q.id) : null; merges.push({ typedId: id, accountId: t.accountId, row: item.rows[d.rowIndex], pairedWith: qd && qd.action === 'merge' ? q.id : null }); }
    else if (d.action === 'keep') remember.push({ kind: 'keep', typedId: id });
    else if (d.action === 'different') for (const k of cand.get(id)) remember.push({ kind: 'different', typedId: id, row: item.rows[k] });
    else removeTyped.push(id);
  }
  const openTyped = item.typed.filter((t) => tById.has(t.id) && !dec.has(t.id)).map((t) => t.id);
  const openRows = new Set();
  for (const id of openTyped) for (const k of cand.get(id) || []) openRows.add(k);
  const merged = new Set(merges.map((m) => item.rows.indexOf(m.row)));
  const freedRows = [], heldRows = [];
  item.rows.forEach((r, k) => { if (merged.has(k)) return; if (openRows.has(k)) heldRows.push(r); else freedRows.push(r); });
  return { ok: true, errors: [], merges, remember, removeTyped, freedRows, openTyped, heldRows };
}

// Counts only - never a description.
function summarize(data) {
  const d = describe(data), keep = d.filter((x) => x.kind === 'keep').length, stale = d.filter((x) => x.kind === 'stale').length;
  return d.length + ' remembered choice' + (d.length === 1 ? '' : 's') + ' (' + keep + ' keep, ' + (d.length - keep - stale) + ' different' + (stale ? ', ' + stale + ' stale' : '') + '), ' + d.filter((x) => x.orphan).length + ' about entries that no longer exist';
}

module.exports = { list, toOptions, describe, remember, forget, prune, resolve, summarize, MAX_CHOICES };