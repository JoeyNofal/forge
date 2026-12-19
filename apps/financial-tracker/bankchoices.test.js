// Run:  node bankchoices.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path');
const C = require('./bankchoices.js'), A = require('./bankadopt.js'), I = require('./bankimport.js'), B = require('./bankcsv.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankchoices.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 never touches files, the clock or the network', !/require\('fs'\)|writeFile|appendFile|unlink|rename|mkdir|new Date|Date\.now|http|require\('net'\)/.test(src));
check('L1 the summary never prints a description', !/description|\.text\b/.test(src.slice(src.indexOf('function summarize'), src.indexOf('module.exports'))));
check('L1 no personal names in the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra/i.test(src));
check('L1 no model, no network words', !/anthropic|gemini|ollama|fetch\(/i.test(src));

// ---------- fixtures (made-up) ----------
const vaultCsv = (rows) => 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + rows.map((r) => (r[1] < 0 ? 'DEBIT' : 'CREDIT') + ',' + r[0] + ',"' + r[2] + '",' + r[1] + ',X,,,').join('\n') + '\n';
const sofiCsv = (rows) => 'Date,Description,Type,Amount,Current balance,Status\n' + rows.map((r) => r[0] + ',' + r[2] + ',X,' + r[1] + ',0,Posted').join('\n') + '\n';
const acct = (id, kind) => ({ id, name: id, kind, role: 'none', openingCents: 0, openingDate: '2026-01-01', closed: false });
const mkData = (txns) => ({ schemaVersion: 2, accounts: [acct('vault', 'bank'), acct('flex', 'bank'), acct('funds', 'savings'), acct('cc', 'credit_card'), acct('cc2', 'credit_card'), acct('brex', 'receivable')], transactions: txns || [] });
const ty = (id, accountId, date, cents, extra) => Object.assign({ id, accountId, date, amountCents: cents, description: 'typed ' + id, type: 'transaction' }, extra || {});
const fill = [['11/30/2026', -8.88, 'LATE'], ['11/01/2026', -7.77, 'FILLER']];
const vfile = (rows) => B.parseBankCsv(vaultCsv(rows.concat(fill)));
const ffile = (rows) => B.parseBankCsv(sofiCsv([['2026-11-30', -8.88, 'LATE']].concat(rows, [['2026-11-01', -7.77, 'FILLER']])));
const items = (data, parsed, opts) => A.adopt(data, I.classify(data, parsed), opts);
const snap = (x) => JSON.stringify(x);
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const TODAY = '2026-12-20';
const rowIdx = (item, cents, date) => item.rows.findIndex((r) => r.amountCents === cents && (date === undefined || r.date === date));

// ---------- remember / list / toOptions ----------
{
  const data = deepFreeze(mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('t2', 'flex', '2026-11-10', -500)]));
  const row = { date: '2026-11-11', amountCents: -1250, description: 'SHOP X' };
  const r = C.remember(data, [{ kind: 'keep', typedId: 't1' }, { kind: 'different', typedId: 't1', row }], TODAY);
  check('remember: two choices stored, with ids, date and the entry account', r.ok && r.added === 2 && r.already === 0 && r.data.importChoices.length === 2 && r.data.importChoices[0].id === 'ic-1' && r.data.importChoices[1].id === 'ic-2' && r.data.importChoices[0].made === TODAY && r.data.importChoices[0].accountId === 'vault', snap(r));
  check('remember: the original data is untouched (it is frozen, a write would throw)', data.importChoices === undefined);
  const o = C.toOptions(r.data);
  check('options: keep becomes ignoreTyped', o.ignoreTyped.has('t1') && o.ignoreTyped.size === 1);
  check('options: different becomes exactly the pair key bankadopt expects', o.excludePairs.size === 1 && o.excludePairs.has(A.pairKey('t1', 'vault', row)));
  const r2 = C.remember(r.data, [{ kind: 'keep', typedId: 't1' }, { kind: 'keep', typedId: 't2' }, { kind: 'different', typedId: 't1', row }], TODAY);
  check('remember: choices already stored are counted, not stored twice; ids keep counting', r2.ok && r2.added === 1 && r2.already === 2 && r2.data.importChoices.length === 3 && r2.data.importChoices[2].id === 'ic-3' && r2.data.importChoices[2].typedId === 't2');
  const r3 = C.remember(data, [{ kind: 'keep', typedId: 't1' }, { kind: 'keep', typedId: 't1' }], TODAY);
  check('remember: the same choice twice in one call is stored once', r3.ok && r3.added === 1 && r3.already === 1);
  check('list: gives each stored choice once', C.list(r2.data).length === 3 && C.list(Object.assign({}, r2.data, { importChoices: r2.data.importChoices.concat(r2.data.importChoices) })).length === 3);
  const noop = C.remember(r.data, [], TODAY);
  check('remember: an empty list changes nothing and is fine', noop.ok && noop.added === 0 && noop.data.importChoices.length === 2);
  const none = C.remember(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), [], TODAY);
  check('remember: a file with no choices yet gets an empty list, not a crash', none.ok && Array.isArray(none.data.importChoices) && none.data.importChoices.length === 0);
}
// all or nothing
{
  const data = mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('b1', 'vault', '2026-11-11', -5, { source: 'bank' })]);
  const row = { date: '2026-11-11', amountCents: -1250, description: 'SHOP X' };
  const bad = (choices, today) => C.remember(data, choices, today === undefined ? TODAY : today);
  const cases = [['unknown entry', [{ kind: 'keep', typedId: 'nope' }]], ['an entry that is already a bank entry', [{ kind: 'keep', typedId: 'b1' }]], ['unknown kind', [{ kind: 'merge', typedId: 't1' }]], ['a different without a row', [{ kind: 'different', typedId: 't1' }]],
    ['a row with a bad date', [{ kind: 'different', typedId: 't1', row: Object.assign({}, row, { date: '11/11/2026' }) }]], ['a row with a fractional amount', [{ kind: 'different', typedId: 't1', row: Object.assign({}, row, { amountCents: 1.5 }) }]],
    ['a row without text', [{ kind: 'different', typedId: 't1', row: { date: '2026-11-11', amountCents: 5 } }]], ['junk choice', [null]], ['a good one next to a bad one', [{ kind: 'keep', typedId: 't1' }, { kind: 'keep', typedId: 'nope' }]]];
  for (const [name, choices] of cases) { const r = bad(choices); check('remember refuses ' + name + ' and changes nothing', !r.ok && r.data === data && r.errors.length >= 1 && r.added === 0 && data.importChoices === undefined, snap(r.errors)); }
  check('remember refuses a bad date', !bad([{ kind: 'keep', typedId: 't1' }], '12/20/2026').ok && !C.remember(data, [{ kind: 'keep', typedId: 't1' }], null).ok && !C.remember(data, [{ kind: 'keep', typedId: 't1' }], undefined).ok && !C.remember(data, [{ kind: 'keep', typedId: 't1' }], 20261220).ok);
  check('remember refuses a non-list', !C.remember(data, 'x', TODAY).ok && !C.remember(data, null, TODAY).ok);
  check('remember refuses something that is not a tracker file', !C.remember(null, [], TODAY).ok && !C.remember({}, [], TODAY).ok && !C.remember('x', [], TODAY).ok);
  const damaged = Object.assign({}, data, { importChoices: 'oops' });
  const rd = C.remember(damaged, [{ kind: 'keep', typedId: 't1' }], TODAY);
  check('remember refuses a damaged stored list instead of overwriting it', !rd.ok && rd.data === damaged && /damaged/.test(rd.errors[0]));
  const mixed = Object.assign({}, data, { importChoices: [{ id: 'ic-7', kind: 'keep', typedId: 't1', accountId: 'vault', made: '2026-12-01' }, { junk: true }, 5] });
  const rm = C.remember(mixed, [{ kind: 'keep', typedId: 't1' }], TODAY), rm2 = C.remember(mixed, [{ kind: 'different', typedId: 't1', row }], TODAY);
  check('remember keeps damaged items it does not understand, and the stored one is not repeated', rm.ok && rm.already === 1 && rm.data.importChoices.length === 3 && rm.data.importChoices[1].junk === true);
  check('ids continue after the highest stored id', rm2.ok && rm2.data.importChoices[3].id === 'ic-8');
  const many = Object.assign({}, data, { importChoices: Array.from({ length: C.MAX_CHOICES - 1 }, (_, i) => ({ id: 'ic-' + (i + 1), kind: 'keep', typedId: 'x' + i, accountId: 'vault', made: '2026-12-01' })) });
  const r1 = C.remember(many, [{ kind: 'keep', typedId: 't1' }], TODAY), r2 = C.remember(many, [{ kind: 'keep', typedId: 't1' }, { kind: 'different', typedId: 't1', row }], TODAY);
  check('the limit: one more fits, two more are refused and nothing changes', r1.ok && r1.data.importChoices.length === C.MAX_CHOICES && !r2.ok && r2.data === many && /too many/.test(r2.errors[0]));
}
// forget / prune / describe / summarize
{
  const data = mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('t2', 'flex', '2026-11-10', -500), ty('t3', 'vault', '2026-11-12', -3, { source: 'bank' })]);
  const row = { date: '2026-11-11', amountCents: -1250, description: 'SHOP X' };
  const stored = Object.assign({}, data, { importChoices: [
    { id: 'ic-1', kind: 'keep', typedId: 't1', accountId: 'vault', made: '2026-12-01' }, { id: 'ic-2', kind: 'different', typedId: 't2', accountId: 'flex', made: '2026-12-02', rowKey: I.fingerprint('flex', row.date, row.amountCents, row.description) },
    { id: 'ic-3', kind: 'keep', typedId: 'gone', accountId: 'vault', made: '2026-12-03' }, { id: 'ic-4', kind: 'keep', typedId: 't3', accountId: 'vault', made: '2026-12-04' }, { junk: 1 }] });
  deepFreeze(stored);
  const f = C.forget(stored, 'ic-2');
  check('forget removes exactly that choice and nothing else', f.ok && f.data.importChoices.length === 4 && !f.data.importChoices.some((c) => c.id === 'ic-2') && f.data.importChoices.some((c) => c.id === 'ic-1') && f.data.importChoices.some((c) => c.junk === 1));
  check('forget: an unknown id is an error and changes nothing', !C.forget(stored, 'ic-99').ok && C.forget(stored, 'ic-99').data === stored && !C.forget(stored, undefined).ok && !C.forget(stored, '').ok && !C.forget(stored, null).ok && C.forget(stored, undefined).data === stored && !C.forget(mkData([]), 'ic-1').ok);
  check('after forgetting, the pair is offered again (it is gone from the options)', C.toOptions(f.data).excludePairs.size === 0 && C.toOptions(stored).excludePairs.size === 1);
  const d = C.describe(stored);
  check('describe: 4 valid choices, the typed entry attached, orphans flagged', d.length === 4 && d[0].typed.id === 't1' && d[0].orphan === false && d[2].typed === null && d[2].orphan === true && d[3].orphan === true);
  check('describe: a different shows the bank row it was about', d[1].row.date === '2026-11-11' && d[1].row.amountCents === -1250 && d[1].row.text === 'SHOP X' && d[0].row === null);
  const p = C.prune(stored);
  check('prune removes choices about entries that are gone or now bank entries, keeps the rest and the damaged item', p.removed === 2 && p.data.importChoices.length === 3 && p.data.importChoices.some((c) => c.junk === 1) && p.data.importChoices.every((c) => c.id !== 'ic-3' && c.id !== 'ic-4'));
  const clean = C.prune(f.data.importChoices.length ? Object.assign({}, p.data) : p.data);
  check('prune with nothing to remove returns the same data', clean.removed === 0 && clean.data.importChoices.length === 3);
  const s = C.summarize(stored);
  check('summarize: counts only', /4 remembered choices \(3 keep, 1 different\), 2 about entries that no longer exist/.test(s) && !/SHOP|typed/.test(s), s);
  check('summarize: one choice reads singular, none reads zero', /^1 remembered choice \(/.test(C.summarize(Object.assign({}, data, { importChoices: [stored.importChoices[0]] }))) && /^0 remembered choices/.test(C.summarize(data)));
}

