// Run:  node nicknamehelp.test.js     (from apps/financial-tracker)
// nicknamehelp.js: read-only list of bank-text patterns worth a nickname. Made-up data only.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const H = require('./nicknamehelp.js'), NK = require('./nicknames.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'nicknamehelp.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
check('L1 read-only and offline: no writing, clock, network', !/writeFile|appendFile|unlink|fs\.rename|mkdir|rmSync|copyFile|new Date|Date\.now|http|require\('(net|child_process)'\)/.test(src));

// ---------- stemOf ----------
const S = H.stemOf;
check('the leading plain words, lower case, stopping at the first number', S('ZELLE PAYMENT TO PAT EXAMPLE 8812') === 'zelle payment to pat' && S('PAYROLL ACME CORP 4421') === 'payroll acme corp');
check('it stops at # and *', S('COFFEE HOUSE #12') === 'coffee house' && S('SQ *COFFEE') === null);
check('at most four words, extra spaces ignored', S('  extra   spaces  here now again ') === 'extra spaces here now');
check('apostrophes, & and hyphens belong to a word', S("MCDONALD'S F1234") === "mcdonald's" && S('AT&T BILL 99') === 'at&t bill' && S('WAL-MART #55') === 'wal-mart');
check('too short or no words gives null', S('A B') === null && S('1234 SHOP') === null && S('') === null && S('   ') === null && S('abc') === null);
check('non-text gives null, never throws', [null, undefined, 5, {}, [], true].every((x) => S(x) === null));
check('a suggested stem always matches the text it came from (so a rule made from it works)', (() => {
  const samples = ['ZELLE PAYMENT TO PAT EXAMPLE 8812', 'COFFEE HOUSE #12', "MCDONALD'S F1234", 'AT&T BILL 99', 'Online   Transfer   to Pat Ref 77', 'WAL-MART #55 CITY ST', 'a1 b2', 'PAYMENT THANK YOU-MOBILE'];
  return samples.every((t) => { const s = S(t); return s === null || NK.pick([{ match: s, show: 'x' }], t) !== null; });
})());

