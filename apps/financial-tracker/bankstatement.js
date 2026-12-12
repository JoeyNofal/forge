#!/usr/bin/env node
// bankstatement.js - checks a CARD's history against its monthly statements. READ-ONLY: it never writes anything.
//
//   node bankstatement.js <csv-folder> --owed-zero-after freedom=last-payment --owed-zero-after savor=2026-05-28 \
//        --statement freedom=2026-11-14:123.45 --statement freedom=2026-10-14:99.00 --statement savor=2026-11-20:0
//
// For each --statement <card>=<closing date>:<New Balance> it works out what the CSV says you owed at the end of that day
// with the SAME opening assumption the rebuild uses (--owed or --owed-zero-after), counting rows by POSTING date, which
// is how a statement counts them. It prints OK or the difference, and says what the pattern of differences means.
// Only amounts and dates are printed, never descriptions.
'use strict';
const fs = require('fs'), path = require('path');
const B = require('./bankcsv.js'), O = require('./bankopen.js');

const money = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toFixed(2);
const CARDS = ['freedom', 'savor'];

// --statement name=YYYY-MM-DD:amount (a credit balance is negative). Returns { freedom: [{ date, cents }], ..., __bad: [text] }.
function parseStatements(args) {
  const o = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== '--statement') continue;
    const m = /^([a-z]+)=(\d{4}-\d{2}-\d{2}):(-?\d+(?:\.\d{1,2})?)$/.exec(args[i + 1] || '');
    const cents = m ? B.toCents(m[3]) : null;
    if (!m || !O.validDate(m[2]) || cents === null) { o.__bad = (o.__bad || []).concat(String(args[i + 1])); continue; }
    (o[m[1]] = o[m[1]] || []).push({ date: m[2], cents });
  }
  return o;
}

// What the file says you owed at the end of `day`, counting each row on `basis` ('post' or 'transaction').
function owedAt(rows, openingOwedCents, day, basis) {
  let net = 0;
  for (const r of rows) {
    const d = basis === 'post' ? (r.postDate || r.date) : r.date;
    if (d <= day) net += r.amountCents;
  }
  const v = openingOwedCents - net;
  return v === 0 ? 0 : v;
}

// One card. Returns { name, error } or { name, openingCents, firstDate, lastDate, results, verdict, ok }.
function checkCard(rows, name, owed, zero, statements) {
  if (!rows.length) return { name, error: 'no rows' };
  const op = O.cardOpening(rows, name, owed, zero);
  if (op.error) return { name, error: op.error };
  const ds = rows.reduce((acc, r) => acc.concat([r.date, r.postDate || r.date]), []).sort(), firstDate = ds[0], lastDate = ds[ds.length - 1];   // transaction AND posting dates
  const results = [];
  for (const s of statements.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    if (s.date > lastDate) { results.push({ date: s.date, statedCents: s.cents, error: 'after the last row of the file (' + lastDate + '): rows after the file ends are unknown' }); continue; }
    if (s.date < firstDate) { results.push({ date: s.date, statedCents: s.cents, error: 'before the first row of the file (' + firstDate + ')' }); continue; }
    const byPost = owedAt(rows, op.openingCents, s.date, 'post'), byTxn = owedAt(rows, op.openingCents, s.date, 'transaction');
    results.push({ date: s.date, statedCents: s.cents, byPostCents: byPost, byTxnCents: byTxn, diffCents: byPost - s.cents, ok: byPost === s.cents });
  }
  const good = results.filter((r) => !r.error);
  let verdict;
  if (!results.length) verdict = 'no statements given for this card';
  else if (!good.length) verdict = 'none of the statements could be checked';
  else if (good.every((r) => r.ok) && good.length === results.length) verdict = 'OK: every statement matches to the cent, so the history and the opening assumption are right';
  else if (good.every((r) => r.diffCents === good[0].diffCents)) verdict = 'the file is off by the SAME ' + money(good[0].diffCents) + ' on every statement: the history is complete but the opening balance is off by that amount (' + (good[0].diffCents > 0 ? 'the file says you owe more than the statements' : 'the file says you owe less than the statements') + ')';
  else {
    const notes = [];
    for (let i = 1; i < good.length; i++) if (good[i].diffCents !== good[i - 1].diffCents) notes.push('the difference changes by ' + money(good[i].diffCents - good[i - 1].diffCents) + ' between ' + good[i - 1].date + ' and ' + good[i].date + ': a row is missing, extra or dated differently in that period');
    verdict = notes.length ? notes.join('; ') : 'some statements do not match';
  }
  return { name, openingCents: op.openingCents, firstDate, lastDate, assumed: op.assumed || null, results, verdict, ok: results.length > 0 && good.length === results.length && good.every((r) => r.ok) };
}

