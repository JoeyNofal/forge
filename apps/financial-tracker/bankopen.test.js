// Run:  node bankopen.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const O = require('./bankopen.js'), B = require('./bankcsv.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankopen.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 never writes, deletes or renames anything', !/writeFile|appendFile|unlink|rename|rmSync|mkdir|createWriteStream|copyFile/.test(src));
check('L1 never reads the clock or the network', !/new Date|Date\.now|http|require\('net'\)/.test(src));

// ---------- helpers ----------
const row = (date, amt, bal) => ({ line: 2, date, postDate: null, amountCents: amt, description: 'd', category: null, type: null, balanceCents: bal === undefined ? null : bal, status: null });

// ---------- L2 balance files ----------
// newest first: -10 -> 90 ; -5 -> 100 ; opening = 100 - (-5) = 105
let rs = [row('2026-11-27', -1000, 9000), row('2026-11-25', -500, 10000)];
let x = O.openingFromBalances(rs);
check('opening balance = oldest row balance minus its amount', x.openingCents === 10500 && x.openingDate === '2026-11-25' && x.lastDate === '2026-11-27');
check('the computed end equals the newest balance (OK) and nothing is broken', x.matches === true && x.computedEndCents === 9000 && x.endCents === 9000 && x.breaks === 0 && x.netCents === -1500 && x.rowCount === 2);
x = O.openingFromBalances(rs.slice().reverse());
check('a file listed oldest-first gives the same answer', x.openingCents === 10500 && x.matches === true);
x = O.openingFromBalances([row('2026-11-27', -1000, 9000), row('2026-11-25', -500, 9999)]);
check('a broken chain is reported as MISMATCH, not hidden', x.matches === false && x.breaks === 1);
x = O.openingFromBalances([row('2026-11-27', 1000, 2000), row('2026-11-25', 1000, 1000)]);
check('an account that started at zero has opening exactly 0', x.openingCents === 0 && x.matches === true);
x = O.openingFromBalances([row('2026-11-27', -1000, 9000), row('2026-11-25', -500, null)]);
check('rows without a balance: a clear error, not a guess', x.error === 'some rows have no balance');
check('no rows: a clear error', O.openingFromBalances([]).error === 'no rows');
x = O.openingFromBalances([row('2026-11-27', 300, 500), row('2026-11-27', 200, 200), row('2026-11-27', 0, 0)]);
check('several rows on the same day work (newest listed first)', x.openingCents === 0 && x.matches === true && x.openingDate === '2026-11-27');

// ---------- L2 card files ----------
x = O.openingFromOwed([row('2026-11-01', 11817), row('2026-11-02', 0)], 0);
check('card: you owe 0 now and payments exceeded purchases by $118.17 -> you owed $118.17 at the start', x.openingCents === 11817 && x.kind === 'owed' && x.openingDate === '2026-11-01');
x = O.openingFromOwed([row('2026-11-01', -2568), row('2026-11-02', 0)], 0);
check('card: purchases exceeded payments and you owe 0 now -> a CREDIT at the start (negative)', x.openingCents === -2568);
x = O.openingFromOwed([row('2026-11-01', -5000), row('2026-11-05', 2000)], 7500);
check('card: owing 75.00 now, purchases 50.00 and payments 20.00 -> started owing 45.00', x.openingCents === 4500 && x.endCents === 7500);
check('card: a missing --owed amount is a clear error', O.openingFromOwed([row('2026-11-01', 1)], undefined).error === 'needs --owed' && O.openingFromOwed([row('2026-11-01', 1)], 1.5).error === 'needs --owed');
check('card: no rows is an error', O.openingFromOwed([], 0).error === 'no rows');
check('card: --owed is the amount at the END (adding rows later moves the start)', O.openingFromOwed([row('2026-11-01', -1000)], 0).openingCents === -1000 && O.openingFromOwed([row('2026-11-01', -1000), row('2026-11-02', -1000)], 0).openingCents === -2000);

// ---------- L3 --owed parsing ----------
check('parseOwed: names and amounts', JSON.stringify(O.parseOwed(['x', '--owed', 'freedom=0', '--owed', 'savor=12.34', '--owed', 'a=-5'])) === JSON.stringify({ freedom: 0, savor: 1234, a: -500 }));
check('parseOwed: junk is collected, never accepted', O.parseOwed(['--owed', 'freedom=abc']).__bad.length === 1 && O.parseOwed(['--owed']).__bad.length === 1 && O.parseOwed(['--owed', 'nonsense']).__bad.length === 1);
check('parseOwed: no --owed at all is an empty answer', Object.keys(O.parseOwed(['folder'])).length === 0);

