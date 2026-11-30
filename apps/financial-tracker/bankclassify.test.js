// Run:  node bankclassify.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const C = require('./bankclassify.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankclassify.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 never writes, deletes or renames anything', !/writeFile|appendFile|unlink|rename|rmSync|mkdir|createWriteStream|copyFile/.test(src));
check('L1 never reads the clock or the network', !/new Date|Date\.now|http|require\('net'\)/.test(src));

// ---------- helpers ----------
const acct = { id: 'flex', name: 'FLEX', openingDate: '2026-02-02' };
const t = (id, date, c, d, extra) => Object.assign({ id, accountId: 'flex', date, amountCents: c, description: d || 'e' + id, type: 'normal' }, extra || {});
const r = (line, date, c, d, extra) => Object.assign({ line, date, postDate: null, amountCents: c, description: d || 'b' + line, category: null, type: null, balanceCents: null, status: null }, extra || {});
const run = (tx, rows) => C.classifyAccount(acct, tx, rows);

// ---------- L2 plugs ----------
for (const d of ['Manual Balance Correction', 'void', 'VOID', 'Starting balance', 'starting  balance', 'Test mobile', 'test']) check('plug: "' + d + '"', C.isPlug(t(1, '2026-03-01', 100, d)));
for (const d of ['Contest prize', 'Avoid fees', 'Voided check', 'Latest paycheck', 'Weekly allowance', 'Interest', '']) check('NOT a plug: "' + d + '"', !C.isPlug(t(1, '2026-03-01', 100, d)));
check('plug: type "correction" counts even with another description', C.isPlug(t(1, '2026-03-01', 100, 'anything', { type: 'correction' })));
let x = run([t(1, '2026-03-01', -500, 'void')], [r(2, '2026-03-01', -500)]);
check('a plug is removed and NEVER matched: its bank row is still to add', x.plugs.length === 1 && x.matchedNear.length === 0 && x.toAdd.length === 1);
x = run([t(1, '2026-03-01', -500, 'void', { transferId: 'x1' }), t(2, '2026-03-01', -500, 'ok', { transferId: 'x2' })], []);
check('a plug that is half of a transfer is counted', x.plugs.length === 1 && x.plugsInTransfers === 1);

// ---------- L2 matching distance ----------
x = run([t(1, '2026-03-04', -500)], [r(2, '2026-03-01', -500)]);
check('3 days apart is "near"', x.matchedNear.length === 1 && x.matchedFar.length === 0);
x = run([t(1, '2026-03-05', -500)], [r(2, '2026-03-01', -500)]);
check('4 days apart is "far" (still matched)', x.matchedNear.length === 0 && x.matchedFar.length === 1 && x.toAdd.length === 0 && x.leftover.length === 0);
x = run([t(1, '2026-03-11', -500)], [r(2, '2026-03-01', -500)]);
check('10 days apart is "far" (still matched)', x.matchedFar.length === 1);
x = run([t(1, '2026-03-12', -500)], [r(2, '2026-03-01', -500)]);
check('11 days apart is NOT matched: leftover and to-add', x.matchedFar.length === 0 && x.leftover.length === 1 && x.toAdd.length === 1);

