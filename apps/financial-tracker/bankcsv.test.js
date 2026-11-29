// Run:  node bankcsv.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const B = require('./bankcsv.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankcsv.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 the reader never writes, deletes or renames anything', !/writeFile|appendFile|unlink|rename|rmSync|mkdir|createWriteStream|copyFile/.test(src));
check('L1 the reader never reads the clock or the network', !/new Date|Date\.now|http|require\('net'\)/.test(src));

// ---------- L2 pieces ----------
const P = (a) => JSON.stringify(B.parseCsv(a));
check('csv: plain, quoted comma, doubled quote, BOM, CRLF', P('\uFEFFa,"b,c","d""e"\r\n1,2,3\r\n') === JSON.stringify([['a', 'b,c', 'd"e'], ['1', '2', '3']]));
check('csv: line break inside quotes stays in the field; blank lines dropped', P('a,"x\ny"\n\n\nb,c') === JSON.stringify([['a', 'x\ny'], ['b', 'c']]));
check('csv: trailing comma gives an extra empty field, last line without newline kept', P('a,b,\nc,d,') === JSON.stringify([['a', 'b', ''], ['c', 'd', '']]));
check('csv: empty / null input -> no rows', P('') === '[]' && P(null) === '[]');
const cents = [['20.24', 2024], ['-1.7', -170], ['1,147.03', 114703], ['$5', 500], ['-$5.50', -550], ['0', 0], ['-0.00', 0], ['.5', null], ['1.234', null], ['abc', null], ['', null], ['1e3', null], ['--5', null], ['5-', null], ['99999999999999999', null]];
for (const [i, o] of cents) check('toCents(' + JSON.stringify(i) + ') = ' + o, B.toCents(i) === o, String(B.toCents(i)));
check('toCents: never negative zero', Object.is(B.toCents('-0.00'), 0) && !Object.is(B.toCents('-0'), -0));
check('toCents: non-string -> null', B.toCents(5) === null && B.toCents(null) === null);
const dates = [['11/26/2026', '2026-11-26'], ['2026-11-26', '2026-11-26'], ['1/5/2026', '2026-01-05'], ['02/29/2028', '2028-02-29'], ['02/29/2027', null], ['2026-13-01', null], ['2026-04-31', null], ['13/01/2026', null], ['11/26/26', null], ['', null], ['2026-11-26T10:00', null], ['01/01/1850', null]];
for (const [i, o] of dates) check('toDate(' + JSON.stringify(i) + ') = ' + o, B.toDate(i) === o);

