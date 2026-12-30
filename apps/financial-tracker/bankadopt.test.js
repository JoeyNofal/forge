// Run:  node bankadopt.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const A = require('./bankadopt.js'), I = require('./bankimport.js'), B = require('./bankcsv.js'), D = require('./tests/helpers/rebuild.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankadopt.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 never writes, deletes or renames anything', !/writeFile|appendFile|unlink|rename|rmSync|mkdir|createWriteStream|copyFile/.test(src));
check('L1 never reads the clock or the network', !/new Date|Date\.now|http|require\('net'\)/.test(src));
check('L1 the summary never prints a description', !/description/.test(src.slice(src.indexOf('function summarize'), src.indexOf('module.exports'))));
check('L1 no personal names in the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra/i.test(src));

// ---------- fixtures (made-up) ----------
const vaultCsv = (rows) => 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + rows.map((r) => (r[1] < 0 ? 'DEBIT' : 'CREDIT') + ',' + r[0] + ',"' + r[2] + '",' + r[1] + ',X,,,').join('\n') + '\n';
const sofiCsv = (rows) => 'Date,Description,Type,Amount,Current balance,Status\n' + rows.map((r) => r[0] + ',' + r[2] + ',X,' + r[1] + ',0,Posted').join('\n') + '\n';
const acct = (id, kind) => ({ id, name: id, kind, role: 'none', openingCents: 0, openingDate: '2026-01-01', closed: false });
const mkData = (txns) => ({ schemaVersion: 2, accounts: [acct('vault', 'bank'), acct('flex', 'bank'), acct('funds', 'savings'), acct('cc', 'credit_card'), acct('cc2', 'credit_card'), acct('brex', 'receivable')], transactions: txns || [] });
const ty = (id, accountId, date, cents, extra) => Object.assign({ id, accountId, date, amountCents: cents, description: 'typed ' + id, type: 'transaction' }, extra || {});
// the file always starts 2026-11-01 and ends 2026-11-30 (a filler row at each end), so "from" and "to" are known
const fill = [['11/30/2026', -8.88, 'LATE'], ['11/01/2026', -7.77, 'FILLER']];
const vfile = (rows) => B.parseBankCsv(vaultCsv(rows.concat(fill)));
const ffile = (rows) => B.parseBankCsv(sofiCsv([['2026-11-30', -8.88, 'LATE']].concat(rows, [['2026-11-01', -7.77, 'FILLER']])));
const run = (data, parsed, opts) => { const cls = I.classify(data, parsed); return { cls, res: A.adopt(data, cls, opts) }; };
const vacc = (r) => r.accounts.find((a) => a.accountId === 'vault');
const snap = (x) => JSON.stringify(x);

// ---------- L2 a clear match ----------
{
  const data = mkData([ty('t1', 'vault', '2026-11-10', -1250)]), before = snap(data);
  const { cls, res } = run(data, { vault: vfile([['11/11/2026', -12.5, 'SHOP X']]) });
  const cb = snap(cls);
  check('one typed entry, one row, same amount, 1 day apart: merged', res.merges.length === 1 && res.merges[0].typedId === 't1' && res.merges[0].row.amountCents === -1250 && res.merges[0].row.date === '2026-11-11' && res.merges[0].pairedWith === null && res.review.length === 0, snap(res.merges));
  check('the merged row is held back; only the 2 filler rows stay plain new', vacc(res).freshLeft.length === 2 && vacc(res).held === 1 && vacc(res).merges === 1);
  check('nothing is changed in the data or the classify result', snap(data) === before && snap(cls) === cb);
  check('summary shows counts', /vault \(vault\): 2 new rows to import, 1 typed entry matched, 0 for you to review, 1 bank row\(s\) held back/.test(A.summarize(res)) && /nothing to review/.test(A.summarize(res)), A.summarize(res));
}
// the 3-day window
{
  const w = (d) => run(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), { vault: vfile([[d, -12.5, 'SHOP X']]) }).res;
  check('3 days later still matches', w('11/13/2026').merges.length === 1);
  check('3 days earlier still matches', w('11/07/2026').merges.length === 1);
  const r4 = w('11/14/2026');
  check('4 days later does not match: typed entry has no bank row (20 days before the file ends)', r4.merges.length === 0 && r4.review.length === 1 && r4.review[0].type === 'no-bank-row' && vacc(r4).freshLeft.length === 3);
  check('4 days earlier does not match', w('11/06/2026').merges.length === 0);
  const rd = run(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), { vault: vfile([['11/11/2026', -12.51, 'SHOP X']]) }).res;
  check('a different amount (1 cent) is not a clear match', rd.merges.length === 0 && rd.review.length === 1 && rd.review[0].type === 'near-miss');
  const rs = run(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), { vault: vfile([['11/11/2026', 12.5, 'SHOP X']]) }).res;
  check('the opposite sign is not a match and not a near miss', rs.merges.length === 0 && rs.review.length === 1 && rs.review[0].type === 'no-bank-row');
}
// ---------- ambiguous ----------
{
  const r1 = run(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), { vault: vfile([['11/11/2026', -12.5, 'A'], ['11/12/2026', -12.5, 'B']]) }).res;
  check('1 typed, 2 rows fit: one ambiguous item, nothing merged, both rows held', r1.merges.length === 0 && r1.review.length === 1 && r1.review[0].type === 'ambiguous' && r1.review[0].typed.length === 1 && r1.review[0].rows.length === 2 && vacc(r1).freshLeft.length === 2, snap(r1.review.map((x) => [x.type, x.typed.length, x.rows.length])));
  const r2 = run(mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('t2', 'vault', '2026-11-11', -1250)]), { vault: vfile([['11/11/2026', -12.5, 'A']]) }).res;
  check('2 typed, 1 row fit: one ambiguous item with both', r2.merges.length === 0 && r2.review.length === 1 && r2.review[0].type === 'ambiguous' && r2.review[0].typed.length === 2 && r2.review[0].rows.length === 1);
  const r3 = run(mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('t2', 'vault', '2026-11-11', -1250)]), { vault: vfile([['11/11/2026', -12.5, 'A'], ['11/12/2026', -12.5, 'B']]) }).res;
  check('2 typed, 2 rows fit: ONE ambiguous item (not two)', r3.merges.length === 0 && r3.review.length === 1 && r3.review[0].typed.length === 2 && r3.review[0].rows.length === 2);
  const r4 = run(mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('t2', 'vault', '2026-11-10', -777)]), { vault: vfile([['11/11/2026', -12.5, 'A'], ['11/12/2026', -12.5, 'B'], ['11/11/2026', -7.77, 'C']]) }).res;
  check('an unrelated clear match next to an ambiguous one still merges', r4.merges.length === 1 && r4.merges[0].typedId === 't2' && r4.review.length === 1 && r4.review[0].type === 'ambiguous');
}
// ---------- near miss ----------
{
  const nm = (typedCents, rowDollars) => run(mkData([ty('t1', 'vault', '2026-11-10', typedCents)]), { vault: vfile([['11/11/2026', rowDollars, 'SHOP X']]) }).res;
  check('swapped digits (12.34 vs 12.43) is a near miss', nm(-1234, -12.43).review.length === 1 && nm(-1234, -12.43).review[0].type === 'near-miss' && nm(-1234, -12.43).review[0].rows.length === 1);
  check('10 cents off is a near miss', nm(-1250, -12.4).review[0].type === 'near-miss');
  check('11 cents off is NOT a near miss', nm(-1250, -12.39).review[0].type === 'no-bank-row');
  check('a different length (12.5 vs 125.00) is not a near miss', nm(-1250, -125).review[0].type === 'no-bank-row');
  check('a near-missed row is held back, not imported as plain new', vacc(nm(-1234, -12.43)).freshLeft.length === 2);
  check('a near miss on a deposit works too', nm(1234, 12.43).review[0].type === 'near-miss');
  const r = run(mkData([ty('a', 'vault', '2026-11-10', -1000), ty('b', 'vault', '2026-11-10', -1005)]), { vault: vfile([['11/10/2026', -10, 'ROW']]) }).res;
  check('a row taken by an exact match is not offered as a near miss to another entry', r.merges.length === 1 && r.merges[0].typedId === 'a' && r.review.length === 1 && r.review[0].type === 'no-bank-row' && r.review[0].typed[0].id === 'b');
}
// ---------- no bank row / waiting / out of range ----------
{
  const t = (date) => run(mkData([ty('t1', 'vault', date, -999)]), { vault: vfile([]) }).res;
  check('typed exactly 10 days before the newest row: no bank row', t('2026-11-20').review.length === 1 && t('2026-11-20').review[0].type === 'no-bank-row');
  check('typed 9 days before the newest row: still waiting', t('2026-11-21').review.length === 0 && t('2026-11-21').waiting === 1);
  check('typed after the newest row: waiting', t('2026-12-05').review.length === 0 && t('2026-12-05').waiting === 1);
  const o = t('2026-10-15');
  check('typed before the file starts: outside the file, not judged', o.outOfRange === 1 && o.review.length === 0 && o.waiting === 0);
  check('the very first day of the file is judged', t('2026-11-01').review.length === 1);
}
// ---------- what is skipped ----------
{
  const t = (extra, id) => run(mkData([ty('t1', id || 'vault', '2026-11-10', -999, extra)]), { vault: vfile([]) }).res;
  check('a manual balance correction is never judged', t({ type: 'correction' }).review.length === 0 && t({ type: 'correction' }).waiting === 0);
  check('a migration adjustment is never judged', t({ type: 'migration_adjustment' }).review.length === 0);
  check('a bank entry is not a typed entry', t({ source: 'bank' }).review.length === 0);
  check('an entry of an account with no file this time is ignored', t({}, 'flex').review.length === 0 && t({}, 'flex').waiting === 0 && t({}, 'flex').outOfRange === 0);
  const ig = run(mkData([ty('t1', 'vault', '2026-11-10', -999)]), { vault: vfile([]) }, { ignoreTyped: new Set(['t1']) }).res;
  check('a typed entry you said is real is left alone, silently', ig.review.length === 0 && ig.waiting === 0 && ig.outOfRange === 0);
  const rowText = 'SHOP X', cls = I.classify(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), { vault: vfile([['11/11/2026', -12.5, rowText]]) });
  const row = cls.accounts[0].fresh.find((r) => r.amountCents === -1250);
  const ex = A.adopt(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), cls, { excludePairs: new Set([A.pairKey('t1', 'vault', row)]) });
  check('a pair you said is different is never offered again', ex.merges.length === 0 && ex.review[0].type === 'no-bank-row' && vacc(ex).freshLeft.length === 3);
  const ex2 = A.adopt(mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('t2', 'vault', '2026-11-10', -1250)]), cls, { excludePairs: new Set([A.pairKey('t1', 'vault', row)]) });
  check('excluding one pair leaves the other typed entry a clear match', ex2.merges.length === 1 && ex2.merges[0].typedId === 't2' && ex2.review.length === 1 && ex2.review[0].typed[0].id === 't1');
  check('a pair excluded for a different typed entry changes nothing', A.adopt(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), cls, { excludePairs: new Set([A.pairKey('other', 'vault', row)]) }).merges.length === 1);
  const nrow = I.classify(mkData([ty('t1', 'vault', '2026-11-10', -1234)]), { vault: vfile([['11/11/2026', -12.43, 'ROW']]) });
  const nr = nrow.accounts[0].fresh.find((r) => r.amountCents === -1243);
  check('a near-miss pair you said is different is never offered again', A.adopt(mkData([ty('t1', 'vault', '2026-11-10', -1234)]), nrow).review[0].type === 'near-miss' && A.adopt(mkData([ty('t1', 'vault', '2026-11-10', -1234)]), nrow, { excludePairs: new Set([A.pairKey('t1', 'vault', nr)]) }).review[0].type === 'no-bank-row');
  const farNear = run(mkData([ty('t1', 'vault', '2026-11-10', -1234)]), { vault: vfile([['11/14/2026', -12.43, 'ROW']]) }).res;
  check('a near amount 4 days away is not a near miss', farNear.review.length === 1 && farNear.review[0].type === 'no-bank-row' && farNear.review[0].rows.length === 0);
  check('the review key records the item type', (() => { const k = run(mkData([ty('t1', 'vault', '2026-11-10', -1234)]), { vault: vfile([['11/11/2026', -12.43, 'ROW']]) }).res.review[0].key; return JSON.parse(k)[0] === 'near-miss'; })());
  check('options of the wrong type are ignored, not a crash', A.adopt(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), cls, { ignoreTyped: ['t1'], excludePairs: 'x' }).merges.length === 1);
}
// two typed entries that are near misses of the SAME row form ONE item (a row is never offered twice)
{
  const r = run(mkData([ty('n1', 'vault', '2026-11-10', -1250), ty('n2', 'vault', '2026-11-11', -1245)]), { vault: vfile([['11/11/2026', -12.4, 'ROW']]) }).res;
  check('two near misses of one row: one item with both entries and the one row', r.review.length === 1 && r.review[0].type === 'near-miss' && r.review[0].typed.length === 2 && r.review[0].rows.length === 1, snap(r.review.map((x) => [x.type, x.typed.length, x.rows.length])));
  const r2 = run(mkData([ty('n1', 'vault', '2026-11-10', -1250), ty('n2', 'vault', '2026-11-11', -1245)]), { vault: vfile([['11/11/2026', -12.4, 'ROW'], ['11/12/2026', -12.35, 'ROW2']]) }).res;
  check('two entries sharing near rows stay together even when each also has its own', r2.review.length === 1 && r2.review[0].typed.length === 2 && r2.review[0].rows.length === 2);
  const r3 = run(mkData([ty('n1', 'vault', '2026-11-10', -1250), ty('m1', 'vault', '2026-11-15', -4000)]), { vault: vfile([['11/11/2026', -12.4, 'ROW']]) }).res;
  check('an unrelated entry is not pulled into the group', r3.review.length === 2 && r3.review.find((x) => x.type === 'near-miss').typed.length === 1);
  const pairN = [ty('p1', 'vault', '2026-11-10', -5000, { type: 'transfer', linkedId: 'p2', transferId: 'p1' }), ty('p2', 'flex', '2026-11-10', 5000, { type: 'transfer', linkedId: 'p1', transferId: 'p1' }), ty('n9', 'vault', '2026-11-11', -4995)];
  const r4 = run(mkData(pairN), { vault: vfile([['11/11/2026', -49.9, 'OUT']]), flex: ffile([['2026-11-12', 50, 'IN']]) }).res;
  check('a pair half and another entry near the same row: one transfer-pair item, no row listed twice', r4.review.length === 1 && r4.review[0].type === 'transfer-pair' && r4.review[0].typed.length === 3 && r4.review[0].rows.length === 2 && r4.merges.length === 0, snap(r4.review.map((x) => [x.type, x.typed.length, x.rows.length])));
}
// ---------- typed transfers: both halves are decided together ----------
{
  const pair = (extra1, extra2) => [ty('p1', 'vault', '2026-11-10', -5000, Object.assign({ type: 'transfer', transferId: 'p1', linkedId: 'p2' }, extra1 || {})), ty('p2', 'flex', '2026-11-10', 5000, Object.assign({ type: 'transfer', transferId: 'p1', linkedId: 'p1' }, extra2 || {}))];
  const both = run(mkData(pair()), { vault: vfile([['11/11/2026', -50, 'OUT']]), flex: ffile([['2026-11-12', 50, 'IN']]) }).res;
  check('both halves find their bank row: both merge, pointing at each other', both.merges.length === 2 && both.review.length === 0 && both.merges.find((m) => m.typedId === 'p1').pairedWith === 'p2' && both.merges.find((m) => m.typedId === 'p2').pairedWith === 'p1', snap(both.merges.map((m) => [m.typedId, m.pairedWith])));
  const one = run(mkData(pair()), { vault: vfile([['11/11/2026', -50, 'OUT']]), flex: ffile([]) }).res;
  check('only one half finds its row: NOTHING merges, the pair goes to review', one.merges.length === 0 && one.review.length === 1 && one.review[0].type === 'transfer-pair' && one.review[0].typed.length === 2 && one.review[0].rows.length === 1 && one.review[0].linked === true, snap(one.review.map((x) => [x.type, x.typed.length, x.rows.length])));
  check('the held half row is not imported as a plain new row', vacc(one).freshLeft.length === 2);
  const none = run(mkData(pair()), { vault: vfile([]), flex: ffile([]) }).res;
  check('neither half found, both old: ONE no-bank-row item with both halves', none.review.length === 1 && none.review[0].type === 'no-bank-row' && none.review[0].typed.length === 2 && none.waiting === 0);
  const rec = run(mkData(pair({ date: '2026-11-28' }, { date: '2026-11-28' })), { vault: vfile([]), flex: ffile([]) }).res;
  check('neither half found, both recent: waiting (counts 2)', rec.review.length === 0 && rec.waiting === 2);
  const mixed = run(mkData(pair({ date: '2026-11-28' }, {})), { vault: vfile([]), flex: ffile([]) }).res;
  check('neither found, one old one recent: still waiting', mixed.review.length === 0 && mixed.waiting === 2);
  const nearHalf = run(mkData(pair()), { vault: vfile([['11/11/2026', -50, 'OUT']]), flex: ffile([['2026-11-12', 49.95, 'IN']]) }).res;
  check('one half exact, the other only a near miss: held as a pair', nearHalf.merges.length === 0 && nearHalf.review.length === 1 && nearHalf.review[0].type === 'transfer-pair' && nearHalf.review[0].rows.length === 2);
  const nofile = run(mkData([ty('p1', 'vault', '2026-11-10', -5000, { type: 'transfer', linkedId: 'p2', transferId: 'p1' }), ty('p2', 'brex', '2026-11-10', 5000, { type: 'transfer', linkedId: 'p1', transferId: 'p1' })]), { vault: vfile([['11/11/2026', -50, 'OUT']]) }).res;
  check('the other half is in an account with no bank file: this half is matched on its own', nofile.merges.length === 1 && nofile.merges[0].typedId === 'p1' && nofile.merges[0].pairedWith === null);
  const oneway = run(mkData([ty('p1', 'vault', '2026-11-10', -5000, { linkedId: 'p2' }), ty('p2', 'flex', '2026-11-10', 5000, {})]), { vault: vfile([['11/11/2026', -50, 'OUT']]), flex: ffile([]) }).res;
  check('a link that does not point back is not a pair', oneway.merges.length === 1 && oneway.merges[0].typedId === 'p1' && oneway.merges[0].pairedWith === null);
  const selfLink = run(mkData([ty('p1', 'vault', '2026-11-10', -5000, { linkedId: 'p1' })]), { vault: vfile([['11/11/2026', -50, 'OUT']]) }).res;
  check('an entry linked to itself is handled as an ordinary entry', selfLink.merges.length === 1 && selfLink.merges[0].pairedWith === null);
  const amb = run(mkData(pair().concat([ty('x1', 'vault', '2026-11-11', -5000)])), { vault: vfile([['11/11/2026', -50, 'OUT']]), flex: ffile([['2026-11-12', 50, 'IN']]) }).res;
  check('a pair half sharing a row with another typed entry: one held item, no double listing, no merge', amb.merges.length === 0 && amb.review.length === 1 && amb.review[0].typed.length === 3 && amb.review[0].rows.length === 2, snap(amb.review.map((x) => [x.type, x.typed.length, x.rows.length])));
}
// a transfer pair that is tied to ANOTHER transfer pair through a shared row: all four stay together
{
  const four = mkData([ty('p1', 'vault', '2026-11-10', -5000, { type: 'transfer', linkedId: 'p2', transferId: 'p1' }), ty('p2', 'flex', '2026-11-10', 7000, { type: 'transfer', linkedId: 'p1', transferId: 'p1' }),
    ty('x', 'vault', '2026-11-11', -5000, { type: 'transfer', linkedId: 'y', transferId: 'x' }), ty('y', 'flex', '2026-11-12', 5000, { type: 'transfer', linkedId: 'x', transferId: 'x' })]);
  const r = run(four, { vault: vfile([['11/11/2026', -50, 'OUT']]), flex: ffile([['2026-11-12', 50, 'IN']]) }).res;
  check('two pairs tied together by a shared row: ONE item with all four entries and both rows, nothing merged', r.review.length === 1 && r.review[0].type === 'transfer-pair' && r.review[0].typed.length === 4 && r.review[0].rows.length === 2 && r.merges.length === 0, snap(r.review.map((x) => [x.type, x.typed.length, x.rows.length])) + ' merges ' + r.merges.length);
}
// ---------- which rows fit which typed entry (candidates) ----------
{
  const cand = (item, id) => item.candidates.find((c) => c.typedId === id).rows;
  const r1 = run(mkData([ty('t1', 'vault', '2026-11-10', -1250)]), { vault: vfile([['11/11/2026', -12.5, 'A'], ['11/12/2026', -12.5, 'B']]) }).res.review[0];
  check('candidates: one entry, two exact rows', r1.candidates.length === 1 && cand(r1, 't1').join() === '0,1');
  const r2 = run(mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('t2', 'vault', '2026-11-20', -1250)]), { vault: vfile([['11/11/2026', -12.5, 'A'], ['11/21/2026', -12.5, 'B'], ['11/12/2026', -12.5, 'C']]) }).res;
  const item2 = r2.review.find((x) => x.typed.length === 1 && x.typed[0].id === 't1');
  check('candidates: each entry lists only the rows that fit it', item2 && cand(item2, 't1').length === 2 && item2.rows[cand(item2, 't1')[0]].date <= '2026-11-12' && item2.rows[cand(item2, 't1')[1]].date <= '2026-11-12');
  const r3 = run(mkData([ty('n1', 'vault', '2026-11-10', -1250), ty('n2', 'vault', '2026-11-11', -1245)]), { vault: vfile([['11/11/2026', -12.4, 'ROW'], ['11/12/2026', -12.35, 'ROW2']]) }).res.review[0];
  check('candidates: near misses are listed per entry', cand(r3, 'n1').length === 1 && cand(r3, 'n2').length === 2 && r3.rows[cand(r3, 'n1')[0]].amountCents === -1240);
  const r4 = run(mkData([ty('t1', 'vault', '2026-11-10', -999)]), { vault: vfile([]) }).res.review[0];
  check('candidates: an entry with no bank row has an empty list', r4.candidates.length === 1 && r4.candidates[0].typedId === 't1' && r4.candidates[0].rows.length === 0);
  const pr = run(mkData([ty('p1', 'vault', '2026-11-10', -5000, { type: 'transfer', linkedId: 'p2', transferId: 'p1' }), ty('p2', 'flex', '2026-11-10', 5000, { type: 'transfer', linkedId: 'p1', transferId: 'p1' })]), { vault: vfile([['11/11/2026', -50, 'OUT']]), flex: ffile([]) }).res.review[0];
  check('candidates: a pair lists the row of the half that has one and none for the other', pr.candidates.length === 2 && cand(pr, 'p1').length === 1 && cand(pr, 'p2').length === 0);
  const sh = run(mkData([ty('s3', 'vault', '2026-11-08', -1250), ty('s2', 'vault', '2026-11-12', -1250), ty('s1', 'vault', '2026-11-14', -1250)]), { vault: vfile([['11/09/2026', -12.5, 'A'], ['11/11/2026', -12.5, 'B'], ['11/13/2026', -12.5, 'C']]) }).res.review[0];
  check('candidates: an entry lists only ITS OWN fitting rows, not every row of the group', cand(sh, 's3').length === 2 && cand(sh, 's1').length === 2 && cand(sh, 's2').length === 3 && cand(sh, 's3').every((k) => sh.rows[k].date <= '2026-11-11'), snap(sh.candidates));
  check('candidates: every list is in ascending order', sh.candidates.every((c) => c.rows.every((k, i) => i === 0 || c.rows[i - 1] < k)));
  const all = run(mkData([ty('a', 'vault', '2026-11-10', -1250), ty('b', 'vault', '2026-11-10', -1250), ty('c', 'vault', '2026-11-02', -4242)]), { vault: vfile([['11/11/2026', -12.5, 'A'], ['11/12/2026', -12.5, 'B']]) }).res;
  check('candidates: one entry per typed entry in every item, only valid row positions', all.review.every((x) => x.candidates.length === x.typed.length && x.candidates.every((c) => c.rows.every((k) => Number.isInteger(k) && k >= 0 && k < x.rows.length))));
}
// ---------- keys ----------
{
  const d = mkData([ty('t1', 'vault', '2026-11-10', -1250), ty('t2', 'vault', '2026-11-10', -1250), ty('t3', 'vault', '2026-11-02', -4242)]);
  const p = { vault: vfile([['11/11/2026', -12.5, 'A'], ['11/12/2026', -12.5, 'B']]) };
  const a = run(d, p).res, b = run(d, p).res;
  check('review keys are the same every time and different per item', a.review.length === 2 && a.review.map((x) => x.key).join('|') === b.review.map((x) => x.key).join('|') && a.review[0].key !== a.review[1].key);
  const rev = d.transactions.slice().reverse();
  check('the keys do not depend on the order of the entries in the file', run(Object.assign({}, d, { transactions: rev }), p).res.review.map((x) => x.key).sort().join('|') === a.review.map((x) => x.key).sort().join('|'));
}