// ---------- L2 lump sums (his real example) ----------
x = run([t(1, '2026-06-30', -54169, 'CC Paid')], [r(2, '2026-06-30', -23584), r(3, '2026-07-01', -30585)]);
check('lump: $541.69 = $235.84 + $305.85 is replaced by those two rows', x.lumps.length === 1 && x.lumps[0].rows.length === 2 && x.toAdd.length === 0 && x.leftover.length === 0);
x = run([t(1, '2026-06-30', -54169)], [r(2, '2026-06-30', -23584), r(3, '2026-07-01', -30585), r(4, '2026-07-02', -1)]);
check('lump: an unrelated row nearby stays to add, not swallowed', x.lumps.length === 1 && x.toAdd.length === 1 && x.toAdd[0].amountCents === -1);
x = run([t(1, '2026-06-30', -54169)], [r(2, '2026-06-30', -23584), r(3, '2026-07-01', 30585)]);
check('lump: rows of the WRONG sign are never added up', x.lumps.length === 0 && x.leftover.length === 1);
x = run([t(1, '2026-06-30', -54169)], [r(2, '2026-06-30', -23584), r(3, '2026-07-15', -30585)]);
check('lump: a row more than 10 days away is not used', x.lumps.length === 0 && x.leftover.length === 1);
x = run([t(1, '2026-06-30', -1000)], [r(2, '2026-06-30', -300), r(3, '2026-06-30', -300), r(4, '2026-06-30', -300), r(5, '2026-06-30', -50), r(6, '2026-06-30', -25), r(7, '2026-06-30', -25)]);
check('lump: 6 rows are allowed', x.lumps.length === 1 && x.lumps[0].rows.length === 6);
x = run([t(1, '2026-06-30', -700)], [r(2, '2026-06-30', -100), r(3, '2026-06-30', -100), r(4, '2026-06-30', -100), r(5, '2026-06-30', -100), r(6, '2026-06-30', -100), r(7, '2026-06-30', -100), r(8, '2026-06-30', -100)]);
check('lump: 7 rows are NOT allowed', x.lumps.length === 0 && x.leftover.length === 1);
x = run([t(1, '2026-06-30', -500)], [r(2, '2026-06-30', -200), r(3, '2026-06-30', -300), r(4, '2026-06-30', -100), r(5, '2026-06-30', -400)]);
check('lump: two different combinations fit -> NOT guessed, listed as leftover', x.lumps.length === 0 && x.leftover.length === 1 && /several lump combinations/.test(x.leftover[0].why) && x.toAdd.length === 4);
x = run([t(1, '2026-06-30', -500, 'a'), t(2, '2026-07-01', -500, 'b')], [r(3, '2026-06-30', -200), r(4, '2026-06-30', -300), r(5, '2026-07-01', -250), r(6, '2026-07-01', -250)]);
check('lump: each bank row is used by only ONE lump', x.lumps.length + x.leftover.length === 2 && new Set([].concat(...x.lumps.map((l) => l.rows.map((q) => q.line)))).size === [].concat(...x.lumps.map((l) => l.rows)).length);
x = run([t(1, '2026-06-30', -500, 'one'), t(2, '2026-07-01', -500, 'two')], [r(3, '2026-06-30', -200), r(4, '2026-06-30', -300)]);
check('lump: two entries cannot BOTH use the same two bank rows', x.lumps.length === 1 && x.leftover.length === 1 && x.toAdd.length === 0);
x = run([t(1, '2026-03-01', -500)], [r(2, '2026-03-01', -500), r(3, '2026-03-01', -500)]);
check('ambiguous matches are counted in the report', x.ambiguousMatches === 1 && /ambiguous 1/.test(C.render(Object.assign(x, { file: 'f', format: 'g' }))));
x = run([t(1, '2026-06-30', -54169)], [r(2, '2026-06-30', -54169)]);
check('an exact single row is a plain match, not a lump', x.lumps.length === 0 && x.matchedNear.length === 1);

// ---------- L2 typos (his real examples) ----------
x = run([t(1, '2026-04-03', -4259, 'CC paid')], [r(2, '2026-04-03', -2459)]);
check('typo: swapped digits 42.59 vs 24.59', x.typos.length === 1 && x.typos[0].why === 'swapped digits' && x.toAdd.length === 0 && x.leftover.length === 0);
x = run([t(1, '2026-04-20', -5391)], [r(2, '2026-04-21', -5394)]);
check('typo: 3 cents off', x.typos.length === 1 && x.typos[0].why === 'a few cents off');
x = run([t(1, '2026-04-20', -5391)], [r(2, '2026-04-21', -5402)]);
check('NOT a typo: 11 cents off', x.typos.length === 0 && x.leftover.length === 1);
x = run([t(1, '2026-04-20', -5391)], [r(2, '2026-04-21', 5394)]);
check('NOT a typo: opposite sign', x.typos.length === 0 && x.leftover.length === 1);
x = run([t(1, '2026-04-20', -5391)], [r(2, '2026-05-05', -5394)]);
check('NOT a typo: more than 10 days away', x.typos.length === 0 && x.leftover.length === 1);
x = run([t(1, '2026-04-20', -5391)], [r(2, '2026-04-21', -5394), r(3, '2026-04-22', -5389)]);
check('typo: two close candidates -> not guessed, leftover says so', x.typos.length === 0 && x.leftover.length === 1 && /several close/.test(x.leftover[0].why));
x = run([t(1, '2026-04-20', -5391, 'a'), t(2, '2026-04-21', -5392, 'b')], [r(3, '2026-04-21', -5394)]);
check('typo: one bank row that fits TWO entries -> neither is guessed', x.typos.length === 0 && x.leftover.length === 2);
x = run([t(1, '2026-04-20', -12345)], [r(2, '2026-04-21', -1234)]);
check('NOT a swap when the number of digits differs', x.typos.length === 0);
x = run([t(1, '2026-04-20', -1234)], [r(2, '2026-04-21', -5678)]);
check('NOT a swap when the digits are different', x.typos.length === 0 && x.leftover.length === 1);
x = run([t(1, '2026-04-14', -4259)], [r(2, '2026-04-03', -2459, null, { postDate: '2026-04-15' })]);
check('a typo is found through the POSTED date of a card row too', x.typos.length === 1);
x = run([t(1, '2026-04-14', -54169)], [r(2, '2026-04-03', -23584, null, { postDate: '2026-04-15' }), r(3, '2026-04-03', -30585, null, { postDate: '2026-04-15' })]);
check('a lump is found through the POSTED date of card rows too', x.lumps.length === 1);

