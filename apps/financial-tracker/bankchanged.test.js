// Run:  node bankchanged.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path');
const CH = require('./bankchanged.js'), A = require('./bankadopt.js'), I = require('./bankimport.js'), B = require('./bankcsv.js'), C = require('./bankchoices.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankchanged.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 never touches files, the clock or the network', !/require\('fs'\)|writeFile|unlink|rename|mkdir|new Date|Date\.now|http|require\('net'\)/.test(src));
check('L1 no personal names in the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra/i.test(src));

// ---------- fixtures (made-up) ----------
const vaultCsv = (rows) => 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + rows.map((r) => (r[1] < 0 ? 'DEBIT' : 'CREDIT') + ',' + r[0] + ',"' + r[2] + '",' + r[1] + ',X,,,').join('\n') + '\n';
const acct = (id, kind) => ({ id, name: id, kind, role: 'none', openingCents: 0, openingDate: '2026-01-01', closed: false });
const bk = (n, id, date, cents, text, extra) => Object.assign({ id: 'b-' + id + '-' + String(n).padStart(5, '0'), accountId: id, date, amountCents: cents, description: text, bankText: text, type: 'transaction', source: 'bank' }, extra || {});
const mk = (txns) => ({ schemaVersion: 2, accounts: [acct('vault', 'bank'), acct('flex', 'bank')], transactions: [bk(1, 'vault', '2026-11-01', -777, 'FILLER'), bk(2, 'vault', '2026-11-30', -888, 'LATE')].concat(txns || []) });
const vfile = (rows) => B.parseBankCsv(vaultCsv(rows.concat([['11/30/2026', -8.88, 'LATE'], ['11/01/2026', -7.77, 'FILLER']])));
// a file the way the bank writes it: newest row first
const sfile = (rows) => B.parseBankCsv(vaultCsv([['11/30/2026', -8.88, 'LATE']].concat(rows.slice().sort((x, y) => (x[0] < y[0] ? 1 : x[0] > y[0] ? -1 : 0)), [['11/01/2026', -7.77, 'FILLER']])));
const prep = (data, parsed, stale) => { const cls = I.classify(data, parsed); const ad = A.adopt(data, cls, C.toOptions(data)); return { cls, ad, res: CH.detect(cls, ad, { ignoreStale: stale }) }; };
const snap = (x) => JSON.stringify(x);
const OLD = (cents, date, text, n) => bk(n || 3, 'vault', date, cents, text);

// ---------- L2 one clear fit ----------
{
  const data = mk([OLD(-1250, '2026-11-10', 'OLD TEXT')]), before = snap(data);
  const { cls, ad, res } = prep(data, { vault: vfile([['11/11/2026', -12.5, 'NEW TEXT']]) });
  check('one lost entry, one new row, same amount, 1 day apart: auto', res.auto.length === 1 && res.auto[0].entryId === 'b-vault-00003' && res.auto[0].accountId === 'vault' && res.auto[0].row.description === 'NEW TEXT' && res.items.length === 0, snap(res.auto.map((x) => x.entryId)));
  check('the row is claimed (the apply step must not import it as a plain row)', res.claimed.size === 1 && res.claimed.has(res.auto[0].row));
  check('the counts say so', res.byAccount.vault.vanished === 1 && res.byAccount.vault.auto === 1 && res.byAccount.vault.items === 0 && res.byAccount.vault.leftover === 0);
  check('nothing is changed in the inputs', snap(data) === before);
  const w = (d) => prep(mk([OLD(-1250, '2026-11-10', 'OLD TEXT')]), { vault: vfile([[d, -12.5, 'NEW TEXT']]) }).res;
  check('3 days later still fits, 3 days earlier too', w('11/13/2026').auto.length === 1 && w('11/07/2026').auto.length === 1);
  const far = w('11/14/2026');
  check('4 days later or earlier does not fit; the entry is only counted', far.auto.length === 0 && far.items.length === 0 && far.byAccount.vault.leftover === 1 && w('11/06/2026').auto.length === 0 && far.claimed.size === 0);
  check('a different amount does not fit', prep(mk([OLD(-1250, '2026-11-10', 'OLD TEXT')]), { vault: vfile([['11/11/2026', -12.51, 'NEW TEXT']]) }).res.auto.length === 0);
  check('the opposite sign does not fit', prep(mk([OLD(-1250, '2026-11-10', 'OLD TEXT')]), { vault: vfile([['11/11/2026', 12.5, 'NEW TEXT']]) }).res.auto.length === 0);
}
// ---------- unclear: review items ----------
{
  const two = prep(mk([OLD(-1250, '2026-11-10', 'OLD A', 3), OLD(-1250, '2026-11-10', 'OLD B', 4)]), { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) }).res;
  check('two lost entries, one new row: ONE review item, no auto, the row claimed', two.auto.length === 0 && two.items.length === 1 && two.items[0].type === 'bank-changed' && two.items[0].typed.length === 2 && two.items[0].rows.length === 1 && two.claimed.size === 1 && two.byAccount.vault.items === 2);
  const one2 = prep(mk([OLD(-1250, '2026-11-10', 'OLD A')]), { vault: vfile([['11/11/2026', -12.5, 'NEW 1'], ['11/12/2026', -12.5, 'NEW 2']]) }).res;
  check('one lost entry, two new rows: ONE review item with both rows', one2.auto.length === 0 && one2.items.length === 1 && one2.items[0].typed.length === 1 && one2.items[0].rows.length === 2 && one2.items[0].candidates[0].rows.length === 2);
  const grid = prep(mk([OLD(-1250, '2026-11-10', 'OLD A', 3), OLD(-1250, '2026-11-11', 'OLD B', 4)]), { vault: vfile([['11/11/2026', -12.5, 'NEW 1'], ['11/12/2026', -12.5, 'NEW 2']]) }).res;
  check('two lost entries, two new rows that all fit: one item', grid.items.length === 1 && grid.items[0].typed.length === 2 && grid.items[0].rows.length === 2);
  const sep = prep(mk([OLD(-1250, '2026-11-10', 'OLD A', 3), OLD(-300, '2026-11-20', 'OLD B', 4)]), { vault: vfile([['11/11/2026', -12.5, 'NEW A'], ['11/21/2026', -3, 'NEW B']]) }).res;
  check('two separate clear rewordings: two autos, no item', sep.auto.length === 2 && sep.items.length === 0 && sep.byAccount.vault.auto === 2);
  const mixed = prep(mk([OLD(-1250, '2026-11-10', 'OLD A', 3), OLD(-1250, '2026-11-10', 'OLD B', 4), OLD(-300, '2026-11-20', 'OLD C', 5)]), { vault: vfile([['11/11/2026', -12.5, 'NEW A'], ['11/21/2026', -3, 'NEW C']]) }).res;
  check('an unclear group and a clear one in the same import: one item and one auto', mixed.items.length === 1 && mixed.auto.length === 1 && mixed.auto[0].entryId === 'b-vault-00005');
  const it = two.items[0];
  const data2 = mk([OLD(-1250, '2026-11-10', 'OLD A', 3), OLD(-1250, '2026-11-10', 'OLD B', 4)]);
  const plan = C.resolve(data2, it, [{ typedId: 'b-vault-00003', action: 'merge', rowIndex: 0 }, { typedId: 'b-vault-00004', action: 'keep' }]);
  check('the item works with bankchoices.resolve (merge one, keep the other)', plan.ok && plan.merges.length === 1 && plan.freedRows.length === 0 && snap(plan.remember) === snap([{ kind: 'keep', typedId: 'b-vault-00004' }]), snap(plan.errors));
  const again = prep(mk([OLD(-1250, '2026-11-10', 'OLD A', 3), OLD(-1250, '2026-11-10', 'OLD B', 4)]), { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) }).res;
  check('the review key is the same every time and records the type', again.items[0].key === it.key && JSON.parse(it.key)[0] === 'bank-changed');
  const rev = prep(mk([OLD(-1250, '2026-11-10', 'OLD B', 4), OLD(-1250, '2026-11-10', 'OLD A', 3)]), { vault: vfile([['11/11/2026', -12.5, 'NEW ONE']]) }).res;
  check('the key does not depend on the order of the entries in the file', rev.items[0].key === it.key);
}
// ---------- what is left out ----------
{
  const data = mk([OLD(-1250, '2026-11-10', 'OLD TEXT')]);
  const parsed = { vault: vfile([['11/11/2026', -12.5, 'NEW TEXT']]) };
  const stale = prep(data, parsed, new Set(['b-vault-00003'])).res;
  check('an entry you said is fine (stale) is left out completely', stale.auto.length === 0 && stale.items.length === 0 && stale.byAccount.vault.vanished === 0 && stale.claimed.size === 0);
  check('a stale set for another entry changes nothing', prep(data, parsed, new Set(['someone else'])).res.auto.length === 1);
  const old = mk([OLD(-1250, '2026-06-10', 'OLD TEXT')]);
  check('an entry from before the file starts is not "lost" at all', prep(old, { vault: vfile([['11/11/2026', -12.5, 'NEW TEXT']]) }).res.byAccount.vault.vanished === 0);
  const typedFirst = mk([OLD(-1250, '2026-11-10', 'OLD TEXT'), { id: 't1', accountId: 'vault', date: '2026-11-10', amountCents: -1250, description: 'mine', type: 'transaction' }]);
  const tf = prep(typedFirst, { vault: vfile([['11/11/2026', -12.5, 'NEW TEXT']]) });
  check('a row already taken by a typed-entry match is not a candidate (it is not a plain new row)', tf.ad.merges.length === 1 && tf.res.auto.length === 0 && tf.res.byAccount.vault.leftover === 1);
  const flex = mk([OLD(-1250, '2026-11-10', 'OLD TEXT')]);
  const fl = prep(flex, { vault: vfile([['11/11/2026', -12.5, 'NEW TEXT']]) });
  check('only the same account counts (the data has a flex account but its file was not given)', fl.res.byAccount.flex === undefined);
  const dupEnt = mk([OLD(-1250, '2026-11-10', 'OLD TEXT')]); dupEnt.transactions.push(Object.assign({}, OLD(-1250, '2026-11-10', 'OLD TEXT')));
  check('two entries with the same id are one entry here, never a crash', (() => { try { const r = prep(dupEnt, { vault: vfile([['11/11/2026', -12.5, 'NEW TEXT']]) }).res; return r.auto.length + r.items.length >= 1; } catch (e) { return false; } })());
}

