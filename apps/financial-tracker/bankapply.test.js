// Run:  node bankapply.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const P = require('./bankapply.js'), I = require('./bankimport.js'), B = require('./bankcsv.js'), C = require('./bankchoices.js'), L = require('./ledger.js'), D = require('./tests/helpers/rebuild.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankapply.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 never writes, deletes or renames anything', !/writeFile|appendFile|unlink|renameSync|rmSync|mkdir|createWriteStream|copyFile/.test(src));
check('L1 never reads the clock or the network', !/new Date|Date\.now|http|require\('net'\)/.test(src));
check('L1 the summary never prints a description', !/description|bankText/.test(src.slice(src.indexOf('function summarize'), src.indexOf('module.exports'))));
check('L1 no personal names in the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra/i.test(src));

// ---------- fixtures (made-up) ----------
const vaultCsv = (rows) => 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + rows.map((r) => (r[1] < 0 ? 'DEBIT' : 'CREDIT') + ',' + r[0] + ',"' + r[2] + '",' + r[1] + ',X,' + (r[3] == null ? '' : r[3]) + ',,').join('\n') + '\n';
const sofiCsv = (rows) => 'Date,Description,Type,Amount,Current balance,Status\n' + rows.map((r) => r[0] + ',' + r[2] + ',X,' + r[1] + ',' + (r[3] == null ? 0 : r[3]) + ',Posted').join('\n') + '\n';
const cardCsv = (rows) => 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n' + rows.map((r) => r[0] + ',' + r[0] + ',' + r[2] + ',Food,Sale,' + r[1] + ',').join('\n') + '\n';
const ROLE = { vault: 'vault', flex: 'flex', funds: 'funds' };
const acct = (id, kind) => ({ id, name: id, kind, role: ROLE[id] || 'none', openingCents: 0, openingDate: '2026-01-01', closed: false });
const bk = (n, id, date, cents, text, extra) => Object.assign({ id: 'b-' + id + '-' + String(n).padStart(5, '0'), accountId: id, date, amountCents: cents, description: text, bankText: text, type: 'transaction', source: 'bank' }, extra || {});
const ty = (id, accountId, date, cents, extra) => Object.assign({ id, accountId, date, amountCents: cents, description: 'typed ' + id, type: 'transaction' }, extra || {});
// two known bank rows fix the file's first and last day (2026-11-01 .. 2026-11-30)
const mk = (txns) => ({ schemaVersion: 2, accounts: [acct('vault', 'bank'), acct('flex', 'bank'), acct('funds', 'savings'), acct('cc', 'credit_card'), acct('cc2', 'credit_card'), acct('brex', 'receivable')],
  transactions: [bk(1, 'vault', '2026-11-01', -777, 'FILLER'), bk(2, 'vault', '2026-11-30', -888, 'LATE')].concat(txns || []) });
const fill = [['11/30/2026', -8.88, 'LATE'], ['11/01/2026', -7.77, 'FILLER']];
const vfile = (rows) => B.parseBankCsv(vaultCsv(rows.concat(fill)));
const ffile = (rows) => B.parseBankCsv(sofiCsv([['2026-11-30', -8.88, 'LATE']].concat(rows, [['2026-11-01', -7.77, 'FILLER']])));
const TODAY = '2026-12-20';
const run = (data, parsed, dec) => P.apply(data, parsed, dec, { today: TODAY });
const snap = (x) => JSON.stringify(x);
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const byId = (data, id) => data.transactions.find((t) => t.id === id);
const acc = (res, id) => res.accounts.find((a) => a.accountId === id);

// ---------- L2 new rows ----------
{
  const data = deepFreeze(mk()), parsed = deepFreeze({ vault: vfile([['11/05/2026', -12.5, 'SHOP A WEB ID: 123456789'], ['11/03/2026', -3, 'SHOP B']]) });
  const r = run(data, parsed);
  check('new rows: ok, 2 added, changed', r.ok && r.changed && acc(r, 'vault').added === 2 && acc(r, 'vault').known === 2, snap(r.errors));
  const a = byId(r.data, 'b-vault-00003'), b = byId(r.data, 'b-vault-00004');
  check('new rows: ids continue after the highest id, oldest row first', a && b && a.date === '2026-11-03' && b.date === '2026-11-05' && r.data.transactions.length === 4);
  check('new rows: all the bank fields are there, and the original bank text is kept', b.accountId === 'vault' && b.amountCents === -1250 && b.description === 'SHOP A' && b.bankText === 'SHOP A WEB ID: 123456789' && b.type === 'transaction' && b.source === 'bank' && b.bankType === 'X', snap(b));
  check('new rows: the input is untouched (it is frozen)', data.transactions.length === 2 && data.importLog === undefined);
  check('new rows: the result is a valid file', L.validate(r.data).length === 0, snap(L.validate(r.data)));
  check('new rows: the balance moves by exactly the new rows', L.balanceCents(r.data, 'vault', '2026-11-30') === L.balanceCents(data, 'vault', '2026-11-30') - 1250 - 300);
  const again = run(r.data, parsed);
  check('applying the same files twice changes nothing and returns the same object', again.ok && !again.changed && again.data === r.data && acc(again, 'vault').added === 0 && acc(again, 'vault').known === 4);
  const second = run(r.data, deepFreeze({ vault: vfile([['11/09/2026', -1, 'LATER'], ['11/05/2026', -12.5, 'SHOP A WEB ID: 123456789'], ['11/03/2026', -3, 'SHOP B']]) }));
  check('a later download adds only the newest row, with the next id', second.ok && acc(second, 'vault').added === 1 && byId(second.data, 'b-vault-00005').amountCents === -100);
  check('no bank files: nothing happens, no error', run(data, {}).ok && !run(data, {}).changed && run(data, null).ok);
}
// nicknames
{
  const data = mk(); data.nicknames = [{ match: 'coffee house', show: 'Coffee' }];
  data.transactions.push(bk(3, 'vault', '2026-11-04', -400, 'COFFEE HOUSE 11', { description: 'My own name', renamedByHand: true }));
  const r = run(data, { vault: vfile([['11/06/2026', -5, 'Coffee House #42'], ['11/04/2026', -4, 'COFFEE HOUSE 11']]) });
  check('nicknames: a new row gets its nickname, the original bank text stays', r.ok && acc(r, 'vault').added === 1 && byId(r.data, 'b-vault-00004').description === 'Coffee' && byId(r.data, 'b-vault-00004').bankText === 'Coffee House #42');
  check('nicknames: an entry you named by hand is not touched', byId(r.data, 'b-vault-00003').description === 'My own name');
  const bad = mk(); bad.nicknames = [{ match: '', show: '' }];
  const rb = run(bad, { vault: vfile([['11/06/2026', -5, 'SHOP']]) });
  check('nicknames: a broken list gives a warning and the rows still import with the bank wording', rb.ok && rb.warnings.length === 1 && byId(rb.data, 'b-vault-00003').description === 'SHOP');
  check('nicknames: with no nickname list there is no warning', run(mk(), { vault: vfile([['11/06/2026', -5, 'SHOP']]) }).warnings.length === 0);
}
// typed entries matched with their bank row
{
  const data = mk([ty('t1', 'vault', '2026-11-10', -1250, { renamedByHand: false })]);
  const r = run(data, { vault: vfile([['11/11/2026', -12.5, 'SHOP X']]) });
  const t = byId(r.data, 't1');
  check('typed match: the entry becomes the bank entry, same id, bank date, your name kept, never overwritten by a nickname', r.ok && acc(r, 'vault').merged === 1 && acc(r, 'vault').added === 0 && t.id === 't1' && t.date === '2026-11-11' && t.amountCents === -1250 && t.source === 'bank' && t.bankText === 'SHOP X' && t.description === 'typed t1' && t.renamedByHand === true && t.bankType === 'X', snap(t));
  check('typed match: no new entry, the count of entries is unchanged', r.data.transactions.length === data.transactions.length);
  check('typed match: the next download knows the row', run(r.data, { vault: vfile([['11/11/2026', -12.5, 'SHOP X']]) }).changed === false);
  const near = run(mk([ty('t1', 'vault', '2026-11-10', -1234)]), { vault: vfile([['11/11/2026', -12.43, 'SHOP X']]) });
  check('typed near miss left undecided is held, not imported and not merged', near.ok && near.open.length === 1 && near.open[0].type === 'near-miss' && acc(near, 'vault').added === 0 && acc(near, 'vault').held === 1 && byId(near.data, 't1').amountCents === -1234, snap(near.open));
  const pair = [ty('p1', 'vault', '2026-11-10', -5000, { type: 'transfer', linkedId: 'p2', transferId: 'p1' }), ty('p2', 'flex', '2026-11-10', 5000, { type: 'transfer', linkedId: 'p1', transferId: 'p1' })];
  const pd = mk(pair); pd.transactions.push(bk(1, 'flex', '2026-11-01', -777, 'FILLER'), bk(2, 'flex', '2026-11-30', -888, 'LATE'));
  const pr = run(pd, { vault: vfile([['11/11/2026', -50, 'OUT']]), flex: ffile([['2026-11-12', 50, 'IN']]) });
  check('a typed transfer with both bank rows: both halves become bank entries and stay linked', pr.ok && acc(pr, 'vault').merged === 1 && acc(pr, 'flex').merged === 1 && byId(pr.data, 'p1').source === 'bank' && byId(pr.data, 'p2').source === 'bank' && byId(pr.data, 'p1').linkedId === 'p2' && byId(pr.data, 'p2').linkedId === 'p1' && L.validate(pr.data).length === 0, snap(pr.errors));
}
// decisions on review items
{
  const data = mk([ty('t1', 'vault', '2026-11-10', -1250)]);
  const parsed = { vault: vfile([['11/11/2026', -12.5, 'A'], ['11/12/2026', -12.5, 'B']]) };
  const open = run(data, parsed);
  check('an ambiguous item with no decision stays open: nothing added, both rows held, the entry untouched', open.ok && open.open.length === 1 && open.open[0].type === 'ambiguous' && acc(open, 'vault').added === 0 && acc(open, 'vault').held === 2 && !open.changed && open.data === data);
  const key = open.open[0].key;
  const item = I.classify(data, parsed) && require('./bankadopt.js').adopt(data, I.classify(data, parsed), C.toOptions(data)).review[0];
  const rowOf = (date) => item.rows.findIndex((x) => x.date === date);
  const pick = run(data, parsed, { [key]: [{ typedId: 't1', action: 'merge', rowIndex: rowOf('2026-11-11') }] });
  check('pick a row: the entry is merged with it and the other row is added as a plain new row', pick.ok && acc(pick, 'vault').merged === 1 && acc(pick, 'vault').added === 1 && byId(pick.data, 't1').bankText === 'A' && byId(pick.data, 'b-vault-00003').bankText === 'B' && pick.open.length === 0, snap(pick.errors));
  const dif = run(data, parsed, { [key]: [{ typedId: 't1', action: 'different' }] });
  check('"none of these": both rows are added, the entry stays typed, both pairs are remembered', dif.ok && acc(dif, 'vault').added === 2 && byId(dif.data, 't1').source === undefined && C.list(dif.data).filter((c) => c.kind === 'different').length === 2 && dif.log.choices.length === 2);
  const after = run(dif.data, parsed);
  check('after "none of these" the next import offers that pair no more (the entry has no bank row now)', after.ok && after.open.length === 1 && after.open[0].type === 'no-bank-row');
  const keep = run(data, parsed, { [key]: [{ typedId: 't1', action: 'keep' }] });
  check('keep: remembered, both rows added', keep.ok && acc(keep, 'vault').added === 2 && C.toOptions(keep.data).ignoreTyped.has('t1'));
  check('keep: the next import asks nothing', run(keep.data, parsed).open.length === 0 && run(keep.data, parsed).waiting === 0);
  const rem = run(data, parsed, { [key]: [{ typedId: 't1', action: 'remove' }] });
  check('remove: the typed entry is gone, both rows are added, the log has the removed entry', rem.ok && !byId(rem.data, 't1') && acc(rem, 'vault').added === 2 && acc(rem, 'vault').removed === 1 && rem.log.removed.length === 1 && rem.log.removed[0].id === 't1' && L.validate(rem.data).length === 0);
  const bad1 = run(data, parsed, { 'no such key': [] });
  check('a decision for an item that is not in this import is refused and nothing changes', !bad1.ok && bad1.data === data && /not \(or no longer\)/.test(bad1.errors[0]));
  const bad2 = run(data, parsed, { [key]: [{ typedId: 'zzz', action: 'keep' }] });
  check('a bad decision is refused and nothing changes', !bad2.ok && bad2.data === data && /not in this item/.test(bad2.errors[0]));
  const two = mk([ty('t1', 'vault', '2026-11-10', -1250), ty('t5', 'vault', '2026-11-20', -999)]);
  const p2 = { vault: vfile([['11/11/2026', -12.5, 'A'], ['11/12/2026', -12.5, 'B']]) };
  const items2 = run(two, p2).open;
  const amb = items2.find((x) => x.type === 'ambiguous'), nob = items2.find((x) => x.type === 'no-bank-row');
  const partial = run(two, p2, { [nob.key]: [{ typedId: 't5', action: 'keep' }] });
  check('some items decided, others open: the decided one is applied, the open one holds its rows', partial.ok && C.toOptions(partial.data).ignoreTyped.has('t5') && partial.open.length === 1 && partial.open[0].key === amb.key && acc(partial, 'vault').added === 0 && acc(partial, 'vault').held === 2);
  const mixedBad = run(two, p2, { [nob.key]: [{ typedId: 't5', action: 'keep' }], [amb.key]: [{ typedId: 't1', action: 'merge', rowIndex: 99 }] });
  check('one bad decision next to a good one: NOTHING is applied', !mixedBad.ok && mixedBad.data === two && !C.toOptions(mixedBad.data).ignoreTyped.has('t5'));
  check('decisions that are not an object are refused', !run(data, parsed, [1]).ok && !run(data, parsed, 'x').ok && run(data, parsed, null).ok);
}
// one item with two entries: decide one, leave the other open
{
  const data = mk([ty('n1', 'vault', '2026-11-10', -1250), ty('n2', 'vault', '2026-11-11', -1245)]);
  const parsed = { vault: vfile([['11/11/2026', -12.4, 'ROW'], ['11/12/2026', -12.35, 'ROW2']]) };
  const adopted = require('./bankadopt.js').adopt(data, I.classify(data, parsed), C.toOptions(data)).review[0];
  const r1 = adopted.rows.findIndex((x) => x.amountCents === -1240);
  const r = run(data, parsed, { [adopted.key]: [{ typedId: 'n1', action: 'merge', rowIndex: r1 }] });
  check('half decided: the decided entry is merged (the BANK amount wins), the other entry stays open, its row is held and not imported', r.ok && acc(r, 'vault').merged === 1 && byId(r.data, 'n1').amountCents === -1240 && byId(r.data, 'n1').source === 'bank' && r.open.length === 1 && r.open[0].openTyped.length === 1 && r.open[0].openTyped[0] === 'n2' && acc(r, 'vault').held === 1 && acc(r, 'vault').added === 0 && byId(r.data, 'n2').source === undefined, snap([r.open, r.accounts[0]]));
  check('half decided: the ledger now carries the bank amount, not the typed one', L.balanceCents(r.data, 'vault', '2026-11-30') === L.balanceCents(data, 'vault', '2026-11-30') + 10);
}
// stale fields of a typed entry are replaced by what the bank says
{
  const csvNoType = (rows) => 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + rows.map((r) => 'DEBIT,' + r[0] + ',"' + r[2] + '",' + r[1] + ',,,,').join('\n') + '\n';
  const noType = B.parseBankCsv(csvNoType([['11/11/2026', -12.5, 'SHOP X']].concat(fill)));
  const data = mk([ty('t1', 'vault', '2026-11-10', -1250, { bankType: 'OLD', category: 'OLDCAT' })]);
  const r = run(data, { vault: noType });
  check('a merge replaces old bank fields: a row with no type or category leaves none behind', r.ok && acc(r, 'vault').merged === 1 && byId(r.data, 't1').bankType === undefined && byId(r.data, 't1').category === undefined, snap(byId(r.data, 't1')));
  const withType = run(mk([ty('t1', 'vault', '2026-11-10', -1250, { bankType: 'OLD' })]), { vault: vfile([['11/11/2026', -12.5, 'SHOP X']]) });
  check('a merge takes the bank type when the row has one', byId(withType.data, 't1').bankType === 'X');
  const cardWith = (rows) => B.parseBankCsv(cardCsv(rows.concat([['11/30/2026', -8.88, 'LATE'], ['11/01/2026', -7.77, 'FILLER']])));
  const cd = mk(); cd.transactions.push(bk(1, 'cc', '2026-11-01', -777, 'FILLER'), bk(2, 'cc', '2026-11-30', -888, 'LATE'), ty('c1', 'cc', '2026-11-10', -900, { category: 'OLDCAT' }));
  const rc = run(cd, { freedom: cardWith([['11/11/2026', -9, 'SHOP C']]) });
  check('a merge takes the bank category', rc.ok && byId(rc.data, 'c1').category === 'Food' && byId(rc.data, 'c1').bankType === 'Sale');
  const cardNoCat = B.parseBankCsv(cardCsv([['11/11/2026', -9, 'SHOP C'], ['11/30/2026', -8.88, 'LATE'], ['11/01/2026', -7.77, 'FILLER']]).replace(/,Food,Sale,/g, ',,Sale,'));
  const rn = run(cd, { freedom: cardNoCat });
  check('a merge with a card row that has no category leaves no old category behind', rn.ok && byId(rn.data, 'c1').category === undefined);
}
// a typed entry that becomes a bank entry may link to an older unlinked entry
{
  const data = mk([ty('t1', 'vault', '2026-11-10', -5000)]);
  data.transactions.push(bk(1, 'cc', '2026-11-01', -777, 'FILLER'), bk(2, 'cc', '2026-11-30', -888, 'LATE'), bk(3, 'cc', '2026-11-08', 5000, 'Payment Thank You', { bankType: 'Payment' }));
  const r = run(data, { vault: vfile([['11/10/2026', -50, 'Payment to Chase card ending in 1111 11/10']]) });
  check('a merged typed entry links to an older unlinked bank entry (it is a bank entry now)', r.ok && acc(r, 'vault').merged === 1 && r.linked === 1 && byId(r.data, 't1').linkedId === 'b-cc-00003' && byId(r.data, 'b-cc-00003').linkedId === 't1' && L.validate(r.data).length === 0, snap([byId(r.data, 't1'), r.linked]));
}
// rows of one day keep the file's order; long texts; removing alone is a change
{
  const r = run(mk(), { vault: vfile([['11/05/2026', -1, 'FIRST LINE'], ['11/05/2026', -2, 'SECOND LINE']]) });
  check('two rows on the same day: the one lower in the file (older) gets the lower id', byId(r.data, 'b-vault-00003').bankText === 'SECOND LINE' && byId(r.data, 'b-vault-00004').bankText === 'FIRST LINE');
  const long = run(mk(), { vault: vfile([['11/05/2026', -1, 'L'.repeat(500)]]) });
  check('a long bank text is cut at 300 characters, and the next import still knows the row', byId(long.data, 'b-vault-00003').bankText.length === 300 && run(long.data, { vault: vfile([['11/05/2026', -1, 'L'.repeat(500)]]) }).changed === false);
  const data = mk([ty('t5', 'vault', '2026-11-10', -999)]);
  const parsed = { vault: vfile([]) };
  const key = run(data, parsed).open[0].key;
  const rm = run(data, parsed, { [key]: [{ typedId: 't5', action: 'remove' }] });
  check('removing an entry is a change even when nothing else happens', rm.ok && rm.changed && !byId(rm.data, 't5') && rm.log.removed.length === 1 && rm.log.added.length === 0);
}
// rows freed from a review item are ordered together with the plain new rows
{
  const data = mk([ty('t1', 'vault', '2026-11-10', -1250)]);
  const parsed = { vault: vfile([['11/11/2026', -3, 'C PLAIN'], ['11/11/2026', -12.5, 'A'], ['11/11/2026', -12.5, 'B']]) };
  const key = run(data, parsed).open[0].key;
  const r = run(data, parsed, { [key]: [{ typedId: 't1', action: 'different' }] });
  check('freed rows and plain rows of the same day get ids in the file\'s order (oldest line first)', r.ok && byId(r.data, 'b-vault-00003').bankText === 'B' && byId(r.data, 'b-vault-00004').bankText === 'A' && byId(r.data, 'b-vault-00005').bankText === 'C PLAIN', snap(r.data.transactions.slice(2).map((x) => [x.id, x.bankText])));
}
// the bank rewords a row it already gave us
{
  const old = (extra) => mk([bk(3, 'vault', '2026-11-10', -1250, 'OLD WORDING 1111', extra)]);
  const auto = run(old(), { vault: vfile([['11/11/2026', -12.5, 'NEW WORDING 2222']]) });
  const e = byId(auto.data, 'b-vault-00003');
  check('reworded: one entry the file lost + one new row with the same amount: the entry is UPDATED, no duplicate', auto.ok && acc(auto, 'vault').reworded === 1 && acc(auto, 'vault').added === 0 && auto.data.transactions.length === 3 && e.bankText === 'NEW WORDING 2222' && e.date === '2026-11-11' && e.amountCents === -1250 && e.source === 'bank' && e.description === 'NEW WORDING 2222', snap(e));
  check('reworded: the old entry is recorded in the undo log as it was', auto.log.touched.length === 1 && auto.log.touched[0].bankText === 'OLD WORDING 1111' && auto.log.touched[0].date === '2026-11-10' && auto.log.added.length === 0);
  check('reworded: nothing is vanished or open afterwards, and the next import changes nothing', acc(auto, 'vault').vanished === 0 && auto.open.length === 0 && run(auto.data, { vault: vfile([['11/11/2026', -12.5, 'NEW WORDING 2222']]) }).changed === false);
  const byHand = run(old({ description: 'My name', renamedByHand: true }), { vault: vfile([['11/11/2026', -12.5, 'NEW WORDING 2222']]) });
  check('reworded: a name you typed by hand is kept', byHand.ok && byId(byHand.data, 'b-vault-00003').description === 'My name' && byId(byHand.data, 'b-vault-00003').bankText === 'NEW WORDING 2222');
  const nick = old(); nick.nicknames = [{ match: 'new wording', show: 'Nice name' }];
  check('reworded: an entry that was not named by hand gets the nickname of the NEW wording', byId(run(nick, { vault: vfile([['11/11/2026', -12.5, 'NEW WORDING 2222']]) }).data, 'b-vault-00003').description === 'Nice name');
  check('reworded: the entry is NOT marked as named by hand (a later nickname may still rename it)', auto.ok && byId(auto.data, 'b-vault-00003').renamedByHand === undefined);
  check('reworded: the new wording is tidied like any new row (reference numbers dropped), the raw text is kept', (() => { const r = run(old(), { vault: vfile([['11/11/2026', -12.5, 'NEW WORDING WEB ID: 123456789']]) }); return byId(r.data, 'b-vault-00003').description === 'NEW WORDING' && byId(r.data, 'b-vault-00003').bankText === 'NEW WORDING WEB ID: 123456789'; })());
  const csvNoType = (rows) => 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + rows.map((r) => 'DEBIT,' + r[0] + ',"' + r[2] + '",' + r[1] + ',,,,').join('\n') + '\n';
  const noType = run(old({ bankType: 'OLDTYPE' }), { vault: B.parseBankCsv(csvNoType([['11/11/2026', -12.5, 'NEW WORDING 2222']].concat(fill))) });
  check('reworded: a type the old entry had is dropped when the new row has none', noType.ok && acc(noType, 'vault').reworded === 1 && byId(noType.data, 'b-vault-00003').bankType === undefined, snap(byId(noType.data, 'b-vault-00003')));
  const withType = run(old({ bankType: 'OLDTYPE' }), { vault: vfile([['11/11/2026', -12.5, 'NEW WORDING 2222']]) });
  check('reworded: the type of the new row is taken', byId(withType.data, 'b-vault-00003').bankType === 'X');
  const cc = mk(); cc.transactions.push(bk(1, 'cc', '2026-11-01', -777, 'FILLER'), bk(2, 'cc', '2026-11-30', -888, 'LATE'), bk(3, 'cc', '2026-11-10', -900, 'OLD CARD TEXT', { category: 'OLDCAT', bankType: 'Sale' }));
  const ccFile = (replaceCat) => B.parseBankCsv(cardCsv([['11/11/2026', -9, 'NEW CARD TEXT'], ['11/30/2026', -8.88, 'LATE'], ['11/01/2026', -7.77, 'FILLER']]).replace(/,Food,Sale,/g, replaceCat));
  const withCat = run(cc, { freedom: ccFile(',Food,Sale,') }), noCat = run(cc, { freedom: ccFile(',,Sale,') });
  check('reworded: the category of the new row is taken, and an old one is dropped when the new row has none', withCat.ok && byId(withCat.data, 'b-cc-00003').category === 'Food' && noCat.ok && acc(noCat, 'cc').reworded === 1 && byId(noCat.data, 'b-cc-00003').category === undefined && byId(noCat.data, 'b-cc-00003').bankText === 'NEW CARD TEXT', snap(byId(noCat.data, 'b-cc-00003')));
  const far = run(old(), { vault: vfile([['11/14/2026', -12.5, 'NEW WORDING 2222']]) });
  check('reworded: 4 days apart is not a rewording: the row is added, the old entry stays, and is counted as no longer listed', far.ok && acc(far, 'vault').reworded === 0 && acc(far, 'vault').added === 1 && acc(far, 'vault').vanished === 1 && byId(far.data, 'b-vault-00003').bankText === 'OLD WORDING 1111');
  const amt = run(old(), { vault: vfile([['11/11/2026', -12.51, 'NEW WORDING 2222']]) });
  check('reworded: a different amount is not a rewording', amt.ok && acc(amt, 'vault').reworded === 0 && acc(amt, 'vault').added === 1);
  const dup = run(mk([bk(3, 'vault', '2026-11-10', -1250, 'OLD A'), bk(4, 'vault', '2026-11-10', -1250, 'OLD B')]), { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) });
  const item = dup.open.find((x) => x.type === 'bank-changed');
  check('reworded: two lost entries and one new row is unclear: a review item, nothing changes, the row is held back', dup.ok && !!item && item.openTyped.length === 2 && acc(dup, 'vault').added === 0 && acc(dup, 'vault').held === 1 && !dup.changed, snap(dup.open));
  const key = item.key;
  const pick = run(mk([bk(3, 'vault', '2026-11-10', -1250, 'OLD A'), bk(4, 'vault', '2026-11-10', -1250, 'OLD B')]), { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) }, { [key]: [{ typedId: 'b-vault-00003', action: 'merge', rowIndex: 0 }, { typedId: 'b-vault-00004', action: 'keep' }] });
  check('reworded: you pick which entry it was: that one is updated, the other is marked stale', pick.ok && byId(pick.data, 'b-vault-00003').bankText === 'NEW ONE' && byId(pick.data, 'b-vault-00004').bankText === 'OLD B' && C.toOptions(pick.data).ignoreStale.has('b-vault-00004') && acc(pick, 'vault').reworded === 1 && acc(pick, 'vault').added === 0, snap(pick.errors));
  check('reworded: and the entry you marked stale is never flagged again', (() => { const again = run(pick.data, { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) }); return again.ok && !again.changed && again.open.length === 0 && acc(again, 'vault').vanished === 0; })());
  const keepAll = run(mk([bk(3, 'vault', '2026-11-10', -1250, 'OLD A'), bk(4, 'vault', '2026-11-10', -1250, 'OLD B')]), { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) }, { [key]: [{ typedId: 'b-vault-00003', action: 'keep' }, { typedId: 'b-vault-00004', action: 'keep' }] });
  check('reworded: keep both: both are marked stale and the new row is added as a plain new row', keepAll.ok && acc(keepAll, 'vault').added === 1 && C.list(keepAll.data).filter((c) => c.kind === 'stale').length === 2);
  const rem = run(mk([bk(3, 'vault', '2026-11-10', -1250, 'OLD A'), bk(4, 'vault', '2026-11-10', -1250, 'OLD B')]), { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) }, { [key]: [{ typedId: 'b-vault-00003', action: 'remove' }, { typedId: 'b-vault-00004', action: 'merge', rowIndex: 0 }] });
  check('reworded: remove one, update the other', rem.ok && !byId(rem.data, 'b-vault-00003') && byId(rem.data, 'b-vault-00004').bankText === 'NEW ONE' && acc(rem, 'vault').removed === 1 && L.validate(rem.data).length === 0);
  const dif = run(mk([bk(3, 'vault', '2026-11-10', -1250, 'OLD A'), bk(4, 'vault', '2026-11-10', -1250, 'OLD B')]), { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) }, { [key]: [{ typedId: 'b-vault-00003', action: 'different' }] });
  check('reworded: "none of these" does not apply here and is refused with a clear message', !dif.ok && /does not apply/.test(dif.errors[0]) && dif.changed === false);
  const link = mk([bk(3, 'vault', '2026-11-10', -1250, 'OLD A', { type: 'transfer', transferId: 'b-vault-00003', linkedId: 'b-cc-00003' }), bk(4, 'vault', '2026-11-10', -1250, 'OLD B')]);
  link.transactions.push(bk(3, 'cc', '2026-11-10', 1250, 'PAY', { type: 'transfer', transferId: 'b-vault-00003', linkedId: 'b-vault-00003' }));
  const lr = run(link, { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) });
  const lk = lr.open.find((x) => x.type === 'bank-changed');
  check('reworded: removing half of a linked transfer is refused', lr.ok && !!lk && !run(link, { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) }, { [lk.key]: [{ typedId: 'b-vault-00003', action: 'remove' }] }).ok);
  const a2 = run(mk([bk(3, 'vault', '2026-11-10', -1250, 'OLD A'), bk(4, 'vault', '2026-11-20', -300, 'OLD B')]), { vault: vfile([['11/11/2026', -12.5, 'NEW A'], ['11/21/2026', -3, 'NEW B']]) });
  check('reworded: two separate rewordings in one import are both updated', a2.ok && acc(a2, 'vault').reworded === 2 && acc(a2, 'vault').added === 0 && byId(a2.data, 'b-vault-00003').bankText === 'NEW A' && byId(a2.data, 'b-vault-00004').bankText === 'NEW B');
  const typed = run(mk([bk(3, 'vault', '2026-11-10', -1250, 'OLD A'), ty('t1', 'vault', '2026-11-20', -300)]), { vault: vfile([['11/11/2026', -12.5, 'NEW A'], ['11/21/2026', -3, 'NEW B']]) });
  check('reworded: a rewording and a typed-entry match in the same import both work', typed.ok && acc(typed, 'vault').reworded === 1 && acc(typed, 'vault').merged === 1 && acc(typed, 'vault').added === 0 && byId(typed.data, 't1').bankText === 'NEW B');
  check('reworded: the summary counts them, counts only', /1 reworded by the bank \(updated\)/.test(P.summarize(auto)) && !/WORDING/.test(P.summarize(auto)), P.summarize(auto));
}
// the remember step failing
{
  const data = mk([ty('t1', 'vault', '2026-11-10', -999)]);
  const parsed = { vault: vfile([]) };
  const key = run(data, parsed).open[0].key;
  const orig = C.remember; let r;
  C.remember = () => ({ ok: false, data, added: 0, already: 0, errors: ['remember broke'] });
  try { r = run(data, parsed, { [key]: [{ typedId: 't1', action: 'keep' }] }); } finally { C.remember = orig; }
  check('if remembering the choices fails the whole import is refused and nothing changes', !r.ok && r.data === data && /remember broke/.test(r.errors[0]));
}
// transfers
{
  const cardRows = (rows) => B.parseBankCsv(cardCsv(rows.concat([['11/30/2026', -8.88, 'LATE'], ['11/01/2026', -7.77, 'FILLER']])));
  const data = mk(); data.transactions.push(bk(1, 'cc', '2026-11-01', -777, 'FILLER', { bankType: 'Sale' }), bk(2, 'cc', '2026-11-30', -888, 'LATE', { bankType: 'Sale' }));
  const r = run(data, { vault: vfile([['11/10/2026', -50, 'Payment to Chase card ending in 1111 11/10']]), freedom: cardRows([['11/11/2026', 50, 'Payment Thank You']]) });
  const v = byId(r.data, 'b-vault-00003'), c = byId(r.data, 'b-cc-00003');
  check('new card payment: the card row keeps its category and type', c.category === 'Food' && c.bankType === 'Sale');
  check('new card payment: both new rows are linked as a transfer', r.ok && r.linked === 1 && v && c && v.type === 'transfer' && c.type === 'transfer' && v.linkedId === c.id && c.linkedId === v.id && v.transferId === c.transferId && L.validate(r.data).length === 0, snap([v, c]));
  const older = mk(); older.transactions.push(bk(1, 'cc', '2026-11-01', -777, 'FILLER'), bk(2, 'cc', '2026-11-30', -888, 'LATE'), bk(3, 'cc', '2026-11-08', 5000, 'Payment Thank You', { bankType: 'Payment' }));
  const r2 = run(older, { vault: vfile([['11/10/2026', -50, 'Payment to Chase card ending in 1111 11/10']]) });
  check('a new row links to an older entry that was still unlinked', r2.ok && r2.linked === 1 && byId(r2.data, 'b-cc-00003').linkedId === 'b-vault-00003' && byId(r2.data, 'b-vault-00003').linkedId === 'b-cc-00003');
  const oo = mk(); oo.transactions.push(bk(1, 'cc', '2026-11-01', -777, 'FILLER'), bk(2, 'cc', '2026-11-30', -888, 'LATE'), bk(3, 'cc', '2026-11-08', 7000, 'Payment Thank You', { bankType: 'Payment' }), bk(3, 'vault', '2026-11-08', -7000, 'Payment to Chase card ending in 9 11/08'));
  const r3 = run(oo, { vault: vfile([['11/20/2026', -1, 'UNRELATED'], ['11/08/2026', -70, 'Payment to Chase card ending in 9 11/08']]) });
  check('two OLD unlinked entries are never paired with each other by an import of other rows', r3.ok && acc(r3, 'vault').added === 1 && !byId(r3.data, 'b-cc-00003').linkedId && !byId(r3.data, 'b-vault-00003').linkedId && r3.linked === 0, snap([byId(r3.data, 'b-cc-00003'), r3.linked]));
  check('old unlinked entries keep their source after an import (nothing is left marked)', r3.data.transactions.every((t) => t.source === 'bank'));
  const two = mk(); two.transactions.push(bk(1, 'cc', '2026-11-01', -777, 'FILLER'), bk(2, 'cc', '2026-11-30', -888, 'LATE'), bk(3, 'cc', '2026-11-08', 7000, 'Payment Thank You', { bankType: 'Payment' }), bk(4, 'cc', '2026-11-09', 5000, 'Payment Thank You', { bankType: 'Payment' }), bk(3, 'vault', '2026-11-08', -7000, 'Payment to Chase card ending in 9 11/08'));
  const r5 = run(two, { vault: vfile([['11/10/2026', -50, 'Payment to Chase card ending in 1 11/10']]) });
  check('an old unlinked pair is left alone AND a new row still links to another old entry', r5.ok && r5.linked === 1 && byId(r5.data, 'b-vault-00004').linkedId === 'b-cc-00004' && byId(r5.data, 'b-cc-00004').linkedId === 'b-vault-00004' && !byId(r5.data, 'b-cc-00003').linkedId && !byId(r5.data, 'b-vault-00003').linkedId && r5.data.transactions.every((t) => t.source === 'bank'), snap([r5.linked, r5.data.transactions.filter((t) => t.source !== 'bank').length]));
  const r4 = run(oo, { vault: vfile([['11/09/2026', -75, 'Payment to Chase card ending in 9 11/09']]) });
  check('an old pair that would have matched does not stop the unrelated new row from importing', r4.ok && acc(r4, 'vault').added === 1);
  const noHint = run(mk(), { vault: vfile([['11/10/2026', -50, 'SOME SHOP']]) });
  check('rows that do not name another account are never linked', noHint.linked === 0 && !byId(noHint.data, 'b-vault-00003').linkedId);
}
// the undo record
{
  const data = mk([ty('t1', 'vault', '2026-11-10', -1250), ty('t9', 'vault', '2026-11-12', -99)]);
  const parsed = { vault: vfile([['11/11/2026', -12.5, 'SHOP X'], ['11/05/2026', -3, 'NEW ONE']]) };
  const rem = run(data, parsed, {});
  const key = rem.open.find((x) => x.type === 'no-bank-row') ? rem.open.find((x) => x.type === 'no-bank-row').key : null;
  check('the plan: the clear match merged, the typed entry 20 days before the end is waiting or open', rem.ok && acc(rem, 'vault').merged === 1 && acc(rem, 'vault').added === 1);
  const l = rem.log;
  check('log: has an id, the date, the added ids, the touched entry as it WAS, and nothing removed', l.id === 'imp-1' && l.date === TODAY && snap(l.added) === snap(['b-vault-00003']) && l.touched.length === 1 && l.touched[0].id === 't1' && l.touched[0].source === undefined && l.touched[0].date === '2026-11-10' && l.removed.length === 0 && l.choices.length === 0, snap(l));
  check('log: stored in the file', rem.data.importLog.length === 1 && rem.data.importLog[0].id === 'imp-1');
  let d = rem.data;
  for (let i = 0; i < 4; i++) { d = run(d, { vault: vfile([['11/0' + (6 + i) + '/2026', -(20 + i), 'MORE ' + i]]) }).data; }
  check('log: only the last 3 imports are kept, ids keep counting', d.importLog.length === P.LOG_KEEP && d.importLog[0].id === 'imp-3' && d.importLog[2].id === 'imp-5', snap(d.importLog.map((x) => x.id)));
  check('log: not written when nothing changes', run(d, { vault: vfile([]) }).log === null);
}
// refusing an invalid result
{
  const orig = L.validate; let calls = 0;
  L.validate = (x) => { calls++; return calls === 1 ? orig(x) : orig(x).concat(['boom: something broke']); };
  let r; try { r = run(mk(), { vault: vfile([['11/05/2026', -1, 'X']]) }); } finally { L.validate = orig; }
  check('if the import would make the file invalid it is refused and nothing changes', !r.ok && /would make the file invalid/.test(r.errors[0]) && r.data !== undefined && r.changed === false);
  const broken = mk(); broken.transactions.push({ id: 'b-vault-00003', accountId: 'nope', date: '2026-11-04', amountCents: 5 });
  const rb = run(broken, { vault: vfile([['11/05/2026', -1, 'X']]) });
  check('problems that were already in the file are not blamed on the import', rb.ok && acc(rb, 'vault').added === 1 && L.validate(broken).length >= 1);
}
// the balance check after the import (a difference is a warning, never a refusal)
{
  const mkb = (extra) => { const d = mk(); d.transactions = [bk(1, 'vault', '2026-11-02', -1000, 'A'), bk(2, 'vault', '2026-11-03', 5000, 'B'), bk(3, 'vault', '2026-11-03', -500, 'C')].concat(extra || []); return d; };
  const bfile = (newRows) => B.parseBankCsv(vaultCsv(newRows.concat([['11/03/2026', -5, 'C', 35], ['11/03/2026', 50, 'B', 40], ['11/02/2026', -10, 'A', -10]])));
  const good = run(mkb(), { vault: bfile([['11/05/2026', -2, 'NEW ONE', 33]]) });
  check('balance: after a clean import the vault agrees with the bank on every day', good.ok && good.balance.accounts.length === 1 && good.balance.accounts[0].status === 'ok' && good.balance.accounts[0].days === 3 && good.warnings.length === 0 && /matches the bank on all 3 days/.test(good.balanceLines[0]), snap(good.balanceLines));
  const bad = run(mkb(), { vault: bfile([['11/05/2026', -2, 'NEW ONE', 34]]) });
  check('balance: a difference is a WARNING and the import still goes ahead', bad.ok && bad.changed && acc(bad, 'vault').added === 1 && bad.balance.accounts[0].status === 'mismatch' && bad.warnings.length === 1 && /^balance check: .*DIFFERS from the bank on 1 of 3 days/.test(bad.warnings[0]) && L.validate(bad.data).length === 0, snap([bad.warnings, bad.ok]));
  check('balance: the summary shows the warning once, and ok lines as "Balance:"', (() => { const s = P.summarize(bad), g = P.summarize(good); return (s.match(/DIFFERS/g) || []).length === 1 && /^WARNING balance check:/m.test(s) && /^Balance: vault \(vault\): matches/m.test(g) && !/DIFFERS/.test(g); })());
  const unchanged = run(good.data, { vault: bfile([['11/05/2026', -2, 'NEW ONE', 33]]) });
  check('balance: an import that changes nothing is still checked', unchanged.ok && !unchanged.changed && unchanged.balance.accounts[0].status === 'ok');
  const waiting = run(mkb([ty('t1', 'vault', '2026-11-04', -123)]), { vault: bfile([['11/05/2026', -2, 'NEW ONE', 33]]) });
  check('balance: a typed entry that is still waiting does not cause a mismatch, and is reported separately', waiting.ok && waiting.balance.accounts[0].status === 'ok' && waiting.balance.accounts[0].others.count === 1 && waiting.balance.accounts[0].others.netCents === -123 && /1 entry of yours not in the bank yet/.test(waiting.balanceLines[0]), snap(waiting.balanceLines));
  const heldData = mkb([ty('t1', 'vault', '2026-11-04', -1250)]);
  const heldFile = bfile([['11/05/2026', -12.5, 'ROW A', 20.5], ['11/05/2026', -12.5, 'ROW B', 33]]);
  const held = run(heldData, { vault: heldFile });
  check('balance: an account with undecided review items is skipped, with the reason, and gives no warning', held.ok && held.open.length === 1 && held.balance.accounts[0].status === 'skipped' && held.warnings.length === 0 && /not checked - some of its rows are waiting/.test(held.balanceLines[0]), snap([held.open.length, held.balance.accounts[0]]));
  const open0 = run(mkb([ty('t9', 'vault', '2026-11-04', -123)]), { vault: bfile([['11/20/2026', -2, 'NEW ONE', 33]]) });
  check('balance: an open item that holds no rows still skips the account', open0.ok && open0.open.length === 1 && open0.open[0].type === 'no-bank-row' && acc(open0, 'vault').held === 0 && acc(open0, 'vault').added === 1 && open0.balance.accounts[0].status === 'skipped', snap([open0.open, open0.balance.accounts[0].status]));
  check('balance: and its summary line says so', /^Balance: vault \(vault\): balance not checked/m.test(P.summarize(held)));
  const cc = mkb(); cc.transactions.push(bk(1, 'cc', '2026-11-05', -3000, 'SHOP'));
  const cFile = (extra) => B.parseBankCsv(cardCsv(extra.concat([['11/05/2026', -30, 'SHOP']])));
  const cOk = P.apply(cc, { freedom: cFile([]) }, {}, { today: TODAY, cardOwed: { cc: 3000 } });
  check('balance: the optional card amount matches', cOk.ok && cOk.balance.accounts.length === 1 && cOk.balance.accounts[0].status === 'ok' && /you owe \$30\.00 - matches/.test(cOk.balanceLines[0]), snap(cOk.balanceLines));
  const cBad = P.apply(cc, { freedom: cFile([]) }, {}, { today: TODAY, cardOwed: { cc: 2500 } });
  check('balance: a card amount that does not match is a warning, never a refusal', cBad.ok && cBad.warnings.length === 1 && /ledger says you owe \$30\.00 but you said \$25\.00/.test(cBad.warnings[0]));
  const cNew = P.apply(cc, { freedom: cFile([['11/10/2026', 10, 'PAY']]) }, {}, { today: TODAY, cardOwed: { cc: 2000 } });
  check('balance: a new card row is counted in what the ledger says you owe', cNew.ok && acc(cNew, 'cc').added === 1 && cNew.balance.accounts[0].status === 'ok');
  check('balance: no card amount means no card check', P.apply(cc, { freedom: cFile([]) }, {}, { today: TODAY }).balance.accounts.length === 0);
  const wrongType = P.apply(cc, { freedom: cFile([]) }, {}, { today: TODAY, cardOwed: 'x' });
  check('balance: a card amount of the wrong type is ignored', wrongType.ok && wrongType.balance.accounts.length === 0);
  const refused = run(mkb(), { vault: B.parseBankCsv(sofiCsv([['2026-11-04', -4, 'X']])) });
  check('balance: a refused import has no balance result', !refused.ok && refused.balance === null && Array.isArray(refused.balanceLines) && refused.balanceLines.length === 0);
}
// argument and file errors
{
  const data = mk(), parsed = { vault: vfile([['11/05/2026', -1, 'X']]) };
  check('a bad date is refused', !P.apply(data, parsed, {}, { today: '12/20/2026' }).ok && !P.apply(data, parsed, {}, {}).ok && !P.apply(data, parsed, {}, null).ok && !P.apply(data, parsed, {}).ok);
  check('something that is not a tracker file is refused', !run(null, parsed).ok && !run({}, parsed).ok && !run('x', parsed).ok && !run({ accounts: [], transactions: 5 }, parsed).ok);
  check('something that is not a tracker file is refused even when there are no bank files', !run(null, {}).ok && !run({}, {}).ok && !run('x', null).ok && !run({ accounts: [], transactions: 5 }, {}).ok && /not a tracker file/.test(run({}, {}).errors[0]));
  check('an empty list of decisions is not an object of decisions', !run(data, parsed, []).ok && /object/.test(run(data, parsed, []).errors[0]));
  const wrong = run(data, { vault: B.parseBankCsv(sofiCsv([['2026-11-04', -4, 'X']])) });
  check('a file in the wrong slot is refused by name and nothing changes', !wrong.ok && wrong.data === data && /vault\.csv/.test(wrong.errors[0]));
  const s = P.summarize(run(data, parsed));
  check('summary: counts only', /vault \(vault\): 3 rows in the file - 2 already known, 1 added/.test(s) && /the file WOULD change/.test(s) && !/SHOP|FILLER|LATE|X\b/.test(s.replace(/WOULD|ERROR/g, '')), s);
  check('summary: an error reads as an error line', /^ERROR /.test(P.summarize(wrong)));
  check('summary: nothing to do says so', /nothing would change/.test(P.summarize(run(data, {}))));
}