// ---------- L2 leftover and to-add ----------
x = run([t(1, '2026-03-11', -5000, 'Uber')], [r(2, '2025-01-01', 100), r(3, '2026-06-01', 200)]);
check('leftover: nothing explains the Uber entry; it is kept and listed with a reason', x.leftover.length === 1 && x.leftover[0].why === 'no bank row explains it');
const yy = run([t(1, '2026-06-30', -500, 'late'), t(2, '2026-03-11', -5000, 'early')], [r(3, '2026-06-30', -200), r(4, '2026-06-30', -300), r(5, '2026-06-30', -100), r(6, '2026-06-30', -400)]);
check('leftover is listed oldest date first, whatever way it got there', yy.leftover.length === 2 && yy.leftover[0].entry.date === '2026-03-11' && yy.leftover[1].entry.date === '2026-06-30');
check('to-add counts rows before the tracker start date separately', x.toAdd.length === 2 && x.toAddBeforeStart === 1);
check('every tracker entry is accounted for exactly once', (() => { const tx = [t(1, '2026-06-30', -54169), t(2, '2026-04-03', -4259), t(3, '2026-03-11', -5000), t(4, '2026-03-05', 500), t(5, '2026-02-02', 100, 'Starting balance')]; const q = run(tx, [r(6, '2026-06-30', -23584), r(7, '2026-07-01', -30585), r(8, '2026-04-03', -2459), r(9, '2026-03-08', 500)]); return q.plugs.length + q.matchedNear.length + q.matchedFar.length + q.lumps.length + q.typos.length + q.leftover.length === 5; })());
check('every bank row is accounted for exactly once', (() => { const tx = [t(1, '2026-06-30', -54169), t(2, '2026-04-03', -4259)]; const rows = [r(6, '2026-06-30', -23584), r(7, '2026-07-01', -30585), r(8, '2026-04-03', -2459), r(9, '2026-09-09', 77)]; const q = run(tx, rows); return q.matchedNear.length + q.matchedFar.length + q.lumps.reduce((a, l) => a + l.rows.length, 0) + q.typos.length + q.toAdd.length === 4; })());

// ---------- L3 junk ----------
x = run([t(1, 'nope', -500), t(2, '2026-03-01', -5.5), null, 'x', t(3, '2026-03-01', -500, 'ok')], [r(2, '2026-03-01', -500)]);
check('junk tracker entries are counted, never crash', x.unreadableTracker === 2 && x.matchedNear.length === 1);
check('a tracker list that is not a list is treated as empty', run(null, [r(1, '2026-03-01', 1)]).toAdd.length === 1);
x = run([t(1, '2026-03-01', 0, 'zero')], [r(2, '2026-03-01', 0)]);
check('zero amounts do not crash or loop', x.leftover.length + x.matchedNear.length >= 1);
x = run([t(1, '2026-03-01', -5000, 'x', { type: 'migration_adjustment' })], []);
check('a migration adjustment is ignored', x.migrationAdjustments === 1 && x.leftover.length === 0 && x.plugs.length === 0);