// ---------- the stale kind: a bank entry the file no longer lists ----------
{
  const data = mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('b1', 'vault', '2026-11-11', -500, { source: 'bank', bankText: 'OLD' })]);
  const r = C.remember(data, [{ kind: 'stale', typedId: 'b1' }], TODAY);
  check('stale: stored for a bank entry, with no row key', r.ok && r.added === 1 && r.data.importChoices[0].kind === 'stale' && r.data.importChoices[0].rowKey === undefined && r.data.importChoices[0].typedId === 'b1');
  const o = C.toOptions(r.data);
  check('stale: becomes ignoreStale and nothing else', o.ignoreStale.has('b1') && o.ignoreStale.size === 1 && o.ignoreTyped.size === 0 && o.excludePairs.size === 0);
  check('stale: refused for an entry that did not come from the bank', !C.remember(data, [{ kind: 'stale', typedId: 't1' }], TODAY).ok && /came from the bank/.test(C.remember(data, [{ kind: 'stale', typedId: 't1' }], TODAY).errors[0]));
  check('keep and different are still refused for a bank entry', !C.remember(data, [{ kind: 'keep', typedId: 'b1' }], TODAY).ok);
  check('stale: the same choice twice is stored once', C.remember(r.data, [{ kind: 'stale', typedId: 'b1' }], TODAY).already === 1 && C.remember(r.data, [{ kind: 'stale', typedId: 'b1' }], TODAY).added === 0);
  check('stale: a bank entry can be both stale and nothing else (keep for it is refused)', C.remember(r.data, [{ kind: 'keep', typedId: 'b1' }], TODAY).ok === false);
  const d = C.describe(r.data);
  check('stale: describe shows the entry and it is not an orphan', d.length === 1 && d[0].kind === 'stale' && d[0].typed.id === 'b1' && d[0].orphan === false && d[0].row === null);
  const gone = Object.assign({}, r.data, { transactions: r.data.transactions.filter((x) => x.id !== 'b1') });
  check('stale: an entry that no longer exists is an orphan and prune removes it', C.describe(gone)[0].orphan === true && C.prune(gone).removed === 1);
  const notBank = Object.assign({}, r.data, { transactions: r.data.transactions.map((x) => (x.id === 'b1' ? Object.assign({}, x, { source: undefined }) : x)) });
  check('stale: an entry that is no longer a bank entry is an orphan', C.describe(notBank)[0].orphan === true && C.prune(notBank).removed === 1);
  check('stale: prune keeps a good stale choice', C.prune(r.data).removed === 0);
  check('stale: summarize counts it', /^1 remembered choice \(0 keep, 0 different, 1 stale\), 0 about/.test(C.summarize(r.data)), C.summarize(r.data));
  const mixed = C.remember(r.data, [{ kind: 'keep', typedId: 't1' }, { kind: 'different', typedId: 't1', row: { date: '2026-11-11', amountCents: -1250, description: 'X' } }], TODAY);
  check('stale: summarize with all three kinds adds up', /^3 remembered choices \(1 keep, 1 different, 1 stale\)/.test(C.summarize(mixed.data)), C.summarize(mixed.data));
  check('stale: a stored stale choice without a valid date is ignored', C.list(Object.assign({}, r.data, { importChoices: [{ id: 'z', kind: 'stale', typedId: 'b1', accountId: 'vault', made: 'later' }] })).length === 0);
}