// ---------- L3 a real rebuild, then typed entries, then a later download ----------
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'badopt-')), w = (n, t) => fs.writeFileSync(path.join(tmp, n), t);
  const vrows = [['11/27/2026', -20, 'Zelle payment to ALEX EXAMPLE 99999999999', 980], ['11/26/2026', 200, 'PAYROLL EXAMPLE CO', 1000]];
  const vc = (rows) => 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + rows.map((r) => (r[1] < 0 ? 'DEBIT' : 'CREDIT') + ',' + r[0] + ',"' + r[2] + '",' + r[1] + ',X,' + r[3] + ',,').join('\n') + '\n';
  w('vault.csv', vc(vrows)); w('flex.csv', sofiCsv([['2026-11-25', 100, 'SOFI ROW B']]).replace(/,0,Posted/g, ',100,Posted')); w('funds.csv', sofiCsv([['2026-11-26', 300, 'DEP']]).replace(/,0,Posted/g, ',300,Posted'));
  w('freedom.csv', 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/20/2026,11/21/2026,SHOP ONE,Food,Sale,-30.00,\n');
  w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-20,2026-11-21,6344,SHOP TWO,Merchandise,15.00,\n');
  const li = D.loadInputs(tmp, { freedom: 3000, savor: 1500 });
  check('L3 setup: made-up files load', !li.error, li.error);
  const rb = D.rebuild(mkData([]), li.inputs).data;
  rb.transactions.push(ty('typed-new', 'vault', '2026-11-29', -900, { description: 'my own name for it' }), ty('typed-old', 'vault', '2026-11-27', -1111));
  w('vault.csv', vc([['11/30/2026', -9, 'NEW ROW ONE', 971]].concat(vrows)));
  const parsed = {}; for (const [f] of I.FILES) parsed[f] = B.parseBankCsv(fs.readFileSync(path.join(tmp, f + '.csv'), 'utf8'));
  const cls = I.classify(rb, parsed), res = A.adopt(rb, cls);
  check('L3 the typed entry 1 day before the new row matches it; the old-looking typed entry is waiting (3 days before the end)', res.merges.length === 1 && res.merges[0].typedId === 'typed-new' && res.merges[0].row.amountCents === -900 && res.waiting === 1 && res.review.length === 0, A.summarize(res));
  const f = path.join(tmp, 'data.json'); fs.writeFileSync(f, JSON.stringify(rb));
  const out = cp.spawnSync(process.execPath, [path.join(__dirname, 'bankadopt.js'), f, tmp], { encoding: 'utf8' });
  check('L3 the command line prints counts only', out.status === 0 && /vault \(vault\): 0 new rows to import, 1 typed entry matched/.test(out.stdout) && !/ALEX|PAYROLL|NEW ROW|my own name/.test(out.stdout), out.stdout + out.stderr);
  const miss = cp.spawnSync(process.execPath, [path.join(__dirname, 'bankadopt.js'), path.join(tmp, 'nope.json'), tmp], { encoding: 'utf8' });
  check('L3 a missing data file is a clear message, not a crash', miss.status === 1 && /Could not read/.test(miss.stdout) && !/node:internal/.test(miss.stdout + miss.stderr));
  fs.rmSync(tmp, { recursive: true });
}

