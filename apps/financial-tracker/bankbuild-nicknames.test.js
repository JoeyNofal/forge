// Run:  node bankbuild-nicknames.test.js     (from apps/financial-tracker)
// The bank rebuild with nickname rules: names are applied while the entries are made, from the ORIGINAL bank text.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const D = require('./bankbuild.js'), L = require('./ledger.js'), N = require('./nicknames.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }

// ---------- fixtures (made-up) ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bnick-'));
const w = (n, t) => fs.writeFileSync(path.join(tmp, n), t);
w('vault.csv', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,11/27/2026,"Zelle payment to ALEX EXAMPLE 99999999999",-20.00,X,980.00,,\nDEBIT,11/26/2026,"Payment to Chase card ending in 1111 11/26",-50.00,LOAN_PMT,1000.00,,\nCREDIT,11/26/2026,"PAYROLL EXAMPLE CO",200.00,ACH_CREDIT,1050.00,,\n');
w('flex.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-27,SOFI ROW A,X,-10,90,Posted\n2026-11-25,SOFI ROW B,X,100,100,Posted\n');
w('funds.csv', 'Date,Description,Type,Amount,Current balance,Status\n2026-11-26,DEP,X,300,300,Posted\n');
w('freedom.csv', 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/22/2026,11/22/2026,Payment Thank You-Mobile,,Payment,30.00,\n11/20/2026,11/21/2026,SHOP ONE,Food & Drink,Sale,-30.00,\n');
w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-23,2026-11-23,6344,CAPITAL ONE MOBILE PYMT,Payment/Credit,,15.00\n2026-11-20,2026-11-21,6344,SHOP TWO,Merchandise,15.00,\n');
const acct = (id, name, kind, role) => ({ id, name, kind, role, openingCents: 12345, openingDate: '2026-02-02', closed: false });
const mk = () => ({ schemaVersion: 2, settings: { hours: 40 }, accounts: [acct('vault', 'VAULT', 'bank', 'vault'), acct('flex', 'FLEX', 'bank', 'flex'), acct('funds', 'FUNDS', 'savings', 'funds'), acct('cc', 'FREEDOM', 'credit_card', 'none'), acct('cc2', 'SAVOR', 'credit_card', 'none'), acct('car_loan', 'Car Loan', 'loan', 'none'), acct('brex', 'BREX', 'receivable', 'none')],
  transactions: [{ id: 'o1', accountId: 'vault', date: '2026-03-01', amountCents: -500, description: 'old vault one', type: 'transaction' }] });
const owed = { freedom: 0, savor: 0 };
const rules = N.tidyRules([
  { match: 'zelle payment to alex', show: 'Rent', amountCents: 2000 },
  { match: 'zelle payment to alex', show: 'Alex' },
  { match: 'payroll', show: 'Paycheck' },
  { match: 'shop', show: 'A shop' },
  { match: 'nothing matches this', show: 'Never' }]).rules;

// ---------- L2: in-process ----------
const data = mk(), before = JSON.stringify(data);
const p0 = D.preview(data, tmp, owed, {});
const p1 = D.preview(data, tmp, owed, { nicknames: rules });
const find = (p, acc, bankPart) => p.data.transactions.find((t) => t.accountId === acc && String(t.bankText).includes(bankPart));
check('without nicknames nothing changes: cleaned bank text, no nicknames list in the file', !p0.error && p0.proof.ok && find(p0, 'vault', 'Zelle').description === 'Zelle payment to ALEX EXAMPLE' && !('nicknames' in p0.data) && p0.rebuilt.nickInfo === null);
check('with nicknames the proof is still ALL OK', !p1.error && p1.proof.ok, JSON.stringify(p1.proof && p1.proof.problems));
check('the amount rule wins when the amount fits (money out of 20.00)', find(p1, 'vault', 'Zelle').description === 'Rent');
check('other entries get their nickname from the original text', find(p1, 'vault', 'PAYROLL').description === 'Paycheck' && find(p1, 'cc', 'SHOP ONE').description === 'A shop' && find(p1, 'cc2', 'SHOP TWO').description === 'A shop');
check('entries no rule fits keep the cleaned bank text', find(p1, 'flex', 'SOFI ROW A').description === 'SOFI ROW A' && find(p1, 'funds', 'DEP').description === 'DEP');
check('the original bank text is still stored on every nicknamed entry', find(p1, 'vault', 'Zelle').bankText === 'Zelle payment to ALEX EXAMPLE 99999999999' && find(p1, 'vault', 'PAYROLL').bankText === 'PAYROLL EXAMPLE CO');
check('the counts are right: 4 entries named (Rent, Paycheck, two shops) by 3 of 5 rules; 2 rules matched nothing', p1.rebuilt.nickInfo.entries === 4 && p1.rebuilt.nickInfo.rules === 5 && p1.rebuilt.nickInfo.unused === 2, JSON.stringify(p1.rebuilt.nickInfo));
check('the rules are carried into the new file', JSON.stringify(p1.data.nicknames) === JSON.stringify(rules));
check('amounts, dates and balances are identical with and without nicknames', JSON.stringify(p0.data.transactions.map((t) => [t.id, t.accountId, t.date, t.amountCents])) === JSON.stringify(p1.data.transactions.map((t) => [t.id, t.accountId, t.date, t.amountCents])) && L.netWorthCents(p0.data, '2199-12-31') === L.netWorthCents(p1.data, '2199-12-31'));
check('the input data is never changed', JSON.stringify(data) === before);
check('transfers are still linked the same way', p0.link.pairs === p1.link.pairs);
check('the preview text mentions nicknames with counts only', (() => { const t = D.render(p1); return /nicknames: 4 new entries named by 3 of 5 rules \(2 rule\(s\) matched nothing\)/.test(t) && !/Paycheck|Rent|A shop/.test(t); })(), D.render(p1).split('\n').find((x) => /nicknames/.test(x)));
check('without nicknames the preview has no nicknames line', !/nicknames:/.test(D.render(p0)));
check('an amount rule does not fire on a different amount', (() => { const r = N.tidyRules([{ match: 'zelle payment to alex', show: 'Rent', amountCents: 2001 }]).rules; return D.preview(data, tmp, owed, { nicknames: r }).data.transactions.find((t) => /Zelle/.test(t.bankText || '')).description === 'Zelle payment to ALEX EXAMPLE'; })());
check('rules match the ORIGINAL bank text, including parts the tidy name drops (long reference numbers)', (() => { const r = N.tidyRules([{ match: '99999999999', show: 'ByNumber' }]).rules; return D.preview(data, tmp, owed, { nicknames: r }).data.transactions.find((t) => /Zelle/.test(t.bankText || '')).description === 'ByNumber'; })());
check('an empty rules list changes nothing and adds no nicknames key', (() => { const r = D.preview(data, tmp, owed, { nicknames: [] }); return r.proof.ok && !('nicknames' in r.data) && r.rebuilt.nickInfo === null; })());

// ---------- L3: the command line ----------
const run = (args) => cp.spawnSync(process.execPath, [path.join(__dirname, 'bankbuild.js')].concat(args), { encoding: 'utf8' });
const base = path.join(tmp, 'base.json'); fs.writeFileSync(base, JSON.stringify(data));
const nf = path.join(tmp, 'mine.json'); fs.writeFileSync(nf, JSON.stringify({ other: 1, nicknames: [{ match: ' PAYROLL ', show: ' Paycheck ' }, { match: 'zelle payment to alex', show: 'Rent', amountCents: 2000 }] }));
const common = [base, tmp, '--owed', 'freedom=0', '--owed', 'savor=0'];
let r = run(common.concat(['--nicknames-from', nf]));
check('--nicknames-from works and the preview says how many entries were named', r.status === 0 && /nicknames: 2 new entries named by 2 of 2 rules/.test(r.stdout) && /PROOF: ALL OK/.test(r.stdout), r.stdout.slice(-300) + r.stderr);
const out = path.join(tmp, 'out.json');
r = run(common.concat(['--nicknames-from', nf, '--write', out]));
const written = r.status === 0 && fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
check('--write saves the names and the nickname list in the new file', !!written && written.nicknames.length === 2 && written.transactions.some((t) => t.description === 'Paycheck' && /PAYROLL/.test(t.bankText)) && written.transactions.some((t) => t.description === 'Rent') && L.validate(written).length === 0, r.stdout.slice(-300));
check('the file given to --nicknames-from may be the same kind of file the app saves (extra keys are fine)', r.status === 0);
const bad = path.join(tmp, 'bad.json'); fs.writeFileSync(bad, JSON.stringify({ nicknames: [{ match: 'SECRETWORD', show: '' }] }));
r = run(common.concat(['--nicknames-from', bad]));
check('a bad nickname list is refused with the rule number, and never prints the text', r.status === 2 && /nickname 1:/.test(r.stdout) && !/SECRETWORD/.test(r.stdout + r.stderr));
const none = path.join(tmp, 'none.json'); fs.writeFileSync(none, JSON.stringify({ nicknames: [] }));
check('an empty nickname list is refused (probably the wrong file)', run(common.concat(['--nicknames-from', none])).status === 2 && /no nicknames/.test(run(common.concat(['--nicknames-from', none])).stdout));
const nokey = path.join(tmp, 'nokey.json'); fs.writeFileSync(nokey, JSON.stringify({ settings: {} }));
check('a file without a nicknames list is refused', run(common.concat(['--nicknames-from', nokey])).status === 2);
check('a missing file is refused without a stack trace', (() => { const x = run(common.concat(['--nicknames-from', path.join(tmp, 'nope.json')])); return x.status === 2 && /Could not read the nicknames file/.test(x.stdout) && !/at Object|node:internal/.test(x.stdout + x.stderr); })());
check('a file that is not JSON is refused', (() => { const f = path.join(tmp, 'junk.json'); fs.writeFileSync(f, 'not json'); const x = run(common.concat(['--nicknames-from', f])); return x.status === 2 && /Could not read the nicknames file/.test(x.stdout); })());
check('--nicknames-from with no file name is refused with a clear message', (() => { const x = run(common.concat(['--nicknames-from'])); return x.status === 2 && /needs a file name/.test(x.stdout); })());
check('the nicknames file name is not mistaken for the two main files', (() => { const x = run(['--nicknames-from', nf, base, tmp, '--owed', 'freedom=0', '--owed', 'savor=0']); return x.status === 0 && /PROOF: ALL OK/.test(x.stdout); })());
check('the old command (no nicknames flag) behaves as before', (() => { const x = run(common); return x.status === 0 && !/nicknames:/.test(x.stdout); })());

fs.rmSync(tmp, { recursive: true, force: true });
console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);