// ---------- L2 the four bank layouts (made-up rows in the real layouts) ----------
const chaseCard = 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/26/2026,11/27/2026,SHOP  ONE,Food & Drink,Sale,-1.70,\n11/26/2026,11/26/2026,Payment Thank You-Mobile,,Payment,20.24,\n';
let p = B.parseBankCsv(chaseCard);
check('chase card: layout, two rows, spending negative, payment positive', p.format === 'chase_card' && p.rows.length === 2 && p.rows[0].amountCents === -170 && p.rows[1].amountCents === 2024);
check('chase card: both dates, category kept, empty category -> null, spaces tidied', p.rows[0].date === '2026-11-26' && p.rows[0].postDate === '2026-11-27' && p.rows[0].category === 'Food & Drink' && p.rows[1].category === null && p.rows[0].description === 'SHOP ONE');
const chaseChk = 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,11/27/2026,"Payment to card ending in 5686 11/27",-20.24,LOAN_PMT,3347.19,,\nCREDIT,11/27/2026,"PAYROLL      PPD ID: 1",1147.03,ACH_CREDIT,3367.43,,\n';
p = B.parseBankCsv(chaseChk);
check('chase checking: extra trailing comma is fine, balances read, spaces tidied', p.format === 'chase_checking' && p.rows.length === 2 && p.rows[0].balanceCents === 334719 && p.rows[1].description === 'PAYROLL PPD ID: 1' && p.rows[1].amountCents === 114703);
const sofi = 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,CAPITAL ONE,DIRECT_PAY,-83.29,1467.14,Posted\n2026-11-27,SOMETHING,CARD,-5,1550.43,Pending\n2026-11-25,DEP,DEPOSIT,240,1555.43,Posted\n';
p = B.parseBankCsv(sofi);
check('sofi: Posted rows read, Pending row set aside (not lost)', p.format === 'sofi' && p.rows.length === 2 && p.skipped.length === 1 && /Pending/.test(p.skipped[0].why) && p.skipped[0].amountCents === -500);
const cap = 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-26,2026-11-27,6344,CAPITAL ONE MOBILE PYMT,Payment/Credit,,83.29\n2026-11-24,2026-11-25,6344,SHOP,Merchandise,45.39,\n';
p = B.parseBankCsv(cap);
check('capital one: Debit becomes NEGATIVE, Credit positive', p.format === 'capital_one' && p.rows[0].amountCents === 8329 && p.rows[1].amountCents === -4539);
check('capital one: no balance column -> null', p.rows[0].balanceCents === null);
const capBad = cap + '2026-11-20,2026-11-21,6344,BOTH,X,1.00,2.00\n2026-11-20,2026-11-21,6344,NEITHER,X,,\n2026-11-20,2026-11-21,6344,NEG,X,-3.00,\n';
p = B.parseBankCsv(capBad);
check('capital one: both / neither / negative debit are PROBLEMS, never guessed', p.rows.length === 2 && p.problems.length === 3 && p.problems.map((x) => x.line).join() === '4,5,6');

// ---------- L3 junk is reported, never swallowed ----------
p = B.parseBankCsv('Date,Description,Type,Amount,Current balance,Status\n2026-02-30,X,Y,5,5,Posted\n2026-02-01,X,Y,abc,5,Posted\n2026-02-01,X,Y,5,zz,Posted\n2026-02-01,ok,Y,5,5,Posted\n');
check('junk rows: bad date / amount / balance each reported with their line; good row kept', p.rows.length === 1 && p.problems.length === 3 && p.problems.map((x) => x.line).join() === '2,3,4');
p = B.parseBankCsv('Foo,Bar\n1,2\n');
check('unknown layout: named problem, no rows', p.format === null && p.rows.length === 0 && /unknown column layout/.test(p.problems[0].reason));
check('empty file: a problem, not a crash', B.parseBankCsv('').problems.length === 1 && B.parseBankCsv(null).problems.length === 1);
check('header only: layout known, zero rows', B.parseBankCsv('Date,Description,Type,Amount,Current balance,Status\n').rows.length === 0);
check('header names are case and space tolerant', B.detectFormat([' DATE ', 'description', 'TYPE', 'Amount', 'Current Balance', 'status']) === 'sofi');
check('chase card is not mistaken for capital one (both have Transaction Date)', B.detectFormat(['Transaction Date', 'Post Date', 'Description', 'Category', 'Type', 'Amount', 'Memo']) === 'chase_card' && B.detectFormat(['Transaction Date', 'Posted Date', 'Card No.', 'Description', 'Category', 'Debit', 'Credit']) === 'capital_one');
p = B.parseBankCsv('Date,Description,Type,Amount,Current balance,Status\n2026-02-01,"a\nb",Y,5,5,Posted\n');
check('a description with a line break is one tidy line', p.rows.length === 1 && p.rows[0].description === 'a b');