// ---------- resolve: what your decisions mean ----------
{
  const data = mkData([ty('t1', 'vault', '2026-11-10', -1250)]);
  const parsed = { vault: vfile([['11/11/2026', -12.5, 'A'], ['11/12/2026', -12.5, 'B']]) };
  const item = items(data, parsed).review[0];
  const rA = rowIdx(item, -1250, '2026-11-11'), rB = rowIdx(item, -1250, '2026-11-12');
  const m = C.resolve(data, item, [{ typedId: 't1', action: 'merge', rowIndex: rA }]);
  check('ambiguous, pick the first row: one merge, the other row is freed to import as a plain new row, nothing to remember', m.ok && m.merges.length === 1 && m.merges[0].typedId === 't1' && m.merges[0].row.date === '2026-11-11' && m.merges[0].pairedWith === null && m.freedRows.length === 1 && m.freedRows[0].date === '2026-11-12' && m.remember.length === 0 && m.openTyped.length === 0 && m.heldRows.length === 0, snap(m));
  const m2 = C.resolve(data, item, [{ typedId: 't1', action: 'merge', rowIndex: rB }]);
  check('ambiguous, pick the second row', m2.ok && m2.merges[0].row.date === '2026-11-12' && m2.freedRows[0].date === '2026-11-11');
  const dif = C.resolve(data, item, [{ typedId: 't1', action: 'different' }]);
  check('"none of these": both pairs are remembered as different, both rows are freed, the entry stays', dif.ok && dif.merges.length === 0 && dif.remember.length === 2 && dif.remember.every((x) => x.kind === 'different' && x.typedId === 't1') && dif.freedRows.length === 2 && dif.removeTyped.length === 0);
  const keep = C.resolve(data, item, [{ typedId: 't1', action: 'keep' }]);
  check('keep: remembered as keep, rows freed', keep.ok && snap(keep.remember) === snap([{ kind: 'keep', typedId: 't1' }]) && keep.freedRows.length === 2);
  const rem = C.resolve(data, item, [{ typedId: 't1', action: 'remove' }]);
  check('remove: the entry is listed for removal, nothing remembered, rows freed', rem.ok && snap(rem.removeTyped) === '["t1"]' && rem.remember.length === 0 && rem.freedRows.length === 2);
  const open = C.resolve(data, item, []);
  check('no decision: the entry stays open and both rows stay held back', open.ok && open.openTyped.length === 1 && open.heldRows.length === 2 && open.freedRows.length === 0 && open.merges.length === 0);
  // the plan feeds remember() and then adopt() really stops offering the pair
  const rr = C.remember(data, dif.remember, TODAY);
  const again = items(data, parsed, C.toOptions(rr.data));
  check('end to end: after "none of these" the pair is not offered again; the entry has no bank row; both rows import as plain new rows', rr.ok && again.merges.length === 0 && again.review.length === 1 && again.review[0].type === 'no-bank-row' && again.accounts[0].freshLeft.length === 4, snap(again.review.map((x) => x.type)));
}
{
  const data = mkData([ty('t1', 'vault', '2026-11-10', -999)]);
  const item = items(data, { vault: vfile([]) }).review[0];
  const keep = C.resolve(data, item, [{ typedId: 't1', action: 'keep' }]);
  const rr = C.remember(data, keep.remember, TODAY);
  const again = items(data, { vault: vfile([]) }, C.toOptions(rr.data));
  check('end to end: "keep" on a no-bank-row entry means it is never asked about again', rr.ok && again.review.length === 0 && again.waiting === 0 && again.outOfRange === 0);
  check('no-bank-row: merging is impossible (no bank row fits)', !C.resolve(data, item, [{ typedId: 't1', action: 'merge', rowIndex: 0 }]).ok);
  check('no-bank-row: "different" is impossible (no bank row to mark)', !C.resolve(data, item, [{ typedId: 't1', action: 'different' }]).ok);
  check('no-bank-row: remove works', C.resolve(data, item, [{ typedId: 't1', action: 'remove' }]).removeTyped.length === 1);
}
{
  // near miss: the bank row has the different amount; merging is allowed for an ordinary entry
  const data = mkData([ty('t1', 'vault', '2026-11-10', -1234)]);
  const item = items(data, { vault: vfile([['11/11/2026', -12.43, 'ROW']]) }).review[0];
  const m = C.resolve(data, item, [{ typedId: 't1', action: 'merge', rowIndex: 0 }]);
  check('near miss: merging with the bank row of a different amount is allowed (the bank wins)', m.ok && m.merges[0].row.amountCents === -1243 && m.freedRows.length === 0);
  const dif = C.resolve(data, item, [{ typedId: 't1', action: 'different' }]);
  const rr = C.remember(data, dif.remember, TODAY);
  const again = items(data, { vault: vfile([['11/11/2026', -12.43, 'ROW']]) }, C.toOptions(rr.data));
  check('end to end: a near miss you said is different is not offered again and the row becomes a plain new row', dif.ok && again.review.length === 1 && again.review[0].type === 'no-bank-row' && again.accounts[0].freshLeft.length === 3);
}
{
  // two entries share a near row; one is decided, one stays open
  const data = mkData([ty('n1', 'vault', '2026-11-10', -1250), ty('n2', 'vault', '2026-11-11', -1245)]);
  const item = items(data, { vault: vfile([['11/11/2026', -12.4, 'ROW'], ['11/12/2026', -12.35, 'ROW2']]) }).review[0];
  const r1 = rowIdx(item, -1240), r2 = rowIdx(item, -1235);
  const p = C.resolve(data, item, [{ typedId: 'n1', action: 'merge', rowIndex: r1 }]);
  check('one entry decided, the other left open: the rows that could still fit the open one stay held back', p.ok && p.merges.length === 1 && p.openTyped.length === 1 && p.openTyped[0] === 'n2' && p.heldRows.length === 1 && p.heldRows[0].amountCents === -1235 && p.freedRows.length === 0, snap([p.openTyped, p.heldRows.map((r) => r.amountCents), p.freedRows.length]));
  const both = C.resolve(data, item, [{ typedId: 'n1', action: 'merge', rowIndex: r1 }, { typedId: 'n2', action: 'merge', rowIndex: r2 }]);
  check('both decided: two merges, nothing held', both.ok && both.merges.length === 2 && both.heldRows.length === 0 && both.freedRows.length === 0);
  check('two entries cannot be merged with the same bank row', !C.resolve(data, item, [{ typedId: 'n1', action: 'merge', rowIndex: r1 }, { typedId: 'n2', action: 'merge', rowIndex: r1 }]).ok);
  const nine = C.resolve(data, item, [{ typedId: 'n1', action: 'merge', rowIndex: r2 }]);
  check('an entry can only be merged with a row that fits it (n1 does not fit the second row)', !nine.ok || item.candidates.find((c) => c.typedId === 'n1').rows.includes(r2));
}
// transfers
{
  const pair = () => [ty('p1', 'vault', '2026-11-10', -5000, { type: 'transfer', linkedId: 'p2', transferId: 'p1' }), ty('p2', 'flex', '2026-11-10', 5000, { type: 'transfer', linkedId: 'p1', transferId: 'p1' })];
  // only the vault half has a bank row
  const data = mkData(pair());
  const item = items(data, { vault: vfile([['11/11/2026', -50, 'OUT']]), flex: ffile([]) }).review[0];
  const ok = C.resolve(data, item, [{ typedId: 'p1', action: 'merge', rowIndex: rowIdx(item, -5000) }, { typedId: 'p2', action: 'keep' }]);
  check('a transfer half merges with a row of the same amount; the other half is kept; they are not reported as merged together', ok.ok && ok.merges.length === 1 && ok.merges[0].pairedWith === null && snap(ok.remember) === snap([{ kind: 'keep', typedId: 'p2' }]));
  // near halves
  const nd = mkData(pair());
  const ni = items(nd, { vault: vfile([['11/11/2026', -49.95, 'OUT']]), flex: ffile([['2026-11-12', 49.95, 'IN']]) }).review[0];
  const v = rowIdx(ni, -4995), f = rowIdx(ni, 4995);
  const both = C.resolve(nd, ni, [{ typedId: 'p1', action: 'merge', rowIndex: v }, { typedId: 'p2', action: 'merge', rowIndex: f }]);
  check('both halves merged with bank rows that agree with each other (equal and opposite): allowed, paired', both.ok && both.merges.length === 2 && both.merges.every((x) => x.pairedWith !== null) && both.merges.find((x) => x.typedId === 'p1').pairedWith === 'p2', snap(both.errors));
  const one = C.resolve(nd, ni, [{ typedId: 'p1', action: 'merge', rowIndex: v }, { typedId: 'p2', action: 'keep' }]);
  check('one half merged with a different amount while the other stays: refused (the pair would no longer cancel)', !one.ok && /half of a transfer/.test(one.errors[0]) && one.merges.length === 0 && one.remember.length === 0);
  const disagree = mkData(pair());
  const di = items(disagree, { vault: vfile([['11/11/2026', -49.95, 'OUT']]), flex: ffile([['2026-11-12', 49.9, 'IN']]) }).review[0];
  check('both halves merged but the two bank amounts do not cancel: refused', !C.resolve(disagree, di, [{ typedId: 'p1', action: 'merge', rowIndex: rowIdx(di, -4995) }, { typedId: 'p2', action: 'merge', rowIndex: rowIdx(di, 4990) }]).ok);
  const stray = C.resolve(nd, ni, [{ typedId: 'p1', action: 'merge', rowIndex: v }, { typedId: 'p2', action: 'keep', rowIndex: f }]);
  check('a stray row index on a keep decision does not count as a merge of the other half', !stray.ok);
  const oneWay = mkData([ty('p1', 'vault', '2026-11-10', -5000, { type: 'transfer', linkedId: 'p2', transferId: 'p1' }), ty('p2', 'flex', '2026-11-10', 5000, { type: 'transfer', transferId: 'p1' })]);
  const oi2 = items(oneWay, { vault: vfile([['11/11/2026', -49.95, 'OUT']]), flex: ffile([]) }).review[0];
  check('a link that does not point back is not a transfer: a different amount may be merged', oi2.type === 'near-miss' && C.resolve(oneWay, oi2, [{ typedId: 'p1', action: 'merge', rowIndex: 0 }]).ok && C.resolve(oneWay, oi2, [{ typedId: 'p1', action: 'remove' }]).ok, oi2.type);
  // removal
  const od = mkData(pair());
  const oi = items(od, { vault: vfile([]), flex: ffile([]) }).review[0];
  check('no-bank-row pair: removing both halves is fine', C.resolve(od, oi, [{ typedId: 'p1', action: 'remove' }, { typedId: 'p2', action: 'remove' }]).removeTyped.length === 2);
  check('removing only one half is refused', !C.resolve(od, oi, [{ typedId: 'p1', action: 'remove' }]).ok && !C.resolve(od, oi, [{ typedId: 'p1', action: 'remove' }, { typedId: 'p2', action: 'keep' }]).ok);
  check('keeping both halves is fine', C.resolve(od, oi, [{ typedId: 'p1', action: 'keep' }, { typedId: 'p2', action: 'keep' }]).remember.length === 2);
  // a half whose partner is not in the item at all (the partner account has no file)
  const lone = mkData([ty('p1', 'vault', '2026-11-10', -5000, { type: 'transfer', linkedId: 'p2', transferId: 'p1' }), ty('p2', 'brex', '2026-11-10', 5000, { type: 'transfer', linkedId: 'p1', transferId: 'p1' })]);
  const li = items(lone, { vault: vfile([]) }).review[0];
  check('a half whose partner is outside the item cannot be removed alone', !C.resolve(lone, li, [{ typedId: 'p1', action: 'remove' }]).ok && C.resolve(lone, li, [{ typedId: 'p1', action: 'keep' }]).ok);
}
// bad decisions: all or nothing
{
  const data = mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('t2', 'vault', '2026-11-11', -1250)]);
  const item = items(data, { vault: vfile([['11/11/2026', -12.5, 'A']]) }).review[0];
  const good = { typedId: 't1', action: 'merge', rowIndex: 0 };
  const bad = (ds) => C.resolve(data, item, ds);
  const cases = [['an entry that is not in the item', [{ typedId: 'zzz', action: 'keep' }]], ['the same entry twice', [{ typedId: 't1', action: 'keep' }, { typedId: 't1', action: 'remove' }]], ['an unknown action', [{ typedId: 't1', action: 'delete' }]],
    ['a row index that is not a number', [{ typedId: 't1', action: 'merge', rowIndex: '0' }]], ['a row index that does not exist', [{ typedId: 't1', action: 'merge', rowIndex: 9 }]], ['a negative row index', [{ typedId: 't1', action: 'merge', rowIndex: -1 }]],
    ['a missing row index', [{ typedId: 't1', action: 'merge' }]], ['junk decisions', [null, 5, 'x']], ['two merges with the same row', [good, { typedId: 't2', action: 'merge', rowIndex: 0 }]], ['a good decision next to a bad one', [good, { typedId: 'zzz', action: 'keep' }]]];
  for (const [name, ds] of cases) { const r = bad(ds); check('resolve refuses ' + name + ' and plans nothing', !r.ok && r.errors.length >= 1 && r.merges.length === 0 && r.remember.length === 0 && r.removeTyped.length === 0 && r.freedRows.length === 0, snap(r.errors)); }
  check('resolve refuses decisions that are not a list', !bad('x').ok && !bad(null).ok && !bad({}).ok);
  check('resolve refuses something that is not a review item', !C.resolve(data, null, []).ok && !C.resolve(data, {}, []).ok && !C.resolve(data, { typed: [], rows: [] }, []).ok && !C.resolve(data, 'x', []).ok);
  const frozen = deepFreeze({ item: JSON.parse(JSON.stringify(item)), data: JSON.parse(JSON.stringify(data)) });
  check('resolve never changes the item or the data (frozen copies)', (() => { try { C.resolve(frozen.data, frozen.item, [good]); return true; } catch (e) { return false; } })());
}