// ---------- analyse ----------
const acct = (id, name) => ({ id, name, kind: 'bank', role: 'none', openingCents: 0, openingDate: '2026-01-01', closed: false });
let n = 0;
const e = (accountId, date, bankText, amountCents, extra) => Object.assign({ id: 'e' + (++n), accountId, date, description: 'SECRETDESC', bankText, amountCents, type: 'transaction', source: 'bank' }, extra || {});
const build = () => ({
  schemaVersion: 2, accounts: [acct('vault', 'VAULT'), acct('flex', 'FLEX')],
  transactions: [
    e('vault', '2026-01-05', 'COFFEE HOUSE #12', -450), e('vault', '2026-01-12', 'COFFEE HOUSE #77', -450), e('vault', '2026-02-02', 'COFFEE HOUSE #12', -450), e('vault', '2026-02-09', 'COFFEE HOUSE #5', -450), e('flex', '2026-03-01', 'COFFEE HOUSE ANNEX', -520), e('flex', '2026-03-02', 'Coffee House #9', -300),
    e('vault', '2026-01-10', 'ZELLE PAYMENT TO PAT EXAMPLE 1', -75000), e('vault', '2026-02-10', 'ZELLE PAYMENT TO PAT EXAMPLE 2', -75000), e('vault', '2026-03-10', 'ZELLE PAYMENT TO PAT EXAMPLE 3', -75000), e('vault', '2026-01-20', 'ZELLE PAYMENT TO PAT EXAMPLE 4', -20000), e('vault', '2026-02-20', 'ZELLE PAYMENT TO PAT EXAMPLE 5', -20000),
    e('vault', '2026-01-01', 'PAYROLL ACME CORP 1', 250000), e('vault', '2026-01-15', 'PAYROLL ACME CORP 2', 250000), e('vault', '2026-02-01', 'PAYROLL ACME CORP 3', 250000),
    e('flex', '2026-01-03', 'GROCERY MART 0042', -6425), e('flex', '2026-01-04', 'GROCERY MART 0043', -3000),
    e('vault', '2026-04-01', 'COFFEE HOUSE #12', -100, { renamedByHand: true, description: 'Mine' }),
    e('vault', '2026-04-02', 'COFFEE HOUSE', 5, { type: 'migration_adjustment' }),
    { id: 'h1', accountId: 'flex', date: '2026-04-03', description: 'typed by hand', amountCents: -1, type: 'transaction' },
    e('vault', '2026-04-04', '12345 NUMBERS ONLY', -5)
  ]
});
const data = build(), before = JSON.stringify(data);
let r = H.analyse(data, {});
check('analyse: ok, and the input is never changed', r.ok && JSON.stringify(data) === before);
check('groups are listed biggest first (ties alphabetical)', r.groups.map((g) => g.stem).join('|') === 'coffee house|zelle payment to pat|payroll acme corp', r.groups.map((g) => g.stem + ':' + g.count).join('|'));
const cof = r.groups[0], zel = r.groups[1], pay = r.groups[2];
check('counts: coffee 5, zelle 5, payroll 3; the small groups (grocery 2, coffee house annex 1) are under the minimum of 3 and not listed', cof.count === 5 && zel.count === 5 && pay.count === 3 && r.groups.length === 3);
check('accounts are listed with names and counts, biggest first', cof.accountText === 'VAULT 4, FLEX 1' && zel.accountText === 'VAULT 5');
check('a group warns when its words also match entries of other groups', cof.alsoMatches === 1 && zel.alsoMatches === 0 && pay.alsoMatches === 0, JSON.stringify([cof.alsoMatches, zel.alsoMatches, pay.alsoMatches]));
check('repeating amounts are listed most common first, as positive amounts', cof.top.map((a) => a.cents + 'x' + a.count).join() === '450x4,300x1' && zel.top.map((a) => a.cents + 'x' + a.count).join() === '75000x3,20000x2');
check('an "exact amount" rule is suggested only when an amount repeats 3+ times but not for every entry', zel.amountRuleUseful === true && pay.amountRuleUseful === false && cof.amountRuleUseful === true, JSON.stringify([zel.amountRuleUseful, pay.amountRuleUseful, cof.amountRuleUseful]));
check('first and last dates are kept', cof.first === '2026-01-05' && cof.last === '2026-03-02');
check('hand-renamed entries, migration adjustments and entries without bank text are not suggested', r.stats.byHand === 1 && cof.count === 5 && r.stats.eligible === 18, JSON.stringify(r.stats));
check('entries with no usable words are counted separately', r.stats.noWords === 1);
check('the numbers add up: eligible = covered + byHand + noWords + listed + small groups', r.stats.eligible === r.stats.covered + r.stats.byHand + r.stats.noWords + r.stats.inGroups + 3, JSON.stringify(r.stats));
r = H.analyse(data, { min: 2 });
check('a smaller minimum lists the small group too', r.groups.some((g) => /grocery mart/.test(g.stem) && g.count === 2));
r = H.analyse(data, { min: 1 });
check('minimum 1 lists everything', r.groups.length === 5);
r = H.analyse(data, { account: 'flex' });
const fl = H.analyse(data, { account: 'flex', min: 1 });
check('an account filter only looks at that account', fl.groups.length === 3 && fl.groups.every((g) => !g.accountText.includes('VAULT')) && !fl.groups.some((g) => /zelle|payroll/.test(g.stem)), fl.groups.map((g) => g.stem).join('|'));
// entries already covered by rules disappear
const withRules = build(); withRules.nicknames = [{ match: 'payroll', show: 'Paycheck' }, { match: 'zelle payment to pat', show: 'Rent', amountCents: 75000 }];
r = H.analyse(withRules, { min: 2 });
check('entries already covered by existing nicknames are not suggested again', !r.groups.some((g) => g.stem === 'payroll acme corp') && r.stats.covered === 3 + 3, JSON.stringify(r.stats));
check('a rule with an amount only covers entries of that amount (the other zelle entries are still suggested)', (() => { const z = r.groups.find((g) => g.stem === 'zelle payment to pat'); return !!z && z.count === 2 && z.top[0].cents === 20000; })());
check('an unusable nickname list in the file is ignored and said so', (() => { const bad = build(); bad.nicknames = [{ match: '', show: '' }]; const q = H.analyse(bad, {}); return q.ok && q.stats.rulesIgnored === true && /not usable/.test(H.render(q)); })());
check('not a v2 file, or junk, is refused without throwing', [null, undefined, 5, {}, { schemaVersion: 1, transactions: [] }, { schemaVersion: 2 }, { schemaVersion: 2, transactions: 5 }].every((x) => { try { return H.analyse(x, {}).ok === false; } catch (err) { return false; } }));
check('junk entries inside a v2 file never throw', (() => { const j = build(); j.transactions.push(null, 5, 'x', [], {}, { bankText: 5 }, { bankText: '   ' }); try { return H.analyse(j, {}).ok === true; } catch (err) { return false; } })());

