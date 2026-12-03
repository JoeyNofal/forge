// Run:  node bankloan.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path');
const N = require('./bankloan.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankloan.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 never reads or writes files, the clock or the network', !/require\('fs'\)|writeFile|new Date|Date\.now|http|require\('net'\)/.test(src));
check('L1 no personal names in the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra|progressive|northern indiana/i.test(src));

// ---------- fixtures (made-up) ----------
const acct = (id, kind, role) => ({ id, name: id.toUpperCase(), kind, role, openingCents: 0, openingDate: '2026-01-01', closed: false });
const bank = (id, date, c, acc) => ({ id, accountId: acc || 'vault', date, amountCents: c, description: 'bank ' + id, type: 'transaction', source: 'bank' });
const mk = (txns) => ({ accounts: [acct('vault', 'bank', 'vault'), acct('flex', 'bank', 'flex'), acct('funds', 'savings', 'funds'), acct('car_loan', 'loan', 'none'), acct('brex', 'receivable', 'none')], transactions: txns });
const owed = (d) => L.balanceCents(d, 'car_loan', '2199-12-31');
const P = (date, cents) => ({ loanId: 'car_loan', date, cents });

// ---------- L2 loan payments ----------
let d = mk([bank('b1', '2026-10-29', -250000), bank('b2', '2026-11-06', -250000), { id: 'l1', accountId: 'car_loan', date: '2026-10-29', amountCents: 250000, description: 'Manual Balance Correction', type: 'correction' }]);
const owedBefore = owed(d);
let r = N.applyLoanPayments(d, [P('2026-10-29', 250000)]);
let tl = r.data.transactions;
check('an existing correction on the loan is converted into the payment and linked to the bank row', r.errors.length === 0 && r.applied.length === 1 && r.applied[0].created === false && tl.find((t) => t.id === 'l1').type === 'transfer' && tl.find((t) => t.id === 'l1').linkedId === 'b1' && tl.find((t) => t.id === 'b1').linkedId === 'l1' && tl.find((t) => t.id === 'b1').type === 'transfer');
check('the converted entry says what it was, and the loan balance does not change', tl.find((t) => t.id === 'l1').description === 'Loan payment' && /was a Manual Balance Correction/.test(tl.find((t) => t.id === 'l1').note) && owed(r.data) === owedBefore);
check('both halves share one transferId (the smaller id)', tl.find((t) => t.id === 'l1').transferId === 'b1' && tl.find((t) => t.id === 'b1').transferId === 'b1');
r = N.applyLoanPayments(d, [P('2026-11-06', 250000)]);
tl = r.data.transactions;
const made = tl.find((t) => t.source === 'loan-payment');
check('with no entry on the loan, one is ADDED, dated like the bank row, and linked', r.applied[0].created === true && made.id === 'lp-car_loan-2026-11-06' && made.date === '2026-11-06' && made.amountCents === 250000 && made.accountId === 'car_loan' && made.type === 'transfer' && made.linkedId === 'b2' && tl.find((t) => t.id === 'b2').linkedId === made.id);
check('an added payment lowers what is owed by exactly that amount', owed(r.data) === owedBefore - 250000);
r = N.applyLoanPayments(d, [P('2026-10-29', 250000), P('2026-11-06', 250000)]);
check('both payments together: one converted, one added, the loan ends 2,500.00 lower than the added one alone', r.errors.length === 0 && r.applied.length === 2 && owed(r.data) === owedBefore - 250000 && L.validate(r.data).length === 0);
d = mk([bank('b1', '2026-10-29', -250000), { id: 'l1', accountId: 'car_loan', date: '2026-10-29', amountCents: 250000, description: 'Car loan paid', type: 'transaction' }]);
r = N.applyLoanPayments(d, [P('2026-10-29', 250000)]);
check('an entry that was not a correction keeps its own description', r.data.transactions.find((t) => t.id === 'l1').description === 'Car loan paid' && !r.data.transactions.find((t) => t.id === 'l1').note);
d = mk([bank('b3', '2026-10-30', -250000), bank('b1', '2026-10-28', -250000)]);
r = N.applyLoanPayments(d, [P('2026-10-29', 250000)]);
check('two equally near bank rows: the smaller id wins, the other stays untouched', r.data.transactions.find((t) => t.id === 'b1').linkedId && !r.data.transactions.find((t) => t.id === 'b3').linkedId);
d = mk([bank('b1', '2026-10-26', -250000)]);
check('3 days away is found', N.applyLoanPayments(d, [P('2026-10-29', 250000)]).errors.length === 0);
d = mk([bank('b1', '2026-10-25', -250000)]);
check('4 days away is NOT found: a clear error and nothing is added', (() => { const q = N.applyLoanPayments(d, [P('2026-10-29', 250000)]); return q.errors.length === 1 && /no vault bank row of -\$2500\.00 within 3 days of 2026-10-29/.test(q.errors[0]) && q.data.transactions.length === 1 && q.applied.length === 0; })());
d = mk([bank('b1', '2026-10-29', -250000)]);
r = N.applyLoanPayments(d, [P('2026-10-29', 250000), P('2026-10-29', 250000)]);
check('one bank row cannot pay two payments: the second one is an error', r.applied.length === 1 && r.errors.length === 1);
d = mk([bank('b1', '2026-10-29', -250000, 'flex')]);
check('the money must come out of the paying account (vault), not another', N.applyLoanPayments(d, [P('2026-10-29', 250000)]).errors.length === 1 && N.applyLoanPayments(d, [{ loanId: 'car_loan', date: '2026-10-29', cents: 250000, fromId: 'flex' }]).errors.length === 0);
d = mk([Object.assign(bank('a9', '2026-10-29', -250000), { source: 'tracker' }), bank('b1', '2026-10-29', -250000)]);
check('only rows that came from the bank can be the payment', N.applyLoanPayments(d, [P('2026-10-29', 250000)]).data.transactions.find((t) => t.id === 'b1').linkedId === 'lp-car_loan-2026-10-29' && !N.applyLoanPayments(d, [P('2026-10-29', 250000)]).data.transactions.find((t) => t.id === 'a9').linkedId);
d = mk([bank('b1', '2026-10-29', -250000), { id: 'lp-car_loan-2026-10-29', accountId: 'flex', date: '2026-01-02', amountCents: 5, description: 'x', type: 'transaction' }]);
r = N.applyLoanPayments(d, [P('2026-10-29', 250000)]);
check('an added entry never reuses an id that already exists', new Set(r.data.transactions.map((t) => t.id)).size === 3 && L.validate(r.data).length === 0);
d = mk([bank('b1', '2026-10-29', -250000)]);
check('an unknown loan, a non-loan account, a bad date or a bad amount are clear errors', N.applyLoanPayments(d, [{ loanId: 'nope', date: '2026-10-29', cents: 250000 }]).errors[0].includes('no loan account') && N.applyLoanPayments(d, [{ loanId: 'brex', date: '2026-10-29', cents: 250000 }]).errors[0].includes('no loan account') && /bad loan payment/.test(N.applyLoanPayments(d, [P('2026-13-40', 250000)]).errors[0]) && /bad loan payment/.test(N.applyLoanPayments(d, [P('2026-10-29', 0)]).errors[0]) && /bad loan payment/.test(N.applyLoanPayments(d, [P('2026-10-29', 12.5)]).errors[0]));
const snap = JSON.stringify(d);
N.applyLoanPayments(d, [P('2026-10-29', 250000)]);
check('the input data is never changed', JSON.stringify(d) === snap);
check('no payments, junk payments, or no transaction list never crash', N.applyLoanPayments(d, []).applied.length === 0 && N.applyLoanPayments(d, null).applied.length === 0 && N.applyLoanPayments(d, [null, 5, 'x']).errors.length === 3 && N.applyLoanPayments({ accounts: [acct('car_loan', 'loan', 'none')] }, [P('2026-10-29', 100)]).errors.length === 1);

// ---------- L2 external links ----------
const ent = (id, date, c, type) => ({ id, accountId: 'brex', date, amountCents: c, description: 'brex ' + id, type: type || 'transaction' });
d = mk([ent('e1', '2026-06-25', 9000), ent('e2', '2026-06-30', -40000), ent('e3', '2026-06-02', 200000), bank('v1', '2026-06-25', -9000), bank('v2', '2026-07-02', 40000)]);
r = N.linkExternal(d, 'brex');
const rt = r.data.transactions;
check('lent money out of VAULT and money coming back are linked to the friend account', r.pairs === 2 && rt.find((t) => t.id === 'e1').linkedId === 'v1' && rt.find((t) => t.id === 'v2').linkedId === 'e2' && rt.find((t) => t.id === 'v1').type === 'transfer' && rt.find((t) => t.id === 'e2').type === 'transfer');
check('an entry with no bank row (the opening balance) is left alone and reported', r.left.length === 1 && r.left[0].id === 'e3' && !rt.find((t) => t.id === 'e3').linkedId);
check('the linked file is valid and the friend account balance is unchanged', L.validate(r.data).length === 0 && L.balanceCents(r.data, 'brex', '2199-12-31') === L.balanceCents(d, 'brex', '2199-12-31'));
d = mk([ent('e1', '2026-06-25', 9000), bank('v1', '2026-06-29', -9000)]);
check('4 days apart is not linked, 3 days is', N.linkExternal(d, 'brex').pairs === 0 && N.linkExternal(mk([ent('e1', '2026-06-25', 9000), bank('v1', '2026-06-28', -9000)]), 'brex').pairs === 1);
check('the same sign is never linked', N.linkExternal(mk([ent('e1', '2026-06-25', 9000), bank('v1', '2026-06-25', 9000)]), 'brex').pairs === 0);
check('corrections are never linked', N.linkExternal(mk([ent('e1', '2026-06-25', 9000, 'correction'), bank('v1', '2026-06-25', -9000)]), 'brex').pairs === 0);
check('only bank rows from the allowed accounts count', N.linkExternal(mk([ent('e1', '2026-06-25', 9000), Object.assign(bank('v1', '2026-06-25', -9000), { source: 'tracker' })]), 'brex').pairs === 0 && N.linkExternal(mk([ent('e1', '2026-06-25', 9000), bank('f1', '2026-06-25', -9000, 'flex')]), 'brex', ['vault']).pairs === 0 && N.linkExternal(mk([ent('e1', '2026-06-25', 9000), bank('f1', '2026-06-25', -9000, 'flex')]), 'brex').pairs === 1);
r = N.linkExternal(mk([ent('e1', '2026-06-25', 9000), bank('v1', '2026-06-22', -9000), bank('v2', '2026-06-25', -9000)]), 'brex');
check('the nearest bank row is chosen', r.pairs === 1 && r.data.transactions.find((t) => t.id === 'e1').linkedId === 'v2' && !r.data.transactions.find((t) => t.id === 'v1').linkedId);
r = N.linkExternal(mk([ent('e1', '2026-06-25', 9000), ent('e2', '2026-06-25', 9000), bank('v1', '2026-06-25', -9000)]), 'brex');
check('one bank row is used once', r.pairs === 1 && r.left.length === 1);
r = N.linkExternal(mk([ent('e1', '2026-06-25', 9000, 'transfer')].map((t) => Object.assign(t, { linkedId: 'zz' })).concat([bank('v1', '2026-06-25', -9000)])), 'brex');
check('an entry that is already linked is left alone', r.pairs === 0);
check('a bank row that is already part of a transfer is never taken', N.linkExternal(mk([ent('e1', '2026-06-25', 9000), Object.assign(bank('v1', '2026-06-25', -9000), { linkedId: 'zz' })]), 'brex').pairs === 0);
check('junk never crashes', N.linkExternal({}, 'brex').pairs === 0 && N.linkExternal({ transactions: [null, 'x', { accountId: 'brex', amountCents: 'a', date: 'zz' }] }, 'brex').pairs === 0 && N.linkExternal(mk([]), 'nope').pairs === 0);

// ---------- L4 size ----------
const big = [];
for (let i = 0; i < 2000; i++) { const day = '2026-0' + (1 + (i % 9)) + '-' + String(1 + (i % 28)).padStart(2, '0'); big.push(ent('e' + i, day, 100 + (i % 500))); big.push(bank('v' + i, day, -(100 + (i % 500)))); }
for (let i = 0; i < 8000; i++) big.push(bank('x' + i, '2026-05-15', 7 + i));
const t0 = Date.now(); r = N.linkExternal(mk(big), 'brex');
check('L4 2,000 entries against 10,000 bank rows link in time and every row is used once', Date.now() - t0 < 20000 && r.pairs === 2000 && new Set(r.data.transactions.map((t) => t.linkedId).filter(Boolean)).size === 4000);

// ---------- L5 extreme ----------
check('L5 an absurd amount does not crash', N.applyLoanPayments(mk([bank('b1', '2026-10-29', -Number.MAX_SAFE_INTEGER)]), [P('2026-10-29', Number.MAX_SAFE_INTEGER)]).applied.length === 1);

console.log(failed === 0 ? passed + '/' + passed + ' passed' : passed + '/' + (passed + failed) + ' passed, ' + failed + ' FAILED');
process.exit(failed === 0 ? 0 : 1);