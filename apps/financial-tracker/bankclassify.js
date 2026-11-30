// bankclassify.js - READ-ONLY: sorts every tracker entry against the bank rows and says what each one is.
// It never writes anything. Groups: plug (to remove), matched (same amount, date up to 3 or up to 10 days apart),
// lump (one entry = the sum of 2 to 6 bank rows), typo (swapped digits or up to 10 cents off), leftover (kept, listed).
//   Run:  node bankclassify.js <v2-file.json> <csv-folder> [--details <account id>]
'use strict';
const fs = require('fs'), path = require('path');
const B = require('./bankcsv.js'), M = require('./bankmatch.js');

const NEAR_DAYS = 3, FAR_DAYS = 10, MAX_LUMP_ROWS = 6, MAX_CANDIDATES = 40, MAX_VISITS = 200000, TYPO_CENTS = 10;
const PLUG = [/manual\s+balance\s+correction/i, /\bvoid\b/i, /starting\s+balance/i, /\btest\b/i];
const money = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toFixed(2);
const dayNum = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : ''); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) : null; };
const isPlug = (t) => t.type === 'correction' || PLUG.some((r) => r.test(String(t.description || '')));
const digits = (c) => String(Math.abs(c)).split('').sort().join('');

// rows still free whose date is within FAR_DAYS of day d and which have the same sign as `sign`
function nearby(rows, fd, used, d, sign) {
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    if (used.has(i) || rows[i].amountCents === 0 || Math.sign(rows[i].amountCents) !== sign) continue;
    let g = Math.abs(d - fd[i].d); if (fd[i].p !== null) g = Math.min(g, Math.abs(d - fd[i].p));
    if (g <= FAR_DAYS) out.push(i);
  }
  return out;
}

// all ways (up to `limit`) to make `target` from 2..MAX_LUMP_ROWS of `cands` ([{i,c}] sorted biggest first)
function sums(target, cands, limit) {
  const sols = []; const pick = []; let visits = 0, bailed = false;
  (function go(start, remaining) {
    if (sols.length >= limit || bailed) return;
    if (remaining === 0) { if (pick.length >= 2) sols.push(pick.slice()); return; }
    if (pick.length >= MAX_LUMP_ROWS) return;
    for (let k = start; k < cands.length; k++) {
      if (++visits > MAX_VISITS) { bailed = true; return; }
      if (cands[k].c > remaining) continue;
      pick.push(cands[k].i); go(k + 1, remaining - cands[k].c); pick.pop();
      if (sols.length >= limit || bailed) return;
    }
  })(0, target);
  return { sols, bailed };
}

function classifyAccount(account, tx, rows) {
  const res = { id: account.id, name: account.name, openingDate: account.openingDate || null, bankCount: rows.length, plugs: [], plugsInTransfers: 0, matchedNear: [], matchedFar: [], lumps: [], typos: [], leftover: [], toAdd: [], migrationAdjustments: 0, unreadableTracker: 0 };
  const plugSet = new Set();
  for (const t of Array.isArray(tx) ? tx : []) {
    if (!t || typeof t !== 'object' || t.accountId !== account.id) continue;
    if (t.type === 'migration_adjustment') { res.migrationAdjustments++; continue; }
    if (!Number.isSafeInteger(t.amountCents) || dayNum(t.date) === null) { res.unreadableTracker++; continue; }
    if (isPlug(t)) { res.plugs.push(t); plugSet.add(t); if (t.transferId) res.plugsInTransfers++; }
  }
  const rest = (Array.isArray(tx) ? tx : []).filter((t) => !(t && plugSet.has(t)));
  const p1 = M.matchAccount(account, rest, rows, NEAR_DAYS);
  res.matchedNear = p1.matched;
  const p2 = M.matchAccount(account, p1.trackerOnly, p1.missing, FAR_DAYS);
  res.matchedFar = p2.matched;
  res.ambiguousMatches = p1.ambiguous + p2.ambiguous;
  // rows still unexplained, kept in their own list so indexes are stable
  const free = p2.missing, used = new Set(), entries = p2.trackerOnly.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const left = [];
  const fd = free.map((r) => ({ d: dayNum(r.date), p: r.postDate ? dayNum(r.postDate) : null }));
  for (const t of entries) {
    const d = dayNum(t.date), sign = Math.sign(t.amountCents);
    const idx = nearby(free, fd, used, d, sign).filter((i) => Math.abs(free[i].amountCents) < Math.abs(t.amountCents));
    if (idx.length < 2) { left.push(t); continue; }
    const cands = idx.map((i) => ({ i, c: Math.abs(free[i].amountCents) })).sort((a, b) => b.c - a.c || a.i - b.i).slice(0, MAX_CANDIDATES);
    const s = sums(Math.abs(t.amountCents), cands, 2);
    if (s.sols.length === 1 && !s.bailed) { s.sols[0].forEach((i) => used.add(i)); res.lumps.push({ entry: t, rows: s.sols[0].map((i) => free[i]) }); }
    else if (s.sols.length > 1 || s.bailed) res.leftover.push({ entry: t, why: 'several lump combinations fit' });
    else left.push(t);
  }
  return finish(res, free, fd, used, left);
}

