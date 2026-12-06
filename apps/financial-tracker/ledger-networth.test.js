// Run:  node ledger-networth.test.js     (from apps/financial-tracker)
// netWorthParts: the same net worth as netWorthCents, split into assets and owed.
const L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const acct = (id, kind, role, openingCents, extra) => Object.assign({ id, name: id.toUpperCase(), kind, role, openingCents, openingDate: '2026-01-01', closed: false }, extra || {});
const base = () => ({ schemaVersion: 2, accounts: [acct('vault', 'bank', 'vault', 100000), acct('flex', 'bank', 'flex', 5000), acct('funds', 'savings', 'funds', 20000), acct('cc', 'credit_card', 'none', 30000), acct('loan', 'loan', 'none', 250000), acct('brex', 'receivable', 'none', 164000)], transactions: [] });
const ASOF = '2026-12-31';

const p = L.netWorthParts(base(), ASOF);
check('assets = banks + savings + money owed to you; owed = cards + loans', p.assetsCents === 100000 + 5000 + 20000 + 164000 && p.owedCents === 30000 + 250000);
check('net = assets - owed, and equals netWorthCents', p.netCents === p.assetsCents - p.owedCents && p.netCents === L.netWorthCents(base(), ASOF));
check('the result has exactly three whole-number fields', Object.keys(p).sort().join() === 'assetsCents,netCents,owedCents' && Object.values(p).every(Number.isSafeInteger));

// entries move the right side
let d = base();
d = L.addTransaction(d, { accountId: 'cc', date: '2026-02-01', description: 'buy', amountCents: -4000, makeId: () => 'a1' }).data;      // card spending: owed grows
d = L.addTransaction(d, { accountId: 'vault', date: '2026-02-02', description: 'pay', amountCents: -1500, makeId: () => 'a2' }).data;
const p2 = L.netWorthParts(d, ASOF);
check('spending on a card raises owed, not assets', p2.owedCents === p.owedCents + 4000 && p2.assetsCents === p.assetsCents - 1500);
d = L.addTransfer(d, { fromId: 'vault', toId: 'cc', amountCents: 10000, date: '2026-03-01', description: 'card payment', makeId: ((n) => () => 't' + (++n))(0) }).data;
const p3 = L.netWorthParts(d, ASOF);
check('paying a card moves money from assets to owed: net unchanged', p3.assetsCents === p2.assetsCents - 10000 && p3.owedCents === p2.owedCents - 10000 && p3.netCents === p2.netCents);
const early = L.netWorthParts(d, '2026-02-28');
check('an entry counts only from its own date (the March card payment is not in February)', early.owedCents === p.owedCents + 4000 && early.assetsCents === p.assetsCents - 1500 && L.netWorthParts(d, ASOF).owedCents === early.owedCents - 10000);

// odd cases
const credit = base(); credit.accounts.find(a => a.id === 'cc').openingCents = -2500;
check('a card in credit is a negative amount owed (net worth still correct)', L.netWorthParts(credit, ASOF).owedCents === -2500 + 250000 && L.netWorthParts(credit, ASOF).netCents === L.netWorthCents(credit, ASOF));
const over = base(); over.accounts.find(a => a.id === 'flex').openingCents = -700;
check('an overdrawn bank account lowers assets (signed)', L.netWorthParts(over, ASOF).assetsCents === p.assetsCents - 5000 - 700);
const closed = base(); closed.accounts.find(a => a.id === 'loan').closed = true;
check('a closed account still counts while it has a balance', L.netWorthParts(closed, ASOF).owedCents === p.owedCents);
check('bad dates give null, never a wrong number', L.netWorthParts(base(), 'nope') === null && L.netWorthParts(base(), '') === null && L.netWorthParts(base(), null) === null);
check('missing or odd data never throws', [null, undefined, {}, { accounts: 5 }, { accounts: [null, 5, {}] }, 'x'].every(x => { try { const r = L.netWorthParts(x, ASOF); return r === null || (r.netCents === 0 && r.assetsCents === 0 && r.owedCents === 0); } catch (e) { return false; } }));
check('the input is never changed', (() => { const b = base(), s = JSON.stringify(b); L.netWorthParts(b, ASOF); return JSON.stringify(b) === s; })());

// L4: 300 random files always agree with netWorthCents
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
let ok = true, n = 0;
for (let i = 0; i < 300; i++) {
  let f = base();
  for (let j = 0; j < 20; j++) {
    const ids = f.accounts.map(a => a.id), date = '2026-0' + (1 + Math.floor(rnd() * 9)) + '-' + String(1 + Math.floor(rnd() * 27)).padStart(2, '0');
    if (rnd() < 0.5) { const a = ids[Math.floor(rnd() * ids.length)], r = L.addTransaction(f, { accountId: a, date, description: 'x', amountCents: Math.round((rnd() - 0.5) * 100000), makeId: () => 'r' + (++n) }); if (r.ok) f = r.data; }
    else { const a = ids[Math.floor(rnd() * ids.length)], b = ids[Math.floor(rnd() * ids.length)], r = L.addTransfer(f, { fromId: a, toId: b, amountCents: 1 + Math.floor(rnd() * 50000), date, description: 'x', makeId: () => 'r' + (++n) }); if (r.ok) f = r.data; }
  }
  const asOf = '2026-0' + (1 + Math.floor(rnd() * 9)) + '-15', q = L.netWorthParts(f, asOf);
  if (!q || q.netCents !== L.netWorthCents(f, asOf) || q.assetsCents - q.owedCents !== q.netCents) { ok = false; break; }
}
check('300 random files x random dates: parts always add up to netWorthCents', ok);
console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);