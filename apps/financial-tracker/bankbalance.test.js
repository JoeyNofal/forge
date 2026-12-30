// Run:  node bankbalance.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os');
const BAL = require('./bankbalance.js'), B = require('./bankcsv.js'), L = require('./ledger.js'), D = require('./tests/helpers/rebuild.js'), I = require('./bankimport.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankbalance.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 never touches files, the clock or the network', !/require\('fs'\)|writeFile|unlink|rename|mkdir|new Date|Date\.now|http|require\('net'\)/.test(src));
check('L1 the lines never print a description', !/description|bankText/.test(src));
check('L1 no personal names in the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra/i.test(src));

// ---------- fixtures (made-up) ----------
const vaultCsv = (rows) => 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + rows.map((r) => (r[1] < 0 ? 'DEBIT' : 'CREDIT') + ',' + r[0] + ',"' + r[2] + '",' + r[1] + ',X,' + (r[3] == null ? '' : r[3]) + ',,').join('\n') + '\n';
const sofiCsv = (rows) => 'Date,Description,Type,Amount,Current balance,Status\n' + rows.map((r) => r[0] + ',' + r[2] + ',X,' + r[1] + ',' + (r[3] == null ? '' : r[3]) + ',Posted').join('\n') + '\n';
const cardCsv = (rows) => 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n' + rows.map((r) => r[0] + ',' + r[0] + ',' + r[2] + ',Food,Sale,' + r[1] + ',').join('\n') + '\n';
const acct = (id, kind, open, cents) => ({ id, name: id, kind, role: 'none', openingCents: cents || 0, openingDate: open || '2026-11-01', closed: false });
const bk = (n, id, date, cents, text, extra) => Object.assign({ id: 'b-' + id + '-' + String(n).padStart(5, '0'), accountId: id, date, amountCents: cents, description: text, bankText: text, type: 'transaction', source: 'bank' }, extra || {});
const mk = (extra) => ({ schemaVersion: 2, accounts: [acct('vault', 'bank', '2026-11-01', 100000), acct('flex', 'bank', '2026-11-01', 0), acct('funds', 'savings', '2026-11-01', 0), acct('cc', 'credit_card'), acct('cc2', 'credit_card')],
  transactions: [bk(1, 'vault', '2026-11-02', -1000, 'A'), bk(2, 'vault', '2026-11-03', 5000, 'B'), bk(3, 'vault', '2026-11-03', -500, 'C')].concat(extra || []) });
const vfile = () => B.parseBankCsv(vaultCsv([['11/03/2026', -5, 'C', 1035], ['11/03/2026', 50, 'B', 1040], ['11/02/2026', -10, 'A', 990]]));
const snap = (x) => JSON.stringify(x);
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const acc = (r, id) => r.accounts.find((a) => a.accountId === id);

// ---------- L2 banks ----------
{
  const data = deepFreeze(mk()), parsed = deepFreeze({ vault: vfile() });
  const r = BAL.check(data, parsed);
  const v = acc(r, 'vault');
  check('banks: a ledger that agrees on every day is ok (2 days with rows)', r.accounts.length === 1 && v.status === 'ok' && v.days === 2 && v.mismatchDays === 0 && v.first === null && v.last === null, snap(v));
  check('banks: the last row of a day gives that day\'s balance (two rows on 11/03: 1040 then 1035)', v.status === 'ok' && v.days === 2);
  check('banks: nothing in the data is changed (it is frozen, a write would throw)', (() => { try { BAL.check(data, parsed); return true; } catch (e) { return false; } })());
  const tamper = mk(); tamper.transactions[1].amountCents = 5100;
  const t = acc(BAL.check(tamper, { vault: vfile() }), 'vault');
  check('banks: a wrong amount on the second day shows on that day only (the day before is fine)', t.status === 'mismatch' && t.mismatchDays === 1 && t.days === 2 && t.first.date === '2026-11-03' && t.last.date === '2026-11-03', snap(t));
  check('banks: the difference is ledger minus bank, in cents', t.first.diffCents === 100 && t.first.ledgerCents === 103600 && t.first.bankCents === 103500, snap(t.first));
  const early = mk(); early.transactions[0].amountCents = -900;
  const e = acc(BAL.check(early, { vault: vfile() }), 'vault');
  check('banks: a wrong amount on the first day shows on both days; first and last dates are right', e.status === 'mismatch' && e.mismatchDays === 2 && e.first.date === '2026-11-02' && e.last.date === '2026-11-03' && e.first.diffCents === 100 && e.last.diffCents === 100, snap(e));
  const missing = mk(); missing.transactions.splice(2, 1);
  const ms = acc(BAL.check(missing, { vault: vfile() }), 'vault');
  check('banks: a row missing from the ledger shows as a negative difference', ms.status === 'mismatch' && ms.first.date === '2026-11-03' && ms.first.diffCents === 500, snap(ms.first));
}
// typed entries are not part of the comparison
{
  const data = mk([{ id: 't1', accountId: 'vault', date: '2026-11-03', amountCents: -777, description: 'typed', type: 'transaction' }, { id: 'c1', accountId: 'vault', date: '2026-11-02', amountCents: 300, description: 'fix', type: 'correction' }]);
  const v = acc(BAL.check(data, { vault: vfile() }), 'vault');
  check('typed entries and corrections do not cause a mismatch; they are counted and added up separately', v.status === 'ok' && v.others.count === 2 && v.others.netCents === -477, snap(v.others));
  const later = mk([{ id: 't2', accountId: 'vault', date: '2026-12-25', amountCents: -100, description: 'typed later', type: 'transaction' }]);
  check('typed entries dated after the file are not counted', acc(BAL.check(later, { vault: vfile() }), 'vault').others.count === 0);
  const other = mk([{ id: 't3', accountId: 'flex', date: '2026-11-03', amountCents: -100, description: 'typed', type: 'transaction' }]);
  check('typed entries of another account are not counted here', acc(BAL.check(other, { vault: vfile() }), 'vault').others.count === 0);
  const l = BAL.lines(BAL.check(data, { vault: vfile() }))[0];
  check('the line says so in words, numbers only', /matches the bank on all 2 days/.test(l) && /2 entries of yours not in the bank yet \(-\$4\.77 in total\)/.test(l) && !/typed|fix/.test(l), l);
  const one = BAL.lines(BAL.check(mk([{ id: 't1', accountId: 'vault', date: '2026-11-03', amountCents: -777, description: 'typed', type: 'transaction' }]), { vault: vfile() }))[0];
  check('one typed entry reads singular', /1 entry of yours/.test(one), one);
}
// skipping, unavailable, openings, closed, missing
{
  const data = mk();
  const sk = acc(BAL.check(data, { vault: vfile() }, { skip: new Set(['vault']) }), 'vault');
  check('an account with undecided items is skipped, with the reason', sk.status === 'skipped' && sk.days === 0 && /waiting for your decision/.test(sk.reason));
  check('a skip set for another account changes nothing', acc(BAL.check(data, { vault: vfile() }, { skip: new Set(['flex']) }), 'vault').status === 'ok');
  check('skip of the wrong type is ignored', acc(BAL.check(data, { vault: vfile() }, { skip: ['vault'] }), 'vault').status === 'ok');
  const noBal = acc(BAL.check(data, { vault: B.parseBankCsv(vaultCsv([['11/03/2026', -5, 'C'], ['11/02/2026', -10, 'A']])) }), 'vault');
  check('a file with no running balance cannot be checked, and says so', noBal.status === 'unavailable' && /no running balance/.test(noBal.reason));
  const late = mk(); late.accounts[0].openingDate = '2026-11-03';
  const ls = acc(BAL.check(late, { vault: vfile() }), 'vault');
  check('days before the account starts are not compared (the ledger does not count them)', ls.days === 1 && ls.status === 'mismatch', snap(ls));
  const closed = mk(); closed.accounts[0].closed = true;
  check('a closed account is unavailable', acc(BAL.check(closed, { vault: vfile() }), 'vault').status === 'unavailable');
  const gone = mk(); gone.accounts = gone.accounts.filter((a) => a.id !== 'vault');
  check('an account that is not in the file is unavailable', /not in the file/.test(acc(BAL.check(gone, { vault: vfile() }), 'vault').reason));
  check('a file that was not given is simply not in the answer', BAL.check(data, {}).accounts.length === 0 && BAL.check(data, null).accounts.length === 0);
  const sofi = B.parseBankCsv(sofiCsv([['2026-11-02', -10, 'A', 990]]));
  const fd = mk(); fd.transactions.push(bk(1, 'flex', '2026-11-02', -1000, 'A'));
  fd.accounts[1].openingCents = 100000;
  check('flex and funds files (SoFi layout) are compared the same way', acc(BAL.check(fd, { flex: sofi }), 'flex').status === 'ok' && acc(BAL.check(fd, { funds: sofi }), 'funds').status === 'mismatch');
}
// cards
{
  const cd = mk(); cd.transactions.push(bk(1, 'cc', '2026-11-05', -3000, 'SHOP'), bk(2, 'cc', '2026-11-20', 1000, 'PAY'));
  const cfile = B.parseBankCsv(cardCsv([['11/20/2026', 10, 'PAY'], ['11/05/2026', -30, 'SHOP']]));
  const ok = acc(BAL.check(cd, { freedom: cfile }, { cardOwed: { cc: 2000 } }), 'cc');
  check('card: the amount you owe matches the ledger', ok.status === 'ok' && ok.kind === 'card' && ok.owedCents === 2000, snap(ok));
  const bad = acc(BAL.check(cd, { freedom: cfile }, { cardOwed: { cc: 2500 } }), 'cc');
  check('card: a different amount is a mismatch with the difference (ledger minus what you said)', bad.status === 'mismatch' && bad.first.ledgerCents === 2000 && bad.first.bankCents === 2500 && bad.first.diffCents === -500, snap(bad));
  check('card: no amount given means no card check at all', BAL.check(cd, { freedom: cfile }, {}).accounts.length === 0 && BAL.check(cd, { freedom: cfile }, { cardOwed: {} }).accounts.length === 0);
  check('card: a card with no file is not checked', BAL.check(cd, {}, { cardOwed: { cc: 2000 } }).accounts.length === 0);
  check('card: an amount that is not whole cents is refused politely', acc(BAL.check(cd, { freedom: cfile }, { cardOwed: { cc: 20.5 } }), 'cc').status === 'unavailable' && acc(BAL.check(cd, { freedom: cfile }, { cardOwed: { cc: '2000' } }), 'cc').status === 'unavailable');
  check('card: zero owed is a real amount', acc(BAL.check(cd, { freedom: cfile }, { cardOwed: { cc: 0 } }), 'cc').status === 'mismatch' && acc(BAL.check(mk(), { freedom: cfile }, { cardOwed: { cc: 0 } }), 'cc').status === 'ok');
  check('card: skipped when it still has undecided items', acc(BAL.check(cd, { freedom: cfile }, { cardOwed: { cc: 2000 }, skip: new Set(['cc']) }), 'cc').status === 'skipped');
  check('card: a closed or unknown card is unavailable', (() => { const c = JSON.parse(JSON.stringify(cd)); c.accounts.find((a) => a.id === 'cc').closed = true; return acc(BAL.check(c, { freedom: cfile }, { cardOwed: { cc: 2000 } }), 'cc').status === 'unavailable'; })());
  const lateRow = B.parseBankCsv(cardCsv([['11/05/2026', -30, 'SHOP'], ['11/20/2026', 10, 'PAY'], ['11/02/2026', -1, 'OLDER LAST LISTED']]));
  const cd2 = JSON.parse(JSON.stringify(cd)); cd2.transactions.push(bk(3, 'cc', '2026-11-02', -100, 'OLDER LAST LISTED'));
  check('card: the date used is the LATEST date in the file, not the last row listed', acc(BAL.check(cd2, { freedom: lateRow }, { cardOwed: { cc: 2100 } }), 'cc').status === 'ok');
  const typed = JSON.parse(JSON.stringify(cd)); typed.transactions.push({ id: 't1', accountId: 'cc', date: '2026-11-10', amountCents: -500, description: 'typed', type: 'transaction' });
  const tc = acc(BAL.check(typed, { freedom: cfile }, { cardOwed: { cc: 2000 } }), 'cc');
  check('card: typed entries are left out of the comparison and counted separately', tc.status === 'ok' && tc.others.count === 1 && tc.others.netCents === -500);
  const ln = BAL.lines(BAL.check(cd, { freedom: cfile }, { cardOwed: { cc: 2000 } }))[0], lb = BAL.lines(BAL.check(cd, { freedom: cfile }, { cardOwed: { cc: 2500 } }))[0];
  check('card lines: ok reads "you owe ... - matches", a mismatch gives both numbers', /you owe \$20\.00 - matches/.test(ln) && /ledger says you owe \$20\.00 but you said \$25\.00 \(off by -\$5\.00\)/.test(lb), ln + ' | ' + lb);
}
// the order of the rows in the file does not matter for first and last
{
  const odd = B.parseBankCsv(vaultCsv([['11/03/2026', -5, 'C', 1035], ['11/02/2026', -10, 'A', 990], ['11/04/2026', 1, 'D', 1036]]));
  const d = mk(); d.transactions = [bk(1, 'vault', '2026-11-02', -900, 'A'), bk(2, 'vault', '2026-11-03', -500, 'C'), bk(3, 'vault', '2026-11-04', 100, 'D')];
  const v = acc(BAL.check(d, { vault: odd }), 'vault');
  check('rows listed in an odd order: first is still the earliest wrong day and last the latest', v.status === 'mismatch' && v.mismatchDays === 3 && v.first.date === '2026-11-02' && v.last.date === '2026-11-04', snap(v));
}
// lines
{
  const t = mk(); t.transactions[1].amountCents = 5100;
  const l = BAL.lines(BAL.check(t, { vault: vfile() }))[0];
  check('a mismatch line has the counts and the amounts', /DIFFERS from the bank on 1 of 2 days \(first 2026-11-03 by \$1\.00, latest 2026-11-03 by \$1\.00\)/.test(l), l);
  check('a skipped line says it was not checked', /balance not checked - some of its rows are waiting/.test(BAL.lines(BAL.check(mk(), { vault: vfile() }, { skip: new Set(['vault']) }))[0]));
  check('money: negatives and cents', BAL.money(-5) === '-$0.05' && BAL.money(123456) === '$1234.56' && BAL.money(0) === '$0.00');
  check('lines of junk is an empty list', BAL.lines(null).length === 0 && BAL.lines({}).length === 0 && BAL.lines({ accounts: 5 }).length === 0);
}

// ---------- L3 a real rebuild proves out ----------
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bbal-')), w = (n, t) => fs.writeFileSync(path.join(tmp, n), t);
  const vrows = [['11/27/2026', -20, 'ROW TWO', 980], ['11/26/2026', 200, 'ROW ONE', 1000]];
  w('vault.csv', vaultCsv(vrows)); w('flex.csv', sofiCsv([['2026-11-25', 100, 'F1', 100]])); w('funds.csv', sofiCsv([['2026-11-26', 300, 'D1', 300]]));
  w('freedom.csv', cardCsv([['11/20/2026', -30, 'SHOP ONE']])); w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-20,2026-11-21,6344,SHOP TWO,Merchandise,15.00,\n');
  const li = D.loadInputs(tmp, { freedom: 3000, savor: 1500 });
  const base = { schemaVersion: 2, accounts: ['vault', 'flex', 'funds', 'cc', 'cc2', 'brex'].map((id) => Object.assign(acct(id, { vault: 'bank', flex: 'bank', funds: 'savings', cc: 'credit_card', cc2: 'credit_card', brex: 'receivable' }[id]), { role: { vault: 'vault', flex: 'flex', funds: 'funds' }[id] || 'none' })), transactions: [] };
  const rb = D.rebuild(base, li.inputs).data;
  const parsed = {}; for (const [f] of I.FILES) parsed[f] = B.parseBankCsv(fs.readFileSync(path.join(tmp, f + '.csv'), 'utf8'));
  const r = BAL.check(rb, parsed, { cardOwed: { cc: 3000, cc2: 1500 } });
  check('L3 right after a rebuild every account matches the bank, and both cards match what was said', r.accounts.length === 5 && r.accounts.every((a) => a.status === 'ok'), snap(r.accounts.map((a) => [a.accountId, a.status])));
  const wrong = BAL.check(rb, parsed, { cardOwed: { cc: 3000, cc2: 1600 } });
  check('L3 one wrong card amount shows up on that card only', wrong.accounts.filter((a) => a.status === 'mismatch').length === 1 && acc(wrong, 'cc2').status === 'mismatch');
  fs.rmSync(tmp, { recursive: true });
}

