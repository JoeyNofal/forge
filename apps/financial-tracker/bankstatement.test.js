// Run:  node bankstatement.test.js     (from apps/financial-tracker)
// bankstatement.js: checks a card's CSV history against statement closing balances (read-only). Made-up data only.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const S = require('./bankstatement.js'), B = require('./bankcsv.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankstatement.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
check('L1 read-only and offline: no writing, clock, network', !/writeFile|appendFile|unlink|rename|mkdir|rmSync|new Date|Date\.now|http|require\('(net|child_process)'\)/.test(src));

const FREEDOM = 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/16/2026,11/16/2026,CREDIT SHOP,Shopping,Return,5.00,\n11/15/2026,11/15/2026,SHOP C,Food & Drink,Sale,-20.00,\n11/12/2026,11/12/2026,SHOP B,Groceries,Sale,-30.00,\n11/10/2026,11/10/2026,Payment Thank You-Mobile,,Payment,100.00,\n11/05/2026,11/05/2026,SHOP A,Shopping,Sale,-70.00,\n';
// the newest-posted row has an older transaction date (posted 11/18, bought 11/14)
const LATE = 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/14/2026,11/18/2026,SHOP LATE POST,Shopping,Sale,-9.00,\n11/17/2026,11/17/2026,SHOP B,Groceries,Sale,-30.00,\n11/10/2026,11/10/2026,Payment Thank You-Mobile,,Payment,100.00\n,,,,,,\n11/05/2026,11/05/2026,SHOP A,Shopping,Sale,-70.00,\n'.replace('\n,,,,,,', '');
const SAVOR = 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-18,2026-11-18,6344,SHOP Z,Merchandise,12.34,\n2026-11-15,2026-11-15,6344,CAPITAL ONE MOBILE PYMT,Payment/Credit,,50.00\n2026-11-14,2026-11-14,6344,SHOP Y,Dining,20.00,\n2026-11-10,2026-11-10,6344,SHOP X,Merchandise,30.00,\n';
const rowsOf = (t) => B.parseBankCsv(t).rows;
const fr = rowsOf(FREEDOM), late = rowsOf(LATE), sv = rowsOf(SAVOR);
check('the fixtures parse', fr.length === 5 && late.length === 4 && sv.length === 4 && late.some((r) => r.postDate !== r.date));
const Z = { freedom: 'last-payment', savor: '2026-11-09' };

// ---------- parseStatements ----------
const ps = S.parseStatements(['--statement', 'freedom=2026-11-14:123.45', '--statement', 'freedom=2026-10-14:-5', '--statement', 'savor=2026-11-20:0']);
check('statements are read per card; amounts in cents, a credit is negative', ps.freedom.length === 2 && ps.freedom[0].cents === 12345 && ps.freedom[1].cents === -500 && ps.savor[0].cents === 0 && !ps.__bad);
for (const bad of ['freedom=2026-11-14', 'freedom=2026-11-14:', 'freedom=2026-13-14:5', 'freedom=2026-02-30:5', 'freedom=14-11-2026:5', 'freedom=2026-11-14:abc', 'freedom=2026-11-14:1.234', 'freedom=2026-11-14:1,000', '=2026-11-14:5', 'Freedom=2026-11-14:5']) {
  check('refused: ' + bad, !!S.parseStatements(['--statement', bad]).__bad);
}
check('a missing value is refused and nothing given means nothing', !!S.parseStatements(['--statement']).__bad && Object.keys(S.parseStatements([])).length === 0);

// ---------- owedAt ----------
const op = 3000;   // freedom opens owing 30.00 when 0 is owed right after the 11-10 payment
check('owed by posting date at each day (freedom)', S.owedAt(fr, op, '2026-11-05', 'post') === 10000 && S.owedAt(fr, op, '2026-11-10', 'post') === 0 && S.owedAt(fr, op, '2026-11-12', 'post') === 3000 && S.owedAt(fr, op, '2026-11-16', 'post') === 4500);
check('before the first row it is the opening, and never -0', S.owedAt(fr, op, '2026-01-01', 'post') === 3000 && Object.is(S.owedAt(fr, 0, '2026-01-01', 'post'), 0));
check('a row with no posting date is counted on its own date', S.owedAt([{ date: '2026-11-05', postDate: null, amountCents: -100 }], 0, '2026-11-05', 'post') === 100 && S.owedAt([{ date: '2026-11-05', amountCents: -100 }], 0, '2026-11-04', 'post') === 0);
check('posting date and transaction date differ for a late-posted row', S.owedAt(late, 3000, '2026-11-16', 'post') === 0 && S.owedAt(late, 3000, '2026-11-16', 'transaction') === 900);

