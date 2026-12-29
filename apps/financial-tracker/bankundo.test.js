// Run:  node bankundo.test.js
const fs = require('fs'), path = require('path'), os = require('os');
const U = require('./bankundo.js'), R = require('./importrunner.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const s = (v) => JSON.stringify(v);
const acct = (id, kind, role) => ({ id, name: id, kind, role, openingCents: id === 'vault' ? 100000 : 0, openingDate: '2026-10-01', closed: false });
const typed = (id, date, cents) => ({ id, accountId: 'vault', date, amountCents: cents, description: 'typed ' + id, type: 'transaction' });
const base = { schemaVersion: 2, accounts: [acct('vault', 'bank', 'vault'), acct('flex', 'bank', 'flex'), acct('funds', 'savings', 'funds')], transactions: [typed('t1', '2026-10-05', -5400), typed('t2', '2026-10-08', -2000), typed('t3', '2026-10-03', -9900)] };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ftundo-'));
fs.writeFileSync(path.join(dir, 'vault.csv'), 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,10/30/2026,"LATE",-8.00,X,,,\nDEBIT,10/09/2026,"CAFE B",-20.00,X,,,\nDEBIT,10/08/2026,"CAFE A",-20.00,X,,,\nDEBIT,10/06/2026,"MARKET",-45.00,X,,,\nDEBIT,10/01/2026,"FILLER",-7.77,X,,,\n');
const run = (data, decisions) => R.run({ folder: dir, data, decisions, today: '2026-11-30', includeData: true });
const byId = (d) => s(d.transactions.slice().sort((a, b) => (a.id < b.id ? -1 : 1)));

const first = run(base), key = (type) => first.reviews.find((r) => r.type === type).key;
const done = run(base, { [key('near-miss')]: [{ typedId: 't1', action: 'merge', rowIndex: 0 }], [key('ambiguous')]: [{ typedId: 't2', action: 'keep' }], [key('no-bank-row')]: [{ typedId: 't3', action: 'remove' }] });
check('setup: an import that adds, changes, removes and remembers', done.ok && U.describe(done.data).added >= 2 && U.describe(done.data).changed === 1 && U.describe(done.data).removed === 1 && done.data.importChoices.length === 1, s(done.errors) + s(U.describe(done.data)));
const snap = s(done.data), back = U.undo(done.data);
check('undo works and leaves its input alone', back.ok && s(done.data) === snap, s(back.errors));
check('every entry is exactly as before', byId(back.data) === byId(base), byId(back.data));
check('the choice and the record are gone, the file is valid', back.data.importChoices.length === 0 && back.data.importLog.length === 0 && L.validate(back.data).length === 0);
check('nothing more to take back', U.describe(back.data) === null && U.undo(back.data).ok === false && U.undo(back.data).data === back.data);

// your own work after the import
const later = JSON.parse(snap);
later.transactions.push(typed('mine', '2026-11-20', -100));
later.transactions = later.transactions.filter((t) => t.id !== 't1');
const b2 = U.undo(later);
check('an entry you added later stays, one you deleted later stays deleted', b2.ok && b2.data.transactions.some((t) => t.id === 'mine') && !b2.data.transactions.some((t) => t.id === 't1'), s(b2.errors));
const broken = JSON.parse(snap);
broken.importLog[0].touched.push(Object.assign({}, typed('t2', '2026-10-08', -2000), { linkedId: 'gone', transferId: 'gone', type: 'transfer' }));
const b3 = U.undo(broken);
check('refused when the result would be invalid, data untouched', b3.ok === false && b3.data === broken && /cannot be undone safely/.test(b3.errors[0]), s(b3.errors));

// two imports: only the newest goes
fs.writeFileSync(path.join(dir, 'vault.csv'), fs.readFileSync(path.join(dir, 'vault.csv'), 'utf8').replace('DEBIT,10/30', 'DEBIT,11/02/2026,"NEWER",-3.00,X,,,\nDEBIT,10/30'));
const two = run(done.data);
const b4 = U.undo(two.data);
check('two imports: undo takes back only the newest', two.data.importLog.length === 2 && b4.ok && byId(b4.data) === byId(done.data) && b4.data.importLog.length === 1, s(two.errors));
for (const bad of [null, {}, { importLog: 'x' }, { importLog: [{}] }, { importLog: [null], transactions: [] }]) check('damaged record: nothing to undo ' + s(bad), U.describe(bad) === null && U.undo(bad).ok === false);
fs.rmSync(dir, { recursive: true });
console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);