// ---------- candidates are positions inside the item, rows come out in order ----------
{
  const withPlain = prep(mk([OLD(-1250, '2026-11-10', 'OLD TEXT')]), { vault: sfile([['11/02/2026', -1, 'UNRELATED EARLIER ROW'], ['11/11/2026', -12.5, 'NEW 1'], ['11/12/2026', -12.5, 'NEW 2']]) });
  const it = withPlain.res.items[0];
  check('candidates: positions point into the item rows even when other new rows come first in the file', withPlain.ad.accounts[0].freshLeft.length === 3 && it.candidates[0].rows.join() === '0,1' && it.rows.length === 2 && it.candidates[0].rows.every((k) => it.rows[k].amountCents === -1250));
  check('the unrelated earlier row is NOT claimed (it stays a plain new row)', withPlain.res.claimed.size === 2 && !withPlain.res.claimed.has(withPlain.ad.accounts[0].freshLeft[0]));
  const data = mk([bk(3, 'vault', '2026-11-16', -1250, 'OLD E1'), bk(4, 'vault', '2026-11-10', -1250, 'OLD E2')]);
  const g = prep(data, { vault: sfile([['11/09/2026', -12.5, 'R0'], ['11/11/2026', -12.5, 'R1'], ['11/13/2026', -12.5, 'R2']]) }).res.items[0];
  const cands = (id) => g.candidates.find((c) => c.typedId === id).rows;
  check('candidates: each entry lists only the rows that fit IT', cands('b-vault-00003').length === 1 && cands('b-vault-00004').length === 3 && g.rows[cands('b-vault-00003')[0]].date === '2026-11-13', snap(g.candidates));
  check('the rows of an item are in date order whatever order the entries came in', g.rows.every((r, i) => i === 0 || g.rows[i - 1].date <= r.date) && g.typed.map((t) => t.id).join() === 'b-vault-00003,b-vault-00004', snap(g.rows.map((r) => r.date)));
  const sw = (order) => prep(mk([OLD(-1250, '2026-11-10', 'OLD A', 3), OLD(-1250, '2026-11-10', 'OLD B', 4)]), { vault: vfile(order) }).res.items[0].key;
  check('the key does not depend on the order of two same-day rows in the file', sw([['11/11/2026', -12.5, 'ROW ONE'], ['11/11/2026', -12.5, 'ROW TWO']]) === sw([['11/11/2026', -12.5, 'ROW TWO'], ['11/11/2026', -12.5, 'ROW ONE']]));
}
// ---------- L3 against the real pipeline: after the auto update the next run is quiet ----------
{
  const P = require('./bankapply.js');
  const data = mk([OLD(-1250, '2026-11-10', 'OLD TEXT')]);
  const parsed = { vault: vfile([['11/11/2026', -12.5, 'NEW TEXT']]) };
  const r = P.apply(data, parsed, {}, { today: '2026-12-20' });
  const q = prep(r.data, parsed).res;
  check('L3 after the update there is nothing lost and nothing to detect', r.ok && q.auto.length === 0 && q.items.length === 0 && q.byAccount.vault.vanished === 0);
}

