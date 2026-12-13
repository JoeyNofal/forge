// Run:  node nicknameimport.test.js     (from apps/financial-tracker)
// nicknameimport.js: adds a list of nickname rules to a NEW copy of the data file. Made-up data only.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const I = require('./nicknameimport.js'), NK = require('./nicknames.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }

const acct = (id, name, kind, role) => ({ id, name, kind: kind || 'bank', role: role || 'none', openingCents: 100000, openingDate: '2026-01-01', closed: false });
let n = 0;
const e = (accountId, date, bankText, amountCents, extra) => Object.assign({ id: 'e' + (++n), accountId, date, description: 'ORIGINALNAME', bankText, amountCents, type: 'transaction', source: 'bank' }, extra || {});
const build = () => ({
  schemaVersion: 2, settings: { keep: 1 }, accounts: [acct('vault', 'VAULT', 'bank', 'vault'), acct('flex', 'FLEX', 'bank', 'flex'), acct('funds', 'FUNDS', 'savings', 'funds')],
  transactions: [
    e('vault', '2026-01-01', 'PAYROLL ACME CORP 1', 250000), e('vault', '2026-01-15', 'PAYROLL ACME CORP 2', 250000),
    e('vault', '2026-02-01', 'ZELLE PAYMENT FROM SAM 11', 46200), e('vault', '2026-02-02', 'ZELLE PAYMENT FROM SAM 12', 46200), e('vault', '2026-02-03', 'ZELLE PAYMENT FROM SAM 13', 800),
    e('vault', '2026-03-01', 'COFFEE HOUSE #12', -450), e('flex', '2026-03-02', 'COFFEE HOUSE #77', -450),
    e('vault', '2026-04-01', 'COFFEE HOUSE #5', -100, { renamedByHand: true, description: 'Mine' }),
    e('vault', '2026-04-02', 'COFFEE HOUSE', 5, { type: 'migration_adjustment' }),
    { id: 'h1', accountId: 'flex', date: '2026-04-03', description: 'typed by hand', amountCents: -1, type: 'transaction' }
  ]
});
const data = build(), before = JSON.stringify(data);
const rules = [
  { match: 'payroll acme corp', show: 'Paycheck' },
  { match: 'zelle payment from sam', show: 'Zelle from Sam' },
  { match: 'zelle payment from sam', show: 'Rent from Sam', amount: '462.00' },
  { match: 'coffee house', show: 'Coffee' },
  { match: 'zelle payment from PERSON 9', show: 'Zelle from PERSON 9' }
];

// ---------- parseRules ----------
let p = I.parseRules([{ match: ' A  b ', show: ' c ', amount: '$1,200.50' }, { match: 'x', show: 'y', amount: 750 }, { match: 'x2', show: 'y', amount: '' }, { match: 'x3', show: 'y', amount: null }, { match: 'x4', show: 'y' }]);
check('rules and amounts are read (dollars with $ and commas, numbers, empty means none)', p.ok && p.rules[0].amountCents === 120050 && p.rules[0].match === 'A b' && p.rules[1].amountCents === 75000 && !('amountCents' in p.rules[2]) && !('amountCents' in p.rules[3]) && !('amountCents' in p.rules[4]));
for (const bad of [0, '0', -5, 'abc', '1.234', '1e3', '12,34x']) check('amount refused: ' + JSON.stringify(bad), !I.parseRules([{ match: 'x', show: 'y', amount: bad }]).ok);
check('a bad amount names the rule number and never shows its text', (() => { const q = I.parseRules([{ match: 'SECRETWORD', show: 'ok' }, { match: 'SECRETWORD2', show: 'ok', amount: 'abc' }]); return !q.ok && q.errors[0].index === 2 && !JSON.stringify(q).includes('SECRETWORD'); })());
check('not a list, or a non-object entry, is refused', !I.parseRules({}).ok && !I.parseRules(null).ok && !I.parseRules('x').ok && !I.parseRules([5]).ok && !I.parseRules([null]).ok && !I.parseRules([[]]).ok);
check('missing words or name are refused with the rule number', (() => { const q = I.parseRules([{ match: 'a', show: 'b' }, { show: 'b' }]); return !q.ok && q.errors[0].index === 2; })());