// ---------- L3 a real rebuild, typed entries, a later download ----------
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bapply-')), w = (n, t) => fs.writeFileSync(path.join(tmp, n), t);
  const vrows = [['11/27/2026', -20, 'Zelle payment to ALEX EXAMPLE 99999999999', 980], ['11/26/2026', 200, 'PAYROLL EXAMPLE CO', 1000]];
  const vc = (rows) => vaultCsv(rows);
  w('vault.csv', vc(vrows)); w('flex.csv', sofiCsv([['2026-11-25', 100, 'SOFI ROW B', 100]])); w('funds.csv', sofiCsv([['2026-11-26', 300, 'DEP', 300]]));
  w('freedom.csv', cardCsv([['11/20/2026', -30, 'SHOP ONE']])); w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-20,2026-11-21,6344,SHOP TWO,Merchandise,15.00,\n');
  const li = D.loadInputs(tmp, { freedom: 3000, savor: 1500 });
  check('L3 setup: made-up files load', !li.error, li.error);
  const base = { schemaVersion: 2, accounts: ['vault', 'flex', 'funds', 'cc', 'cc2', 'brex'].map((id) => acct(id, { vault: 'bank', flex: 'bank', funds: 'savings', cc: 'credit_card', cc2: 'credit_card', brex: 'receivable' }[id])), transactions: [] };
  const rb = D.rebuild(base, li.inputs).data;
  rb.transactions.push(ty('typed-new', 'vault', '2026-11-29', -900, { description: 'my own name for it' }));
  w('vault.csv', vc([['11/30/2026', -7, 'NEW ROW ONE', 939], ['11/29/2026', -9, 'NEW ROW TWO', 946], ['11/28/2026', -25, 'ANOTHER ROW', 955]].concat(vrows)).replace(/NEW ROW TWO/, 'NEW ROW TWO'));
  const parsed = {}; for (const [f] of I.FILES) parsed[f] = B.parseBankCsv(fs.readFileSync(path.join(tmp, f + '.csv'), 'utf8'));
  const before = snap(rb);
  const r = run(rb, parsed);
  check('L3 the run is fine and does not change its input', r.ok && snap(rb) === before, snap(r.errors));
  check('L3 one typed entry matched, two rows added (the typed -9.00 entry matches the one -9.00 row)', acc(r, 'vault').merged === 1 && acc(r, 'vault').added === 2 && byId(r.data, 'typed-new').source === 'bank' && byId(r.data, 'typed-new').bankText === 'NEW ROW TWO' && byId(r.data, 'typed-new').description === 'my own name for it', snap(r.accounts));
  check('L3 the result is valid and net worth math runs', L.validate(r.data).length === 0 && Number.isFinite(L.netWorthCents(r.data, '2026-12-31')));
  const vaultBal = L.balanceCents(r.data, 'vault', '2026-11-30');
  check('L3 the vault ledger now ends exactly on the bank\'s last running balance (939.00)', vaultBal === 93900, String(vaultBal));
  const cls = I.classify(r.data, parsed);
  check('L3 classifying again finds nothing new', cls.errors.length === 0 && cls.accounts.every((a) => a.fresh.length === 0 && a.vanished.length === 0));
  const f = path.join(tmp, 'data.json'); fs.writeFileSync(f, JSON.stringify(rb));
  const h0 = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const out = cp.spawnSync(process.execPath, [path.join(__dirname, 'bankapply.js'), f, tmp, TODAY], { encoding: 'utf8' });
  const h1 = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  check('L3 the command line is a dry run: counts only, and the file is byte for byte the same', out.status === 0 && h0 === h1 && /vault \(vault\): 5 rows in the file - 2 already known, 2 added, 1 matched/.test(out.stdout) && /the file WOULD change/.test(out.stdout) && !/ALEX|PAYROLL|NEW ROW|my own name|ANOTHER/.test(out.stdout), out.stdout + out.stderr);
  const miss = cp.spawnSync(process.execPath, [path.join(__dirname, 'bankapply.js'), path.join(tmp, 'nope.json'), tmp, TODAY], { encoding: 'utf8' });
  check('L3 a missing data file is a clear message, not a crash', miss.status === 1 && /Could not read/.test(miss.stdout) && !/node:internal/.test(miss.stdout + miss.stderr));
  check('L3 missing arguments print the usage', cp.spawnSync(process.execPath, [path.join(__dirname, 'bankapply.js')], { encoding: 'utf8' }).status === 2);
  fs.rmSync(tmp, { recursive: true });
}