// ---------- checkCard ----------
const st = (arr) => arr.map(([date, cents]) => ({ date, cents }));
let c = S.checkCard(fr, 'freedom', {}, Z, st([['2026-11-12', 3000], ['2026-11-15', 5000], ['2026-11-16', 4500]]));
check('all statements match: OK and a clear verdict', c.ok === true && /^OK: every statement matches to the cent/.test(c.verdict) && c.results.every((r) => r.ok) && c.openingCents === 3000, JSON.stringify(c.verdict));
c = S.checkCard(fr, 'freedom', {}, Z, st([['2026-11-16', 4500], ['2026-11-12', 3000]]));
check('statements given in any order are checked in date order', c.results.map((r) => r.date).join() === '2026-11-12,2026-11-16' && c.ok);
c = S.checkCard(fr, 'freedom', {}, Z, st([['2026-11-12', 3100], ['2026-11-15', 5100], ['2026-11-16', 4600]]));
check('the SAME difference on every statement points at the opening balance', !c.ok && /SAME -\$1\.00 on every statement/.test(c.verdict) && /opening balance is off/.test(c.verdict) && /owes? less|owe less/.test(c.verdict), c.verdict);
c = S.checkCard(fr, 'freedom', {}, Z, st([['2026-11-12', 2900], ['2026-11-15', 4900], ['2026-11-16', 4400]]));
check('a positive difference says the file owes MORE than the statements', /SAME \$1\.00/.test(c.verdict) && /owe more/.test(c.verdict), c.verdict);
c = S.checkCard(fr, 'freedom', {}, Z, st([['2026-11-12', 3000], ['2026-11-15', 5000], ['2026-11-16', 4600]]));
check('a difference that appears between two statements points at missing or extra rows in that period', !c.ok && /changes by -\$1\.00 between 2026-11-15 and 2026-11-16/.test(c.verdict) && /missing, extra or dated differently/.test(c.verdict), c.verdict);
c = S.checkCard(late, 'freedom', {}, Z, st([['2026-11-16', 0], ['2026-11-17', 3000], ['2026-11-18', 3900]]));
check('a late-posted charge is judged by its POSTING date, like a statement', c.ok === true && c.results[0].byTxnCents === 900 && c.results[0].byPostCents === 0, JSON.stringify(c.results[0]));
c = S.checkCard(sv, 'savor', {}, Z, st([['2026-11-10', 3000], ['2026-11-14', 5000], ['2026-11-15', 0], ['2026-11-18', 1234]]));
check('the second card (Capital One layout) checks out too', c.ok === true && c.openingCents === 0);
c = S.checkCard(fr, 'freedom', {}, Z, st([['2026-12-31', 0], ['2026-11-12', 3000]]));
check('a statement after the last row is not judged, and the card is not called OK', !c.ok && c.results.find((r) => r.date === '2026-12-31').error.includes('after the last row') && c.results.find((r) => r.date === '2026-11-12').ok === true);
c = S.checkCard(fr, 'freedom', {}, Z, st([['2026-10-01', 0]]));
check('an unchecked statement means the verdict can never say OK', (() => { const q = S.checkCard(fr, 'freedom', {}, Z, st([['2026-12-31', 0], ['2026-11-12', 3000]])); return !/^OK/.test(q.verdict); })());
check('a statement before the first row is not judged', !c.ok && /before the first row/.test(c.results[0].error) && /none of the statements could be checked/.test(c.verdict));
check('both --owed and --owed-zero-after is refused', /not both/.test(S.checkCard(fr, 'freedom', { freedom: 0 }, Z, st([['2026-11-12', 0]])).error));
check('neither is refused', /needs --owed/.test(S.checkCard(fr, 'freedom', {}, {}, st([['2026-11-12', 0]])).error));
check('with --owed instead of zero-after the same statements pass', S.checkCard(fr, 'freedom', { freedom: 4500 }, {}, st([['2026-11-12', 3000], ['2026-11-15', 5000], ['2026-11-16', 4500]])).ok === true);
check('an empty file is refused', !!S.checkCard([], 'freedom', {}, Z, st([['2026-11-12', 0]])).error);
check('no statements for the card says so', /no statements given/.test(S.checkCard(fr, 'freedom', {}, Z, []).verdict));
const out = S.render(S.checkCard(fr, 'freedom', {}, Z, st([['2026-11-12', 3100]])));
check('the printed report shows dates, amounts and DIFFERENCE, and never a description', /2026-11-12  statement \$31\.00  \| file by posting date \$30\.00  DIFFERENCE -\$1\.00/.test(out) && !/SHOP|Payment Thank/.test(out), out);