// ---------- L4 size and speed ----------
{
  const N = 2000, ents = [], rows = [];
  for (let i = 0; i < N; i++) { ents.push(bk(3 + i, 'vault', '2026-' + String(1 + (i % 10)).padStart(2, '0') + '-' + String(1 + (i % 27)).padStart(2, '0'), -(100 + i), 'OLD ' + i)); rows.push([String(1 + (i % 10)).padStart(2, '0') + '/' + String(2 + (i % 27)).padStart(2, '0') + '/2026', -(100 + i) / 100, 'NEW ' + i]); }
  const data = mk(ents);
  data.transactions[0].date = '2026-01-01';
  const parsed = { vault: B.parseBankCsv(vaultCsv(rows.concat([['11/30/2026', -8.88, 'LATE'], ['01/01/2026', -7.77, 'FILLER']]))) };
  const t0 = Date.now(), r = prep(data, parsed).res, ms = Date.now() - t0;
  check('L4 2,000 lost entries and 2,000 new rows, each pair clear: 2,000 autos, fast', r.auto.length === N && r.items.length === 0 && ms < 5000, r.auto.length + ' autos, ' + ms + ' ms');
  check('L4 the same input twice gives the same answer', snap(prep(data, parsed).res.auto.map((x) => x.entryId)) === snap(r.auto.map((x) => x.entryId)));
  const big = Array.from({ length: 150 }, (_, i) => bk(3 + i, 'vault', '2026-11-10', -2000, 'OLD ' + i));
  const bigRows = Array.from({ length: 150 }, (_, i) => ['11/11/2026', -20, 'NEW ' + i]);
  const t1 = Date.now(), g = prep(mk(big), { vault: vfile(bigRows) }).res;
  check('L4 a group of 150 entries and 150 rows is one item, fast', g.items.length === 1 && g.items[0].typed.length === 150 && g.items[0].rows.length === 150 && Date.now() - t1 < 5000);
}

