// Run:  node bankopen-zero.test.js     (from apps/financial-tracker)
// --owed-zero-after: assume a card was paid down to exactly $0 right after a payment day (or the last payment),
// and work out what is owed now from the rows after it. Made-up data only.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const O = require('./bankopen.js'), D = require('./bankbuild.js'), B = require('./bankcsv.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const r = (date, amountCents, o) => Object.assign({ line: 2, date, postDate: null, amountCents, description: 'd', category: null, type: null, balanceCents: null, status: null }, o || {});

// ---------- isPaymentRow ----------
check('a credit with type Payment is a payment', O.isPaymentRow(r('2026-11-10', 10000, { type: 'Payment' })));
check('a credit in category Payment/Credit is a payment', O.isPaymentRow(r('2026-11-10', 5000, { category: 'Payment/Credit' })));
check('a credit whose description says PYMT is a payment (any case)', O.isPaymentRow(r('2026-11-10', 5000, { description: 'CAPITAL ONE mobile pymt' })));
check('a refund (Return) is not a payment', !O.isPaymentRow(r('2026-11-10', 500, { type: 'Return', description: 'SHOP' })));
check('a charge is never a payment, even with the word in it', !O.isPaymentRow(r('2026-11-10', -500, { type: 'Payment' })) && !O.isPaymentRow(r('2026-11-10', 0, { type: 'Payment' })));
check('junk rows are never payments and never throw', [null, undefined, 5, 'x', {}, { amountCents: 'x', type: 'Payment' }, { amountCents: 1.5, type: 'Payment' }].every((x) => O.isPaymentRow(x) === false));

// ---------- parseZeroAfter ----------
const pz = O.parseZeroAfter(['--owed-zero-after', 'freedom=last-payment', '--owed-zero-after', 'savor=2026-11-15']);
check('last-payment and a real date are accepted', pz.freedom === 'last-payment' && pz.savor === '2026-11-15' && !pz.__bad);
for (const bad of ['freedom=', 'freedom', '=last-payment', 'freedom=yesterday', 'freedom=2026-13-01', 'freedom=2026-02-30', 'freedom=2026-1-5', 'freedom=2026-11-15x', 'Freedom=last-payment']) {
  check('refused: ' + bad, !!O.parseZeroAfter(['--owed-zero-after', bad]).__bad);
}
check('a missing value is refused', !!O.parseZeroAfter(['--owed-zero-after']).__bad);
check('leap day 2028-02-29 is a date, 2027-02-29 is not', !O.parseZeroAfter(['--owed-zero-after', 'a=2028-02-29']).__bad && !!O.parseZeroAfter(['--owed-zero-after', 'a=2027-02-29']).__bad);
check('century leap rule: 2000-02-29 is a date, 2100-02-29 is not', !O.parseZeroAfter(['--owed-zero-after', 'a=2000-02-29']).__bad && !!O.parseZeroAfter(['--owed-zero-after', 'a=2100-02-29']).__bad);
check('nothing given means an empty answer', Object.keys(O.parseZeroAfter(['--owed', 'freedom=0'])).length === 0);

// ---------- owedFromZeroAfter ----------
const rows = [r('2026-11-16', 500), r('2026-11-15', -2000), r('2026-11-12', -3000), r('2026-11-10', 10000, { type: 'Payment' }), r('2026-11-05', -7000)];
let z = O.owedFromZeroAfter(rows, 'last-payment');
check('owed now = charges minus credits after the last payment (45.00)', z.owedCents === 4500 && z.afterDate === '2026-11-10' && z.rowsAfter === 3 && z.auto === true, JSON.stringify(z));
check('works with the rows in any order', O.owedFromZeroAfter(rows.slice().reverse(), 'last-payment').owedCents === 4500);
check('with several payments the NEWEST one is used', O.owedFromZeroAfter(rows.concat([r('2026-11-13', 100, { type: 'Payment' })]), 'last-payment').afterDate === '2026-11-13');
check('a row on the payment day itself counts as paid, not as owed', O.owedFromZeroAfter(rows.concat([r('2026-11-10', -999)]), 'last-payment').owedCents === 4500);
z = O.owedFromZeroAfter(rows, '2026-11-12');
check('an explicit date works (owe 15.00 after 2026-11-12)', z.owedCents === 1500 && z.rowsAfter === 2 && z.auto === false);
check('credits after the date can leave you in credit (negative owed)', O.owedFromZeroAfter([r('2026-11-10', 100, { type: 'Payment' }), r('2026-11-11', 700)], 'last-payment').owedCents === -700);
check('nothing after the payment means owed is exactly 0 (never -0)', Object.is(O.owedFromZeroAfter([r('2026-11-10', 100, { type: 'Payment' })], 'last-payment').owedCents, 0) && Object.is(O.owedFromZeroAfter(rows, '2026-11-16').owedCents, 0));
check('a date before the first row means everything is owed from nothing', O.owedFromZeroAfter(rows, '2026-01-01').owedCents === -(500 - 2000 - 3000 + 10000 - 7000));
check('a date after the last row is refused', !!O.owedFromZeroAfter(rows, '2026-11-17').error);
check('no payment in the file is refused with a hint', /no payment row found/.test(O.owedFromZeroAfter([r('2026-11-10', -100)], 'last-payment').error || ''));
check('no rows and bad specs are refused', !!O.owedFromZeroAfter([], 'last-payment').error && !!O.owedFromZeroAfter(rows, 'soon').error && !!O.owedFromZeroAfter(rows, undefined).error);

