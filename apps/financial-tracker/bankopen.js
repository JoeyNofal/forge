// bankopen.js - READ-ONLY: works out each account's true STARTING balance from the bank files.
// It never writes anything. Checking, SoFi: from the running balance column. Cards: from what you owe now.
//   Run:  node bankopen.js <csv-folder> --owed freedom=0 --owed savor=0
//   --owed <card>=<amount you owe as of the LAST row of that file; a credit is negative>
//   --owed-zero-after <card>=last-payment | YYYY-MM-DD   (instead of --owed, for the same card never both)
//       assume you owed exactly $0 right after that payment day; what you owe now is then worked out from the
//       rows dated AFTER that day (charges minus credits). last-payment = the newest row that looks like a payment.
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

// ---- "zero after the last payment" ----
function isPaymentRow(r) {
  if (!r || !Number.isSafeInteger(r.amountCents) || r.amountCents <= 0) return false;
  return /payment|pymt/i.test([r.type, r.category, r.description].map((x) => (typeof x === 'string' ? x : '')).join(' '));
}
function validDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
}
function parseZeroAfter(args) {
  const o = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== '--owed-zero-after') continue;
    const m = /^([a-z]+)=(.+)$/.exec(args[i + 1] || '');
    const spec = m ? (m[2] === 'last-payment' ? 'last-payment' : validDate(m[2]) ? m[2] : null) : null;
    if (!spec) { o.__bad = (o.__bad || []).concat(String(args[i + 1])); continue; }
    o[m[1]] = spec;
  }
  return o;
}
// What you owe at the END of the file, if you owed exactly $0 right after `spec` (a date, or 'last-payment').
function owedFromZeroAfter(rows, spec) {
  if (!rows.length) return { error: 'no rows' };
  let afterDate = spec;
  if (spec === 'last-payment') {
    const pays = rows.filter(isPaymentRow);
    if (!pays.length) return { error: 'no payment row found (name a date instead: --owed-zero-after <card>=YYYY-MM-DD)' };
    afterDate = dates(pays).pop();
  } else if (!validDate(spec)) return { error: 'not a date: ' + spec };
  const ds = dates(rows), last = ds[ds.length - 1];
  if (afterDate > last) return { error: 'that date is after the last row of the file (' + last + ')' };
  const after = rows.filter((r) => r.date > afterDate), net = sum(after);
  return { owedCents: net === 0 ? 0 : -net, afterDate, rowsAfter: after.length, auto: spec === 'last-payment' };
}
// A card's opening from EITHER --owed OR --owed-zero-after (never both).
function cardOpening(rows, name, owed, zero) {
  const hasOwed = !!owed && owed[name] !== undefined, hasZero = !!zero && zero[name] !== undefined;
  if (hasOwed && hasZero) return { error: 'give either --owed or --owed-zero-after for ' + name + ', not both' };
  if (hasZero) {
    const z = owedFromZeroAfter(rows, zero[name]);
    if (z.error) return { error: z.error };
    return Object.assign(openingFromOwed(rows, z.owedCents), { assumed: { afterDate: z.afterDate, rowsAfter: z.rowsAfter, auto: z.auto } });
  }
  return openingFromOwed(rows, owed ? owed[name] : undefined);
}

function analyze(folder, owed, zero) {
  const out = [];
  for (const [name, kind] of FILES) {
    const rep = { name, file: name + '.csv', kind };
    let text;
    try { text = fs.readFileSync(path.join(folder, name + '.csv'), 'utf8'); } catch (e) { rep.error = 'not found in ' + folder; out.push(rep); continue; }
    const p = B.parseBankCsv(text);
    if (!p.format) { rep.error = p.problems[0].reason; out.push(rep); continue; }
    rep.format = p.format; rep.problems = p.problems.length; rep.skipped = p.skipped.length;
    const res = kind === 'bank' ? openingFromBalances(p.rows) : cardOpening(p.rows, name, owed, zero);
    out.push(Object.assign(rep, res));
  }
  return out;
}

function render(r) {
  const head = r.file + (r.format ? '  [' + r.format + ']' : '');
  if (r.error) return head + '\n  CANNOT WORK OUT: ' + r.error + (r.error === 'needs --owed' ? ' (add --owed ' + r.name + '=<amount you owe> or --owed-zero-after ' + r.name + '=last-payment)' : '');
  const L = [head];
  L.push('  first row ' + r.openingDate + ', last row ' + r.lastDate + ', ' + r.rowCount + ' rows, net ' + money(r.netCents));
  if (r.kind === 'balance') {
    L.push('  STARTING BALANCE ' + money(r.openingCents) + ' on ' + r.openingDate);
    L.push('  ends at ' + money(r.computedEndCents) + (r.matches ? ' = the file\'s own last balance (OK)' : ' BUT the file says ' + money(r.endCents) + ' (MISMATCH)') + ' | balance chain breaks ' + r.breaks);
  } else {
    L.push('  STARTING AMOUNT OWED ' + money(r.openingCents) + (r.openingCents < 0 ? ' (a credit in your favour)' : '') + ' on ' + r.openingDate);
    L.push(r.assumed ? '  (assumes you owed $0 right after ' + (r.assumed.auto ? 'the last payment on ' : '') + r.assumed.afterDate + '; the ' + r.assumed.rowsAfter + ' row(s) since then add up to what you owe now: ' + money(r.endCents) + ')' : '  (worked out from: you owe ' + money(r.endCents) + ' as of ' + r.lastDate + ')');
  }
  if (r.problems || r.skipped) L.push('  CSV problems ' + r.problems + ', skipped ' + r.skipped + ' - fix these first');
  return L.join('\n');
}

module.exports = { openingFromBalances, openingFromOwed, parseOwed, isPaymentRow, validDate, parseZeroAfter, owedFromZeroAfter, cardOpening, analyze, render, FILES };

if (require.main === module) {
  const a = process.argv.slice(2);
  const folder = a.find((x, i) => !x.startsWith('--') && a[i - 1] !== '--owed' && a[i - 1] !== '--owed-zero-after');
  if (!folder) { console.log('Usage: node bankopen.js <csv-folder> (--owed freedom=0 | --owed-zero-after freedom=last-payment) (--owed savor=0 | --owed-zero-after savor=last-payment)'); process.exit(2); }
  const owed = parseOwed(a);
  if (owed.__bad) { console.log('Could not read --owed value(s): ' + owed.__bad.join(', ') + '  (use name=amount, for example freedom=0)'); process.exit(2); }
  const zero = parseZeroAfter(a);
  if (zero.__bad) { console.log('Could not read --owed-zero-after value(s): ' + zero.__bad.join(', ') + '  (use name=last-payment or name=YYYY-MM-DD)'); process.exit(2); }
  for (const r of analyze(folder, owed, zero)) console.log(render(r));
}