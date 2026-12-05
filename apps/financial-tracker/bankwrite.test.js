// Run:  node bankwrite.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const D = require('./bankbuild.js'), W = require('./bankwrite.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankwrite.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 files are only ever created with the "wx" flag (never overwritten)', (src.match(/writeFileSync\(/g) || []).length === 2 && (src.match(/flag: 'wx'/g) || []).length === 2);
check('L1 it never reads the clock or the network, and no personal names are in the code', !/new Date|Date\.now|http|require\('net'\)/.test(src) && !/shireen|hazem|ibrahim|nofal|rayne|cassandra|progressive|northern indiana/i.test(src));

// ---------- fixtures (made-up) ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bwrite-')), csv = path.join(tmp, 'csv'), outDir = path.join(tmp, 'out');
fs.mkdirSync(csv); fs.mkdirSync(outDir);
const w = (n, t) => fs.writeFileSync(path.join(csv, n), t);
w('vault.csv', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,11/27/2026,"Zelle payment to ALEX EXAMPLE 99999999999",-20.00,X,980.00,,\nDEBIT,11/26/2026,"Payment to Chase card ending in 1111 11/26",-50.00,LOAN_PMT,1000.00,,\nCREDIT,11/26/2026,"PAYROLL EXAMPLE CO",200.00,ACH_CREDIT,1050.00,,\n');
w('flex.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,SOFI ROW A,X,-10,90,Posted\n2026-11-25,SOFI ROW B,X,100,100,Posted\n');
w('funds.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-26,DEP,X,300,300,Posted\n');
w('freedom.csv', 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/22/2026,11/22/2026,Payment Thank You-Mobile,,Payment,30.00,\n11/20/2026,11/21/2026,SHOP ONE,Food & Drink,Sale,-30.00,\n');
w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-23,2026-11-23,6344,CAPITAL ONE MOBILE PYMT,Payment/Credit,,15.00\n2026-11-20,2026-11-21,6344,SHOP TWO,Merchandise,15.00,\n');
const acct = (id, name, kind, role) => ({ id, name, kind, role, openingCents: 12345, openingDate: '2026-02-02', closed: false });
const mk = () => ({ schemaVersion: 2, settings: { hours: 40 }, accounts: [acct('vault', 'VAULT', 'bank', 'vault'), acct('flex', 'FLEX', 'bank', 'flex'), acct('funds', 'FUNDS', 'savings', 'funds'), acct('cc', 'FREEDOM', 'credit_card', 'none'), acct('cc2', 'SAVOR', 'credit_card', 'none'), acct('car_loan', 'Car Loan', 'loan', 'none')],
  transactions: [{ id: 'o1', accountId: 'vault', date: '2026-03-01', amountCents: -500, description: 'old vault one', type: 'transaction' }, { id: 'o4', accountId: 'flex', date: '2026-03-03', amountCents: 700, description: 'old flex', type: 'transaction' }, { id: 'o5', accountId: 'car_loan', date: '2026-03-04', amountCents: 2000, description: 'loan start', type: 'transaction' }] });
const owed = { freedom: 0, savor: 0 };
const mkp = () => D.preview(mk(), csv, owed);
const list = (dir) => fs.readdirSync(dir).sort().join(',');

// ---------- L2 a good write ----------
let p = mkp();
const out1 = path.join(outDir, 'new-v2.json');
let r = W.writeRebuilt(p, out1, { inputPath: path.join(tmp, 'old.json') });
check('a passing proof is written as a new file plus a log', r.ok === true && fs.existsSync(out1) && fs.existsSync(path.join(outDir, 'new-v2.removed.json')) && list(outDir) === 'new-v2.json,new-v2.removed.json');
check('the written file is exactly the built data, ends with a newline and passes the shape check', JSON.stringify(JSON.parse(fs.readFileSync(out1, 'utf8'))) === JSON.stringify(p.data) && fs.readFileSync(out1, 'utf8').endsWith('}\n') && L.validate(JSON.parse(fs.readFileSync(out1, 'utf8'))).length === 0);
const lg = JSON.parse(fs.readFileSync(path.join(outDir, 'new-v2.removed.json'), 'utf8'));
check('the log holds every replaced entry, unchanged, and says what it is', lg.removedCount === 2 && lg.removed.map((t) => t.id).sort().join() === 'o1,o4' && lg.removed.find((t) => t.id === 'o1').description === 'old vault one' && /replaced by bank rows/.test(lg.note) && lg.source === 'old.json');
check('the result reports the paths, counts and the log', r.path === path.resolve(out1) && /removed\.json$/.test(r.logPath) && r.removed === 2 && r.entries === p.data.transactions.length && r.accounts === 6);
check('other accounts (the car loan) are in the written file untouched', JSON.parse(fs.readFileSync(out1, 'utf8')).transactions.some((t) => t.id === 'o5' && t.description === 'loan start'));

// ---------- L2 refusals ----------
const before = fs.readFileSync(out1, 'utf8');
r = W.writeRebuilt(p, out1);
check('an existing file is never overwritten', r.ok === false && /already exists/.test(r.error) && fs.readFileSync(out1, 'utf8') === before);
const out2 = path.join(outDir, 'second.json');
fs.writeFileSync(path.join(outDir, 'second.removed.json'), 'keep me');
r = W.writeRebuilt(p, out2);
check('an existing LOG file stops everything: the main file is not even created', r.ok === false && /log file already exists/.test(r.error) && !fs.existsSync(out2) && fs.readFileSync(path.join(outDir, 'second.removed.json'), 'utf8') === 'keep me');
check('the input file cannot be the output file', W.writeRebuilt(p, out1, { inputPath: out1 }).error === 'the output file cannot be the input file' && W.writeRebuilt(p, path.join(outDir, '.', 'new-v2.json'), { inputPath: out1 }).error === 'the output file cannot be the input file');
check('the name must end in .json and not look like the log', /must end in .json/.test(W.writeRebuilt(p, path.join(outDir, 'x.txt')).error) && /cannot end in .removed.json/.test(W.writeRebuilt(p, path.join(outDir, 'x.removed.json')).error));
check('a missing folder, a missing path, and a missing preview are clear refusals', /folder does not exist/.test(W.writeRebuilt(p, path.join(tmp, 'nope', 'x.json')).error) && /no output path/.test(W.writeRebuilt(p, '').error) && /no output path/.test(W.writeRebuilt(p, null).error) && /nothing to write/.test(W.writeRebuilt(null, out2).error) && /nothing to write: boom/.test(W.writeRebuilt({ error: 'boom' }, out2).error));
const badProof = D.preview(mk(), csv, owed, { loanPayments: [{ loanId: 'car_loan', date: '2026-11-26', cents: 99999, fromId: 'vault' }] });
r = W.writeRebuilt(badProof, path.join(outDir, 'bad.json'));
check('a proof that did not pass is NEVER written', r.ok === false && /proof did not pass/.test(r.error) && !fs.existsSync(path.join(outDir, 'bad.json')) && !fs.existsSync(path.join(outDir, 'bad.removed.json')));

// ---------- L3 verification catches a bad build and cleans up ----------
const tampered = mkp(); tampered.data.transactions.find((t) => t.accountId === 'vault' && t.source === 'bank').amountCents += 1;
const outT = path.join(outDir, 'tampered.json');
r = W.writeRebuilt(tampered, outT);
check('if the data does not match the bank when read back, nothing is kept (both files removed)', r.ok === false && /verification failed, nothing was kept/.test(r.error) && /does not match the bank/.test(r.error) && !fs.existsSync(outT) && !fs.existsSync(path.join(outDir, 'tampered.removed.json')));
const shape = mkp(); shape.data.transactions.push({ id: 'zz', accountId: 'nope', date: '2026-01-01', amountCents: 1 });
r = W.writeRebuilt(shape, path.join(outDir, 'shape.json'));
check('a shape problem is caught on read-back too', r.ok === false && /verification failed/.test(r.error) && list(outDir) === 'new-v2.json,new-v2.removed.json,second.removed.json');
// the log failing to write must not leave the main file behind
const realWrite = fs.writeFileSync; let calls = 0;
fs.writeFileSync = function (...a) { calls++; if (calls === 2) throw new Error('disk full'); return realWrite.apply(fs, a); };
r = W.writeRebuilt(mkp(), path.join(outDir, 'logfail.json'));
fs.writeFileSync = realWrite;
check('if the log cannot be written, the main file is removed again and the error says so', r.ok === false && /could not write the log/.test(r.error) && !fs.existsSync(path.join(outDir, 'logfail.json')));
calls = 0; fs.writeFileSync = function (...a) { calls++; if (calls === 1) throw new Error('disk full'); return realWrite.apply(fs, a); };
r = W.writeRebuilt(mkp(), path.join(outDir, 'mainfail.json'));
fs.writeFileSync = realWrite;
check('if the main file cannot be written, nothing is created', r.ok === false && /could not write: disk full/.test(r.error) && !fs.existsSync(path.join(outDir, 'mainfail.json')) && !fs.existsSync(path.join(outDir, 'mainfail.removed.json')));
calls = 0; fs.writeFileSync = function (...a) { calls++; if (calls === 2) a[1] = JSON.stringify({ removedCount: 0, removed: [] }); return realWrite.apply(fs, a); };
r = W.writeRebuilt(mkp(), path.join(outDir, 'badlog.json'));
fs.writeFileSync = realWrite;
check('a log that was saved wrongly is caught on read-back and both files are removed', r.ok === false && /the log was not saved correctly/.test(r.error) && !fs.existsSync(path.join(outDir, 'badlog.json')) && !fs.existsSync(path.join(outDir, 'badlog.removed.json')));
check('the folder holds exactly the files of the good write', list(outDir) === 'new-v2.json,new-v2.removed.json,second.removed.json');

// ---------- L5 CLI ----------
const tf = path.join(tmp, 'v2.json'); fs.writeFileSync(tf, JSON.stringify(mk()));
const hashOf = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const inHash = [tf, ...fs.readdirSync(csv).map((n) => path.join(csv, n))].map(hashOf).join('|');
const cli = (args) => cp.spawnSync('node', [path.join(__dirname, 'bankbuild.js')].concat(args), { encoding: 'utf8' });
const base = [tf, csv, '--owed', 'freedom=0', '--owed', 'savor=0'];
let o = cli(base);
check('without --write nothing is created', o.status === 0 && !/WRITTEN/.test(o.stdout) && list(tmp) === 'csv,out,v2.json');
const outC = path.join(tmp, 'cli-new.json');
o = cli(base.concat(['--write', outC]));
check('--write creates the new file and the log, verified, and says the old file was not touched', o.status === 0 && /WRITTEN and VERIFIED/.test(o.stdout) && /The old file was not touched/.test(o.stdout) && fs.existsSync(outC) && fs.existsSync(path.join(tmp, 'cli-new.removed.json')) && !/ALEX|PAYROLL|SHOP/.test(o.stdout));
check('the old file and the bank files are exactly as they were', [tf, ...fs.readdirSync(csv).map((n) => path.join(csv, n))].map(hashOf).join('|') === inHash);
o = cli(base.concat(['--write', outC]));
check('a second --write to the same name is refused (exit 1)', o.status === 1 && /NOT WRITTEN: that file already exists/.test(o.stdout));
o = cli(base.concat(['--write', tf]));
check('--write onto the input file is refused', o.status === 1 && /cannot be the input file/.test(o.stdout) && hashOf(tf) === inHash.split('|')[0]);
o = cli(base.concat(['--write']));
check('--write with no name refuses (exit 2)', o.status === 2 && /--write needs a new file name/.test(o.stdout));
o = cli([tf, csv, '--owed', 'freedom=0', '--owed', 'savor=0', '--loan-payment', 'car_loan:2026-11-26:777', '--write', path.join(tmp, 'never.json')]);
check('a failed proof is never written through the CLI either', o.status === 1 && /NOT WRITTEN: the proof did not pass/.test(o.stdout) && !fs.existsSync(path.join(tmp, 'never.json')));
fs.rmSync(tmp, { recursive: true, force: true });

console.log(failed === 0 ? passed + '/' + passed + ' passed' : passed + '/' + (passed + failed) + ' passed, ' + failed + ' FAILED');
process.exit(failed === 0 ? 0 : 1);