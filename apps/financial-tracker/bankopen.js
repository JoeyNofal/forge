// bankopen.js - READ-ONLY: works out each account's true STARTING balance from the bank files.
// It never writes anything. Checking, SoFi: from the running balance column. Cards: from what you owe now.
//   Run:  node bankopen.js <csv-folder> --owed freedom=0 --owed savor=0
//   --owed <card>=<amount you owe as of the LAST row of that file; a credit is negative>
'use strict';
const fs = require('fs'), path = require('path');
const B = require('./bankcsv.js');

const FILES = [['vault', 'bank'], ['flex', 'bank'], ['funds', 'bank'], ['freedom', 'card'], ['savor', 'card']];
const money = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toFixed(2);
const sum = (rows) => rows.reduce((a, r) => a + r.amountCents, 0);
const dates = (rows) => rows.map((r) => r.date).sort();

// Files with a balance column. Banks list newest first; a file listed oldest first is turned round.
function openingFromBalances(rows) {
  if (!rows.length) return { error: 'no rows' };
  if (rows.some((r) => r.balanceCents === null)) return { error: 'some rows have no balance' };
  const list = rows[0].date < rows[rows.length - 1].date ? rows.slice().reverse() : rows;
  const oldest = list[list.length - 1], newest = list[0];
  const openingCents = oldest.balanceCents - oldest.amountCents;
  const ds = dates(rows);
  const computedEnd = openingCents + sum(rows);
  return { kind: 'balance', openingCents, openingDate: ds[0], lastDate: ds[ds.length - 1], rowCount: rows.length, netCents: sum(rows), endCents: newest.balanceCents, computedEndCents: computedEnd, matches: computedEnd === newest.balanceCents, breaks: B.balanceChainBreaks(rows).breaks };
}

// Cards: balance = amount OWED. owed(end) = opening - net cash flow, so opening = owed(end) + net.
function openingFromOwed(rows, owedCents) {
  if (!rows.length) return { error: 'no rows' };
  if (!Number.isSafeInteger(owedCents)) return { error: 'needs --owed' };
  const ds = dates(rows), net = sum(rows);
  return { kind: 'owed', openingCents: owedCents + net, openingDate: ds[0], lastDate: ds[ds.length - 1], rowCount: rows.length, netCents: net, endCents: owedCents };
}

function parseOwed(args) {
  const o = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== '--owed') continue;
    const m = /^([a-z]+)=(.*)$/.exec(args[i + 1] || '');
    if (!m) { o.__bad = (o.__bad || []).concat(String(args[i + 1])); continue; }
    const c = B.toCents(m[2]);
    if (c === null) o.__bad = (o.__bad || []).concat(args[i + 1]); else o[m[1]] = c;
  }
  return o;
}

function analyze(folder, owed) {
  const out = [];
  for (const [name, kind] of FILES) {
    const rep = { name, file: name + '.csv', kind };
    let text;
    try { text = fs.readFileSync(path.join(folder, name + '.csv'), 'utf8'); } catch (e) { rep.error = 'not found in ' + folder; out.push(rep); continue; }
    const p = B.parseBankCsv(text);
    if (!p.format) { rep.error = p.problems[0].reason; out.push(rep); continue; }
    rep.format = p.format; rep.problems = p.problems.length; rep.skipped = p.skipped.length;
    const res = kind === 'bank' ? openingFromBalances(p.rows) : openingFromOwed(p.rows, owed[name]);
    out.push(Object.assign(rep, res));
  }
  return out;
}

function render(r) {
  const head = r.file + (r.format ? '  [' + r.format + ']' : '');
  if (r.error) return head + '\n  CANNOT WORK OUT: ' + r.error + (r.error === 'needs --owed' ? ' (add --owed ' + r.name + '=<amount you owe>)' : '');
  const L = [head];
  L.push('  first row ' + r.openingDate + ', last row ' + r.lastDate + ', ' + r.rowCount + ' rows, net ' + money(r.netCents));
  if (r.kind === 'balance') {
    L.push('  STARTING BALANCE ' + money(r.openingCents) + ' on ' + r.openingDate);
    L.push('  ends at ' + money(r.computedEndCents) + (r.matches ? ' = the file\'s own last balance (OK)' : ' BUT the file says ' + money(r.endCents) + ' (MISMATCH)') + ' | balance chain breaks ' + r.breaks);
  } else {
    L.push('  STARTING AMOUNT OWED ' + money(r.openingCents) + (r.openingCents < 0 ? ' (a credit in your favour)' : '') + ' on ' + r.openingDate);
    L.push('  (worked out from: you owe ' + money(r.endCents) + ' as of ' + r.lastDate + ')');
  }
  if (r.problems || r.skipped) L.push('  CSV problems ' + r.problems + ', skipped ' + r.skipped + ' - fix these first');
  return L.join('\n');
}

module.exports = { openingFromBalances, openingFromOwed, parseOwed, analyze, render, FILES };

if (require.main === module) {
  const a = process.argv.slice(2);
  const folder = a.find((x, i) => !x.startsWith('--') && a[i - 1] !== '--owed');
  if (!folder) { console.log('Usage: node bankopen.js <csv-folder> --owed freedom=0 --owed savor=0'); process.exit(2); }
  const owed = parseOwed(a);
  if (owed.__bad) { console.log('Could not read --owed value(s): ' + owed.__bad.join(', ') + '  (use name=amount, for example freedom=0)'); process.exit(2); }
  for (const r of analyze(folder, owed)) console.log(render(r));
}