// ---------- L4 size, speed, repeats, random invariants ----------
function lcg(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
{
  const N = 3000, rows = [];
  for (let i = 0; i < N; i++) rows.push([String(1 + (i % 9)).padStart(2, '0') + '/' + String(1 + (i % 28)).padStart(2, '0') + '/2026', -(1 + (i % 97)), 'SHOP ' + (i % 13) + ' ' + i]);
  const data = mk(), parsed = { vault: B.parseBankCsv(vaultCsv(rows.concat([['11/30/2026', -8.88, 'LATE'], ['01/01/2026', -7.77, 'FILLER']]))) };
  data.transactions = [bk(1, 'vault', '2026-01-01', -777, 'FILLER'), bk(2, 'vault', '2026-11-30', -888, 'LATE')];
  const t0 = Date.now(), r = run(data, parsed), ms = Date.now() - t0;
  check('L4 3,000 new rows added, fast', r.ok && acc(r, 'vault').added === N && ms < 8000, ms + ' ms');
  const ids = r.data.transactions.map((t) => t.id);
  check('L4 ids are unique and in order', new Set(ids).size === ids.length && r.data.transactions.slice(2).every((t, i, a) => i === 0 || a[i - 1].date <= t.date));
  check('L4 the same input twice gives the same answer', snap(run(data, parsed).data) === snap(r.data));
  check('L4 applying again changes nothing (3,000 known rows)', (() => { const t1 = Date.now(); const a = run(r.data, parsed); return a.ok && !a.changed && Date.now() - t1 < 8000; })());
}
{
  let ok = true, any = 0;
  for (let seed = 1; seed <= 40 && ok; seed++) {
    const rnd = lcg(seed), n = 4 + Math.floor(rnd() * 14), rows = [], txns = [];
    for (let i = 0; i < n; i++) rows.push(['11/' + String(2 + Math.floor(rnd() * 26)).padStart(2, '0') + '/2026', -(1 + Math.floor(rnd() * 5)) * 5, 'R' + i]);
    for (let i = 0; i < n; i++) txns.push(ty('t' + i, 'vault', '2026-11-' + String(2 + Math.floor(rnd() * 26)).padStart(2, '0'), -(1 + Math.floor(rnd() * 5)) * 500 - (rnd() < 0.2 ? 5 : 0)));
    const data = mk(txns), parsed = { vault: vfile(rows) };
    const r = run(data, parsed);
    if (!r.ok) { ok = false; console.log('seed ' + seed + ' failed: ' + r.errors[0]); break; }
    const cls = I.classify(r.data, parsed);
    const held = acc(r, 'vault').held;
    if (L.validate(r.data).length) { ok = false; console.log('seed ' + seed + ' invalid'); }
    if (cls.accounts[0].fresh.length !== held) { ok = false; console.log('seed ' + seed + ': ' + cls.accounts[0].fresh.length + ' rows still new but ' + held + ' held'); }
    if (cls.accounts[0].vanished.length) { ok = false; console.log('seed ' + seed + ': vanished'); }
    any += acc(r, 'vault').merged + acc(r, 'vault').added;
  }
  check('L4 40 random cases: valid result, and afterwards the only rows still "new" are exactly the held-back ones', ok && any > 0);
}

// ---------- L5 hostile input ----------
{
  const parsed = { vault: vfile([['11/05/2026', -1, 'X']]) };
  const base = mk();
  const cases = [['null entry', [null]], ['a number as an entry', [5]], ['an entry without id', [{ accountId: 'vault', date: '2026-11-04', amountCents: 5 }]], ['an entry with a number id', [{ id: 7, accountId: 'vault', date: '2026-11-04', amountCents: 5 }]], ['a bank entry with junk fields', [{ id: 'b-vault-xx', accountId: 'vault', source: 'bank', date: 5, amountCents: 'a' }]]];
  for (const [name, junk] of cases) {
    const d = mk(junk);
    let r, threw = false; try { r = run(d, parsed); } catch (e) { threw = true; console.log(e.stack); }
    check('L5 ' + name + ' in the file: no crash, the new row still imports or a clear error', !threw && r && typeof r.ok === 'boolean' && (r.ok ? acc(r, 'vault').added === 1 : r.errors.length >= 1));
  }
  check('L5 junk everywhere never crashes, and the summary of the answer is always a string', [null, undefined, 'x', 5, [], {}, true].every((j) => { try { return typeof P.summarize(P.apply(j, j, j, j)) === 'string'; } catch (e) { return false; } }));
  const weirdKey = run(base, parsed, JSON.parse('{"__proto__": [], "constructor": []}'));
  check('L5 decision keys named like object internals are just unknown items', !weirdKey.ok && weirdKey.errors.length >= 1);
  const huge = mk(); huge.transactions[0].bankText = 'Z'.repeat(100000);
  check('L5 a huge text does not crash', (() => { try { return run(huge, parsed).ok; } catch (e) { return false; } })());
  const uni = run(mk(), { vault: vfile([['11/05/2026', -3, 'CAFÉ ☕ 日本']]) });
  check('L5 unicode rows import', uni.ok && byId(uni.data, 'b-vault-00003').bankText === 'CAFÉ ☕ 日本');
  const odd = mk(); odd.transactions.push(bk(9, 'vault', '2026-11-02', -5, 'ODD')); odd.transactions.push(Object.assign(bk(3, 'vault', '2026-11-03', -6, 'ODD2'), { id: 'b-vault-00003' }));
  const ro = run(odd, { vault: vfile([['11/05/2026', -1, 'X']]) });
  check('L5 duplicate ids already in the file: the new id never collides with an existing one', ro.ok && new Set(ro.data.transactions.map((t) => t.id)).size >= ro.data.transactions.length - 1 && byId(ro.data, 'b-vault-00010') !== undefined);
  const accts = mk(); accts.accounts.find((a) => a.id === 'vault').id = 'va.ult';
  check('L5 an account id with regex symbols does not break id numbering', (() => { try { return typeof run(accts, parsed).ok === 'boolean'; } catch (e) { return false; } })());
}

console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);