// ---------- L4 size, speed, repeats ----------
{
  const N = 3000, txns = [];
  for (let i = 0; i < N; i++) txns.push(ty('t' + i, 'vault', '2026-11-10', -(100 + i)));
  const data = mkData(txns), choices = txns.map((t, i) => (i % 2 ? { kind: 'keep', typedId: t.id } : { kind: 'different', typedId: t.id, row: { date: '2026-11-11', amountCents: -(100 + i), description: 'ROW ' + i } }));
  const t0 = Date.now(), r = C.remember(data, choices, TODAY), ms = Date.now() - t0;
  check('L4 3,000 choices stored in one call, fast', r.ok && r.added === N && ms < 3000, ms + ' ms');
  const t1 = Date.now(), o = C.toOptions(r.data), d = C.describe(r.data), p = C.prune(r.data), ms2 = Date.now() - t1;
  check('L4 options, describe and prune on 3,000 choices are fast and right', o.ignoreTyped.size === N / 2 && o.excludePairs.size === N / 2 && d.length === N && p.removed === 0 && ms2 < 3000, ms2 + ' ms');
  check('L4 ids are in order with no repeats', new Set(r.data.importChoices.map((c) => c.id)).size === N && r.data.importChoices[N - 1].id === 'ic-' + N);
  check('L4 the same input twice gives the same answer', snap(C.remember(data, choices, TODAY)) === snap(r));
  check('L4 100 repeated runs never drift', (() => { const base = snap(C.toOptions(r.data).excludePairs.size) + C.summarize(r.data); for (let i = 0; i < 100; i++) if (snap(C.toOptions(r.data).excludePairs.size) + C.summarize(r.data) !== base) return false; return true; })());
  // a big ambiguous group
  const M = 120, tx = [], rows = [];
  for (let i = 0; i < M; i++) { tx.push(ty('g' + i, 'vault', '2026-11-10', -2000)); rows.push(['11/11/2026', -20, 'ROW ' + i]); }
  const big = mkData(tx), item = items(big, { vault: vfile(rows) }).review[0];
  const t2 = Date.now(), plan = C.resolve(big, item, item.typed.map((t, i) => ({ typedId: t.id, action: 'merge', rowIndex: item.candidates.find((c) => c.typedId === t.id).rows[i] })));
  check('L4 a group of 120 entries and 120 rows: every entry merged with its own row, fast', item.typed.length === M && item.rows.length === M && plan.ok && plan.merges.length === M && new Set(plan.merges.map((m) => item.rows.indexOf(m.row))).size === M && Date.now() - t2 < 3000, snap(plan.errors.slice(0, 2)));
  const all = C.resolve(big, item, item.typed.map((t) => ({ typedId: t.id, action: 'different' })));
  check('L4 "none of these" for the whole group remembers 120 x 120 pairs', all.ok && all.remember.length === M * M && all.freedRows.length === M);
}