// ---------- L3 folder + render ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bopen-'));
const w = (n, t) => fs.writeFileSync(path.join(tmp, n), t);
w('vault.csv', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,11/27/2026,SECRET ONE,-10.00,X,90.00,,\nDEBIT,11/25/2026,SECRET TWO,-5.00,X,100.00,,\n');
w('flex.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,SECRET THREE,X,-10,90,Posted\n2026-11-25,SECRET FOUR,X,-5,5555,Posted\n');
w('freedom.csv', 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/01/2026,11/02/2026,SECRET FIVE,,Sale,-25.68,\n');
w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-03,2026-11-04,6344,SECRET SIX,X,10.00,\n');
const res = O.analyze(tmp, { freedom: 0, savor: 0 });
const by = (n) => res.find((q) => q.name === n);
check('analyze: vault OK, flex MISMATCH, freedom and savor from --owed', by('vault').matches === true && by('flex').matches === false && by('freedom').openingCents === -2568 && by('savor').openingCents === -1000);
check('analyze: funds.csv missing is a message, not a crash', /not found/.test(by('funds').error));
check('render: says what the starting balance is and that it ends on the file\'s own balance', /STARTING BALANCE \$105\.00 on 2026-11-25/.test(O.render(by('vault'))) && /\(OK\)/.test(O.render(by('vault'))));
check('render: a mismatch is shouted', /MISMATCH/.test(O.render(by('flex'))));
check('render: a credit is named as a credit', /STARTING AMOUNT OWED -\$25\.68 \(a credit in your favour\)/.test(O.render(by('freedom'))));
check('render: missing --owed tells you what to add', /add --owed freedom=/.test(O.render(O.analyze(tmp, {}).find((q) => q.name === 'freedom'))));
check('render: no descriptions anywhere', !/SECRET/.test(res.map(O.render).join('\n')));
w('savor.csv', 'Foo,Bar\n1,2\n');
check('an unknown layout is reported', /unknown column layout/.test(O.analyze(tmp, { savor: 0 }).find((q) => q.name === 'savor').error));
w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-13-45,2026-11-04,6344,X,X,10.00,\n2026-11-03,2026-11-04,6344,X,X,10.00,\n');
check('rows with problems are counted and flagged "fix these first"', /fix these first/.test(O.render(O.analyze(tmp, { savor: 0 }).find((q) => q.name === 'savor'))));

// ---------- L4 size ----------
const big = []; let bal = 0;
for (let i = 0; i < 20000; i++) { bal += 100; big.push(row('2026-01-' + String((i % 28) + 1).padStart(2, '0'), 100, bal)); }
const t0 = Date.now(); x = O.openingFromBalances(big.slice().reverse());
check('L4 20,000 rows are handled fast', Date.now() - t0 < 3000 && x.rowCount === 20000);

// ---------- L5 extreme ----------
check('L5 an absurd --owed does not crash', O.openingFromOwed([row('2026-11-01', 1)], Number.MAX_SAFE_INTEGER).kind === 'owed');
check('L5 a huge balance does not crash', O.openingFromBalances([row('2026-11-01', 1, Number.MAX_SAFE_INTEGER)]).kind === 'balance');

// ---------- CLI ----------
const hashAll = () => fs.readdirSync(tmp).sort().map((n) => n + ':' + crypto.createHash('sha256').update(fs.readFileSync(path.join(tmp, n))).digest('hex')).join('|');
w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-03,2026-11-04,6344,SECRET SIX,X,10.00,\n');
const h0 = hashAll();
const cli = (args) => cp.spawnSync('node', [path.join(__dirname, 'bankopen.js')].concat(args), { encoding: 'utf8' });
let o = cli([tmp, '--owed', 'freedom=0', '--owed', 'savor=0']);
check('CLI prints each file, the starting numbers, and NO descriptions', /STARTING BALANCE \$105\.00/.test(o.stdout) && /STARTING AMOUNT OWED -\$25\.68/.test(o.stdout) && /STARTING AMOUNT OWED -\$10\.00/.test(o.stdout) && !/SECRET/.test(o.stdout));
check('CLI leaves the folder exactly as it was', hashAll() === h0);
o = cli(['--owed', 'freedom=0', '--owed', 'savor=0', tmp]);
check('CLI also works when --owed comes BEFORE the folder', /STARTING BALANCE \$105\.00/.test(o.stdout) && o.status === 0);
check('CLI without --owed says what to add', /add --owed savor=/.test(cli([tmp]).stdout));
o = cli([tmp, '--owed', 'savor=abc']);
check('CLI with a bad --owed refuses (exit 2)', o.status === 2 && /Could not read --owed/.test(o.stdout));
check('CLI with no folder prints usage', cli([]).status === 2 && /Usage/.test(cli([]).stdout));
fs.rmSync(tmp, { recursive: true, force: true });

console.log(failed === 0 ? passed + '/' + passed + ' passed' : passed + '/' + (passed + failed) + ' passed, ' + failed + ' FAILED');
process.exit(failed === 0 ? 0 : 1);