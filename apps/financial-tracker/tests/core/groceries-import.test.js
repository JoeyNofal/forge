const A = require('../../bankapply.js'), U = require('../../bankundo.js');
let passed = 0, total = 0;
function check(name, ok) { total++; if (ok) passed++; else console.log('FAIL', name); }

const make = (groceries) => Object.assign({
  schemaVersion: 2,
  accounts: [{ id: 'cc', name: 'Card', kind: 'credit_card', role: 'none', openingCents: 0, openingDate: '2024-09-01', closed: false }],
  transactions: [{ id: 'cc-1', accountId: 'cc', date: '2024-10-02', description: 'x', amountCents: -2000, type: 'transaction', category: 'Shopping' }],
}, groceries ? { groceries } : {});
const run = (data) => A.apply(data, {}, {}, { today: '2025-01-15' });

const r = run(make());
check('L1 import fills the month', r.ok && r.changed && r.data.groceries['2024-10'] === 20);
check('L1 the change is listed', r.groceries.length === 1 && r.groceries[0].from === 0 && r.groceries[0].to === 20);
check('L2 summary counts it', A.summarize(r).includes('Grocery months filled: 1'));
check('L2 a second run changes nothing', run(r.data).changed === false);

const u = U.undo(r.data);
check('L1 undo removes the filled month', u.ok && !('2024-10' in u.data.groceries));

const high = run(make({ '2024-10': 99 }));
check('L5 a higher saved number stays', high.changed === false && high.data.groceries['2024-10'] === 99);

const low = run(make({ '2024-10': 5 }));
check('L2 a lower number is raised', low.data.groceries['2024-10'] === 20);
check('L2 undo puts the old number back', U.undo(low.data).data.groceries['2024-10'] === 5);

const edited = run(make());
edited.data.groceries['2024-10'] = 50;
check('L5 undo leaves a number you changed since', U.undo(edited.data).data.groceries['2024-10'] === 50);

const html = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'index.html'), 'utf8');
check('L2 the screen uses this average', html.includes('<script src="core/groceries.js"></script>') && html.includes('FTGroceries.average(App.data.groceries'));

console.log(`${passed}/${total} passed`);
process.exit(passed === total ? 0 : 1);