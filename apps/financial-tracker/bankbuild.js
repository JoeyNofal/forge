// bankbuild.js - READ-ONLY preview: rebuilds the five bank accounts from the bank CSV files and PROVES the result.
// It never writes anything (writing comes in a later step). For each bank account the new ledger must show the
// bank's own balance at the end of EVERY day; for each card it must end at what you owe now.
//   Run:  node bankbuild.js <v2-file.json> <csv-folder> --owed freedom=0 --owed savor=0
'use strict';
const fs = require('fs'), path = require('path');
const B = require('./bankcsv.js'), O = require('./bankopen.js'), L = require('./ledger.js'), M = require('./bankmatch.js'), K = require('./banklink.js'), N = require('./bankloan.js'), NK = require('./nicknames.js');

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
function loadInputs(folder, owed, zero) {
  const inputs = [];
  for (const [name, accountId, kind] of PLAN) {
    let text;
    try { text = fs.readFileSync(path.join(folder, name + '.csv'), 'utf8'); } catch (e) { return { error: name + '.csv not found in ' + folder }; }
    const p = B.parseBankCsv(text);
    if (!p.format) return { error: name + '.csv: ' + p.problems[0].reason };
    if (p.problems.length || p.skipped.length) return { error: name + '.csv has ' + p.problems.length + ' problem row(s) and ' + p.skipped.length + ' skipped row(s) - fix these first' };
    const opening = kind === 'bank' ? O.openingFromBalances(p.rows) : O.cardOpening(p.rows, name, owed, zero);
    if (opening.error) return { error: name + '.csv: ' + opening.error + (opening.error === 'needs --owed' ? ' (add --owed ' + name + '=<amount> or --owed-zero-after ' + name + '=last-payment)' : '') };
    if (kind === 'bank' && !opening.matches) return { error: name + '.csv: its running balance does not add up (file incomplete?)' };
    const newestFirst = p.rows.length < 2 || p.rows[0].date >= p.rows[p.rows.length - 1].date;
    inputs.push({ name, accountId, kind, rows: p.rows, opening, chrono: newestFirst ? p.rows.slice().reverse() : p.rows.slice(), owed: kind === 'card' ? opening.endCents : null, assumed: opening.assumed || null });
  }
  return { inputs };
}

// Pure. Returns { data, removed, detached, added, nickInfo } and never changes `data`.
// nicks = tidied nickname rules (optional): an entry whose original bank text fits a rule gets that rule's name.
function rebuild(data, inputs, nicks) {
  const nd = JSON.parse(JSON.stringify(data));
  const five = new Set(inputs.map((i) => i.accountId));
  const old = Array.isArray(nd.transactions) ? nd.transactions : [];
  const removed = old.filter((t) => t && five.has(t.accountId));
  const keep = old.filter((t) => !(t && five.has(t.accountId)));
  const gone = new Set(removed.map((t) => t.id));
  let detached = 0;
  for (const t of keep) if (t && t.linkedId && gone.has(t.linkedId)) { delete t.linkedId; delete t.transferId; t.note = (t.note ? t.note + ' | ' : '') + 'its transfer partner was replaced by bank rows'; detached++; }
  const added = [];
  const usedNicks = new Set();
  let nicknamed = 0;
  for (const inp of inputs) {
    const a = nd.accounts.find((x) => x && x.id === inp.accountId);
    if (!a) throw new Error('the tracker file has no account "' + inp.accountId + '"');
    a.openingCents = inp.opening.openingCents; a.openingDate = inp.opening.openingDate;
    inp.chrono.forEach((r, i) => {
      const bankText = String(r.description).slice(0, 300);
      const nick = nicks ? NK.pick(nicks, bankText, r.amountCents) : null;
      if (nick) { usedNicks.add(nick); nicknamed++; }
      const e = { id: 'b-' + inp.accountId + '-' + pad(i + 1), accountId: inp.accountId, date: r.date, amountCents: r.amountCents, description: nick ? nick.show : cleanDescription(r.description), bankText, type: 'transaction', source: 'bank' };
      if (r.type) e.bankType = r.type;
      if (r.category) e.category = r.category;
      added.push(e);
    });
  }
  nd.transactions = keep.concat(added);
  let nickInfo = null;
  if (nicks && nicks.length) { nd.nicknames = JSON.parse(JSON.stringify(nicks)); nickInfo = { entries: nicknamed, rules: nicks.length, unused: nicks.filter((x) => !usedNicks.has(x)).length }; }
  return { data: nd, removed, detached, added, nickInfo };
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
      const lastDate = inp.opening.lastDate;   // the LATEST date in the file (the last row listed can have an older transaction date)
      r.endOk = L.balanceCents(newData, inp.accountId, lastDate) === inp.owed;
      r.days = 1;
    }
    out.accounts.push(r);
  }
  out.ok = out.problems.length === 0 && out.accounts.every((a) => a.mismatches.length === 0 && a.endOk !== false);
  return out;
}