// ---------- L4 size and speed ----------
{
  const N = 800, entries = [], rows = [];
  let bal = 100000;
  for (let i = 0; i < N; i++) { const d = new Date(Date.UTC(2024, 0, 1 + i)); const ds = d.toISOString().slice(0, 10); const amt = -(1 + (i % 50)); bal += amt * 100; entries.push(bk(i + 1, 'vault', ds, amt * 100, 'R' + i)); rows.push([ds.slice(5, 7) + '/' + ds.slice(8, 10) + '/' + ds.slice(0, 4), amt, 'R' + i, bal / 100]); }
  const data = { schemaVersion: 2, accounts: [acct('vault', 'bank', '2024-01-01', 100000)], transactions: entries };
  const parsed = { vault: B.parseBankCsv(vaultCsv(rows.slice().reverse())) };
  const t0 = Date.now(), r = BAL.check(data, parsed), ms = Date.now() - t0;
  check('L4 800 rows over 800 days checked, fast, all ok', acc(r, 'vault').status === 'ok' && acc(r, 'vault').days === N && ms < 10000, ms + ' ms');
  check('L4 the same input twice gives the same answer', snap(BAL.check(data, parsed)) === snap(r));
  const bad = JSON.parse(JSON.stringify(data)); bad.transactions[400].amountCents -= 100;
  const b = acc(BAL.check(bad, parsed), 'vault');
  check('L4 one wrong entry in the middle: the mismatch starts on that day and runs to the end', b.status === 'mismatch' && b.mismatchDays === N - 400 && b.first.date === bad.transactions[400].date, snap([b.mismatchDays, b.first && b.first.date]));
  check('L4 100 repeated runs on a small file never drift', (() => { const base = snap(BAL.check(mk(), { vault: vfile() })); for (let i = 0; i < 100; i++) if (snap(BAL.check(mk(), { vault: vfile() })) !== base) return false; return true; })());
}

