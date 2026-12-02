// bankbuild.js - READ-ONLY preview: rebuilds the five bank accounts from the bank CSV files and PROVES the result.
// It never writes anything (writing comes in a later step). For each bank account the new ledger must show the
// bank's own balance at the end of EVERY day; for each card it must end at what you owe now.
//   Run:  node bankbuild.js <v2-file.json> <csv-folder> --owed freedom=0 --owed savor=0
'use strict';
const fs = require('fs'), path = require('path');
const B = require('./bankcsv.js'), O = require('./bankopen.js'), L = require('./ledger.js'), M = require('./bankmatch.js'), K = require('./banklink.js');

// file name -> [tracker account id, kind]
const PLAN = [['vault', 'vault', 'bank'], ['flex', 'flex', 'bank'], ['funds', 'funds', 'bank'], ['freedom', 'cc', 'card'], ['savor', 'cc2', 'card']];
const FAR = '2199-12-31';
const money = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toFixed(2);
const pad = (n) => String(n).padStart(5, '0');

// Bank text without reference numbers, so the entry reads nicely. The original text is kept in bankText.
function cleanDescription(text) {
  const orig = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  let s = orig
    .replace(/\bWEB ID:\s*\S+/gi, ' ').replace(/\bPPD ID:\s*\S+/gi, ' ')
    .replace(/transaction #:\s*\d+/gi, ' ').replace(/#{2,}\d+/g, ' ')
    .replace(/\b\d{8,}\b/g, ' ')
    .replace(/\b(?=[A-Za-z0-9]*[A-Za-z])(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{8,}\b/g, ' ')
    .replace(/\s\d{1,2}\/\d{1,2}$/, ' ')
    .replace(/\s+/g, ' ').trim();
  if (!s) s = orig;
  return s.slice(0, 200);
}

// folder -> inputs (one per account) or { error }
function loadInputs(folder, owed) {
  const inputs = [];
  for (const [name, accountId, kind] of PLAN) {
    let text;
    try { text = fs.readFileSync(path.join(folder, name + '.csv'), 'utf8'); } catch (e) { return { error: name + '.csv not found in ' + folder }; }
    const p = B.parseBankCsv(text);
    if (!p.format) return { error: name + '.csv: ' + p.problems[0].reason };
    if (p.problems.length || p.skipped.length) return { error: name + '.csv has ' + p.problems.length + ' problem row(s) and ' + p.skipped.length + ' skipped row(s) - fix these first' };
    const opening = kind === 'bank' ? O.openingFromBalances(p.rows) : O.openingFromOwed(p.rows, owed[name]);
    if (opening.error) return { error: name + '.csv: ' + opening.error + (opening.error === 'needs --owed' ? ' (add --owed ' + name + '=<amount>)' : '') };
    if (kind === 'bank' && !opening.matches) return { error: name + '.csv: its running balance does not add up (file incomplete?)' };
    const newestFirst = p.rows.length < 2 || p.rows[0].date >= p.rows[p.rows.length - 1].date;
    inputs.push({ name, accountId, kind, rows: p.rows, opening, chrono: newestFirst ? p.rows.slice().reverse() : p.rows.slice(), owed: kind === 'card' ? owed[name] : null });
  }
  return { inputs };
}

// Pure. Returns { data, removed, detached, added } and never changes `data`.
function rebuild(data, inputs) {
  const nd = JSON.parse(JSON.stringify(data));
  const five = new Set(inputs.map((i) => i.accountId));
  const old = Array.isArray(nd.transactions) ? nd.transactions : [];
  const removed = old.filter((t) => t && five.has(t.accountId));
  const keep = old.filter((t) => !(t && five.has(t.accountId)));
  const gone = new Set(removed.map((t) => t.id));
  let detached = 0;
  for (const t of keep) if (t && t.linkedId && gone.has(t.linkedId)) { delete t.linkedId; delete t.transferId; t.note = (t.note ? t.note + ' | ' : '') + 'its transfer partner was replaced by bank rows'; detached++; }
  const added = [];
  for (const inp of inputs) {
    const a = nd.accounts.find((x) => x && x.id === inp.accountId);
    if (!a) throw new Error('the tracker file has no account "' + inp.accountId + '"');
    a.openingCents = inp.opening.openingCents; a.openingDate = inp.opening.openingDate;
    inp.chrono.forEach((r, i) => {
      const e = { id: 'b-' + inp.accountId + '-' + pad(i + 1), accountId: inp.accountId, date: r.date, amountCents: r.amountCents, description: cleanDescription(r.description), bankText: String(r.description).slice(0, 300), type: 'transaction', source: 'bank' };
      if (r.type) e.bankType = r.type;
      if (r.category) e.category = r.category;
      added.push(e);
    });
  }
  nd.transactions = keep.concat(added);
  return { data: nd, removed, detached, added };
}

// Checks the rebuilt ledger against the bank. Pure.
function prove(newData, inputs) {
  const out = { accounts: [], problems: L.validate(newData) };
  for (const inp of inputs) {
    const r = { name: inp.name, id: inp.accountId, kind: inp.kind, rows: inp.rows.length, days: 0, mismatches: [], endOk: null };
    if (inp.kind === 'bank') {
      const last = new Map();
      for (const row of inp.chrono) last.set(row.date, row.balanceCents);
      for (const [d, bal] of last) {
        r.days++;
        const mine = L.balanceCents(newData, inp.accountId, d);
        if (mine !== bal) r.mismatches.push({ date: d, bank: bal, ledger: mine });
      }
    } else {
      const lastDate = inp.chrono[inp.chrono.length - 1].date;
      r.endOk = L.balanceCents(newData, inp.accountId, lastDate) === inp.owed;
      r.days = 1;
    }
    out.accounts.push(r);
  }
  out.ok = out.problems.length === 0 && out.accounts.every((a) => a.mismatches.length === 0 && a.endOk !== false);
  return out;
}

function preview(data, folder, owed) {
  const li = loadInputs(folder, owed);
  if (li.error) return { error: li.error };
  const rb = rebuild(data, li.inputs);
  const lk = K.linkTransfers(rb.data);
  const pr = prove(lk.data, li.inputs);
  return { rebuilt: rb, link: lk, data: lk.data, proof: pr, inputs: li.inputs, netBefore: L.netWorthCents(data, FAR), netAfter: L.netWorthCents(lk.data, FAR) };
}

function render(p) {
  if (p.error) return 'CANNOT BUILD: ' + p.error;
  const L2 = [];
  for (const a of p.proof.accounts) {
    const inp = p.inputs.find((i) => i.accountId === a.id);
    const was = p.rebuilt.removed.filter((t) => t.accountId === a.id).length;
    L2.push(a.name + ' (' + a.id + '): ' + a.rows + ' bank rows replace ' + was + ' old entries | starts ' + (a.kind === 'bank' ? money(inp.opening.openingCents) : 'owing ' + money(inp.opening.openingCents)) + ' on ' + inp.opening.openingDate);
    L2.push('  ' + (a.kind === 'bank' ? 'balance matches the bank at the end of ' + (a.days - a.mismatches.length) + ' of ' + a.days + ' days' : 'ends owing ' + money(inp.owed) + ': ' + (a.endOk ? 'OK' : 'WRONG')) + (a.mismatches.length ? '  <-- ' + a.mismatches.length + ' MISMATCH(ES), first on ' + a.mismatches[0].date + ' (bank ' + money(a.mismatches[0].bank) + ', ledger ' + (a.mismatches[0].ledger === null ? 'none' : money(a.mismatches[0].ledger)) + ')' : ''));
  }
  L2.push('old entries removed (to be saved in a log): ' + p.rebuilt.removed.length + ' | other-account entries whose partner was replaced and are now detached: ' + p.rebuilt.detached);
  const names = (o) => Object.keys(o).sort().map((k) => k + ' ' + o[k]).join(', ');
  L2.push('transfers linked: ' + p.link.pairs + (p.link.pairs ? ' (' + names(p.link.summary) + ')' : '') + ' | transfer-looking rows with no partner: ' + (Object.keys(p.link.unpaired).length ? names(p.link.unpaired) : 'none') + ' | ambiguous pairings: ' + p.link.ambiguous);
  L2.push('net worth before ' + (p.netBefore === null ? 'unavailable' : money(p.netBefore)) + ' | after ' + (p.netAfter === null ? 'unavailable' : money(p.netAfter)));
  L2.push('shape check of the new file: ' + (p.proof.problems.length ? p.proof.problems.length + ' problem(s), first: ' + p.proof.problems[0] : 'no problems'));
  L2.push('PROOF: ' + (p.proof.ok ? 'ALL OK' : 'FAILED') + ' (preview only: nothing was written)');
  return L2.join('\n');
}

// The transfer-looking rows that found no partner (date, amount, account, tidied bank text).
function renderUnpaired(p) {
  if (p.error) return '';
  const rows = p.link.unpairedRows.slice().sort((a, b) => (a.accountId < b.accountId ? -1 : a.accountId > b.accountId ? 1 : a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return ['--- transfer-looking rows with no partner:'].concat(rows.map((t) => '  ' + t.accountId + '  ' + t.date + '  ' + money(t.amountCents) + '  ' + t.description)).join('\n');
}

module.exports = { cleanDescription, loadInputs, rebuild, prove, preview, render, renderUnpaired, PLAN };

if (require.main === module) {
  const a = process.argv.slice(2);
  const pos = a.filter((x, i) => !x.startsWith('--') && a[i - 1] !== '--owed');
  if (pos.length < 2) { console.log('Usage: node bankbuild.js <v2-file.json> <csv-folder> --owed freedom=0 --owed savor=0'); process.exit(2); }
  const owed = O.parseOwed(a);
  if (owed.__bad) { console.log('Could not read --owed value(s): ' + owed.__bad.join(', ')); process.exit(2); }
  let data;
  try { data = M.loadTracker(pos[0]); } catch (e) { console.log(e.message); process.exit(1); }
  const p = preview(data, pos[1], owed);
  console.log(render(p));
  if (a.includes('--unpaired')) console.log(renderUnpaired(p));
  process.exit(p.error || !p.proof.ok ? 1 : 0);
}