function render(c) {
  if (c.error) return c.name + ': CANNOT CHECK: ' + c.error;
  const L = [c.name + ': opening owed ' + money(c.openingCents) + ' before ' + c.firstDate + (c.assumed ? ' (assumes $0 owed right after ' + c.assumed.afterDate + ')' : '')];
  for (const r of c.results) {
    if (r.error) L.push('  ' + r.date + '  statement ' + money(r.statedCents) + '  -> not checked: ' + r.error);
    else L.push('  ' + r.date + '  statement ' + money(r.statedCents) + '  | file by posting date ' + money(r.byPostCents) + (r.ok ? '  OK' : '  DIFFERENCE ' + money(r.diffCents)) + '  | by transaction date ' + money(r.byTxnCents));
  }
  L.push('  => ' + c.verdict);
  return L.join('\n');
}

function run(folder, args) {
  const owed = O.parseOwed(args), zero = O.parseZeroAfter(args), st = parseStatements(args);
  if (owed.__bad) return { code: 2, text: 'Could not read --owed value(s): ' + owed.__bad.join(', ') };
  if (zero.__bad) return { code: 2, text: 'Could not read --owed-zero-after value(s): ' + zero.__bad.join(', ') + '  (use name=last-payment or name=YYYY-MM-DD)' };
  if (st.__bad) return { code: 2, text: 'Could not read --statement value(s): ' + st.__bad.join(', ') + '  (use card=YYYY-MM-DD:New-Balance, for example freedom=2026-11-14:123.45)' };
  const names = Object.keys(st);
  if (!names.length) return { code: 2, text: 'No --statement given. Example: --statement freedom=2026-11-14:123.45' };
  const notCards = names.filter((n) => !CARDS.includes(n));
  if (notCards.length) return { code: 2, text: 'Statements can only be checked for the cards (' + CARDS.join(', ') + '), not: ' + notCards.join(', ') };
  const out = []; let allOk = true;
  for (const name of CARDS) {
    if (!st[name]) continue;
    let text;
    try { text = fs.readFileSync(path.join(folder, name + '.csv'), 'utf8'); } catch (e) { out.push(name + ': CANNOT CHECK: ' + name + '.csv not found in ' + folder); allOk = false; continue; }
    const p = B.parseBankCsv(text);
    if (!p.format) { out.push(name + ': CANNOT CHECK: ' + p.problems[0].reason); allOk = false; continue; }
    const c = checkCard(p.rows, name, owed, zero, st[name]);
    out.push(render(c));
    if (c.error || !c.ok) allOk = false;
  }
  return { code: allOk ? 0 : 1, text: out.join('\n') };
}

module.exports = { parseStatements, owedAt, checkCard, render, run };

if (require.main === module) {
  const a = process.argv.slice(2);
  const folder = a.find((x, i) => !x.startsWith('--') && !['--owed', '--owed-zero-after', '--statement'].includes(a[i - 1]));
  if (!folder) { console.log('Usage: node bankstatement.js <csv-folder> --owed-zero-after freedom=last-payment --statement freedom=2026-11-14:123.45 [--statement ...]'); process.exit(2); }
  const r = run(folder, a);
  console.log(r.text);
  process.exit(r.code);
}