// ---------- L5 hostile input ----------
{
  const junkCls = [null, undefined, 'x', 5, [], {}, { accounts: 5 }, { accounts: [null, 5, 'x', {}, { accountId: 5 }, { accountId: 'vault', vanished: 'x' }, { accountId: 'vault', vanished: [null, 5, { id: 5 }, { id: '', amountCents: 5, date: '2026-11-01' }, { id: 'a', amountCents: 1.5, date: '2026-11-01' }, { id: 'b', amountCents: 5, date: 'nope' }] }] }];
  for (const c of junkCls) for (const a of [null, undefined, {}, { accounts: 5 }, { accounts: [null, { accountId: 'vault', freshLeft: 'x' }] }]) {
    let threw = false, r; try { r = CH.detect(c, a, null); } catch (e) { threw = true; }
    check('L5 junk input never crashes: ' + String(snap(c)).slice(0, 40) + ' / ' + String(snap(a)).slice(0, 30), !threw && r && Array.isArray(r.auto) && Array.isArray(r.items) && r.claimed instanceof Set);
  }
  const lost = (list) => ({ accounts: [{ accountId: 'vault', vanished: list }] });
  const fresh1 = { accounts: [{ accountId: 'vault', freshLeft: [{ date: '2026-11-10', amountCents: -100, description: 'x' }] }] };
  const rj = CH.detect(lost([{ id: 5, amountCents: -100, date: '2026-11-10' }, { id: '', amountCents: -100, date: '2026-11-10' }, { id: 'a', amountCents: -100.5, date: '2026-11-10' }, { id: 'b', amountCents: -100, date: '2026-11-1' }, { id: 'c', amountCents: '-100', date: '2026-11-10' }]), fresh1, null);
  check('L5 lost entries with a bad id, amount or date are never matched and not even counted', rj.auto.length === 0 && rj.items.length === 0 && rj.byAccount.vault.vanished === 0 && rj.claimed.size === 0, snap(rj.byAccount));
  const good = CH.detect(lost([{ id: 'ok', amountCents: -100, date: '2026-11-10' }]), fresh1, null);
  check('L5 and a good one next to them is matched', good.auto.length === 1 && good.auto[0].entryId === 'ok');
  check('L5 a malformed fresh-rows list is ignored, never a crash', (() => { try { const r = CH.detect(lost([{ id: 'ok', amountCents: -100, date: '2026-11-10' }]), { accounts: [{ accountId: 'vault', freshLeft: 'x' }] }, null); return r.auto.length === 0 && r.byAccount.vault.leftover === 1; } catch (e) { return false; } })());
  const dupe = CH.detect(lost([{ id: 'ok', amountCents: -100, date: '2026-11-10' }, { id: 'ok', amountCents: -100, date: '2026-11-10' }]), fresh1, null);
  check('L5 two lost entries with the same id never crash', dupe.auto.length + dupe.items.length >= 1);
  check('L5 options of the wrong type are ignored', CH.detect({ accounts: [] }, {}, { ignoreStale: ['x'] }).auto.length === 0);
  const uni = prep(mk([OLD(-1250, '2026-11-10', 'CAFÉ ☕ 日本')]), { vault: vfile([['11/11/2026', -12.5, '日本 ☕ CAFÉ']]) }).res;
  check('L5 unicode wording works', uni.auto.length === 1);
}

console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);