// ---------- L5 hostile input ----------
{
  const junk = [null, undefined, 'x', 5, [], {}, true];
  for (const j of junk) {
    let threw = false; try { BAL.check(j, j, j); BAL.lines(BAL.check(j, j, j)); BAL.lines(j); } catch (e) { threw = true; }
    check('L5 ' + snap(j) + ' everywhere never crashes', !threw);
  }
  const weird = mk([null, 5, 'x', { id: 'q', accountId: 'vault', source: 'bank', amountCents: 'a', date: 5 }, { id: 'r', accountId: 'vault', source: 'bank', amountCents: 1.5, date: '2026-11-03' }]);
  check('L5 broken entries are ignored and the rest still checks', (() => { try { const v = acc(BAL.check(weird, { vault: vfile() }), 'vault'); return v && (v.status === 'ok' || v.status === 'mismatch'); } catch (e) { return false; } })());
  const junkRows = { vault: { rows: [null, 5, 'x', { date: 'nope', balanceCents: 5 }, { date: '2026-11-03', balanceCents: 1.5 }, { date: '2026-11-03', balanceCents: 103500 }] } };
  check('L5 broken rows in the file are ignored, never a crash', (() => { try { const v = acc(BAL.check(mk(), junkRows), 'vault'); return v.status === 'ok' && v.days === 1; } catch (e) { return false; } })());
  check('L5 a file whose rows are not a list is ignored, never a crash', (() => { try { const r = BAL.check(mk(), { vault: { rows: 'x' }, freedom: { rows: 5 } }, { cardOwed: { cc: 0 } }); return r.accounts.length === 0; } catch (e) { return false; } })());
  check('L5 broken rows in a card file are ignored, never a crash', (() => { try { const r = BAL.check(mk(), { freedom: { rows: [null, 5, 'x', { date: 'nope' }, { date: '2026-11-20' }] } }, { cardOwed: { cc: 0 } }); return r.accounts.length === 1 && r.accounts[0].status === 'ok'; } catch (e) { return false; } })());
  check('L5 options of the wrong type are ignored', BAL.check(mk(), { vault: vfile() }, 'x').accounts.length === 1 && BAL.check(mk(), { vault: vfile() }, { cardOwed: 'x' }).accounts.length === 1);
}

console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);