// ---------- importRules ----------
let r = I.importRules(data, rules, {});
check('import: ok, input never changed, rules added', r.ok && r.added === 5 && JSON.stringify(data) === before);
check('the new file gets the rules in order, with cents', JSON.stringify(r.data.nicknames) === JSON.stringify([{ match: 'payroll acme corp', show: 'Paycheck' }, { match: 'zelle payment from sam', show: 'Zelle from Sam' }, { match: 'zelle payment from sam', show: 'Rent from Sam', amountCents: 46200 }, { match: 'coffee house', show: 'Coffee' }, { match: 'zelle payment from PERSON 9', show: 'Zelle from PERSON 9' }]));
check('without --apply no entry is touched', r.renamed === 0 && JSON.stringify(r.data.transactions) === JSON.stringify(data.transactions));
check('how many entries each rule would name (the amount rule wins its two, the plain rule keeps the other one)', r.wins.map((w) => w.wins).join() === '2,1,2,2,0', JSON.stringify(r.wins));
check('a rule that names nothing is reported (placeholder words that match no bank text)', r.silent.join() === '5');
r = I.importRules(data, rules, { apply: true });
const d = (id) => r.data.transactions.find((t) => t.id === id).description;
check('--apply names the entries: paycheck, amount rule over plain rule, coffee', d(data.transactions[0].id) === 'Paycheck' && d(data.transactions[2].id) === 'Rent from Sam' && d(data.transactions[3].id) === 'Rent from Sam' && d(data.transactions[4].id) === 'Zelle from Sam' && d(data.transactions[5].id) === 'Coffee' && d(data.transactions[6].id) === 'Coffee');
check('--apply leaves hand-named, migration and hand-typed entries alone, and counts them', d(data.transactions[7].id) === 'Mine' && d(data.transactions[8].id) === 'ORIGINALNAME' && d('h1') === 'typed by hand' && r.byHand === 1 && r.renamed === 7, JSON.stringify([r.byHand, r.renamed]));
check('only descriptions change; the bank text and everything else stay', r.data.transactions.every((t, i) => { const o = data.transactions[i]; return t.id === o.id && t.amountCents === o.amountCents && t.date === o.date && t.bankText === o.bankText && t.accountId === o.accountId; }) && r.data.settings.keep === 1 && L.validate(r.data).length === 0);
// existing nicknames stay first; duplicates are refused with the NEW rule's number
const withOld = build(); withOld.nicknames = [{ match: 'coffee house', show: 'Old coffee' }];
r = I.importRules(withOld, [{ match: 'payroll', show: 'Pay' }, { match: 'Coffee  House', show: 'Dup' }], {});
check('a rule that repeats one already in the file is refused and says which new rule', !r.ok && r.errors.length === 1 && r.errors[0].index === 2 && /same as nickname 1/.test(r.errors[0].error), JSON.stringify(r.errors));
r = I.importRules(withOld, [{ match: 'payroll', show: 'Pay' }], {});
check('existing nicknames are kept first, new ones appended', r.ok && r.data.nicknames.length === 2 && r.data.nicknames[0].show === 'Old coffee' && r.data.nicknames[1].show === 'Pay');
check('the numbering of results starts at 1 for the NEW rules', r.wins[0].index === 1 && r.wins[0].wins === 2);
r = I.importRules(data, [{ match: 'a', show: 'x' }, { match: 'A', show: 'y' }], {});
check('the same words twice inside the new list is refused', !r.ok && r.errors[0].index === 2);
check('refused: unusable nickname list in the file, not a v2 file, junk', !I.importRules(Object.assign(build(), { nicknames: [{ match: '', show: '' }] }), rules, {}).ok && [null, undefined, 5, {}, { schemaVersion: 1, transactions: [] }, { schemaVersion: 2 }].every((x) => I.importRules(x, rules, {}).ok === false));
check('an empty list adds nothing and changes nothing', (() => { const q = I.importRules(data, [], { apply: true }); return q.ok && q.added === 0 && q.renamed === 0 && JSON.stringify(q.data.transactions) === JSON.stringify(data.transactions); })());
check('a rule hidden behind a longer rule is reported as naming nothing', (() => { const q = I.importRules(data, [{ match: 'zelle payment from sam', show: 'Longer wins' }, { match: 'zelle', show: 'Shorter loses' }], {}); return q.ok && q.silent.join() === '2'; })());