// ---------- cardOpening ----------
const co = O.cardOpening(rows, 'freedom', {}, { freedom: 'last-payment' });
check('the opening works out so that exactly 0 is owed after the payment day (30.00 at the start)', co.openingCents === 3000 && co.endCents === 4500 && co.assumed.afterDate === '2026-11-10' && co.assumed.rowsAfter === 3 && co.assumed.auto === true, JSON.stringify(co));
check('both --owed and --owed-zero-after for one card is refused', /not both/.test(O.cardOpening(rows, 'freedom', { freedom: 0 }, { freedom: 'last-payment' }).error));
check('neither is refused with the old message (so the old hint still works)', O.cardOpening(rows, 'freedom', {}, {}).error === 'needs --owed' && O.cardOpening(rows, 'freedom', undefined, undefined).error === 'needs --owed');
check('--owed alone behaves exactly as before', (() => { const a = O.cardOpening(rows, 'freedom', { freedom: 4500 }, {}), b = O.openingFromOwed(rows, 4500); return JSON.stringify(a) === JSON.stringify(b); })());
check('a different card name is not affected by another card\'s setting', O.cardOpening(rows, 'savor', { savor: 0 }, { freedom: 'last-payment' }).endCents === 0);

// ---------- made-up CSV folder ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bzero-'));
const w = (n, t) => fs.writeFileSync(path.join(tmp, n), t);
w('vault.csv', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,11/27/2026,"Zelle payment to ALEX EXAMPLE 99999999999",-20.00,X,980.00,,\nDEBIT,11/26/2026,"Payment to Chase card ending in 1111 11/26",-50.00,LOAN_PMT,1000.00,,\nCREDIT,11/26/2026,"PAYROLL EXAMPLE CO",200.00,ACH_CREDIT,1050.00,,\n');
w('flex.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,SOFI ROW A,X,-10,90,Posted\n2026-11-25,SOFI ROW B,X,100,100,Posted\n');
w('funds.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-26,DEP,X,300,300,Posted\n');
w('freedom.csv', 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/16/2026,11/16/2026,CREDIT SHOP,Shopping,Return,5.00,\n11/15/2026,11/15/2026,SHOP C,Food & Drink,Sale,-20.00,\n11/12/2026,11/12/2026,SHOP B,Groceries,Sale,-30.00,\n11/10/2026,11/10/2026,Payment Thank You-Mobile,,Payment,100.00,\n11/05/2026,11/05/2026,SHOP A,Shopping,Sale,-70.00,\n');
w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-18,2026-11-18,6344,SHOP Z,Merchandise,12.34,\n2026-11-15,2026-11-15,6344,CAPITAL ONE MOBILE PYMT,Payment/Credit,,50.00\n2026-11-14,2026-11-14,6344,SHOP Y,Dining,20.00,\n2026-11-10,2026-11-10,6344,SHOP X,Merchandise,30.00,\n');
const acct = (id, name, kind, role) => ({ id, name, kind, role, openingCents: 12345, openingDate: '2026-02-02', closed: false });
const mk = () => ({ schemaVersion: 2, settings: {}, accounts: [acct('vault', 'VAULT', 'bank', 'vault'), acct('flex', 'FLEX', 'bank', 'flex'), acct('funds', 'FUNDS', 'savings', 'funds'), acct('cc', 'FREEDOM', 'credit_card', 'none'), acct('cc2', 'SAVOR', 'credit_card', 'none'), acct('car_loan', 'Car Loan', 'loan', 'none'), acct('brex', 'BREX', 'receivable', 'none')], transactions: [] });
const data = mk(), before = JSON.stringify(data);
const zero = { freedom: 'last-payment', savor: 'last-payment' };

const an = O.analyze(tmp, {}, zero), fr = an.find((x) => x.name === 'freedom'), sv = an.find((x) => x.name === 'savor');
check('analyze: both cards are worked out (45.00 and 12.34 owed now)', !fr.error && !sv.error && fr.endCents === 4500 && sv.endCents === 1234, JSON.stringify([fr.error, sv.error]));
check('analyze: the opening amounts are 30.00 and 0.00 (the second card started at nothing and was paid exactly)', fr.openingCents === 3000 && sv.openingCents === 0);
check('the report says what was assumed and which date', /assumes you owed \$0 right after the last payment on 2026-11-10; the 3 row\(s\) since then add up to what you owe now: \$45\.00/.test(O.render(fr)) && /on 2026-11-15; the 1 row\(s\)/.test(O.render(sv)), O.render(fr));
check('analyze with an old-style --owed is unchanged', (() => { const x = O.analyze(tmp, { freedom: 4500, savor: 1234 }, {}); return x.find((q) => q.name === 'freedom').openingCents === 3000 && !x.find((q) => q.name === 'freedom').assumed && /worked out from: you owe \$45\.00 as of 2026-11-16/.test(O.render(x.find((q) => q.name === 'freedom'))); })());
check('the missing-number message now offers both ways', /--owed-zero-after freedom=last-payment/.test(O.render(O.analyze(tmp, {}, {}).find((q) => q.name === 'freedom'))));

// ---------- the real rebuild ----------
const p = D.preview(data, tmp, {}, { zeroAfter: zero });
check('rebuild preview: no error and the proof is ALL OK', !p.error && p.proof.ok, JSON.stringify(p.error || p.proof.problems));
const bal = (acc, day) => L.balanceCents(p.data, acc, day);
check('the card balances are EXACTLY 0 owed on the payment days (the assumption holds in the rebuilt file)', bal('cc', '2026-11-10') === 0 && bal('cc2', '2026-11-15') === 0);
check('and they end at what is owed now (45.00 and 12.34)', bal('cc', '2099-01-01') === 4500 && bal('cc2', '2099-01-01') === 1234);
check('the rebuilt file is valid and the input was never changed', L.validate(p.data).length === 0 && JSON.stringify(data) === before);
const t = D.render(p);
check('the preview text says "ends owing $45.00: OK" and explains the assumption for both cards', /ends owing \$45\.00: OK/.test(t) && /ends owing \$12\.34: OK/.test(t) && /assumed \$0 owed right after the last payment on 2026-11-10/.test(t) && /assumed \$0 owed right after the last payment on 2026-11-15/.test(t), t);
const q = D.preview(mk(), tmp, { freedom: 4500, savor: 1234 }, {});
check('giving those two numbers with --owed gives the very same file', JSON.stringify(q.data.transactions) === JSON.stringify(p.data.transactions) && JSON.stringify(q.data.accounts) === JSON.stringify(p.data.accounts));
check('--owed output has no assumption lines', !/assumed \$0/.test(D.render(q)));
const e = D.preview(mk(), tmp, {}, { zeroAfter: { freedom: '2026-11-12', savor: 'last-payment' } });
check('an explicit date for one card works (owe 15.00; exactly 0 on that day)', !e.error && e.proof.ok && L.balanceCents(e.data, 'cc', '2026-11-12') === 0 && L.balanceCents(e.data, 'cc', '2099-01-01') === 1500 && /assumed \$0 owed right after 2026-11-12/.test(D.render(e)));
const m2 = D.preview(mk(), tmp, { freedom: 4500 }, { zeroAfter: { savor: 'last-payment' } });
check('one card by --owed and the other by zero-after in the same run', !m2.error && m2.proof.ok && L.balanceCents(m2.data, 'cc2', '2099-01-01') === 1234);
check('both for the same card is refused with a clear message', /not both/.test(D.preview(mk(), tmp, { freedom: 0 }, { zeroAfter: { freedom: 'last-payment', savor: 'last-payment' } }).error || ''));
check('a card with no setting at all is still refused (never guessed)', /needs --owed/.test(D.preview(mk(), tmp, {}, { zeroAfter: { savor: 'last-payment' } }).error || ''));
check('a date after the end of the file is refused', /after the last row/.test(D.preview(mk(), tmp, {}, { zeroAfter: { freedom: '2026-12-31', savor: 'last-payment' } }).error || ''));

// ---------- command line ----------
const run = (args) => cp.spawnSync(process.execPath, [path.join(__dirname, 'bankbuild.js')].concat(args), { encoding: 'utf8' });
const base = path.join(tmp, 'base.json'); fs.writeFileSync(base, JSON.stringify(data));
const common = [base, tmp];
let x = run(common.concat(['--owed-zero-after', 'freedom=last-payment', '--owed-zero-after', 'savor=last-payment']));
check('CLI: works without any --owed and says PROOF: ALL OK', x.status === 0 && /ends owing \$45\.00: OK/.test(x.stdout) && /PROOF: ALL OK \(preview only/.test(x.stdout), x.stdout.slice(-400) + x.stderr);
const out = path.join(tmp, 'out.json');
x = run(common.concat(['--owed-zero-after', 'freedom=last-payment', '--owed-zero-after', 'savor=last-payment', '--write', out]));
const wf = x.status === 0 && fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
check('CLI: --write saves a valid file whose cards are 0 on the payment days', !!wf && L.validate(wf).length === 0 && L.balanceCents(wf, 'cc', '2026-11-10') === 0 && L.balanceCents(wf, 'cc2', '2026-11-15') === 0, x.stdout.slice(-300));
for (const [args, why, re] of [
  [['--owed-zero-after', 'freedom=soon', '--owed-zero-after', 'savor=last-payment'], 'a bad date word', /Could not read --owed-zero-after/],
  [['--owed-zero-after', 'freedom=', '--owed-zero-after', 'savor=last-payment'], 'a blank value', /Could not read --owed-zero-after/],
  [['--owed-zero-after', 'freedom=2026-02-30', '--owed-zero-after', 'savor=last-payment'], 'an impossible date', /Could not read --owed-zero-after/],
  [['--owed', 'freedom=0', '--owed-zero-after', 'freedom=last-payment', '--owed-zero-after', 'savor=last-payment'], 'both ways for one card', /not both/],
  [['--owed-zero-after', 'savor=last-payment'], 'one card left out', /needs --owed/],
  [['--owed', 'freedom=', '--owed-zero-after', 'savor=last-payment'], 'a blank --owed (never treated as 0)', /Could not read --owed value/]]) {
  const y = run(common.concat(args));
  check('CLI refuses ' + why + ' with a clear message and no stack trace', y.status !== 0 && re.test(y.stdout) && !/at Object|node:internal/.test(y.stdout + y.stderr), y.stdout.slice(0, 200));
}
check('CLI: the date after --owed-zero-after is not mistaken for a file name', (() => { const y = run(['--owed-zero-after', 'freedom=2026-11-12', '--owed-zero-after', 'savor=last-payment', base, tmp]); return y.status === 0 && /assumed \$0 owed right after 2026-11-12/.test(y.stdout); })());
check('CLI: the old command (--owed numbers) works exactly as before', (() => { const y = run(common.concat(['--owed', 'freedom=45', '--owed', 'savor=12.34'])); return y.status === 0 && /ends owing \$45\.00: OK/.test(y.stdout) && !/assumed/.test(y.stdout); })());
check('CLI bankopen: the options may come before the folder name', (() => { const y = cp.spawnSync(process.execPath, [path.join(__dirname, 'bankopen.js'), '--owed-zero-after', 'freedom=last-payment', '--owed-zero-after', 'savor=2026-11-15', tmp], { encoding: 'utf8' }); return y.status === 0 && /assumes you owed/.test(y.stdout) && !/CANNOT WORK OUT/.test(y.stdout); })());
check('CLI bankopen: the read-only report works with zero-after too', (() => { const y = cp.spawnSync(process.execPath, [path.join(__dirname, 'bankopen.js'), tmp, '--owed-zero-after', 'freedom=last-payment', '--owed-zero-after', 'savor=last-payment'], { encoding: 'utf8' }); return y.status === 0 && /assumes you owed \$0 right after the last payment on 2026-11-10/.test(y.stdout) && !/CANNOT WORK OUT/.test(y.stdout); })());

fs.rmSync(tmp, { recursive: true, force: true });
console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);