// ---------- L3 balance chain ----------
const rowsDesc = B.parseBankCsv(sofi.replace(',Pending', ',Posted')).rows;
check('chain: consistent newest-first file has 0 breaks', B.balanceChainBreaks(rowsDesc).breaks === 0 && B.balanceChainBreaks(rowsDesc).checked === 2);
check('chain: the same file oldest-first also has 0 breaks', B.balanceChainBreaks(rowsDesc.slice().reverse()).breaks === 0);
const gap = B.parseBankCsv('Date,Description,Type,Amount,Current balance,Status\n2026-11-27,A,X,-10,90,Posted\n2026-11-25,B,X,-5,200,Posted\n2026-11-24,C,X,-5,205,Posted\n').rows;
check('chain: a missing row shows as exactly 1 break', B.balanceChainBreaks(gap).breaks === 1 && B.balanceChainBreaks(gap).checked === 2);
check('chain: rows without balances are not checked', B.balanceChainBreaks(B.parseBankCsv(cap).rows).checked === 0);
check('chain: a skipped pending row is NOT in rows, so it can cause a break (that is why skipped rows are listed)', B.parseBankCsv(sofi).skipped.length === 1);

// ---------- L4 size and speed ----------
let big = 'Date,Description,Type,Amount,Current balance,Status\n';
let bal = 0; const lines = [];
for (let i = 0; i < 20000; i++) { bal += 100; lines.push('2026-01-' + String((i % 28) + 1).padStart(2, '0') + ',ROW ' + i + ',X,1.00,' + (bal / 100).toFixed(2) + ',Posted'); }
big += lines.reverse().join('\n');
let t0 = Date.now(); const pb = B.parseBankCsv(big);
check('L4 20,000 rows parse fast and all are read', pb.rows.length === 20000 && pb.problems.length === 0 && Date.now() - t0 < 3000);
check('L4 the 20,000-row chain is intact (0 breaks)', B.balanceChainBreaks(pb.rows).breaks === 0 && B.balanceChainBreaks(pb.rows).checked === 19999);

// ---------- L5 extreme ----------
check('L5 a 1 MB single field does not crash', B.parseBankCsv('Date,Description,Type,Amount,Current balance,Status\n2026-01-01,' + 'x'.repeat(1000000) + ',X,1,1,Posted\n').rows.length === 1);
check('L5 numbers and objects instead of text do not crash', B.parseBankCsv(12345).problems.length >= 1 && B.parseBankCsv({}).problems.length >= 1);
check('L5 a stray quote does not hang or lose the layout check', B.parseBankCsv('Date,Description,Type,Amount,Current balance,Status\n2026-01-01,"unterminated,X,1,1,Posted\n').rows.length + B.parseBankCsv('"').problems.length >= 1);

// ---------- CLI ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bcsv-')), f = path.join(tmp, 'a.csv');
fs.writeFileSync(f, sofi);
const before = fs.readFileSync(f, 'utf8'), names = fs.readdirSync(tmp).join();
const outp = cp.execFileSync('node', [path.join(__dirname, 'bankcsv.js'), f], { encoding: 'utf8' });
check('CLI prints layout, counts, dates and the chain check, and NO descriptions', /Layout: sofi/.test(outp) && /Rows read: 2 +skipped \(not posted\): 1/.test(outp) && /Dates: 2026-11-25 to 2026-11-27/.test(outp) && /Running balance check/.test(outp) && !/CAPITAL ONE|DEP|SOMETHING/.test(outp));
check('CLI leaves the file and folder exactly as they were', fs.readFileSync(f, 'utf8') === before && fs.readdirSync(tmp).join() === names);
const nf = cp.spawnSync('node', [path.join(__dirname, 'bankcsv.js'), path.join(tmp, 'nope.csv')], { encoding: 'utf8' });
check('CLI on a missing file says so, exit 1', nf.status === 1 && /Could not read/.test(nf.stdout));
check('CLI with no path prints usage', /Usage/.test(cp.spawnSync('node', [path.join(__dirname, 'bankcsv.js')], { encoding: 'utf8' }).stdout));
fs.rmSync(tmp, { recursive: true, force: true });

console.log(failed === 0 ? passed + '/' + passed + ' passed' : passed + '/' + (passed + failed) + ' passed, ' + failed + ' FAILED');
process.exit(failed === 0 ? 0 : 1);