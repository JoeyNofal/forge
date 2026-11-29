// bankmatch.js - READ-ONLY report: compares the bank CSV files with the entries in a v2 tracker file.
// It never writes anything. For each account it lists what is matched, what the bank has that the
// tracker is missing, and what the tracker has that the bank does not.
//   Run:  node bankmatch.js <v2-file.json> <csv-folder>                  (counts only - no descriptions)
//         node bankmatch.js <v2-file.json> <csv-folder> --details vault  (lists the rows for one account)
// Files in the folder: vault.csv freedom.csv flex.csv funds.csv savor.csv
'use strict';
const fs = require('fs'), path = require('path');
const B = require('./bankcsv.js');

const FILES = [['vault', 'vault'], ['freedom', 'cc'], ['flex', 'flex'], ['funds', 'funds'], ['savor', 'cc2']];
const WINDOW_DAYS = 3;
const money = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toFixed(2);
const dayNum = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : ''); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) : null; };

// One account. account: {id,name,openingDate}; tx: ALL tracker entries (any account); rows: bank rows (bankcsv shape).
function matchAccount(account, tx, rows, windowDays) {
  const win = windowDays == null ? WINDOW_DAYS : windowDays;
  const res = { id: account.id, name: account.name, openingDate: account.openingDate || null, bankCount: rows.length, trackerCount: 0, migrationAdjustments: 0, unreadableTracker: 0, matched: [], missing: [], trackerOnly: [], ambiguous: 0, distance: {} };
  const mine = [];
  for (const t of Array.isArray(tx) ? tx : []) {
    if (!t || typeof t !== 'object' || t.accountId !== account.id) continue;
    if (t.type === 'migration_adjustment') { res.migrationAdjustments++; continue; }
    if (!Number.isSafeInteger(t.amountCents) || dayNum(t.date) === null) { res.unreadableTracker++; continue; }
    mine.push(t);
  }
  res.trackerCount = mine.length;
  const byAmount = new Map();
  mine.forEach((t, i) => { const k = t.amountCents; if (!byAmount.has(k)) byAmount.set(k, []); byAmount.get(k).push(i); });
  const pairs = [];
  rows.forEach((r, bi) => {
    const dB = dayNum(r.date), dP = r.postDate ? dayNum(r.postDate) : null;
    for (const ti of byAmount.get(r.amountCents) || []) {
      const dt = dayNum(mine[ti].date);
      let d = Math.abs(dt - dB); if (dP !== null) d = Math.min(d, Math.abs(dt - dP));
      if (d <= win) pairs.push({ bi, ti, d });
    }
  });
  pairs.sort((a, b) => a.d - b.d || a.bi - b.bi || a.ti - b.ti);
  const bUsed = new Set(), tUsed = new Set(), chosen = [];
  for (const p of pairs) if (!bUsed.has(p.bi) && !tUsed.has(p.ti)) { bUsed.add(p.bi); tUsed.add(p.ti); chosen.push(p); }
  const cnt = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  const bc = new Map(), tc = new Map();
  for (const p of pairs) { cnt(bc, p.bi); cnt(tc, p.ti); }
  for (const p of chosen) {
    res.matched.push({ bankLine: rows[p.bi].line, trackerId: mine[p.ti].id, distance: p.d });
    res.distance[p.d] = (res.distance[p.d] || 0) + 1;
    if (bc.get(p.bi) > 1 || tc.get(p.ti) > 1) res.ambiguous++;
  }
  rows.forEach((r, bi) => { if (!bUsed.has(bi)) res.missing.push(r); });
  mine.forEach((t, ti) => { if (!tUsed.has(ti)) res.trackerOnly.push(t); });
  res.missingBeforeStart = res.openingDate ? res.missing.filter((r) => r.date < res.openingDate).length : 0;
  res.startingBalanceEntries = res.trackerOnly.filter((t) => /starting\s+balance/i.test(String(t.description || ''))).length;
  return res;
}

function loadTracker(file) {
  let d;
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error('Could not read ' + file + ': ' + e.message); }
  if (!d || typeof d !== 'object' || d.schemaVersion !== 2 || !Array.isArray(d.accounts) || !Array.isArray(d.transactions)) throw new Error(file + ' is not a version 2 tracker file');
  return d;
}