// ---------- L4 size, speed and the bookkeeping rules on random data ----------
function lcg(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function bookkeeping(data, cls, res, typedCount) {
  const seen = new Set(); let dup = false;
  const note = (id) => { if (seen.has(id)) dup = true; seen.add(id); };
  res.merges.forEach((m) => note(m.typedId)); res.review.forEach((x) => x.typed.forEach((t) => note(t.id)));
  const typedOk = !dup && seen.size + res.waiting + res.outOfRange === typedCount;
  const rowsSeen = new Set(); let rowDup = false;
  const accounts = res.accounts.every((a) => {
    const c = cls.accounts.find((x) => x.accountId === a.accountId);
    return a.freshLeft.length + a.held === c.fresh.length;
  });
  const keyOf = (acc, r) => I.fingerprint(acc, r.date, r.amountCents, r.description) + '#' + r.line;
  res.merges.forEach((m) => { const k = keyOf(m.accountId, m.row); if (rowsSeen.has(k)) rowDup = true; rowsSeen.add(k); });
  res.review.forEach((x) => x.rows.forEach((r) => { const k = keyOf(x.accountIds[0], r); if (rowsSeen.has(k)) rowDup = true; rowsSeen.add(k); }));
  return typedOk && accounts && !rowDup;
}
{
  let allOk = true, any = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rnd = lcg(seed), rows = [], txns = [];
    const n = 5 + Math.floor(rnd() * 25);
    for (let i = 0; i < n; i++) { const day = 1 + Math.floor(rnd() * 28); rows.push([String(11).padStart(2, '0') + '/' + String(day).padStart(2, '0') + '/2026', -(1 + Math.floor(rnd() * 6)) * 5, 'R' + i]); }
    let typedCount = 0;
    for (let i = 0; i < n; i++) { const day = 1 + Math.floor(rnd() * 28); txns.push(ty('t' + i, 'vault', '2026-11-' + String(day).padStart(2, '0'), 0)); typedCount++; }
    txns.forEach((t, i) => { t.amountCents = -(1 + Math.floor(rnd() * 6)) * 500 - (rnd() < 0.2 ? 5 : 0); });
    const data = mkData(txns), parsed = { vault: vfile(rows.map((r) => [r[0], r[1], r[2]])) };
    const cls = I.classify(data, parsed), res = A.adopt(data, cls);
    // typed entries dated before the file starts are outside; here all are on or after 11/01
    any += res.merges.length + res.review.length;
    if (!bookkeeping(data, cls, res, typedCount)) { allOk = false; console.log('bookkeeping broke at seed ' + seed); break; }
  }
  check('L4 60 random cases: every typed entry in exactly one place, every row in at most one place, rows add up', allOk && any > 0);
}
{
  const N = 3000, rnd = lcg(7), rows = [], txns = [];
  for (let i = 0; i < N; i++) { const day = 1 + (i % 28), m = 1 + (i % 11); rows.push([String(m).padStart(2, '0') + '/' + String(day).padStart(2, '0') + '/2026', -(1 + Math.floor(rnd() * 500)) / 4, 'ROW ' + (i % 17)]); }
  rows.push(['11/30/2026', -8.88, 'LATE'], ['01/01/2026', -7.77, 'EARLY']);
  const parsed = { vault: B.parseBankCsv(vaultCsv(rows)) };
  for (let i = 0; i < N; i++) txns.push(ty('t' + i, 'vault', '2026-' + String(1 + (i % 11)).padStart(2, '0') + '-' + String(1 + ((i * 7) % 28)).padStart(2, '0'), -Math.round((1 + Math.floor(rnd() * 500)) * 25)));
  const data = mkData(txns), cls = I.classify(data, parsed), t0 = Date.now(), res = A.adopt(data, cls), ms = Date.now() - t0;
  check('L4 3,000 typed entries against 3,000 rows, fast', ms < 5000, ms + ' ms');
  check('L4 the bookkeeping holds at that size', bookkeeping(data, cls, res, txns.length));
  check('L4 the same input twice gives the same answer', snap(A.adopt(data, cls)) === snap(res));
  check('L4 100 repeated runs never drift', (() => { const small = mkData(txns.slice(0, 100)), sc = I.classify(small, parsed), base = A.summarize(A.adopt(small, sc)); for (let i = 0; i < 100; i++) if (A.summarize(A.adopt(small, sc)) !== base) return false; return base.length > 0; })());
}

