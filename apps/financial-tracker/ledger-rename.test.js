// Run:  node ledger-rename.test.js     (from apps/financial-tracker)
// Renaming an entry: description only, both halves of a transfer together, original text kept.
const L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
let n = 0; const mkid = () => 'id' + (++n);
const base = () => ({ schemaVersion: 2, accounts: [
  { id: 'vault', name: 'VAULT', kind: 'bank', role: 'vault', openingCents: 100000, openingDate: '2026-01-01', closed: false },
  { id: 'flex', name: 'FLEX', kind: 'bank', role: 'flex', openingCents: 0, openingDate: '2026-01-01', closed: false },
  { id: 'funds', name: 'FUNDS', kind: 'savings', role: 'funds', openingCents: 0, openingDate: '2026-01-01', closed: false },
  { id: 'cc', name: 'CARD', kind: 'credit_card', role: 'none', openingCents: 30000, openingDate: '2026-01-01', closed: false }],
  transactions: [
    { id: 'e1', accountId: 'vault', date: '2026-02-01', description: 'Old name', amountCents: -500, type: 'transaction' },
    { id: 'e2', accountId: 'flex', date: '2026-02-02', description: 'RAW BANK TEXT 123', bankText: 'RAW BANK TEXT 123 ref 99', amountCents: 700, type: 'transaction' },
    { id: 'm1', accountId: 'vault', date: '2026-02-03', description: 'Migration adjustment', amountCents: 10, type: 'migration_adjustment' },
    { id: 'c1', accountId: 'flex', date: '2026-02-04', description: 'Manual Balance Correction', amountCents: 5, type: 'correction' }] });
const ASOF = '2026-12-31';
const withT = L.addTransfer(base(), { fromId: 'vault', toId: 'cc', amountCents: 10000, date: '2026-03-01', description: 'pay card', makeId: mkid }).data;
const [h1, h2] = withT.transactions.slice(-2);
const snap = JSON.stringify(withT);
const balances = (d) => JSON.stringify(d.accounts.map(a => L.balanceCents(d, a.id, ASOF)));
const get = (d, id) => d.transactions.find(t => t.id === id);

// L1/L2 an ordinary entry
const r = L.renameTransaction(withT, 'e1', 'Groceries');
const e1 = get(r.data, 'e1');
check('rename works and returns a NEW data object, input untouched', r.ok && r.changed === 1 && r.data !== withT && JSON.stringify(withT) === snap && e1.description === 'Groceries');
check('the entry is marked renamedByHand and keeps its old text', e1.renamedByHand === true && e1.originalDescription === 'Old name');
check('every other field of the entry is identical', ['id', 'accountId', 'date', 'amountCents', 'type'].every(k => e1[k] === get(withT, 'e1')[k]));
check('no other entry changed', withT.transactions.filter(t => t.id !== 'e1').every(t => JSON.stringify(t) === JSON.stringify(get(r.data, t.id))));
check('balances are exactly the same for every account', balances(r.data) === balances(withT));
check('the file stays valid', L.validate(r.data).length === 0);
const r2 = L.renameTransaction(r.data, 'e1', 'Food shop');
check('renaming again keeps the FIRST original, not the in-between name', get(r2.data, 'e1').originalDescription === 'Old name' && get(r2.data, 'e1').description === 'Food shop');

// bank entries keep bankText as the original
const rb = L.renameTransaction(withT, 'e2', 'Pay stub');
const e2 = get(rb.data, 'e2');
check('a bank entry keeps its bankText and gets no originalDescription', e2.bankText === 'RAW BANK TEXT 123 ref 99' && !('originalDescription' in e2) && e2.description === 'Pay stub' && e2.renamedByHand === true);
check('a balance correction can be renamed', L.renameTransaction(withT, 'c1', 'Fix').ok && get(L.renameTransaction(withT, 'c1', 'Fix').data, 'c1').description === 'Fix');

// tidying
const t1 = L.renameTransaction(withT, 'e1', '  a   b\t c\n d\u0000e ');
check('spaces and control characters are tidied to one line', get(t1.data, 'e1').description === 'a b c d e', get(t1.data, 'e1') && get(t1.data, 'e1').description);
check('exactly 200 characters is allowed', L.renameTransaction(withT, 'e1', 'x'.repeat(200)).ok);
check('201 characters is refused', !L.renameTransaction(withT, 'e1', 'x'.repeat(201)).ok);
for (const bad of ['', '   ', '\n\t', null, undefined, 5, {}, [], true]) {
  const q = L.renameTransaction(withT, 'e1', bad);
  check('refused: ' + JSON.stringify(bad), !q.ok && typeof q.error === 'string');
}
check('after refusals the input is still untouched', JSON.stringify(withT) === snap);
const html = L.renameTransaction(withT, 'e1', '<b>x</b> & "y"');
check('markup is stored as plain text (the page escapes it)', get(html.data, 'e1').description === '<b>x</b> & "y"');

