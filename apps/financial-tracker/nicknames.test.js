// Run:  node nicknames.test.js     (from apps/financial-tracker)
// Nickname rules: "when the bank text contains ___ show ___" (optional exact amount).
const fs = require('fs'), path = require('path');
const N = require('./nicknames.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'nicknames.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
check('L1 pure: no files, clock, network or page access', !/require\('fs'\)|new Date|Date\.now|http|document|window|localStorage/.test(src));

// ---------- tidyRules ----------
const t1 = N.tidyRules([{ match: '  Pay   Roll\tCo ', show: ' Paycheck  ' }, { match: 'zelle to sam', show: 'Rent', amountCents: 75000 }]);
check('valid rules are tidied (spaces, case of the text kept)', t1.ok && t1.rules[0].match === 'Pay Roll Co' && t1.rules[0].show === 'Paycheck' && t1.rules[1].amountCents === 75000 && !('amountCents' in t1.rules[0]));
check('a null amount means no amount', N.tidyRules([{ match: 'a', show: 'b', amountCents: null }]).ok);
check('an empty list is valid', N.tidyRules([]).ok && N.tidyRules([]).rules.length === 0);
const input = [{ match: ' A  b ', show: ' c ' }]; const snap = JSON.stringify(input); N.tidyRules(input);
check('the input list is never changed', JSON.stringify(input) === snap);
const bad = (r) => N.tidyRules([r]);
check('empty / blank / missing match refused', [{ match: '', show: 'x' }, { match: '   ', show: 'x' }, { show: 'x' }, { match: 5, show: 'x' }].every((r) => !bad(r).ok));
check('empty / blank / missing show refused', [{ match: 'x', show: '' }, { match: 'x', show: '  ' }, { match: 'x' }, { match: 'x', show: 7 }].every((r) => !bad(r).ok));
check('match of 100 characters is fine, 101 refused', N.tidyRules([{ match: 'm'.repeat(100), show: 'x' }]).ok && !N.tidyRules([{ match: 'm'.repeat(101), show: 'x' }]).ok);
check('show of 200 characters is fine, 201 refused', N.tidyRules([{ match: 'x', show: 's'.repeat(200) }]).ok && !N.tidyRules([{ match: 'x', show: 's'.repeat(201) }]).ok);
check('bad amounts refused (0, negative, fraction, text, NaN, huge)', [0, -5, 1.5, '75000', NaN, Infinity, 1e15].every((a) => !bad({ match: 'x', show: 'y', amountCents: a }).ok));
check('non-objects and non-lists refused', [null, 5, 'x', [], undefined].every((r) => !bad(r).ok) && [null, undefined, {}, 'x', 5].every((l) => !N.tidyRules(l).ok));
const dup = N.tidyRules([{ match: 'Zelle  To SAM', show: 'a' }, { match: 'zelle to sam', show: 'b' }]);
check('the same text twice is refused and says which rule', !dup.ok && dup.errors.length === 1 && dup.errors[0].index === 2 && /nickname 1/.test(dup.errors[0].error));
check('the same text with different amounts is allowed; same text and same amount refused', N.tidyRules([{ match: 'z', show: 'a', amountCents: 1 }, { match: 'z', show: 'b', amountCents: 2 }, { match: 'z', show: 'c' }]).ok && !N.tidyRules([{ match: 'z', show: 'a', amountCents: 1 }, { match: 'Z', show: 'b', amountCents: 1 }]).ok);
check('all or nothing: one bad rule means no rules come back', (() => { const r = N.tidyRules([{ match: 'a', show: 'b' }, { match: '', show: 'b' }]); return !r.ok && !r.rules && r.errors[0].index === 2; })());
check('errors never contain the rule text', [{ match: 'SECRETWORD', show: '' }, { match: '', show: 'SECRETWORD' }, { match: 'SECRETWORD', show: 'x', amountCents: -1 }, { match: 'm'.repeat(101) + 'SECRETWORD', show: 'x' }].every((r) => !JSON.stringify(N.tidyRules([r])).includes('SECRETWORD')));
check('more than 200 rules refused', !N.tidyRules(Array.from({ length: 201 }, (_, i) => ({ match: 'm' + i, show: 's' }))).ok && N.tidyRules(Array.from({ length: 200 }, (_, i) => ({ match: 'm' + i, show: 's' }))).ok);
check('control characters in the text become spaces', N.tidyRules([{ match: 'a\u0000b', show: 'c\nd' }]).rules[0].match === 'a b' && N.tidyRules([{ match: 'a\u0000b', show: 'c\nd' }]).rules[0].show === 'c d');

// ---------- pick / nicknameFor ----------
const R = N.tidyRules([
  { match: 'zelle', show: 'Zelle' },
  { match: 'zelle payment to sam', show: 'Sam' },
  { match: 'zelle payment to sam', show: 'Rent', amountCents: 75000 },
  { match: 'coffee', show: 'Coffee' },
  { match: 'payroll', show: 'Paycheck', amountCents: 123456 }]).rules;
check('contains, ignoring case', N.nicknameFor(R, 'COFFEE SHOP #12', -450) === 'Coffee');
check('extra spaces in the bank text do not matter', N.nicknameFor(R, 'Zelle   Payment  to   SAM ref 9', -100) === 'Sam');
check('the LONGEST match wins', N.nicknameFor(R, 'Zelle payment to Sam', -100) === 'Sam');
check('equal length: the one with a matching amount wins', N.nicknameFor(R, 'Zelle payment to Sam', -75000) === 'Rent' && N.nicknameFor(R, 'Zelle payment to Sam', 75000) === 'Rent');
check('amount that does not fit: falls back to the rule without an amount', N.nicknameFor(R, 'Zelle payment to Sam', -75001) === 'Sam');
check('a rule with an amount needs that exact amount (no near misses)', N.nicknameFor(R, 'ACME PAYROLL', 123455) === null && N.nicknameFor(R, 'ACME PAYROLL', 123456) === 'Paycheck');
check('a rule with an amount never matches when the amount is unknown', N.nicknameFor(R, 'ACME PAYROLL', undefined) === null && N.nicknameFor(R, 'ACME PAYROLL', 'x') === null && N.nicknameFor(R, 'ACME PAYROLL', 1234.56) === null);
check('an amount that is text or a fraction never matches an amount rule', N.nicknameFor(R, 'ACME PAYROLL', '123456') === null && N.nicknameFor(R, 'ACME PAYROLL', [123456]) === null);
check('no match, empty or non-text bank text gives null', [N.nicknameFor(R, 'grocery store', -5), N.nicknameFor(R, '', -5), N.nicknameFor(R, null, -5), N.nicknameFor(R, 7, -5), N.nicknameFor(R, '   ', -5)].every((x) => x === null));
check('equal everything: the earlier rule wins', N.nicknameFor([{ match: 'abc', show: 'first' }, { match: 'ABC', show: 'second' }], 'xabcx', 1) === 'first');
check('junk rules and junk lists never throw', N.nicknameFor([null, 5, {}, { match: 'a' }, { show: 'b' }, { match: 5, show: 'x' }], 'abc', 1) === null && N.nicknameFor(null, 'abc', 1) === null && N.nicknameFor('x', 'abc', 1) === null);
check('a match that is only spaces never matches everything', N.nicknameFor([{ match: '   ', show: 'x' }], 'abc', 1) === null);

// ---------- applyToTransactions ----------
const acct = (id, kind, role) => ({ id, name: id.toUpperCase(), kind, role, openingCents: 100000, openingDate: '2026-01-01', closed: false });
const base = () => ({ schemaVersion: 2, accounts: [acct('vault', 'bank', 'vault'), acct('flex', 'bank', 'flex'), acct('funds', 'savings', 'funds')], other: { keep: 1 }, transactions: [
  { id: 'a', accountId: 'vault', date: '2026-02-01', description: 'COFFEE SHOP', bankText: 'COFFEE SHOP #12 ref 99', amountCents: -450, type: 'transaction', source: 'bank' },
  { id: 'b', accountId: 'vault', date: '2026-02-02', description: 'Zelle to Sam', bankText: 'Zelle payment to Sam 123', amountCents: -75000, type: 'transaction', source: 'bank' },
  { id: 'c', accountId: 'vault', date: '2026-02-03', description: 'My own name', bankText: 'COFFEE ANOTHER', amountCents: -300, type: 'transaction', renamedByHand: true },
  { id: 'd', accountId: 'flex', date: '2026-02-04', description: 'coffee typed by hand', amountCents: -200, type: 'transaction' },
  { id: 'e', accountId: 'vault', date: '2026-02-05', description: 'Migration adjustment', bankText: 'coffee', amountCents: 5, type: 'migration_adjustment' },
  { id: 'f', accountId: 'flex', date: '2026-02-06', description: 'Coffee', bankText: 'coffee house', amountCents: -100, type: 'transaction' },
  { id: 'g', accountId: 'flex', date: '2026-02-07', description: 'Other thing', bankText: 'GROCERY MART', amountCents: -900, type: 'transaction' }] });
const rules = N.tidyRules([{ match: 'coffee', show: 'Coffee' }, { match: 'zelle payment to sam', show: 'Rent', amountCents: 75000 }, { match: 'never matches anything', show: 'x' }]).rules;
const d0 = base(), s0 = JSON.stringify(d0);
const ap = N.applyToTransactions(d0, rules);
const g = (id) => ap.data.transactions.find((t) => t.id === id);
check('matching bank entries get their nickname', ap.ok && g('a').description === 'Coffee' && g('b').description === 'Rent');
check('the bank text is never changed', ap.data.transactions.every((t, i) => t.bankText === d0.transactions[i].bankText));
check('an entry named by hand is left alone and counted', g('c').description === 'My own name' && ap.byHand === 1);
check('hand-typed entries (no bank text), migration adjustments and non-matching entries are left alone', g('d').description === 'coffee typed by hand' && g('e').description === 'Migration adjustment' && g('g').description === 'Other thing');
check('an entry already named right is not counted as changed', g('f').description === 'Coffee' && ap.changed === 2, 'changed=' + ap.changed);
check('unused rules are counted', ap.unused === 1);
check('a NEW data object comes back and the input is untouched', ap.data !== d0 && JSON.stringify(d0) === s0);
check('nothing but descriptions changed (amounts, dates, accounts, ids, other keys)', ap.data.transactions.every((t, i) => { const o = d0.transactions[i]; return t.id === o.id && t.accountId === o.accountId && t.date === o.date && t.amountCents === o.amountCents && t.type === o.type; }) && ap.data.other.keep === 1 && !ap.data.transactions.some((t) => 'renamedByHand' in t && t.id !== 'c'));
check('balances and file validity are unchanged', L.validate(ap.data).length === 0 && JSON.stringify(ap.data.accounts) === JSON.stringify(d0.accounts) && L.netWorthCents(ap.data, '2026-12-31') === L.netWorthCents(d0, '2026-12-31'));
const again = N.applyToTransactions(ap.data, rules);
check('running it again changes nothing and returns the same object', again.ok && again.changed === 0 && again.data === ap.data);
check('empty rules change nothing', (() => { const r = N.applyToTransactions(d0, []); return r.ok && r.changed === 0 && r.data === d0 && r.unused === 0; })());
check('invalid rules are refused and nothing changes', (() => { const r = N.applyToTransactions(d0, [{ match: '', show: 'x' }]); return !r.ok && r.errors.length === 1 && JSON.stringify(d0) === s0; })());
check('odd data never throws', [null, undefined, {}, { transactions: 5 }, { transactions: [null, 5, 'x', [], {}] }].every((x) => { try { const r = N.applyToTransactions(x, rules); return r.ok && r.changed === 0; } catch (e) { return false; } }));
check('rules given untidied are tidied first', (() => { const r = N.applyToTransactions(d0, [{ match: '  COFFEE ', show: '  Joe  ' }]); return r.ok && r.data.transactions.find((t) => t.id === 'a').description === 'Joe'; })());

// ---------- L4: random data ----------
let seed = 99; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const words = ['coffee', 'zelle', 'shop', 'payroll', 'sam', 'market', 'fuel'];
let ok = true;
for (let i = 0; i < 300 && ok; i++) {
  const f = base(); f.transactions = [];
  for (let j = 0; j < 30; j++) f.transactions.push({ id: 'x' + j, accountId: 'vault', date: '2026-03-0' + (1 + Math.floor(rnd() * 9)), description: 'orig ' + j, bankText: Array.from({ length: 3 }, () => words[Math.floor(rnd() * words.length)]).join('  ').toUpperCase(), amountCents: Math.round((rnd() - 0.5) * 2000), type: 'transaction', renamedByHand: rnd() < 0.2 ? true : undefined });
  const rs = N.tidyRules(Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, k) => ({ match: words[Math.floor(rnd() * words.length)] + ' ' + k, show: 'N' + k })).concat([{ match: words[Math.floor(rnd() * words.length)], show: 'W' }])).rules;
  const r1 = N.applyToTransactions(f, rs), r2 = N.applyToTransactions(r1.data, rs);
  ok = r1.ok && r2.changed === 0 && r1.data.transactions.every((t, k) => { const o = f.transactions[k]; return t.amountCents === o.amountCents && t.date === o.date && t.bankText === o.bankText && (o.renamedByHand === true ? t.description === o.description : true); });
}
check('300 random files: only descriptions of non-hand entries change, and a second run changes nothing', ok);
console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);