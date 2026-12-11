// Run:  node bankbuild-carddates.test.js     (from apps/financial-tracker)
// A card file is listed by POSTING date but each row's date is its TRANSACTION date, so the newest-listed row
// can have an older date than another row. The end-of-file proof must use the latest DATE, not the last row.
const fs = require('fs'), path = require('path'), os = require('os');
const D = require('./bankbuild.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-'));
const w = (n, t) => fs.writeFileSync(path.join(tmp, n), t);
w('vault.csv', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,11/27/2026,"Zelle payment to ALEX EXAMPLE 99999999999",-20.00,X,980.00,,\nCREDIT,11/26/2026,"PAYROLL EXAMPLE CO",200.00,ACH_CREDIT,1000.00,,\n');
w('flex.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,SOFI ROW A,X,-10,90,Posted\n2026-11-25,SOFI ROW B,X,100,100,Posted\n');
w('funds.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-26,DEP,X,300,300,Posted\n');
// Chase card: listed newest POSTED first. The first listed row has the OLDEST transaction date.
w('freedom.csv', 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/14/2026,11/18/2026,SHOP LATE POST,Shopping,Sale,-9.00,\n11/17/2026,11/17/2026,SHOP B,Groceries,Sale,-30.00,\n11/10/2026,11/10/2026,Payment Thank You-Mobile,,Payment,100.00,\n11/05/2026,11/05/2026,SHOP A,Shopping,Sale,-70.00,\n');
// Capital One: same situation. Newest posted listed first, with an older transaction date than the row below it.
w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-16,2026-11-20,6344,SHOP LATE POST,Merchandise,5.00,\n2026-11-19,2026-11-19,6344,SHOP Y,Dining,20.00,\n2026-11-10,2026-11-10,6344,SHOP X,Merchandise,30.00,\n');
const acct = (id, name, kind, role) => ({ id, name, kind, role, openingCents: 12345, openingDate: '2026-02-02', closed: false });
const mk = () => ({ schemaVersion: 2, settings: {}, accounts: [acct('vault', 'VAULT', 'bank', 'vault'), acct('flex', 'FLEX', 'bank', 'flex'), acct('funds', 'FUNDS', 'savings', 'funds'), acct('cc', 'FREEDOM', 'credit_card', 'none'), acct('cc2', 'SAVOR', 'credit_card', 'none'), acct('car_loan', 'Car Loan', 'loan', 'none'), acct('brex', 'BREX', 'receivable', 'none')], transactions: [] });

// freedom: payment 100.00 on 11-10 (zero after), then -30 and -9 => owes 39.00; savor from nothing: -30 -20 -5 => owes 55.00
const p = D.preview(mk(), tmp, { freedom: 3900, savor: 5500 }, {});
check('the proof passes even though the last row listed does not have the latest date', !p.error && p.proof.ok, JSON.stringify(p.error || p.proof.accounts.filter((a) => a.endOk === false).map((a) => a.name)));
check('both cards end exactly where you said (39.00 and 55.00) on the latest transaction date', L.balanceCents(p.data, 'cc', '2026-11-17') === 3900 && L.balanceCents(p.data, 'cc2', '2026-11-19') === 5500);
check('the preview says OK for both cards, not WRONG', /ends owing \$39\.00: OK/.test(D.render(p)) && /ends owing \$55\.00: OK/.test(D.render(p)) && !/WRONG/.test(D.render(p)), D.render(p));
const z = D.preview(mk(), tmp, {}, { zeroAfter: { freedom: 'last-payment', savor: '2026-05-28' } });
check('the same with --owed-zero-after (39.00 and 55.00)', !z.error && z.proof.ok && /ends owing \$39\.00: OK/.test(D.render(z)) && /ends owing \$55\.00: OK/.test(D.render(z)), D.render(z));
// A card amount that does not match the file must still be caught: force a ledger that disagrees with the stated amount.
const bad = D.preview(mk(), tmp, { freedom: 3900, savor: 5500 }, {});
bad.data.transactions = bad.data.transactions.filter((t) => !(t.accountId === 'cc2' && /SHOP LATE/.test(t.bankText || '')));
const pr = D.prove(bad.data, bad.inputs);
check('prove() still reports WRONG when the ledger really disagrees with the stated amount', pr.ok === false && pr.accounts.find((a) => a.id === 'cc2').endOk === false);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);