// same text is not a change
const same = L.renameTransaction(withT, 'e1', ' Old   name ');
check('typing the same name changes nothing and does not mark it renamed', same.ok && same.changed === 0 && same.data === withT && !('renamedByHand' in get(same.data, 'e1')));

// refusals
check('unknown id is refused', !L.renameTransaction(withT, 'nope', 'x').ok);
check('non-string ids are refused', [null, undefined, 5, {}].every(i => !L.renameTransaction(withT, i, 'x').ok));
check('a migration adjustment cannot be renamed', !L.renameTransaction(withT, 'm1', 'x').ok);
check('missing or odd data is refused, never thrown', [null, undefined, {}, { transactions: 5 }, 'x'].every(d => !L.renameTransaction(d, 'e1', 'x').ok));

// transfers
const tr = L.renameTransaction(withT, h1.id, 'Card payment');
const a1 = get(tr.data, h1.id), a2 = get(tr.data, h2.id);
check('renaming one half renames BOTH halves', tr.ok && tr.changed === 2 && a1.description === 'Card payment' && a2.description === 'Card payment');
check('both halves are marked and each keeps its own original', a1.renamedByHand && a2.renamedByHand && a1.originalDescription === 'pay card' && a2.originalDescription === 'pay card');
check('the links, transfer id and amounts survive and the file is valid', a1.linkedId === h2.id && a2.linkedId === h1.id && a1.transferId === h1.transferId && a1.amountCents === h1.amountCents && a2.amountCents === h2.amountCents && L.validate(tr.data).length === 0);
check('balances unchanged after a transfer rename', balances(tr.data) === balances(withT));
const tr2 = L.renameTransaction(withT, h2.id, 'From the other side');
check('renaming from the other half works the same way', get(tr2.data, h1.id).description === 'From the other side' && get(tr2.data, h2.id).description === 'From the other side');
const half = JSON.parse(snap); half.transactions.find(t => t.id === h1.id).description = 'Different';
const tr3 = L.renameTransaction(half, h2.id, 'Card payment');
check('halves with different old texts each keep their OWN original', get(tr3.data, h1.id).originalDescription === 'Different' && get(tr3.data, h2.id).originalDescription === 'pay card');
const oneDone = JSON.parse(snap); oneDone.transactions.find(t => t.id === h2.id).description = 'Card payment';
const tr4 = L.renameTransaction(oneDone, h1.id, 'Card payment');
check('if the partner already has that name only the other half changes', tr4.ok && tr4.changed === 1 && !('renamedByHand' in get(tr4.data, h2.id)));

// broken or one-sided links
const lost = JSON.parse(snap); lost.transactions = lost.transactions.filter(t => t.id !== h2.id);
const l1 = L.renameTransaction(lost, h1.id, 'Alone');
check('a half whose partner is missing renames just itself', l1.ok && l1.changed === 1 && get(l1.data, h1.id).description === 'Alone');
const oneSided = JSON.parse(snap); oneSided.transactions.find(t => t.id === h2.id).linkedId = 'e1';
const l2 = L.renameTransaction(oneSided, h1.id, 'Solo');
check('a one-sided link is not followed', l2.ok && l2.changed === 1 && get(l2.data, h2.id).description === 'pay card' && get(l2.data, 'e1').description === 'Old name');
const migLink = JSON.parse(snap); migLink.transactions.find(t => t.id === h1.id).linkedId = 'm1'; migLink.transactions.find(t => t.id === 'm1').linkedId = h1.id;
const l3 = L.renameTransaction(migLink, h1.id, 'Hm');
check('a migration adjustment is never renamed through a link', l3.ok && get(l3.data, 'm1').description === 'Migration adjustment');

// junk in the list
const junk = JSON.parse(snap); junk.transactions.push(null, 5, 'x', [], {});
const j = L.renameTransaction(junk, 'e1', 'Fine');
check('junk entries in the list never crash a rename', j.ok && get(j.data, 'e1').description === 'Fine' && j.data.transactions.length === junk.transactions.length);

// L4 / L5: many random renames
let cur = base(); const ids = [];
for (let i = 0; i < 300; i++) { const q = L.addTransfer(cur, { fromId: ['vault', 'flex'][i % 2], toId: ['funds', 'cc'][i % 3 === 0 ? 1 : 0], amountCents: 100 + i, date: '2026-04-01', description: 'pair ' + i, makeId: mkid }); cur = q.data; ids.push(cur.transactions[cur.transactions.length - 1].id); }
const before = balances(cur), cnt = cur.transactions.length;
let bad = 0, d = cur;
for (let i = 0; i < ids.length; i++) { const q = L.renameTransaction(d, ids[i], 'Name ' + (i % 7)); if (!q.ok) bad++; else d = q.data; }
check('300 transfer renames: all accepted, balances and entry count unchanged, file valid', bad === 0 && balances(d) === before && d.transactions.length === cnt && L.validate(d).length === 0);
check('every renamed transfer half got its name', ids.every((id, i) => { const t = get(d, id); const p = get(d, t.linkedId); return t.description === 'Name ' + (i % 7) && p.description === t.description; }));
console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);