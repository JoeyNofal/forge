// Run:  node bankmatch.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const M = require('./bankmatch.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankmatch.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 the report never writes, deletes or renames anything', !/writeFile|appendFile|unlink|rename|rmSync|mkdir|createWriteStream|copyFile/.test(src));
check('L1 the report never reads the clock or the network', !/new Date|Date\.now|http|require\('net'\)/.test(src));

// ---------- helpers ----------
const acct = { id: 'vault', name: 'VAULT', openingDate: '2026-02-02' };
const t = (id, date, cents, extra) => Object.assign({ id, accountId: 'vault', date, amountCents: cents, description: 'e' + id, type: 'normal' }, extra || {});
const r = (line, date, cents, extra) => Object.assign({ line, date, postDate: null, amountCents: cents, description: 'b' + line, category: null, type: null, balanceCents: null, status: null }, extra || {});
const run = (tx, rows, w) => M.matchAccount(acct, tx, rows, w);

// ---------- L2 matching rules ----------
let x = run([t(1, '2026-03-01', -500)], [r(2, '2026-03-01', -500)]);
check('same day, same amount: matched, nothing left over', x.matched.length === 1 && x.missing.length === 0 && x.trackerOnly.length === 0 && x.distance[0] === 1);
check('a match records the bank line and the tracker id', x.matched[0].bankLine === 2 && x.matched[0].trackerId === 1);
x = run([t(1, '2026-03-04', -500)], [r(2, '2026-03-01', -500)]);
check('3 days apart still matches (the window is 3)', x.matched.length === 1 && x.distance[3] === 1);
x = run([t(1, '2026-03-05', -500)], [r(2, '2026-03-01', -500)]);
check('4 days apart does NOT match: both are listed', x.matched.length === 0 && x.missing.length === 1 && x.trackerOnly.length === 1);
x = run([t(1, '2026-03-05', -500)], [r(2, '2026-03-01', -500)], 5);
check('the window can be widened', x.matched.length === 1);
x = run([t(1, '2026-03-01', 500)], [r(2, '2026-03-01', -500)]);
check('same size but opposite sign is NOT a match', x.matched.length === 0 && x.missing.length === 1 && x.trackerOnly.length === 1);
x = run([t(1, '2026-03-01', -501)], [r(2, '2026-03-01', -500)]);
check('one cent off is NOT a match', x.matched.length === 0);
x = run([t(1, '2026-03-10', -500)], [r(2, '2026-03-01', -500, { postDate: '2026-03-09' })]);
check('a card matches on its POSTED date too', x.matched.length === 1 && x.distance[1] === 1);
x = run([t(1, '2026-03-01', -500)], [r(2, '2026-03-01', -500), r(3, '2026-03-01', -500)]);
check('one tracker entry can match only ONE of two identical bank rows', x.matched.length === 1 && x.missing.length === 1 && x.ambiguous === 1);
x = run([t(1, '2026-03-01', -500), t(2, '2026-03-01', -500)], [r(3, '2026-03-01', -500)]);
check('one bank row can match only ONE of two identical tracker entries', x.matched.length === 1 && x.trackerOnly.length === 1);
x = run([t(1, '2026-03-01', -500), t(2, '2026-03-03', -500)], [r(3, '2026-03-03', -500)]);
check('the closest date wins (tracker entry 2, not 1)', x.matched.length === 1 && x.matched[0].trackerId === 2 && x.trackerOnly[0].id === 1);
x = run([t(1, '2026-03-03', -500), t(2, '2026-03-01', -500)], [r(3, '2026-03-02', -500), r(4, '2026-03-04', -500)]);
check('two and two with equal rows: everything pairs up, nothing left', x.matched.length === 2 && x.missing.length === 0 && x.trackerOnly.length === 0);
x = run([], [r(2, '2025-01-01', 100), r(3, '2026-03-01', 100)]);
check('bank rows before the tracker start date are counted separately', x.missing.length === 2 && x.missingBeforeStart === 1);
x = run([t(1, '2026-03-01', -500, { type: 'migration_adjustment' })], [r(2, '2026-03-01', -500)]);
check('a migration adjustment is ignored (never matched)', x.migrationAdjustments === 1 && x.trackerCount === 0 && x.matched.length === 0 && x.missing.length === 1);
x = run([t(1, '2026-02-02', 100000, { description: 'Starting balance' })], []);
check('a "starting balance" entry is flagged when it is unmatched', x.trackerOnly.length === 1 && x.startingBalanceEntries === 1);
x = run([t(1, '2026-03-01', -500, { accountId: 'flex' })], [r(2, '2026-03-01', -500)]);
check('entries of OTHER accounts are never matched', x.trackerCount === 0 && x.matched.length === 0);