// folder -> { reports: [...], notes: [...] }
function analyze(data, folder) {
  const out = { reports: [], notes: [] };
  for (const [name, id] of FILES) {
    const acct = data.accounts.find((a) => a && a.id === id);
    const f = path.join(folder, name + '.csv');
    if (!acct) { out.notes.push(name + '.csv: the tracker file has no account "' + id + '"'); continue; }
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch (e) { out.notes.push(name + '.csv: not found in ' + folder); continue; }
    const p = B.parseBankCsv(text);
    if (!p.format) { out.notes.push(name + '.csv: ' + p.problems[0].reason); continue; }
    const r = matchAccount(acct, data.transactions, p.rows);
    r.file = name + '.csv'; r.format = p.format; r.csvProblems = p.problems.length; r.csvSkipped = p.skipped.length;
    out.reports.push(r);
  }
  return out;
}

const monthCounts = (rows) => { const m = {}; for (const r of rows) { const k = r.date.slice(0, 7); m[k] = (m[k] || 0) + 1; } return Object.keys(m).sort().map((k) => k + ':' + m[k]).join(' '); };

function render(rep) {
  const L = [];
  L.push((rep.name || rep.id) + ' (' + rep.id + ') <- ' + rep.file + ' [' + rep.format + ']');
  L.push('  bank rows ' + rep.bankCount + ' | tracker entries ' + rep.trackerCount + (rep.migrationAdjustments ? ' (+' + rep.migrationAdjustments + ' migration adjustment ignored)' : '') + (rep.unreadableTracker ? ' | unreadable tracker entries ' + rep.unreadableTracker : ''));
  const dist = Object.keys(rep.distance).sort().map((d) => (d === '0' ? 'same day ' : '+-' + d + ' day ') + rep.distance[d]).join(', ');
  L.push('  matched ' + rep.matched.length + (dist ? ' (' + dist + ')' : '') + ' | ambiguous ' + rep.ambiguous);
  L.push('  in the bank, missing from the tracker: ' + rep.missing.length + ' (before the tracker start date ' + (rep.openingDate || '?') + ': ' + rep.missingBeforeStart + ')');
  L.push('  in the tracker, not in the bank: ' + rep.trackerOnly.length + (rep.startingBalanceEntries ? ' (including ' + rep.startingBalanceEntries + ' "starting balance")' : ''));
  if (rep.missing.length) L.push('  missing per month: ' + monthCounts(rep.missing));
  if (rep.csvProblems || rep.csvSkipped) L.push('  CSV problems ' + rep.csvProblems + ', skipped ' + rep.csvSkipped);
  return L.join('\n');
}

function renderDetails(rep, limit) {
  const L = [render(rep), '  --- in the bank, missing from the tracker (date, amount, description):'];
  const cap = limit || 400;
  rep.missing.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.line - b.line)).slice(0, cap).forEach((r) => L.push('  ' + r.date + '  ' + money(r.amountCents) + '  ' + r.description));
  if (rep.missing.length > cap) L.push('  ... ' + (rep.missing.length - cap) + ' more (use --all)');
  L.push('  --- in the tracker, not in the bank:');
  rep.trackerOnly.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(0, cap).forEach((t) => L.push('  ' + t.date + '  ' + money(t.amountCents) + '  ' + String(t.description || '')));
  if (rep.trackerOnly.length > cap) L.push('  ... ' + (rep.trackerOnly.length - cap) + ' more (use --all)');
  return L.join('\n');
}

module.exports = { matchAccount, analyze, loadTracker, render, renderDetails, FILES, WINDOW_DAYS };

if (require.main === module) {
  const a = process.argv.slice(2), di = a.indexOf('--details');
  const detailId = di >= 0 ? a[di + 1] : null, all = a.includes('--all');
  const pos = a.filter((x, i) => !x.startsWith('--') && !(di >= 0 && i === di + 1));
  if (pos.length < 2 || (di >= 0 && !detailId)) { console.log('Usage: node bankmatch.js <v2-file.json> <csv-folder> [--details <account id>] [--all]'); process.exit(2); }
  let data;
  try { data = loadTracker(pos[0]); } catch (e) { console.log(e.message); process.exit(1); }
  const out = analyze(data, pos[1]);
  for (const n of out.notes) console.log('NOTE: ' + n);
  for (const rep of out.reports) console.log((detailId && (rep.id === detailId || rep.file === detailId + '.csv')) ? renderDetails(rep, all ? 1e9 : 400) : render(rep));
  if (detailId && !out.reports.some((r) => r.id === detailId || r.file === detailId + '.csv')) console.log('NOTE: no report for "' + detailId + '"');
}