// ---------- amounts and dates in groups that are not in date order ----------
const odd = { schemaVersion: 2, accounts: [acct('vault', 'VAULT')], transactions: [
  e('vault', '2026-05-03', 'ELECTRIC COMPANY 1', -5000), e('vault', '2026-04-01', 'ELECTRIC COMPANY 2', -5100), e('vault', '2026-06-09', 'ELECTRIC COMPANY 3', -5200), e('vault', '2026-03-15', 'ELECTRIC COMPANY 4', -5300),
  e('vault', '2026-05-03', 'WATER BILL 1', -3000), e('vault', '2026-04-01', 'WATER BILL 2', -3000), e('vault', '2026-06-09', 'WATER BILL 3', -3100), e('vault', '2026-03-15', 'WATER BILL 4', -3200)] };
const od = H.analyse(odd, {}), el = od.groups.find((g) => g.stem === 'electric company'), wa = od.groups.find((g) => g.stem === 'water bill');
check('first and last dates are right even when the entries are not in date order', el.first === '2026-03-15' && el.last === '2026-06-09' && wa.first === '2026-03-15' && wa.last === '2026-06-09', JSON.stringify([el.first, el.last]));
check('no exact-amount hint when every amount is different, or when no amount repeats 3 times', el.amountRuleUseful === false && wa.amountRuleUseful === false && el.top[0].count === 1 && wa.top[0].count === 2);

// ---------- render ----------
const out = H.render(H.analyse(data, {}), 30);
check('the privacy warning comes first', out.split('\n')[0].startsWith('This shows your real bank text on YOUR screen only'));
check('each row starts with the number and the entry count, then accounts, the words to type and the dates', /^\s+1\s+5\s+VAULT 4, FLEX 1  \|  coffee house  \|  2026-01-05 to 2026-03-02$/m.test(out), out);
check('the repeating amounts are shown, and the hints appear only where they help', /amounts: \$4\.50 x4, \$3\.00 x1   <- the same amount repeats: you can add an "Exact amount" rule too   \(these words also match 1 entry in other groups\)/.test(out) && /amounts: \$2500\.00 x3\n?/.test(out) && !/\$2500\.00 x3.*(<-|also match)/.test(out), out);
check('descriptions are never printed (only the original bank text)', !/SECRETDESC/.test(out));
check('"more smaller groups" is shown when the list is cut', /and 2 more smaller groups/.test(H.render(H.analyse(data, {}), 1)));
check('nothing left says so', /Nothing left to suggest/.test(H.render(H.analyse({ schemaVersion: 2, accounts: [], transactions: [] }, {}), 30)));
check('an error is rendered as a plain message', /^CANNOT READ: this is not a version 2 data file/.test(H.render(H.analyse(null, {}), 30)));

// ---------- command line ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nkh-'));
const f = path.join(tmp, 'd.json'); fs.writeFileSync(f, JSON.stringify(data));
const run = (args) => cp.spawnSync(process.execPath, [path.join(__dirname, 'nicknamehelp.js')].concat(args), { encoding: 'utf8' });
let x = run([f]);
check('CLI: exit 0 and the list is printed', x.status === 0 && /coffee house/.test(x.stdout), x.stdout + x.stderr);
check('CLI: the file is not changed', fs.readFileSync(f, 'utf8') === JSON.stringify(data));
x = run(['--min', '1', f]);
check('CLI: --min before the file name works and is not mistaken for the file', x.status === 0 && /grocery mart/.test(x.stdout), x.stdout + x.stderr);
x = run([f, '--top', '1']);
check('CLI: --top cuts the list', x.status === 0 && /more smaller groups/.test(x.stdout));
x = run([f, '--account', 'flex', '--min', '1']);
check('CLI: --account filters', x.status === 0 && !/zelle/.test(x.stdout) && /grocery mart/.test(x.stdout), x.stdout);
check('CLI: a bad number is refused', run([f, '--top', '0']).status === 2 && run([f, '--min', 'x']).status === 2);
x = run([path.join(tmp, 'nope.json')]);
check('CLI: a missing file is refused without a stack trace', x.status === 2 && /Could not read/.test(x.stdout) && !/at Object|node:internal/.test(x.stdout + x.stderr));
fs.writeFileSync(path.join(tmp, 'junk.json'), 'not json');
check('CLI: a file that is not JSON is refused', run([path.join(tmp, 'junk.json')]).status === 2);
check('CLI: no file gives a usage line', (() => { const y = run([]); return y.status === 2 && /Usage/.test(y.stdout); })());
fs.rmSync(tmp, { recursive: true, force: true });
console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);