// ---------- L3 junk in the tracker ----------
x = run([t(1, 'nope', -500), t(2, '2026-03-01', -5.5), t(3, '2026-03-01', '5'), null, 'x', 5, t(4, '2026-03-01', -500)], [r(2, '2026-03-01', -500)]);
check('bad dates, non-cent amounts, non-objects are counted, never crash', x.unreadableTracker === 3 && x.matched.length === 1 && x.trackerCount === 1);
check('tracker transactions that are not a list: treated as empty', run(null, [r(1, '2026-03-01', 1)]).missing.length === 1 && run('x', []).trackerCount === 0);

// ---------- L3 whole-folder analysis ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bmatch-')), csv = path.join(tmp, 'csv'); fs.mkdirSync(csv);
const data = { schemaVersion: 2, accounts: [{ id: 'vault', name: 'VAULT', openingDate: '2026-02-02' }, { id: 'cc', name: 'FREEDOM', openingDate: '2026-02-01' }, { id: 'flex', name: 'FLEX', openingDate: '2026-02-02' }, { id: 'cc2', name: 'SAVOR', openingDate: '2026-06-13' }], transactions: [t(1, '2026-03-01', -500), t(2, '2026-03-05', 12345, { accountId: 'cc' })] };
const tf = path.join(tmp, 'v2.json'); fs.writeFileSync(tf, JSON.stringify(data));
fs.writeFileSync(path.join(csv, 'vault.csv'), 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,03/01/2026,SECRET SHOP,-5.00,X,100.00,,\nDEBIT,03/02/2026,OTHER PLACE,-7.00,X,93.00,,\n');
fs.writeFileSync(path.join(csv, 'freedom.csv'), 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n03/04/2026,03/05/2026,PAY,,Payment,123.45,\n');
fs.writeFileSync(path.join(csv, 'savor.csv'), 'Foo,Bar\n1,2\n');
const out = M.analyze(M.loadTracker(tf), csv);
const byId = (id) => out.reports.find((q) => q.id === id);
check('analyze: vault and freedom are matched to the right accounts', byId('vault').matched.length === 1 && byId('vault').missing.length === 1 && byId('cc').matched.length === 1);
check('analyze: a missing csv, an unknown layout and a missing account are NOTES, not crashes', out.notes.length === 3 && out.notes.some((n) => /flex|funds/.test(n)) && out.notes.some((n) => /savor.*unknown column layout/.test(n)) && out.notes.some((n) => /funds.csv: the tracker file has no account/.test(n)));
check('analyze: report names the file and layout', byId('vault').file === 'vault.csv' && byId('vault').format === 'chase_checking');
check('render: shows the missing-from-tracker count and the tracker-only count', /missing from the tracker: 1 \(before the tracker start date 2026-02-02: 0\)/.test(M.render(byId('vault'))) && /not in the bank: 0/.test(M.render(byId('vault'))));
check('render: counts only - no descriptions', !/SECRET|OTHER PLACE|e1/.test(M.render(byId('vault'))) && /matched 1/.test(M.render(byId('vault'))));
const det = M.renderDetails(byId('vault'), 400);
check('details: lists the missing bank row with date, amount and description', /2026-03-02 +-\$7\.00 +OTHER PLACE/.test(det));
const three = run([], [r(2, '2026-03-01', 1), r(3, '2026-03-02', 2), r(4, '2026-03-03', 3)]);
check('details: respects the cap and says how many more', /1 more/.test(M.renderDetails(three, 2)) && !/b4/.test(M.renderDetails(three, 2)) && /b2/.test(M.renderDetails(three, 2)));
fs.writeFileSync(path.join(tmp, 'v1.json'), JSON.stringify({ accounts: {}, transactions: [] }));
let threw = ''; try { M.loadTracker(path.join(tmp, 'v1.json')); } catch (e) { threw = e.message; }
check('an old (v1) file is refused with a clear message', /not a version 2 tracker file/.test(threw));
fs.writeFileSync(path.join(tmp, 'v1b.json'), JSON.stringify({ accounts: [], transactions: [] }));
threw = ''; try { M.loadTracker(path.join(tmp, 'v1b.json')); } catch (e) { threw = e.message; }
check('a file with lists but no schemaVersion 2 is refused too', /not a version 2 tracker file/.test(threw));
threw = ''; try { M.loadTracker(path.join(tmp, 'nope.json')); } catch (e) { threw = e.message; }
check('a missing tracker file is a clear message', /Could not read/.test(threw));

// ---------- L4 size ----------
const bigTx = [], bigRows = [];
for (let i = 0; i < 5000; i++) bigTx.push(t(i, '2026-03-' + String((i % 28) + 1).padStart(2, '0'), -((i % 300) + 1)));
for (let i = 0; i < 20000; i++) bigRows.push(r(i + 2, '2026-03-' + String((i % 28) + 1).padStart(2, '0'), -((i % 300) + 1)));
const t0 = Date.now(); x = run(bigTx, bigRows);
check('L4 5,000 entries against 20,000 bank rows finish fast and add up', Date.now() - t0 < 5000 && x.matched.length + x.missing.length === 20000 && x.matched.length + x.trackerOnly.length === 5000);

// ---------- L5 extreme ----------
check('L5 no rows and no entries is fine', run([], []).matched.length === 0);
check('L5 identical rows: every row is used at most once', (() => { const rows = []; const tx = []; for (let i = 0; i < 50; i++) { rows.push(r(i + 2, '2026-03-01', -100)); if (i < 20) tx.push(t(i, '2026-03-01', -100)); } const q = run(tx, rows); return q.matched.length === 20 && q.missing.length === 30; })());
check('L5 an absurd amount does not crash', run([t(1, '2026-03-01', Number.MAX_SAFE_INTEGER)], [r(2, '2026-03-01', Number.MAX_SAFE_INTEGER)]).matched.length === 1);

// ---------- CLI ----------
const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const h0 = hash(tf), h1 = hash(path.join(csv, 'vault.csv')), names = fs.readdirSync(tmp).join() + '|' + fs.readdirSync(csv).join();
const cli = (args) => cp.spawnSync('node', [path.join(__dirname, 'bankmatch.js')].concat(args), { encoding: 'utf8' });
let o = cli([tf, csv]);
check('CLI prints each account and notes, and NO descriptions', /VAULT \(vault\)/.test(o.stdout) && /NOTE: savor\.csv/.test(o.stdout) && !/SECRET|OTHER PLACE/.test(o.stdout));
o = cli([tf, csv, '--details', 'vault']);
check('CLI --details lists the rows for that account only', /OTHER PLACE/.test(o.stdout) && !/ PAY$/m.test(o.stdout));
check('CLI leaves the tracker file, the csv and both folders exactly as they were', hash(tf) === h0 && hash(path.join(csv, 'vault.csv')) === h1 && fs.readdirSync(tmp).join() + '|' + fs.readdirSync(csv).join() === names);
o = cli([path.join(tmp, 'v1.json'), csv]);
check('CLI on an old file: message, exit 1', o.status === 1 && /not a version 2/.test(o.stdout));
check('CLI with too few arguments prints usage', /Usage/.test(cli([tf]).stdout) && cli([tf]).status === 2);
check('CLI --details with no account prints usage', /Usage/.test(cli([tf, csv, '--details']).stdout));
fs.rmSync(tmp, { recursive: true, force: true });

console.log(failed === 0 ? passed + '/' + passed + ' passed' : passed + '/' + (passed + failed) + ' passed, ' + failed + ' FAILED');
process.exit(failed === 0 ? 0 : 1);