// ---------- run() and the command line ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bstmt-'));
fs.writeFileSync(path.join(tmp, 'freedom.csv'), FREEDOM); fs.writeFileSync(path.join(tmp, 'savor.csv'), SAVOR);
const zeroArgs = ['--owed-zero-after', 'freedom=last-payment', '--owed-zero-after', 'savor=2026-11-09'];
let r = S.run(tmp, zeroArgs.concat(['--statement', 'freedom=2026-11-12:30.00', '--statement', 'savor=2026-11-15:0']));
check('run: all OK gives exit code 0 and both cards are printed', r.code === 0 && /freedom: opening owed \$30\.00/.test(r.text) && /savor: opening owed \$0\.00/.test(r.text) && /=> OK/.test(r.text), r.text);
r = S.run(tmp, zeroArgs.concat(['--statement', 'freedom=2026-11-12:31.00']));
check('run: a difference gives exit code 1', r.code === 1 && /DIFFERENCE -\$1\.00/.test(r.text));
check('run: only the cards that have statements are printed', !/savor/.test(r.text));
check('run: a bad statement value gives exit code 2 with an example', (() => { const x = S.run(tmp, zeroArgs.concat(['--statement', 'freedom=soon'])); return x.code === 2 && /Could not read --statement/.test(x.text) && /freedom=2026-11-14:123\.45/.test(x.text); })());
check('run: no statements gives exit code 2', S.run(tmp, zeroArgs).code === 2);
check('run: a bank account name is refused', (() => { const x = S.run(tmp, zeroArgs.concat(['--statement', 'vault=2026-11-12:5'])); return x.code === 2 && /only be checked for the cards/.test(x.text); })());
check('run: a bad --owed or --owed-zero-after value is refused', S.run(tmp, ['--owed', 'freedom=', '--statement', 'freedom=2026-11-12:5']).code === 2 && S.run(tmp, ['--owed-zero-after', 'freedom=soon', '--statement', 'freedom=2026-11-12:5']).code === 2);
check('run: a missing csv is reported, not thrown', (() => { const x = S.run(path.join(tmp, 'nope'), zeroArgs.concat(['--statement', 'freedom=2026-11-12:30'])); return x.code === 1 && /freedom.csv not found/.test(x.text); })());
const sp = (args) => cp.spawnSync(process.execPath, [path.join(__dirname, 'bankstatement.js')].concat(args), { encoding: 'utf8' });
let x = sp([tmp].concat(zeroArgs, ['--statement', 'freedom=2026-11-12:30', '--statement', 'savor=2026-11-15:0']));
check('CLI: exit code 0 and OK printed', x.status === 0 && /=> OK/.test(x.stdout), x.stdout + x.stderr);
x = sp(zeroArgs.concat(['--statement', 'freedom=2026-11-12:30', tmp]));
check('CLI: the folder may come last, and a date after --statement is not mistaken for it', x.status === 0 && /=> OK/.test(x.stdout), x.stdout + x.stderr);
x = sp([tmp].concat(zeroArgs, ['--statement', 'freedom=2026-11-12:99']));
check('CLI: exit code 1 on a difference, no stack trace', x.status === 1 && /DIFFERENCE/.test(x.stdout) && !/at Object|node:internal/.test(x.stdout + x.stderr));
check('CLI: no folder gives a usage line and exit code 2', (() => { const y = sp(['--statement', 'freedom=2026-11-12:5']); return y.status === 2 && /Usage/.test(y.stdout); })());
fs.rmSync(tmp, { recursive: true, force: true });
console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);