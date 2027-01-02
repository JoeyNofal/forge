const G = require('../../core/groceries.js');
let passed = 0, total = 0;
function check(name, ok) { total++; if (ok) passed++; else console.log('FAIL', name); }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const accounts = [{ id: 'cc', kind: 'credit_card' }, { id: 'bank', kind: 'bank' }, { id: 'loan', kind: 'loan' }];
const T = (accountId, date, amountCents, category, extra) =>
  Object.assign({ accountId, date, amountCents, category, type: 'transaction' }, extra);
const list = [
  T('cc', '2024-09-25', -1000, 'Groceries'),
  T('cc', '2024-10-02', -2000, 'Shopping'),
  T('cc', '2024-10-03', -3000, 'merchandise'),
  T('cc', '2024-10-04', 500, 'Shopping'),
  T('cc', '2024-10-05', -9999, 'Dining'),
  T('bank', '2024-10-06', -700, undefined, { bankText: 'DEBIT TEST  MART 12' }),
  T('bank', '2024-10-07', -800, undefined, { description: 'OTHER PLACE' }),
  T('bank', '2024-10-08', -400, undefined, { description: 'Test Mart', type: 'transfer' }),
  T('cc', '2024-08-30', -111, 'Groceries'),
  T('cc', '2025-01-20', -222, 'Groceries'),
  T('cc', '2025-01-10', -1500, 'Groceries'),
  T('loan', '2024-10-09', -600, 'Groceries'),
];
const today = '2025-01-15';

const got = G.totalsByMonth(accounts, list, ['test mart'], today);
check('L1 totals by month', same(got, { '2024-09': 1000, '2024-10': 5200, '2025-01': 1500 }));
check('L2 no store list', G.totalsByMonth(accounts, list, [], today)['2024-10'] === 4500);
check('L5 blank and tiny store names are ignored', G.totalsByMonth(accounts, list, ['', 'ot', null], today)['2024-10'] === 4500);
check('L5 refunds never go below zero', same(G.totalsByMonth(accounts, [T('cc', '2024-11-01', 900, 'Groceries')], [], today), { '2024-11': 0 }));
check('L5 nothing at all', same(G.totalsByMonth(undefined, undefined, undefined, today), {}));
check('L5 junk entries are skipped', same(G.totalsByMonth(accounts, [null, T('cc', 'bad', -1, 'Groceries'), T('cc', '2024-10-01', 1.5, 'Groceries'), T('nope', '2024-10-01', -1, 'Groceries')], [], today), {}));

const saved = { '2024-10': 60, '2024-12': 10 };
const m = G.merge(saved, got);
check('L1 higher saved number is kept', m.groceries['2024-10'] === 60);
check('L1 new months are added', m.groceries['2024-09'] === 10 && m.groceries['2025-01'] === 15);
check('L2 untouched month stays', m.groceries['2024-12'] === 10);
check('L2 changes are listed', same(m.changes, [{ month: '2024-09', from: 0, to: 10 }, { month: '2025-01', from: 0, to: 15 }]));
check('L2 higher worked-out number wins', G.merge({ '2024-10': 40 }, got).groceries['2024-10'] === 52);
check('L2 input is not changed', same(saved, { '2024-10': 60, '2024-12': 10 }));
check('L5 a zero total adds no month', same(G.merge({}, { '2024-11': 0 }).groceries, {}));

const avg = G.average({ '2024-09': 70, '2024-10': 300, '2024-11': 300, '2025-01': 5 }, today);
check('L1 Sep 2024 counts by days, current month left out', Math.abs(avg - 300) < 1e-9);
check('L5 empty average', G.average({}, today) === 0 && G.average(undefined, today) === 0);
check('L5 only the current month', G.average({ '2025-01': 50 }, today) === 0);
check('L5 junk is ignored', G.average({ x: 5, '2024-12': 'abc', '2024-11': 20 }, today) === 20);

console.log(`${passed}/${total} passed`);
process.exit(passed === total ? 0 : 1);