// opts: { loanPayments: [{loanId, date, cents, fromId}], external: ['brex'] }
function preview(data, folder, owed, opts) {
  const o = opts || {};
  const li = loadInputs(folder, owed, o.zeroAfter);
  if (li.error) return { error: li.error };
  const rb = rebuild(data, li.inputs, o.nicknames);
  const lk = K.linkTransfers(rb.data);
  const lp = N.applyLoanPayments(lk.data, o.loanPayments || []);
  let cur = lp.data;
  const external = [];
  for (const id of o.external || []) { const x = N.linkExternal(cur, id); cur = x.data; external.push({ id, pairs: x.pairs, left: x.left }); }
  const pr = prove(cur, li.inputs);
  if (lp.errors.length) pr.ok = false;
  return { rebuilt: rb, link: lk, loans: lp, external, data: cur, proof: pr, inputs: li.inputs, netBefore: L.netWorthCents(data, FAR), netAfter: L.netWorthCents(cur, FAR) };
}

// "car_loan:2026-10-29:2500" -> { loanId, date, cents, fromId } or null
function parseLoanPayment(text) {
  const m = /^([A-Za-z0-9_]+):(\d{4}-\d{2}-\d{2}):(.+)$/.exec(String(text || ''));
  if (!m) return null;
  const cents = B.toCents(m[3]);
  if (cents === null || cents <= 0) return null;
  return { loanId: m[1], date: m[2], cents, fromId: 'vault' };
}

