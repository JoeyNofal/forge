// Run:  node banklink.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path');
const K = require('./banklink.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'banklink.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 never reads or writes files, the clock or the network', !/require\('fs'\)|writeFile|new Date|Date\.now|http|require\('net'\)/.test(src));
check('L1 no personal names or account nicknames in the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra|progressive|northern indiana|flexexpenses/i.test(src));

// ---------- helpers (made-up rows in the banks' real wording) ----------
let n = 0;
const e = (acc, date, c, text, extra) => Object.assign({ id: acc + '-' + String(++n).padStart(3, '0'), accountId: acc, date, amountCents: c, description: text, bankText: text, type: 'transaction', source: 'bank' }, extra || {});
const run = (list) => K.linkTransfers({ transactions: list });
const T = {
  toFlex: (d, c) => e('vault', d, -c, 'Online Transfer 1 to FlexExpenses (Sofi Checking) ########6706'),
  toFunds: (d, c) => e('vault', d, -c, 'Online Transfer 2 to Sofi Savings ########3869'),
  fromSofi: (d, c) => e('vault', d, c, 'SoFi Bank        TRANSFER   SOMEONE'),
  vaultCard: (d, c) => e('vault', d, -c, 'Payment to Chase card ending in 5686 11/02'),
  vaultCap: (d, c) => e('vault', d, -c, 'CAPITAL ONE      MOBILE PMT CA05D1A2E5B5D68 WEB ID: 9279744380'),
  flexIn: (d, c) => e('flex', d, c, 'JPMorgan Chase'),
  flexOut: (d, c) => e('flex', d, -c, 'JPMORGAN CHASE BANK, NA'),
  flexCard: (d, c) => e('flex', d, -c, 'CHASE CREDIT CRD'),
  flexCap: (d, c) => e('flex', d, -c, 'CAPITAL ONE'),
  fundsIn: (d, c) => e('funds', d, c, 'JPMorgan Chase'),
  fundsOut: (d, c) => e('funds', d, -c, 'JPMORGAN CHASE BANK, NA'),
  ccPay: (d, c) => e('cc', d, c, 'Payment Thank You-Mobile', { bankType: 'Payment' }),
  cc2Pay: (d, c) => e('cc2', d, c, 'CAPITAL ONE MOBILE PYMT', { category: 'Payment/Credit' }),
};

// ---------- L2 the pairs ----------
let r = run([T.toFlex('2026-11-04', 41000), T.flexIn('2026-11-04', 41000)]);
check('VAULT -> FLEX is linked', r.pairs === 1 && r.summary['flex-vault'] === 1);
const ta = r.data.transactions;
check('both halves become a transfer with the same transferId and point at each other', ta[0].type === 'transfer' && ta[1].type === 'transfer' && ta[0].transferId && ta[0].transferId === ta[1].transferId && [ta[0].id, ta[1].id].includes(ta[0].transferId) && ta[0].linkedId === ta[1].id && ta[1].linkedId === ta[0].id);
const rev = run([T.flexIn('2026-11-04', 41000), T.toFlex('2026-11-04', 41000)]).data.transactions;
check('the transferId is the smaller of the two ids, whichever order the rows come in', rev[0].transferId === [rev[0].id, rev[1].id].sort()[0] && ta[0].transferId === [ta[0].id, ta[1].id].sort()[0]);
check('descriptions and bank text are untouched by linking', ta[0].description === 'Online Transfer 1 to FlexExpenses (Sofi Checking) ########6706' && ta[1].bankText === 'JPMorgan Chase');
r = run([T.toFunds('2026-11-04', 10000), T.fundsIn('2026-11-05', 10000)]);
check('VAULT -> FUNDS is linked', r.summary['funds-vault'] === 1);
r = run([T.flexOut('2026-10-28', 80179), T.fromSofi('2026-10-28', 80179)]);
check('FLEX -> VAULT (incoming wording) is linked', r.summary['flex-vault'] === 1);
r = run([T.fundsOut('2026-10-28', 250000), T.fromSofi('2026-10-28', 250000)]);
check('FUNDS -> VAULT (incoming wording) is linked', r.summary['funds-vault'] === 1);
r = run([T.vaultCard('2026-11-02', 139137), T.ccPay('2026-11-02', 139137)]);
check('VAULT pays FREEDOM', r.summary['cc-vault'] === 1);
r = run([T.vaultCap('2026-11-02', 8329), T.cc2Pay('2026-11-03', 8329)]);
check('VAULT pays SAVOR', r.summary['cc2-vault'] === 1);
r = run([T.flexCard('2026-11-04', 10954), T.ccPay('2026-11-04', 10954)]);
check('FLEX pays FREEDOM', r.summary['cc-flex'] === 1);
r = run([T.flexCap('2026-11-27', 8329), T.cc2Pay('2026-11-27', 8329)]);
check('FLEX pays SAVOR', r.summary['cc2-flex'] === 1);
r = run([e('cc', '2026-11-04', 500, 'Some payment', { bankType: 'Payment' }), T.flexCard('2026-11-04', 500)]);
check('a card payment is recognised by its bank type too', r.pairs === 1);

// ---------- L2 things that must NOT be linked ----------
r = run([T.toFlex('2026-11-04', 41000), T.flexIn('2026-11-10', 41000)]);
check('6 days apart is NOT linked (the window is 5)', r.pairs === 0);
r = run([T.toFlex('2026-11-04', 41000), T.flexIn('2026-11-09', 41000)]);
check('5 days apart is linked', r.pairs === 1);
r = run([T.toFlex('2026-11-04', 41000), T.flexIn('2026-11-04', 41001)]);
check('one cent different is NOT linked', r.pairs === 0);
r = run([T.toFlex('2026-11-04', 41000), T.flexOut('2026-11-04', 41000)]);
check('two money-out rows are NOT linked', r.pairs === 0);
r = run([T.toFunds('2026-11-04', 10000), T.flexIn('2026-11-04', 10000)]);
check('a transfer that says "savings" is NOT paired with the checking account', r.pairs === 0);
r = run([T.toFlex('2026-11-04', 10000), T.fundsIn('2026-11-04', 10000)]);
check('a transfer that says "checking" is NOT paired with the savings account', r.pairs === 0);
r = run([T.vaultCard('2026-11-02', 5000), T.cc2Pay('2026-11-02', 5000)]);
check('a Chase card payment is NOT paired with the Capital One card', r.pairs === 0);
r = run([e('vault', '2026-11-04', -2000, 'Zelle payment to SOMEONE EXAMPLE 1'), e('flex', '2026-11-04', 2000, 'JPMorgan Chase')]);
check('a row with no transfer wording on one side is NOT linked (plain Zelle)', r.pairs === 0 && r.unpaired.flex === 1 && !r.unpaired.vault);
r = run([T.toFlex('2026-11-04', 41000), Object.assign(T.flexIn('2026-11-04', 41000), { source: 'tracker' })]);
check('only rows that came from the bank are linked', r.pairs === 0);
r = run([Object.assign(T.toFlex('2026-11-04', 41000), { linkedId: 'x' }), T.flexIn('2026-11-04', 41000)]);
check('a row that is already linked is left alone', r.pairs === 0);
r = run([e('vault', '2026-11-04', 0, 'Online Transfer 1 to FlexExpenses (Sofi Checking)'), e('flex', '2026-11-04', 0, 'JPMorgan Chase')]);
check('zero amounts are never linked', r.pairs === 0);
r = run([T.toFlex('2026-11-04', 41000), e('vault', '2026-11-04', 41000, 'SoFi Bank        TRANSFER   SOMEONE')]);
check('two rows in the SAME account are never linked', r.pairs === 0);

r = run([T.fromSofi('2026-11-04', 500), e('funds', '2026-11-04', -500, 'CHASE CREDIT CRD')]);
check('the pairing must make sense from BOTH sides (a card payment is not an incoming bank transfer)', r.pairs === 0);
r = run([e('cc2', '2026-11-03', 8329, 'SOMETHING ELSE', { category: 'Payment/Credit' }), T.flexCap('2026-11-03', 8329)]);
check('a Capital One payment is recognised by its category', r.pairs === 1);
r = run([e('cc2', '2026-11-03', 8329, 'CAPITAL ONE MOBILE PYMT'), T.flexCap('2026-11-03', 8329)]);
check('a Capital One payment is recognised by its wording alone', r.pairs === 1);
r = run([T.fundsOut('2026-11-03', 777), e('cc', '2026-11-03', 777, 'Payment Thank You')]);
check('FUNDS (JPMORGAN wording) is NOT paired with a card', r.pairs === 0);
r = run([e('funds', '2026-11-03', -777, 'CHASE CREDIT CRD'), T.ccPay('2026-11-03', 777)]);
check('FUNDS pays FREEDOM', r.summary['cc-funds'] === 1);
r = run([e('funds', '2026-11-03', -888, 'CAPITAL ONE'), T.cc2Pay('2026-11-03', 888)]);
check('FUNDS pays SAVOR', r.summary['cc2-funds'] === 1);
r = run([T.toFlex('2026-11-01', 24000), T.toFlex('2026-11-03', 24000), T.flexIn('2026-11-03', 24000)]);
check('the closest date wins even when the farther row comes first in the list', r.pairs === 1 && r.data.transactions[1].linkedId === r.data.transactions[2].id && !r.data.transactions[0].linkedId);

// ---------- L3 several at once ----------
r = run([T.toFlex('2026-11-01', 24000), T.toFlex('2026-11-08', 24000), T.flexIn('2026-11-02', 24000), T.flexIn('2026-11-09', 24000)]);
check('weekly equal transfers are paired with the NEAREST date, not crossed', r.pairs === 2 && r.ambiguous === 0 && r.data.transactions[0].linkedId === r.data.transactions[2].id && r.data.transactions[1].linkedId === r.data.transactions[3].id);
r = run([T.toFlex('2026-11-01', 24000), T.toFlex('2026-11-01', 24000), T.flexIn('2026-11-01', 24000), T.flexIn('2026-11-01', 24000)]);
check('identical same-day rows: every row is used once, and it is reported as ambiguous', r.pairs === 2 && r.ambiguous >= 1 && new Set(r.data.transactions.map((t) => t.linkedId)).size === 4);
r = run([T.toFlex('2026-11-01', 24000), T.flexIn('2026-11-02', 24000), T.flexIn('2026-11-03', 24000)]);
check('one money-out row and two possible deposits: one is linked, one is reported unpaired', r.pairs === 1 && r.unpaired.flex === 1 && r.data.transactions[1].linkedId === r.data.transactions[0].id);
r = run([T.vaultCard('2026-11-02', 100), T.toFlex('2026-11-04', 200), T.ccPay('2026-11-02', 100), T.flexIn('2026-11-05', 200), T.fromSofi('2026-11-06', 300)]);
check('the summary counts each kind and the unpaired rows per account', r.pairs === 2 && r.summary['cc-vault'] === 1 && r.summary['flex-vault'] === 1 && r.unpaired.vault === 1);
check('the unpaired rows themselves are returned, matching the counts', r.unpairedRows.length === 1 && r.unpairedRows[0].accountId === 'vault' && r.unpairedRows[0].amountCents === 300 && r.unpairedRows.length === Object.values(r.unpaired).reduce((a, b) => a + b, 0));
check('a data file with linked entries still validates (halves cancel)', (() => { const d = { accounts: [['vault', 'bank', 'vault'], ['flex', 'bank', 'flex'], ['funds', 'savings', 'funds']].map(([id, kind, role]) => ({ id, kind, role, openingCents: 0, openingDate: '2026-01-01' })), transactions: [T.toFlex('2026-11-04', 41000), T.flexIn('2026-11-04', 41000)] }; return L.validate(K.linkTransfers(d).data).length === 0; })());

// ---------- L3 purity and junk ----------
const input = { transactions: [T.toFlex('2026-11-04', 41000), T.flexIn('2026-11-04', 41000)] }, snap = JSON.stringify(input);
K.linkTransfers(input);
check('the input data is never changed', JSON.stringify(input) === snap);
check('junk entries and a missing list never crash', K.linkTransfers({ transactions: [null, 'x', 5, {}, { source: 'bank', accountId: 'vault', amountCents: 'a', date: 'zz' }] }).pairs === 0 && K.linkTransfers({}).pairs === 0 && K.linkTransfers({ transactions: 'no' }).pairs === 0);

// ---------- L4 size ----------
const big = [];
for (let i = 0; i < 6000; i++) { const day = '2026-0' + (1 + (i % 9)) + '-' + String(1 + (i % 28)).padStart(2, '0'); big.push(T.toFlex(day, 100 + (i % 50))); big.push(T.flexIn(day, 100 + (i % 50))); }
const t0 = Date.now(); r = run(big);
check('L4 12,000 rows are linked in time and every row is used once', Date.now() - t0 < 20000 && r.pairs === 6000 && new Set(r.data.transactions.map((t) => t.linkedId)).size === 12000);

// ---------- L5 extreme ----------
check('L5 an absurd amount does not crash', run([e('vault', '2026-11-04', -Number.MAX_SAFE_INTEGER, 'Online Transfer to x (Sofi Checking)'), e('flex', '2026-11-04', Number.MAX_SAFE_INTEGER, 'JPMorgan Chase')]).pairs === 1);
check('L5 a 1 MB description does not crash', run([e('vault', '2026-11-04', -100, 'x'.repeat(1000000))]).pairs === 0);

console.log(failed === 0 ? passed + '/' + passed + ' passed' : passed + '/' + (passed + failed) + ' passed, ' + failed + ' FAILED');
process.exit(failed === 0 ? 0 : 1);