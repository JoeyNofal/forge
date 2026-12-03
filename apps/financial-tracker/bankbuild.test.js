// Run:  node bankbuild.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const D = require('./bankbuild.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankbuild.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 the preview never writes, deletes or renames anything', !/writeFile|appendFile|unlink|rename|rmSync|mkdir|createWriteStream|copyFile/.test(src));
check('L1 never reads the clock or the network', !/new Date|Date\.now|http|require\('net'\)/.test(src));
check('L1 no personal names are written into the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra|progressive|northern indiana/i.test(src));

// ---------- fixtures (made-up) ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bbuild-'));
const w = (n, t) => fs.writeFileSync(path.join(tmp, n), t);
w('vault.csv', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,11/27/2026,"Zelle payment to ALEX EXAMPLE 99999999999",-20.00,X,980.00,,\nDEBIT,11/26/2026,"Payment to Chase card ending in 1111 11/26",-50.00,LOAN_PMT,1000.00,,\nCREDIT,11/26/2026,"PAYROLL EXAMPLE CO",200.00,ACH_CREDIT,1050.00,,\n');
w('flex.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,SOFI ROW A,X,-10,90,Posted\n2026-11-25,SOFI ROW B,X,100,100,Posted\n');
w('funds.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-26,DEP,X,300,300,Posted\n');
w('freedom.csv', 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/22/2026,11/22/2026,Payment Thank You-Mobile,,Payment,30.00,\n11/20/2026,11/21/2026,SHOP ONE,Food & Drink,Sale,-30.00,\n');
w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-23,2026-11-23,6344,CAPITAL ONE MOBILE PYMT,Payment/Credit,,15.00\n2026-11-20,2026-11-21,6344,SHOP TWO,Merchandise,15.00,\n');
const acct = (id, name, kind, role) => ({ id, name, kind, role, openingCents: 12345, openingDate: '2026-02-02', closed: false });
const mk = () => ({ schemaVersion: 2, settings: { hours: 40 }, accounts: [acct('vault', 'VAULT', 'bank', 'vault'), acct('flex', 'FLEX', 'bank', 'flex'), acct('funds', 'FUNDS', 'savings', 'funds'), acct('cc', 'FREEDOM', 'credit_card', 'none'), acct('cc2', 'SAVOR', 'credit_card', 'none'), acct('car_loan', 'Car Loan', 'loan', 'none'), acct('brex', 'BREX', 'receivable', 'none')],
  transactions: [
    { id: 'o1', accountId: 'vault', date: '2026-03-01', amountCents: -500, description: 'old vault one', type: 'transaction' },
    { id: 'o2', accountId: 'vault', date: '2026-03-02', amountCents: -1000, description: 'to loan', type: 'transfer', transferId: 'o2', linkedId: 'o3' },
    { id: 'o3', accountId: 'car_loan', date: '2026-03-02', amountCents: 1000, description: 'loan paid', type: 'transfer', transferId: 'o2', linkedId: 'o2' },
    { id: 'o4', accountId: 'flex', date: '2026-03-03', amountCents: 700, description: 'old flex', type: 'transaction' },
    { id: 'o5', accountId: 'brex', date: '2026-03-04', amountCents: 2000, description: 'brex start', type: 'transaction' },
    { id: 'o6', accountId: 'cc', date: '2026-03-05', amountCents: -300, description: 'old card', type: 'transaction' }], other: { keep: 'me' } });
const owed = { freedom: 0, savor: 0 };

// ---------- L2 reading the files ----------
let li = D.loadInputs(tmp, owed);
check('loadInputs reads all five files', !li.error && li.inputs.length === 5);
const I = (n) => li.inputs.find((i) => i.name === n);
check('starting balances come out right', I('vault').opening.openingCents === 85000 && I('vault').opening.openingDate === '2026-11-26' && I('flex').opening.openingCents === 0 && I('funds').opening.openingCents === 0 && I('freedom').opening.openingCents === 0 && I('savor').opening.openingCents === 0);
check('chrono order is oldest first, same-day rows keep their order', I('vault').chrono[0].amountCents === 20000 && I('vault').chrono[2].amountCents === -2000);
check('a missing --owed is a clear error', /add --owed freedom=/.test(D.loadInputs(tmp, { savor: 0 }).error));
check('a missing file is a clear error', /not found/.test((() => { const t2 = fs.mkdtempSync(path.join(os.tmpdir(), 'bbuild2-')); const r = D.loadInputs(t2, owed); fs.rmSync(t2, { recursive: true }); return r.error; })()));
w('flex.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,SOFI ROW A,X,-10,95,Posted\n2026-11-25,SOFI ROW B,X,100,100,Posted\n');
check('a broken running balance is refused', /does not add up/.test(D.loadInputs(tmp, owed).error));
w('flex.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,SOFI ROW A,X,-10,90,Posted\n2026-11-27,PENDING ONE,X,-3,87,Pending\n2026-11-25,SOFI ROW B,X,100,100,Posted\n');
check('a pending row is refused (it would break the balance)', /skipped row/.test(D.loadInputs(tmp, owed).error));
w('flex.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,SOFI ROW A,X,-10,90,Posted\nbad-date,SOFI ROW B,X,100,100,Posted\n');
check('a problem row is refused', /problem row/.test(D.loadInputs(tmp, owed).error));
w('flex.csv', 'Foo,Bar\n1,2\n');
check('an unknown layout is refused', /unknown column layout/.test(D.loadInputs(tmp, owed).error));
w('flex.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,SOFI ROW A,X,-10,90,Posted\n2026-11-25,SOFI ROW B,X,100,100,Posted\n');
li = D.loadInputs(tmp, owed);

// ---------- L2 rebuild ----------
const data = mk(), before = JSON.stringify(data);
const rb = D.rebuild(data, li.inputs);
check('rebuild never changes the data it was given', JSON.stringify(data) === before);
check('old entries of the five accounts are removed and returned for the log', rb.removed.length === 4 && rb.removed.map((t) => t.id).sort().join() === 'o1,o2,o4,o6');
check('entries of other accounts are kept untouched (brex)', rb.data.transactions.some((t) => t.id === 'o5' && JSON.stringify(t) === JSON.stringify(data.transactions[4])));
check('a kept entry whose partner was replaced is unlinked, with a note', rb.detached === 1 && (() => { const t = rb.data.transactions.find((x) => x.id === 'o3'); return t && !t.linkedId && !t.transferId && /replaced by bank rows/.test(t.note); })());
check('other file contents are carried over unchanged', rb.data.other.keep === 'me' && rb.data.settings.hours === 40 && rb.data.schemaVersion === 2);
check('accounts get their new starting balance and date; other accounts keep theirs', rb.data.accounts.find((a) => a.id === 'vault').openingCents === 85000 && rb.data.accounts.find((a) => a.id === 'vault').openingDate === '2026-11-26' && rb.data.accounts.find((a) => a.id === 'brex').openingCents === 12345);
const vaultNew = rb.data.transactions.filter((t) => t.accountId === 'vault');
check('new entries: oldest first ids, bank date and amount', vaultNew.length === 3 && vaultNew[0].id === 'b-vault-00001' && vaultNew[0].amountCents === 20000 && vaultNew[2].id === 'b-vault-00003' && vaultNew[2].date === '2026-11-27');
check('descriptions are tidied and the bank text is kept', vaultNew[2].description === 'Zelle payment to ALEX EXAMPLE' && /99999999999/.test(vaultNew[2].bankText) && vaultNew[1].description === 'Payment to Chase card ending in 1111' && vaultNew[1].bankType === 'LOAN_PMT');
check('a card category is kept; entries are marked as from the bank', rb.data.transactions.find((t) => t.accountId === 'cc' && t.amountCents === -3000).category === 'Food & Drink' && vaultNew.every((t) => t.source === 'bank' && t.type === 'transaction'));
check('every new id is unique', new Set(rb.data.transactions.map((t) => t.id)).size === rb.data.transactions.length);
let threw = ''; try { const d2 = mk(); d2.accounts = d2.accounts.filter((a) => a.id !== 'cc2'); D.rebuild(d2, li.inputs); } catch (e) { threw = e.message; }
check('a tracker file without one of the five accounts is a clear error', /no account "cc2"/.test(threw));

// ---------- L3 the proof ----------
let pr = D.prove(rb.data, li.inputs);
check('proof: the rebuilt ledger matches the bank on every day and both cards end at 0', pr.ok === true && pr.problems.length === 0 && pr.accounts.find((a) => a.id === 'vault').days === 2 && pr.accounts.find((a) => a.id === 'cc').endOk === true);
let bad = JSON.parse(JSON.stringify(rb.data)); bad.transactions.find((t) => t.id === 'b-vault-00003').amountCents -= 1;
pr = D.prove(bad, li.inputs);
check('proof: one cent wrong is caught, with the day', pr.ok === false && pr.accounts.find((a) => a.id === 'vault').mismatches[0].date === '2026-11-27');
bad = JSON.parse(JSON.stringify(rb.data)); bad.transactions = bad.transactions.filter((t) => t.id !== 'b-vault-00001');
pr = D.prove(bad, li.inputs);
check('proof: a missing entry is caught on its day', pr.ok === false && pr.accounts.find((a) => a.id === 'vault').mismatches[0].date === '2026-11-26');
bad = JSON.parse(JSON.stringify(rb.data)); bad.accounts.find((a) => a.id === 'flex').openingCents = 1;
check('proof: a wrong starting balance is caught', D.prove(bad, li.inputs).ok === false);
bad = JSON.parse(JSON.stringify(rb.data)); bad.transactions.find((t) => t.accountId === 'cc' && t.amountCents === -3000).amountCents = -3100;
check('proof: a card that ends owing the wrong amount is caught', D.prove(bad, li.inputs).accounts.find((a) => a.id === 'cc').endOk === false && D.prove(bad, li.inputs).ok === false);
bad = JSON.parse(JSON.stringify(rb.data)); bad.transactions.push({ id: 'zz', accountId: 'nope', date: '2026-01-01', amountCents: 1 });
check('proof: a shape problem in the new file makes the whole proof fail', D.prove(bad, li.inputs).ok === false && D.prove(bad, li.inputs).problems.length >= 1);
const li2 = D.loadInputs(tmp, { freedom: 500, savor: 0 });
check('a card owing 5.00 now gets the matching starting amount and passes', D.prove(D.rebuild(mk(), li2.inputs).data, li2.inputs).accounts.find((a) => a.id === 'cc').endOk === true);

// ---------- L3 cleaning descriptions ----------
const C = D.cleanDescription;
check('clean: long numbers and masks go', C('Online Transfer 31487468063 to FlexExpenses (Sofi Checking) ########6706 transaction #: 31487468063 11/04') === 'Online Transfer to FlexExpenses (Sofi Checking)');
check('clean: web id and mixed reference codes go', C('CAPITAL ONE      MOBILE PMT CA05D1A2E5B5D68 WEB ID: 9279744380') === 'CAPITAL ONE MOBILE PMT' && C('Zelle payment to SAM TEST JPM99c5badwj') === 'Zelle payment to SAM TEST');
check('clean: a trailing date goes, a card number stays', C('Payment to Chase card ending in 5686 11/18') === 'Payment to Chase card ending in 5686');
check('clean: plain text is unchanged', C('AMAZON DATA SERV PAYROLL') === 'AMAZON DATA SERV PAYROLL' && C('Interest earned') === 'Interest earned');
check('clean: if everything would be removed, the original is kept', C('12345678901') === '12345678901' && C('') === '' && C(null) === '');
check('clean: capped at 200 characters', C('x'.repeat(500)).length === 200);

// ---------- L3 linking transfers inside the preview ----------
w('freedom.csv', 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/22/2026,11/22/2026,Payment Thank You-Mobile,,Payment,50.00,\n11/20/2026,11/21/2026,SHOP ONE,Food & Drink,Sale,-50.00,\n');
const pl = D.preview(mk(), tmp, owed);
check('preview links the card payment to its VAULT row and the proof still passes', pl.proof.ok === true && pl.link.pairs === 1 && pl.link.summary['cc-vault'] === 1 && /transfers linked: 1 \(cc-vault 1\)/.test(D.render(pl)));
check('linked entries are in the data the proof checked', pl.data.transactions.filter((t) => t.type === 'transfer' && t.source === 'bank').length === 2 && L.validate(pl.data).length === 0);
w('freedom.csv', 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/22/2026,11/22/2026,Payment Thank You-Mobile,,Payment,30.00,\n11/20/2026,11/21/2026,SHOP ONE,Food & Drink,Sale,-30.00,\n');

check('the unpaired list shows the rows with date, amount and text', /--- transfer-looking rows with no partner:/.test(D.renderUnpaired(pl)) && D.renderUnpaired({ error: 'x' }) === '');

// ---------- L3 loan payments and linking another account inside the preview ----------
const pp = D.parseLoanPayment;
check('parseLoanPayment reads loan:date:amount', JSON.stringify(pp('car_loan:2026-11-06:2500')) === JSON.stringify({ loanId: 'car_loan', date: '2026-11-06', cents: 250000, fromId: 'vault' }) && pp('car_loan:2026-11-06:2,500.50').cents === 250050);
check('parseLoanPayment refuses anything else', pp('x') === null && pp('car_loan:2026-11-06:abc') === null && pp('car_loan:2026-11-06:0') === null && pp('car_loan:2026-11-06:-5') === null && pp('car_loan:11/06/2026:5') === null && pp(null) === null && pp('car_loan:2026-11-06:') === null);
const lp = D.preview(mk(), tmp, owed, { loanPayments: [{ loanId: 'car_loan', date: '2026-11-26', cents: 5000, fromId: 'vault' }], external: ['brex'] });
const lpText = D.render(lp);
check('a loan payment is linked to its VAULT row, added to the loan, and the proof still passes', lp.proof.ok === true && lp.loans.applied.length === 1 && lp.loans.applied[0].created === true && /loan payments linked: 1 \(1 added, 0 already on the loan\)/.test(lpText) && L.validate(lp.data).length === 0);
check('the other accounts are shown with their balances now', /other accounts now: .*Car Loan \$63\.45/.test(lpText) && /BREX \$143\.45/.test(lpText) && /BREX: 0 entries linked to bank rows, 1 left alone/.test(lpText));
const lpBad = D.preview(mk(), tmp, owed, { loanPayments: [{ loanId: 'car_loan', date: '2026-11-26', cents: 99999, fromId: 'vault' }] });
check('a loan payment with no matching bank row makes the whole proof FAIL, with the reason', lpBad.proof.ok === false && /PROBLEM: no vault bank row/.test(D.render(lpBad)) && /PROOF: FAILED/.test(D.render(lpBad)));
check('without options the preview behaves as before', D.preview(mk(), tmp, owed).proof.ok === true && !/loan payments linked/.test(D.render(D.preview(mk(), tmp, owed))));

// ---------- L4 size ----------
const chain = []; { let b = 0; const arr = []; for (let i = 0; i < 5000; i++) arr.push({ m: 1 + Math.floor(i / 420), d: 1 + (i % 28) }); arr.sort((x, y) => x.m - y.m || x.d - y.d); arr.forEach((x, i) => { b += 100; chain.push('DEBIT,' + String(x.m).padStart(2, '0') + '/' + String(x.d).padStart(2, '0') + '/2026,"ROW ' + i + '",1.00,X,' + (b / 100).toFixed(2) + ',,'); }); }
w('vault.csv', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + chain.reverse().join('\n') + '\n');
const t0 = Date.now(); const pv = D.preview(mk(), tmp, owed);
check('L4 5,000 rows rebuild and prove in time', Date.now() - t0 < 30000 && !pv.error && pv.proof.ok === true && pv.proof.accounts.find((a) => a.id === 'vault').rows === 5000);

// ---------- L5 CLI ----------
w('vault.csv', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,11/27/2026,"Zelle payment to ALEX EXAMPLE 99999999999",-20.00,X,980.00,,\nDEBIT,11/26/2026,"Payment to Chase card ending in 1111 11/26",-50.00,LOAN_PMT,1000.00,,\nCREDIT,11/26/2026,"PAYROLL EXAMPLE CO",200.00,ACH_CREDIT,1050.00,,\n');
const tf = path.join(tmp, 'v2.json'); fs.writeFileSync(tf, JSON.stringify(mk()));
const hashAll = () => fs.readdirSync(tmp).sort().map((n) => n + ':' + crypto.createHash('sha256').update(fs.readFileSync(path.join(tmp, n))).digest('hex')).join('|');
const h0 = hashAll();
const cli = (args) => cp.spawnSync('node', [path.join(__dirname, 'bankbuild.js')].concat(args), { encoding: 'utf8' });
let o = cli([tf, tmp, '--owed', 'freedom=0', '--owed', 'savor=0']);
check('CLI prints the proof, counts and amounts, and NO descriptions', o.status === 0 && /PROOF: ALL OK/.test(o.stdout) && /vault \(vault\): 3 bank rows replace 2 old entries/.test(o.stdout) && !/ALEX|PAYROLL|SHOP/.test(o.stdout));
check('CLI leaves every file exactly as it was', hashAll() === h0);
o = cli([tf, tmp, '--owed', 'freedom=0', '--owed', 'savor=-0.74']);
check('CLI shows the starting amounts, with a minus for a credit', o.status === 0 && /vault \(vault\):.*starts \$850\.00 on 2026-11-26/.test(o.stdout) && /savor \(cc2\):.*starts owing -\$0\.74 on 2026-11-20/.test(o.stdout));
o = cli([tf, tmp, '--owed', 'freedom=0', '--owed', 'savor=0', '--unpaired']);
check('CLI --unpaired lists the two card-payment rows that found no partner', o.status === 0 && /--- transfer-looking rows with no partner:/.test(o.stdout) && /vault  2026-11-26  -\$50\.00  Payment to Chase card ending in 1111/.test(o.stdout) && /cc  2026-11-22  \$30\.00  Payment Thank You-Mobile/.test(o.stdout));
o = cli([tf, tmp, '--owed', 'freedom=0', '--owed', 'savor=0']);
check('without --unpaired the list is not printed', !/--- transfer-looking rows/.test(o.stdout));
o = cli([tf, tmp, '--owed', 'freedom=0', '--owed', 'savor=0', '--loan-payment', 'car_loan:2026-11-26:50', '--link', 'brex']);
check('CLI --loan-payment and --link work together and are not mistaken for the file or folder', o.status === 0 && /loan payments linked: 1/.test(o.stdout) && /BREX: 0 entries linked/.test(o.stdout) && /PROOF: ALL OK/.test(o.stdout));
o = cli([tf, tmp, '--owed', 'freedom=0', '--owed', 'savor=0', '--loan-payment', 'car_loan:2026-11-26:777']);
check('CLI with a loan payment that finds no bank row exits 1 and says why', o.status === 1 && /PROBLEM: no vault bank row/.test(o.stdout));
o = cli([tf, tmp, '--owed', 'freedom=0', '--owed', 'savor=0', '--loan-payment', 'car_loan:2026-11-26:abc']);
check('CLI with a bad --loan-payment refuses (exit 2)', o.status === 2 && /Could not read --loan-payment/.test(o.stdout));
o = cli([tf, tmp, '--owed', 'freedom=0', '--owed', 'savor=0', '--link']);
check('CLI with --link and no account refuses (exit 2)', o.status === 2 && /--link needs an account id/.test(o.stdout));
o = cli([tf, tmp]);
check('CLI without --owed says what to add (exit 1)', o.status === 1 && /add --owed freedom=/.test(o.stdout));
o = cli([tf, tmp, '--owed', 'freedom=abc']);
check('CLI with a bad --owed refuses (exit 2)', o.status === 2);
check('CLI with no arguments prints usage', cli([]).status === 2 && /Usage/.test(cli([]).stdout));
fs.writeFileSync(path.join(tmp, 'v1.json'), JSON.stringify({ accounts: {}, transactions: [] }));
check('CLI on an old file: message, exit 1', cli([path.join(tmp, 'v1.json'), tmp, '--owed', 'freedom=0', '--owed', 'savor=0']).status === 1);
fs.rmSync(tmp, { recursive: true, force: true });

console.log(failed === 0 ? passed + '/' + passed + ' passed' : passed + '/' + (passed + failed) + ' passed, ' + failed + ' FAILED');
process.exit(failed === 0 ? 0 : 1);