function finish(res, free, fd, used, left) {
  // typos: one clear candidate each way
  const candOf = new Map(), byRow = new Map();
  for (const t of left) {
    const d = dayNum(t.date), sign = Math.sign(t.amountCents), list = [];
    for (const i of nearby(free, fd, used, d, sign)) {
      const a = t.amountCents, b = free[i].amountCents;
      if (a === b) continue;
      const swapped = String(Math.abs(a)).length === String(Math.abs(b)).length && digits(a) === digits(b);
      if (swapped || Math.abs(a - b) <= TYPO_CENTS) list.push(i);
    }
    candOf.set(t, list);
    for (const i of list) byRow.set(i, (byRow.get(i) || 0) + 1);
  }
  for (const t of left) {
    const list = candOf.get(t) || [];
    if (list.length === 1 && byRow.get(list[0]) === 1) { used.add(list[0]); res.typos.push({ entry: t, row: free[list[0]], why: digits(t.amountCents) === digits(free[list[0]].amountCents) && Math.abs(t.amountCents - free[list[0]].amountCents) > TYPO_CENTS ? 'swapped digits' : 'a few cents off' }); }
    else res.leftover.push({ entry: t, why: list.length ? 'several close bank rows' : 'no bank row explains it' });
  }
  res.leftover.sort((a, b) => (a.entry.date < b.entry.date ? -1 : a.entry.date > b.entry.date ? 1 : 0));
  free.forEach((r, i) => { if (!used.has(i)) res.toAdd.push(r); });
  res.toAddBeforeStart = res.openingDate ? res.toAdd.filter((r) => r.date < res.openingDate).length : 0;
  return res;
}

function analyze(data, folder) {
  const out = { reports: [], notes: [] };
  for (const [name, id] of M.FILES) {
    const acct = data.accounts.find((a) => a && a.id === id);
    if (!acct) { out.notes.push(name + '.csv: the tracker file has no account "' + id + '"'); continue; }
    let text;
    try { text = fs.readFileSync(path.join(folder, name + '.csv'), 'utf8'); } catch (e) { out.notes.push(name + '.csv: not found in ' + folder); continue; }
    const p = B.parseBankCsv(text);
    if (!p.format) { out.notes.push(name + '.csv: ' + p.problems[0].reason); continue; }
    const r = classifyAccount(acct, data.transactions, p.rows);
    r.file = name + '.csv'; r.format = p.format;
    out.reports.push(r);
  }
  return out;
}

function render(r) {
  const L = [(r.name || r.id) + ' (' + r.id + ') <- ' + r.file + ' [' + r.format + ']'];
  const lumpRows = r.lumps.reduce((a, l) => a + l.rows.length, 0);
  L.push('  plugs to remove ' + r.plugs.length + (r.plugsInTransfers ? ' (' + r.plugsInTransfers + ' are half of a transfer)' : '') + ' | matched within 3 days ' + r.matchedNear.length + ', 4 to 10 days ' + r.matchedFar.length + ' | ambiguous ' + r.ambiguousMatches);
  L.push('  lump sums ' + r.lumps.length + ' (replaced by ' + lumpRows + ' bank rows) | typos ' + r.typos.length + ' | leftover, kept and listed ' + r.leftover.length);
  L.push('  bank rows still to add: ' + r.toAdd.length + ' (before the tracker start date ' + (r.openingDate || '?') + ': ' + r.toAddBeforeStart + ')');
  return L.join('\n');
}

function renderDetails(r) {
  const L = [render(r), '  --- plugs (to remove):'];
  r.plugs.forEach((t) => L.push('  ' + t.date + '  ' + money(t.amountCents) + '  ' + String(t.description || '')));
  L.push('  --- lump sums (tracker entry = bank rows):');
  r.lumps.forEach((l) => { L.push('  ' + l.entry.date + '  ' + money(l.entry.amountCents) + '  ' + String(l.entry.description || '')); l.rows.forEach((x) => L.push('      = ' + x.date + '  ' + money(x.amountCents) + '  ' + x.description)); });
  L.push('  --- typos (tracker entry -> bank row):');
  r.typos.forEach((x) => L.push('  ' + x.entry.date + '  ' + money(x.entry.amountCents) + '  ' + String(x.entry.description || '') + '  ->  ' + x.row.date + '  ' + money(x.row.amountCents) + '  ' + x.row.description + '  (' + x.why + ')'));
  L.push('  --- leftover (kept, you decide):');
  r.leftover.forEach((x) => L.push('  ' + x.entry.date + '  ' + money(x.entry.amountCents) + '  ' + String(x.entry.description || '') + '  [' + x.why + ']'));
  return L.join('\n');
}

module.exports = { classifyAccount, analyze, render, renderDetails, isPlug, sums, NEAR_DAYS, FAR_DAYS };

if (require.main === module) {
  const a = process.argv.slice(2), di = a.indexOf('--details');
  const detailId = di >= 0 ? a[di + 1] : null;
  const pos = a.filter((x, i) => !x.startsWith('--') && !(di >= 0 && i === di + 1));
  if (pos.length < 2 || (di >= 0 && !detailId)) { console.log('Usage: node bankclassify.js <v2-file.json> <csv-folder> [--details <account id>]'); process.exit(2); }
  let data;
  try { data = M.loadTracker(pos[0]); } catch (e) { console.log(e.message); process.exit(1); }
  const out = analyze(data, pos[1]);
  for (const n of out.notes) console.log('NOTE: ' + n);
  for (const r of out.reports) console.log(detailId && r.id === detailId ? renderDetails(r) : render(r));
  if (detailId && !out.reports.some((r) => r.id === detailId)) console.log('NOTE: no report for "' + detailId + '"');
}