function render(p) {
  if (p.error) return 'CANNOT BUILD: ' + p.error;
  const L2 = [];
  for (const a of p.proof.accounts) {
    const inp = p.inputs.find((i) => i.accountId === a.id);
    const was = p.rebuilt.removed.filter((t) => t.accountId === a.id).length;
    L2.push(a.name + ' (' + a.id + '): ' + a.rows + ' bank rows replace ' + was + ' old entries | starts ' + (a.kind === 'bank' ? money(inp.opening.openingCents) : 'owing ' + money(inp.opening.openingCents)) + ' on ' + inp.opening.openingDate);
    L2.push('  ' + (a.kind === 'bank' ? 'balance matches the bank at the end of ' + (a.days - a.mismatches.length) + ' of ' + a.days + ' days' : 'ends owing ' + money(inp.owed) + ': ' + (a.endOk ? 'OK' : 'WRONG')) + (a.mismatches.length ? '  <-- ' + a.mismatches.length + ' MISMATCH(ES), first on ' + a.mismatches[0].date + ' (bank ' + money(a.mismatches[0].bank) + ', ledger ' + (a.mismatches[0].ledger === null ? 'none' : money(a.mismatches[0].ledger)) + ')' : ''));
    if (inp && inp.assumed) L2.push('  (assumed $0 owed right after ' + (inp.assumed.auto ? 'the last payment on ' : '') + inp.assumed.afterDate + '; the ' + inp.assumed.rowsAfter + ' row(s) since then add up to what you owe now)');
  }
  L2.push('old entries removed (to be saved in a log): ' + p.rebuilt.removed.length + ' | other-account entries whose partner was replaced and are now detached: ' + p.rebuilt.detached);
  const names = (o) => Object.keys(o).sort().map((k) => k + ' ' + o[k]).join(', ');
  if (p.rebuilt.nickInfo) L2.push('nicknames: ' + p.rebuilt.nickInfo.entries + ' new entries named by ' + (p.rebuilt.nickInfo.rules - p.rebuilt.nickInfo.unused) + ' of ' + p.rebuilt.nickInfo.rules + ' rules' + (p.rebuilt.nickInfo.unused ? ' (' + p.rebuilt.nickInfo.unused + ' rule(s) matched nothing)' : ''));
  L2.push('transfers linked: ' + p.link.pairs + (p.link.pairs ? ' (' + names(p.link.summary) + ')' : '') + ' | transfer-looking rows with no partner: ' + (Object.keys(p.link.unpaired).length ? names(p.link.unpaired) : 'none') + ' | ambiguous pairings: ' + p.link.ambiguous);
  if (p.loans.applied.length || p.loans.errors.length) L2.push('loan payments linked: ' + p.loans.applied.length + ' (' + p.loans.applied.filter((x) => x.created).length + ' added, ' + p.loans.applied.filter((x) => !x.created).length + ' already on the loan)' + p.loans.errors.map((e) => ' | PROBLEM: ' + e).join(''));
  for (const x of p.external) { const a = p.data.accounts.find((q) => q.id === x.id); L2.push((a ? a.name : x.id) + ': ' + x.pairs + ' entries linked to bank rows, ' + x.left.length + ' left alone'); }
  const others = p.data.accounts.filter((a) => a && !p.inputs.some((i) => i.accountId === a.id) && !a.closed);
  if (others.length) L2.push('other accounts now: ' + others.map((a) => a.name + ' ' + money(L.balanceCents(p.data, a.id, FAR))).join(' | '));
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

module.exports = { cleanDescription, loadInputs, rebuild, prove, preview, parseLoanPayment, render, renderUnpaired, PLAN };

if (require.main === module) {
  const a = process.argv.slice(2);
  const flagValue = (x, i) => ['--owed', '--owed-zero-after', '--loan-payment', '--link', '--write', '--nicknames-from'].includes(a[i - 1]);
  const pos = a.filter((x, i) => !x.startsWith('--') && !flagValue(x, i));
  if (pos.length < 2) { console.log('Usage: node bankbuild.js <v2-file.json> <csv-folder> --owed freedom=0 --owed savor=0 [--loan-payment car_loan:2026-11-06:2500] [--link brex] [--unpaired] [--nicknames-from file.json] [--write new-file.json]'); process.exit(2); }
  const loanPayments = [], external = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--loan-payment') { const lp = parseLoanPayment(a[i + 1]); if (!lp) { console.log('Could not read --loan-payment ' + a[i + 1] + '  (use loan:YYYY-MM-DD:amount, for example car_loan:2026-11-06:2500)'); process.exit(2); } loanPayments.push(lp); }
    if (a[i] === '--link') { if (!a[i + 1] || a[i + 1].startsWith('--')) { console.log('--link needs an account id, for example --link brex'); process.exit(2); } external.push(a[i + 1]); }
  }
  const wi = a.indexOf('--write');
  if (wi >= 0 && (!a[wi + 1] || a[wi + 1].startsWith('--'))) { console.log('--write needs a new file name, for example --write D:\\path\\new-v2.json'); process.exit(2); }
  const owed = O.parseOwed(a);
  if (owed.__bad) { console.log('Could not read --owed value(s): ' + owed.__bad.join(', ')); process.exit(2); }
  const zeroAfter = O.parseZeroAfter(a);
  if (zeroAfter.__bad) { console.log('Could not read --owed-zero-after value(s): ' + zeroAfter.__bad.join(', ') + '  (use name=last-payment or name=YYYY-MM-DD)'); process.exit(2); }
  let data;
  try { data = M.loadTracker(pos[0]); } catch (e) { console.log(e.message); process.exit(1); }
  let nicknames;
  const ni = a.indexOf('--nicknames-from');
  if (ni >= 0) {
    if (!a[ni + 1] || a[ni + 1].startsWith('--')) { console.log('--nicknames-from needs a file name, for example --nicknames-from D:\\path\\my-copy.json'); process.exit(2); }
    let nf;
    try { nf = JSON.parse(fs.readFileSync(a[ni + 1], 'utf8')); } catch (e) { console.log('Could not read the nicknames file (' + (e && e.code ? e.code : 'not valid JSON') + ')'); process.exit(2); }
    const tr = NK.tidyRules(nf && nf.nicknames);
    if (!tr.ok) { console.log('The nickname list in that file is not usable:\n' + tr.errors.map((x) => '  nickname ' + x.index + ': ' + x.error).join('\n')); process.exit(2); }
    if (!tr.rules.length) { console.log('That file has no nicknames. Add some in Settings first, or leave out --nicknames-from.'); process.exit(2); }
    nicknames = tr.rules;
  }
  const p = preview(data, pos[1], owed, { loanPayments, external, nicknames, zeroAfter });
  console.log(render(p));
  if (a.includes('--unpaired')) console.log(renderUnpaired(p));
  if (wi >= 0) {
    const w = require('./bankwrite.js').writeRebuilt(p, a[wi + 1], { inputPath: pos[0] });
    console.log(w.ok ? 'WRITTEN and VERIFIED: ' + w.path + '  (' + w.accounts + ' accounts, ' + w.entries + ' entries)\nLog of the ' + w.removed + ' replaced entries: ' + w.logPath + '\nThe old file was not touched.' : 'NOT WRITTEN: ' + w.error);
    process.exit(w.ok ? 0 : 1);
  }
  process.exit(p.error || !p.proof.ok ? 1 : 0);
}