// ---------- L4/L5 size and budget ----------
let rowsMany = []; for (let i = 0; i < 40; i++) rowsMany.push(r(i + 2, '2026-03-01', -1));
let t0 = Date.now(); x = run([t(1, '2026-03-01', -30)], rowsMany);
check('L5 too many combinations: gives up safely and lists it, fast', Date.now() - t0 < 8000 && x.lumps.length === 0 && x.leftover.length === 1 && x.toAdd.length === 40 && /several lump combinations/.test(x.leftover[0].why));
const bigTx = [], bigRows = [];
for (let i = 0; i < 2000; i++) bigTx.push(t(i, '2026-03-' + String((i % 28) + 1).padStart(2, '0'), -(100000 + i * 7)));
for (let i = 0; i < 20000; i++) bigRows.push(r(i + 2, '2026-03-' + String((i % 28) + 1).padStart(2, '0'), -((i % 300) + 1)));
t0 = Date.now(); x = run(bigTx, bigRows);
check('L4 2,000 unexplained entries against 20,000 bank rows finish in time and add up', Date.now() - t0 < 20000 && x.matchedNear.length + x.matchedFar.length + x.lumps.length + x.typos.length + x.leftover.length === 2000);

// ---------- L3 folder + CLI ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bcls-')), csv = path.join(tmp, 'csv'); fs.mkdirSync(csv);
const data = { schemaVersion: 2, accounts: [{ id: 'flex', name: 'FLEX', openingDate: '2026-02-02' }, { id: 'vault', name: 'VAULT', openingDate: '2026-02-02' }], transactions: [t(1, '2026-06-30', -54169, 'MY LUMP'), t(2, '2026-03-11', -5000, 'MY UBER'), t(3, '2026-03-01', 5, 'void')] };
const tf = path.join(tmp, 'v2.json'); fs.writeFileSync(tf, JSON.stringify(data));
fs.writeFileSync(path.join(csv, 'flex.csv'), 'Date,Description,Type,Amount,Current balance,Status\n2026-07-01,SECRET A,X,-305.85,1,Posted\n2026-06-30,SECRET B,X,-235.84,1,Posted\n');
const out = C.analyze(require('./bankmatch.js').loadTracker(tf), csv);
check('analyze: flex is classified, other files are NOTES', out.reports.length === 1 && out.reports[0].lumps.length === 1 && out.notes.length === 4);
check('render: counts only', !/MY LUMP|SECRET|MY UBER/.test(C.render(out.reports[0])) && /lump sums 1 \(replaced by 2 bank rows\)/.test(C.render(out.reports[0])));
const det = C.renderDetails(out.reports[0]);
check('details: lists plugs, lump with its rows, and leftover with its reason', /void/.test(det) && /MY LUMP/.test(det) && /= 2026-07-01 +-\$305\.85 +SECRET A/.test(det) && /MY UBER.*no bank row explains it/.test(det));
const hash = () => fs.readdirSync(tmp).sort().concat(fs.readdirSync(csv).sort()).map((n) => { const f = fs.existsSync(path.join(tmp, n)) ? path.join(tmp, n) : path.join(csv, n); return fs.statSync(f).isFile() ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : 'dir'; }).join('|');
const h0 = hash();
const cli = (args) => cp.spawnSync('node', [path.join(__dirname, 'bankclassify.js')].concat(args), { encoding: 'utf8' });
let o = cli([tf, csv]);
check('CLI prints the account and notes and NO descriptions', /FLEX \(flex\)/.test(o.stdout) && /NOTE: vault\.csv/.test(o.stdout) && !/MY LUMP|SECRET/.test(o.stdout));
o = cli([tf, csv, '--details', 'flex']);
check('CLI --details shows the rows', /MY LUMP/.test(o.stdout) && /SECRET A/.test(o.stdout));
check('CLI leaves every file exactly as it was', hash() === h0);
fs.writeFileSync(path.join(tmp, 'v1.json'), JSON.stringify({ accounts: {}, transactions: [] }));
check('CLI on an old file: message, exit 1', cli([path.join(tmp, 'v1.json'), csv]).status === 1);
check('CLI with too few arguments prints usage', /Usage/.test(cli([tf]).stdout) && cli([tf]).status === 2 && /Usage/.test(cli([tf, csv, '--details']).stdout));
fs.rmSync(tmp, { recursive: true, force: true });

console.log(failed === 0 ? passed + '/' + passed + ' passed' : passed + '/' + (passed + failed) + ' passed, ' + failed + ' FAILED');
process.exit(failed === 0 ? 0 : 1);