// ---------- writeNew ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nki-'));
const inP = path.join(tmp, 'in.json'); fs.writeFileSync(inP, JSON.stringify(data, null, 2));
const good = I.importRules(data, rules, { apply: true });
let out = path.join(tmp, 'out.json');
let w = I.writeNew(inP, out, data, good);
check('writeNew: a verified new file is written, with the rules inside', w.ok === true && fs.existsSync(out) && JSON.parse(fs.readFileSync(out, 'utf8')).nicknames.length === 5);
check('the file we started from is untouched', JSON.stringify(JSON.parse(fs.readFileSync(inP, 'utf8'))) === JSON.stringify(data));
const w2 = I.writeNew(inP, out, data, good);
check('an existing file is never overwritten', w2.ok === false && /already exists/.test(w2.error) && JSON.parse(fs.readFileSync(out, 'utf8')).nicknames.length === 5);
check('the same path as the input is refused', I.writeNew(inP, inP, data, good).ok === false && JSON.stringify(JSON.parse(fs.readFileSync(inP, 'utf8'))) === JSON.stringify(data));
check('a name that is not .json, or a .removed.json, is refused', !I.writeNew(inP, path.join(tmp, 'x.txt'), data, good).ok && !I.writeNew(inP, path.join(tmp, 'x.removed.json'), data, good).ok && !fs.existsSync(path.join(tmp, 'x.txt')));
check('a missing folder is refused with a clear message', (() => { const q = I.writeNew(inP, path.join(tmp, 'nofolder', 'x.json'), data, good); return q.ok === false && /folder for the new file does not exist/.test(q.error); })());
check('a file that is written wrongly is caught on read-back and removed', (() => { const real = fs.writeFileSync; fs.writeFileSync = (pp, t, o) => real(pp, String(t).replace('Paycheck', 'Paychecx'), o); let q; const o2 = path.join(tmp, 'corrupt.json'); try { q = I.writeNew(inP, o2, data, good); } finally { fs.writeFileSync = real; } return q.ok === false && /does not match what was meant to be written/.test(q.error) && !fs.existsSync(o2); })());
const tamper = (fn, name, re) => { const t = JSON.parse(JSON.stringify(good)); fn(t.data); const o2 = path.join(tmp, name + '.json'); const q = I.writeNew(inP, o2, data, t); check('the after-writing check catches: ' + name, q.ok === false && re.test(q.error) && !fs.existsSync(o2), q.error); };
tamper((x) => { x.transactions[0].amountCents += 1; }, 'amount changed', /something other than a name changed/);
tamper((x) => { x.transactions[0].date = '2026-01-02'; }, 'date changed', /something other than a name changed/);
tamper((x) => { x.transactions[0].bankText = 'x'; }, 'bank text changed', /something other than a name changed/);
tamper((x) => { x.transactions.pop(); }, 'entry removed', /number of entries changed/);
tamper((x) => { x.accounts[0].name = 'RENAMED'; }, 'account changed', /outside the entries changed/);
tamper((x) => { x.settings.keep = 2; }, 'settings changed', /outside the entries changed/);
tamper((x) => { x.transactions[1].accountId = 'ghost'; }, 'invalid ledger', /(ledger shape is not valid|something other than a name changed)/);
check('a good write after failed ones still works (nothing left behind)', I.writeNew(inP, path.join(tmp, 'after.json'), data, good).ok === true);