// ---------- L5 hostile input ----------
{
  const junk = [null, undefined, 'x', 5, [], {}, true];
  for (const j of junk) {
    let threw = false;
    try { C.list(j); C.toOptions(j); C.describe(j); C.prune(j); C.summarize(j); C.remember(j, j, j); C.forget(j, j); C.resolve(j, j, j); } catch (e) { threw = true; }
    check('L5 ' + snap(j) + ' everywhere never crashes', !threw);
  }
  const weird = Object.assign(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), { importChoices: [null, 5, 'x', [], {}, { id: 1, kind: 'keep' }, { id: 'a', kind: 'keep', typedId: {}, accountId: 'v', made: '2026-12-01' }, { id: 'b', kind: 'different', typedId: 't1', accountId: 'vault', made: '2026-12-01' }, { id: 'c', kind: 'keep', typedId: 't1', accountId: 'vault', made: 'yesterday' }, { id: 'd', kind: 'keep', typedId: 't1', accountId: 'vault', made: '2026-12-01' }, { id: 'e', kind: 'merge', typedId: 't1', accountId: 'vault', made: '2026-12-01', rowKey: 'k' }, { id: 'f', kind: 'remove', typedId: 't1', accountId: 'vault', made: '2026-12-01' }] });
  check('L5 damaged stored items are ignored, the one good choice still counts', C.list(weird).length === 1 && C.list(weird)[0].id === 'd' && C.toOptions(weird).ignoreTyped.has('t1') && C.toOptions(weird).excludePairs.size === 0);
  check('L5 prune leaves every damaged item alone', C.prune(weird).removed === 0);
  check('L5 describe survives a row key that is not JSON', (() => { const w = Object.assign({}, weird, { importChoices: [{ id: 'z', kind: 'different', typedId: 't1', accountId: 'vault', made: '2026-12-01', rowKey: 'not json' }] }); const d = C.describe(w); return d.length === 1 && d[0].row === null; })());
  const num = mkData([ty(7, 'vault', '2026-11-10', -1250)]);
  const rn = C.remember(num, [{ kind: 'keep', typedId: 7 }], TODAY);
  check('L5 numeric entry ids (older files) work, and survive a save and load', rn.ok && C.toOptions(JSON.parse(JSON.stringify(rn.data))).ignoreTyped.has(7));
  check('L5 unicode text in a different row works', C.remember(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), [{ kind: 'different', typedId: 't1', row: { date: '2026-11-11', amountCents: -1250, description: 'CAFÉ ☕ 日本' } }], TODAY).ok);
  const item = { typed: [ty('t1', 'vault', '2026-11-10', -1)], rows: [{ date: '2026-11-11', amountCents: -1, description: 'x' }], candidates: [{ typedId: 't1', rows: [0, 0, 0] }] };
  check('L5 a candidate list with repeats does not crash or double count', (() => { try { const r = C.resolve(mkData([]), item, [{ typedId: 't1', action: 'different' }]); return r.ok; } catch (e) { return false; } })());
}

console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);