// ---------- L5 hostile input ----------
{
  const okData = mkData([ty('t1', 'vault', '2026-11-10', -1250)]), okCls = I.classify(okData, { vault: vfile([['11/11/2026', -12.5, 'X']]) });
  for (const [name, d, c, o] of [['null data', null, okCls], ['null classify', okData, null], ['both undefined', undefined, undefined], ['strings', 'x', 'y'], ['empty objects', {}, {}], ['transactions not a list', { transactions: 5 }, okCls], ['classify accounts not a list', okData, { accounts: 7 }], ['null options', okData, okCls, null], ['classify accounts that are broken', okData, { accounts: [null, 5, { accountId: 'vault' }, { accountId: 'vault', fresh: 'x' }, { fresh: [] }] }]]) {
    let r, threw = false; try { r = A.adopt(d, c, o); } catch (e) { threw = true; }
    check('L5 ' + name + ' never crashes', !threw && r && Array.isArray(r.merges) && Array.isArray(r.review) && Array.isArray(r.accounts));
  }
  const junk = mkData([null, 5, 'x', [], {}, { id: 'a' }, { id: 'b', accountId: 'vault', date: '2026-11-10', amountCents: '12' }, { id: 'c', accountId: 'vault', date: 20261110, amountCents: -1250 }, { id: 'd', accountId: 'vault', date: '2026-11-10', amountCents: 1.5 }, { accountId: 'vault', date: '2026-11-10', amountCents: -1250 }, { id: null, accountId: 'vault', date: '2026-11-10', amountCents: -1250 }, ty('ok', 'vault', '2026-11-10', -1250)]);
  let threw = false, r; try { r = A.adopt(junk, I.classify(junk, { vault: vfile([['11/11/2026', -12.5, 'X']]) })); } catch (e) { threw = true; }
  check('L5 broken entries are ignored, the one good entry still matches', !threw && r.merges.length === 1 && r.merges[0].typedId === 'ok' && r.review.length === 0 && r.waiting === 0 && r.outOfRange === 0, snap([r.review.length, r.waiting, r.outOfRange]));
  const dupIds = mkData([ty('same', 'vault', '2026-11-10', -1250), ty('same', 'vault', '2026-11-10', -1250)]);
  check('L5 two entries with the same id do not crash', (() => { try { A.adopt(dupIds, I.classify(dupIds, { vault: vfile([['11/11/2026', -12.5, 'X']]) })); return true; } catch (e) { return false; } })());
  const cyc = mkData([ty('a', 'vault', '2026-11-10', -5000, { linkedId: 'b' }), ty('b', 'flex', '2026-11-10', 5000, { linkedId: 'a' }), ty('c', 'funds', '2026-11-10', 1, { linkedId: 'c' })]);
  check('L5 link cycles and self links do not loop', (() => { try { A.adopt(cyc, I.classify(cyc, { vault: vfile([]), flex: ffile([]) })); return true; } catch (e) { return false; } })());
  const uni = mkData([ty('u', 'vault', '2026-11-10', -1250, { description: 'CAFÉ ☕ 日本' })]);
  const numId = mkData([ty('good', 'vault', '2026-11-10', -1250), { id: 7, accountId: 'vault', date: '2026-11-10', amountCents: -1250, description: 'old style id', type: 'transaction' }]);
  check('L5 an entry with a number for an id (not valid in a v2 file) is ignored, never a crash', (() => { try { const r = A.adopt(numId, I.classify(numId, { vault: vfile([['11/11/2026', -12.5, 'X']]) })); return r.merges.length === 1 && r.merges[0].typedId === 'good' && r.review.length === 0; } catch (e) { return false; } })());
  check('L5 unicode entries work', A.adopt(uni, I.classify(uni, { vault: vfile([['11/11/2026', -12.5, 'CAFÉ ☕ 日本']]) })).merges.length === 1);
  check('L5 nearAmount is symmetric and refuses equal, zero and opposite signs', A.nearAmount(-1234, -1243) === A.nearAmount(-1243, -1234) && !A.nearAmount(5, 5) && !A.nearAmount(0, 0) && !A.nearAmount(5, -5) && A.nearAmount(100, 110) && !A.nearAmount(100, 111));
}

console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);