// ---------- command line ----------
const run = (args) => cp.spawnSync(process.execPath, [path.join(__dirname, 'nicknameimport.js')].concat(args), { encoding: 'utf8' });
const rp = path.join(tmp, 'rules.json'); fs.writeFileSync(rp, JSON.stringify(rules));
let x = run([inP, rp, '--write', path.join(tmp, 'c1.json'), '--apply']);
check('CLI: exit 0, counts, the silent-rule warning, and WRITTEN and VERIFIED', x.status === 0 && /rules added: 5 \| entries renamed: 7 \| named by hand and left alone: 1/.test(x.stdout) && /entries each new rule would name: 1:2  2:1  3:2  4:2  5:0/.test(x.stdout) && /WARNING: these rules name NOTHING.*: 5/.test(x.stdout) && /WRITTEN and VERIFIED/.test(x.stdout), x.stdout + x.stderr);
check('CLI: it never prints names, bank text or descriptions', !/Paycheck|Zelle|Rent|Coffee|ORIGINALNAME|PAYROLL|SAM/i.test(x.stdout), x.stdout);
check('CLI: the written file has the new names', JSON.parse(fs.readFileSync(path.join(tmp, 'c1.json'), 'utf8')).transactions[0].description === 'Paycheck');
x = run([inP, rp, '--write', path.join(tmp, 'c2.json')]);
check('CLI: without --apply it says the rules were not applied and no entry changes', x.status === 0 && /not applied/.test(x.stdout) && JSON.parse(fs.readFileSync(path.join(tmp, 'c2.json'), 'utf8')).transactions[0].description === 'ORIGINALNAME' && JSON.parse(fs.readFileSync(path.join(tmp, 'c2.json'), 'utf8')).nicknames.length === 5);
x = run([rp.replace('rules.json', 'rules.json'), '--write', path.join(tmp, 'c3.json')]);
check('CLI: missing arguments give a usage line', x.status === 2 && /Usage/.test(x.stdout));
x = run([inP, rp, '--write', path.join(tmp, 'c1.json')]);
check('CLI: an existing new file is refused', x.status === 2 && /NOT WRITTEN: a file with that name already exists/.test(x.stdout));
fs.writeFileSync(path.join(tmp, 'badrules.json'), JSON.stringify([{ match: 'SECRETWORD', show: 'ok' }, { match: '', show: 'x' }]));
x = run([inP, path.join(tmp, 'badrules.json'), '--write', path.join(tmp, 'c4.json')]);
check('CLI: bad rules are refused with the rule number, no stack trace, nothing written', x.status === 2 && /Not written/.test(x.stdout) && /rule 2:/.test(x.stdout) && !/SECRETWORD/.test(x.stdout) && !fs.existsSync(path.join(tmp, 'c4.json')) && !/at Object|node:internal/.test(x.stdout + x.stderr));
check('CLI: a missing or non-JSON file is refused cleanly', (() => { const a = run([path.join(tmp, 'nope.json'), rp, '--write', path.join(tmp, 'c5.json')]); fs.writeFileSync(path.join(tmp, 'junk.json'), 'x'); const b = run([inP, path.join(tmp, 'junk.json'), '--write', path.join(tmp, 'c6.json')]); return a.status === 2 && b.status === 2 && /Could not read/.test(a.stdout + b.stdout) && !/at Object|node:internal/.test(a.stdout + a.stderr + b.stdout + b.stderr); })());
check('CLI: the file name after --write is not mistaken for an input', (() => { const y = run(['--write', path.join(tmp, 'c7.json'), inP, rp]); return y.status === 0 && fs.existsSync(path.join(tmp, 'c7.json')); })());
fs.rmSync(tmp, { recursive: true, force: true });
console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);