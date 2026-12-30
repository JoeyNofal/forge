// Run:  node bankimport.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const I = require('./bankimport.js'), B = require('./bankcsv.js'), D = require('./tests/helpers/rebuild.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankimport.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 never writes, deletes or renames anything', !/writeFile|appendFile|unlink|rename|rmSync|mkdir|createWriteStream|copyFile/.test(src));
check('L1 never reads the clock or the network', !/new Date|Date\.now|http|require\('net'\)/.test(src));
check('L1 the summary never prints a description', !/description/.test(src.slice(src.indexOf('function summarize'), src.indexOf('module.exports'))));
check('L1 no personal names in the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra/i.test(src));

// ---------- fixtures (made-up) ----------
const vaultCsv = (rows) => 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + rows.map((r) => (r[1] < 0 ? 'DEBIT' : 'CREDIT') + ',' + r[0] + ',"' + r[2] + '",' + r[1] + ',X,' + (r[3] == null ? '' : r[3]) + ',,').join('\n') + '\n';
const sofiCsv = (rows) => 'Date,Description,Type,Amount,Current balance,Status\n' + rows.map((r) => r[0] + ',' + r[2] + ',X,' + r[1] + ',' + (r[3] == null ? 0 : r[3]) + ',' + (r[4] || 'Posted')).join('\n') + '\n';
const chaseCardCsv = (rows) => 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n' + rows.map((r) => r[0] + ',' + r[0] + ',' + r[2] + ',Food,Sale,' + r[1] + ',').join('\n') + '\n';
const acct = (id, kind, open) => ({ id, name: id, kind, role: 'none', openingCents: 0, openingDate: open || '2026-01-01', closed: false });
const bankEntry = (n, id, date, cents, text) => ({ id: 'b-' + id + '-' + String(n).padStart(5, '0'), accountId: id, date, amountCents: cents, description: 'nice ' + n, bankText: text, type: 'transaction', source: 'bank' });
const mk = () => ({ schemaVersion: 2, accounts: [acct('vault', 'bank'), acct('flex', 'bank'), acct('funds', 'savings'), acct('cc', 'credit_card'), acct('cc2', 'credit_card'), acct('brex', 'receivable')],
  transactions: [bankEntry(1, 'vault', '2026-11-01', -500, 'SHOP A'), bankEntry(2, 'vault', '2026-11-02', 20000, 'PAYROLL X'), { id: 'h1', accountId: 'vault', date: '2026-11-03', amountCents: -700, description: 'typed by hand', type: 'transaction' }] });
const P = (csvFn, rows) => B.parseBankCsv(csvFn(rows));
const acc = (res, f) => res.accounts.find((a) => a.file === f);
const snap = (x) => JSON.stringify(x);

// ---------- L2 the basics ----------
{
  const data = mk(), before = snap(data);
  const parsed = { vault: P(vaultCsv, [['11/02/2026', 200, 'PAYROLL X'], ['11/01/2026', -5, 'SHOP A'], ['11/04/2026', -12.5, 'SHOP B']]) };
  const r = I.classify(data, parsed), a = acc(r, 'vault');
  check('no errors', r.errors.length === 0, r.errors.join('|'));
  check('two rows already known, one new', a.known === 2 && a.fresh.length === 1 && a.fresh[0].amountCents === -1250 && a.total === 3, snap([a.known, a.fresh.length]));
  check('the span is the file dates', a.from === '2026-11-01' && a.to === '2026-11-04');
  check('the typed entry is not a bank row and is not reported as vanished', a.vanished.length === 0);
  check('new rows come out oldest first even though the file lists newest first', I.classify(data, { vault: P(vaultCsv, [['11/09/2026', -1, 'N1'], ['11/06/2026', -2, 'N2'], ['11/05/2026', -3, 'N3']]) }).accounts[0].fresh.map((x) => x.date).join() === '2026-11-05,2026-11-06,2026-11-09');
  check('new rows keep oldest-first order when the file lists oldest first too', I.classify(data, { vault: P(vaultCsv, [['11/05/2026', -3, 'N3'], ['11/06/2026', -2, 'N2'], ['11/09/2026', -1, 'N1']]) }).accounts[0].fresh.map((x) => x.date).join() === '2026-11-05,2026-11-06,2026-11-09');
  check('classify never changes the data', snap(data) === before);
  check('a file not provided is simply skipped', I.classify(data, { vault: parsed.vault }).accounts.length === 1 && I.classify(data, {}).accounts.length === 0 && I.classify(data, null).accounts.length === 0);
}
// same wording with different spacing and a long text count as the same row
{
  const data = mk(); data.transactions[0].bankText = 'SHOP   A ';
  const r = I.classify(data, { vault: P(vaultCsv, [['11/01/2026', -5, 'SHOP A']]) });
  check('extra spaces do not make a row look new', acc(r, 'vault').known === 1 && acc(r, 'vault').fresh.length === 0);
  const data2 = mk(); data2.transactions[0].amountCents = -501;
  check('a different amount is a new row', acc(I.classify(data2, { vault: P(vaultCsv, [['11/01/2026', -5, 'SHOP A']]) }), 'vault').fresh.length === 1);
  const data3 = mk(); data3.transactions[0].date = '2026-11-02';
  check('a different date is a new row', acc(I.classify(data3, { vault: P(vaultCsv, [['11/01/2026', -5, 'SHOP A']]) }), 'vault').fresh.length === 1);
  const data4 = mk(); data4.transactions[0].bankText = 'SHOP AA';
  check('different bank text is a new row', acc(I.classify(data4, { vault: P(vaultCsv, [['11/01/2026', -5, 'SHOP A']]) }), 'vault').fresh.length === 1);
  const data5 = mk(); data5.transactions[0].accountId = 'flex';
  check('an entry of another account never counts as known', acc(I.classify(data5, { vault: P(vaultCsv, [['11/01/2026', -5, 'SHOP A']]) }), 'vault').fresh.length === 1);
  const data6 = mk(); delete data6.transactions[0].source;
  check('an entry that did not come from the bank never counts as known', acc(I.classify(data6, { vault: P(vaultCsv, [['11/01/2026', -5, 'SHOP A']]) }), 'vault').fresh.length === 1);
  const data7 = mk(); delete data7.transactions[0].bankText; data7.transactions[0].description = 'SHOP A';
  check('without bank text the description is used', acc(I.classify(data7, { vault: P(vaultCsv, [['11/01/2026', -5, 'SHOP A']]) }), 'vault').known === 1);
}
// identical rows are counted one by one
{
  const rows = [['11/01/2026', -5, 'SHOP A'], ['11/01/2026', -5, 'SHOP A'], ['11/01/2026', -5, 'SHOP A']];
  const data = mk();   // tracker has ONE such entry
  const a = acc(I.classify(data, { vault: P(vaultCsv, rows) }), 'vault');
  check('3 identical rows, 1 known: 1 known and 2 new', a.known === 1 && a.fresh.length === 2, snap([a.known, a.fresh.length]));
  data.transactions.push(bankEntry(9, 'vault', '2026-11-01', -500, 'SHOP A'), bankEntry(10, 'vault', '2026-11-01', -500, 'SHOP A'));
  const b = acc(I.classify(data, { vault: P(vaultCsv, rows) }), 'vault');
  check('all 3 known: nothing new', b.known === 3 && b.fresh.length === 0);
  const c = acc(I.classify(data, { vault: P(vaultCsv, rows.slice(0, 2)) }), 'vault');
  check('the file lists 2 but the tracker has 3: one entry the file no longer lists', c.known === 2 && c.vanished.length === 1 && c.vanished[0].id === 'b-vault-00010', snap(c.vanished.map((x) => x.id)));
}
// vanished: only inside the file's own date span
{
  const data = mk(); data.transactions.push(bankEntry(5, 'vault', '2026-06-01', -100, 'OLD ROW'), bankEntry(6, 'vault', '2026-11-03', -300, 'GONE ROW'));
  const a = acc(I.classify(data, { vault: P(vaultCsv, [['11/05/2026', -1, 'NEW'], ['11/01/2026', -5, 'SHOP A']]) }), 'vault');
  check('an old entry before the file starts is not reported', !a.vanished.some((x) => x.id === 'b-vault-00005'));
  check('an entry inside the span that the file lacks is reported', a.vanished.length === 2 && a.vanished.some((x) => x.id === 'b-vault-00006') && a.vanished.some((x) => x.id === 'b-vault-00002'), snap(a.vanished.map((x) => x.id)));
}
// rows before the account starts
{
  const data = mk(); data.accounts[0].openingDate = '2026-11-02';
  const a = acc(I.classify(data, { vault: P(vaultCsv, [['10/30/2026', -1, 'EARLY'], ['11/04/2026', -2, 'LATER']]) }), 'vault');
  check('a row before the start date is set aside, not imported', a.beforeStart.length === 1 && a.fresh.length === 1 && a.fresh[0].amountCents === -200);
  check('a row ON the start date is imported', acc(I.classify(data, { vault: P(vaultCsv, [['11/02/2026', -1, 'ON']]) }), 'vault').fresh.length === 1);
}
// pending rows are counted and skipped
{
  const a = acc(I.classify(mk(), { flex: P(sofiCsv, [['2026-11-05', -3, 'WAITING', 0, 'Pending'], ['2026-11-04', -4, 'DONE', 0, 'Posted']]) }), 'flex');
  check('a pending row is counted and never new', a.pending === 1 && a.total === 1 && a.fresh.length === 1);
}
// cards
{
  const a = acc(I.classify(mk(), { freedom: P(chaseCardCsv, [['11/20/2026', -9, 'SHOP C']]) }), 'freedom');
  check('a card file is classified against the card account', a.accountId === 'cc' && a.fresh.length === 1);
}

// ---------- the files must fit their slot ----------
{
  const wrong = I.classify(mk(), { vault: P(sofiCsv, [['2026-11-04', -4, 'X']]) });
  check('a SoFi file in the VAULT slot is refused by name', wrong.errors.length === 1 && /vault\.csv/.test(wrong.errors[0]) && /wrong file/.test(wrong.errors[0]) && wrong.accounts.length === 0, wrong.errors.join('|'));
  const wrong2 = I.classify(mk(), { savor: P(chaseCardCsv, [['11/20/2026', -9, 'SHOP C']]) });
  check('a Chase card file in the SAVOR slot is refused', wrong2.errors.length === 1 && /savor\.csv/.test(wrong2.errors[0]));
  check('flex and funds both take the SoFi layout', I.classify(mk(), { flex: P(sofiCsv, [['2026-11-04', -4, 'X']]), funds: P(sofiCsv, [['2026-11-04', 4, 'Y']]) }).errors.length === 0);
  const bad = B.parseBankCsv(vaultCsv([['11/02/2026', 200, 'OK']]) + 'CREDIT,13/45/2026,"BAD",1,X,1,,\n');
  const r = I.classify(mk(), { vault: bad });
  check('a file with problem rows is refused, nothing imported', r.errors.length === 1 && /problem row/.test(r.errors[0]) && r.accounts.length === 0);
  check('an unrecognised layout is refused', I.classify(mk(), { vault: B.parseBankCsv('a,b,c\n1,2,3\n') }).errors.length === 1);
  check('an empty file is refused', I.classify(mk(), { vault: B.parseBankCsv('') }).errors.length === 1);
  check('junk in place of a parsed file is refused', I.classify(mk(), { vault: 'nope' }).errors.length === 1 && I.classify(mk(), { vault: {} }).errors.length === 1 && I.classify(mk(), { vault: 5 }).errors.length === 1);
  const d = mk(); d.accounts = d.accounts.filter((x) => x.id !== 'vault');
  check('a missing account is a clear error', /no account "vault"/.test(I.classify(d, { vault: P(vaultCsv, [['11/02/2026', 200, 'OK']]) }).errors[0]));
  const d2 = mk(); d2.accounts[0].closed = true;
  check('a closed account is refused', /closed/.test(I.classify(d2, { vault: P(vaultCsv, [['11/02/2026', 200, 'OK']]) }).errors[0]));
  const two = I.classify(mk(), { vault: bad, flex: P(sofiCsv, [['2026-11-04', -4, 'X']]) });
  check('one bad file does not hide the good ones', two.errors.length === 1 && two.accounts.length === 1 && two.accounts[0].file === 'flex');
}

// ---------- the summary: counts only ----------
{
  const r = I.classify(mk(), { vault: P(vaultCsv, [['11/04/2026', -12.5, 'SECRET SHOP NAME'], ['11/01/2026', -5, 'SHOP A']]) });
  const s = I.summarize(r);
  check('the summary shows the counts', /vault \(vault\): 2 rows/.test(s) && /1 already known, 1 new/.test(s), s);
  check('the summary never shows a description', !/SECRET|SHOP/.test(s));
  check('an error line starts with ERROR', /^ERROR vault\.csv/.test(I.summarize(I.classify(mk(), { vault: 'x' }))));
  check('no files gives a plain line', /No bank files/.test(I.summarize(I.classify(mk(), {}))));
}

// ---------- L3 a real rebuild followed by an import of the SAME files finds nothing new ----------
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bimp-')), w = (n, t) => fs.writeFileSync(path.join(tmp, n), t);
  w('vault.csv', vaultCsv([['11/27/2026', -20, 'Zelle payment to ALEX EXAMPLE 99999999999', 980], ['11/26/2026', -50, 'Payment to Chase card ending in 1111 11/26', 1000], ['11/26/2026', 200, 'PAYROLL EXAMPLE CO', 1050], ['11/26/2026', -50, 'SHOP SAME', 850], ['11/26/2026', -50, 'SHOP SAME', 900]]));
  w('flex.csv', sofiCsv([['2026-11-27', -10, 'SOFI ROW A', 90], ['2026-11-25', 100, 'SOFI ROW B', 100]]));
  w('funds.csv', sofiCsv([['2026-11-26', 300, 'DEP', 300]]));
  w('freedom.csv', chaseCardCsv([['11/20/2026', -30, 'SHOP ONE'], ['11/20/2026', -30, 'SHOP ONE']]));
  w('savor.csv', 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-20,2026-11-21,6344,SHOP TWO,Merchandise,15.00,\n');
  const base = mk(); base.transactions = [];
  const li = D.loadInputs(tmp, { freedom: 6000, savor: 1500 });
  check('L3 setup: the made-up files load', !li.error, li.error);
  const rb = D.rebuild(base, li.inputs);
  const parsed = {};
  for (const [file] of I.FILES) parsed[file] = B.parseBankCsv(fs.readFileSync(path.join(tmp, file + '.csv'), 'utf8'));
  const r = I.classify(rb.data, parsed);
  check('L3 right after a rebuild nothing is new, nothing vanished, nothing set aside', r.errors.length === 0 && r.accounts.length === 5 && r.accounts.every((a) => a.fresh.length === 0 && a.vanished.length === 0 && a.beforeStart.length === 0) && r.accounts.reduce((n, a) => n + a.known, 0) === 11, I.summarize(r));
  // a later download with 2 more rows: only those are new
  w('vault.csv', vaultCsv([['11/30/2026', -9, 'NEW ROW ONE', 971], ['11/29/2026', -8, 'NEW ROW TWO', 980], ['11/27/2026', -20, 'Zelle payment to ALEX EXAMPLE 99999999999', 980], ['11/26/2026', -50, 'Payment to Chase card ending in 1111 11/26', 1000], ['11/26/2026', 200, 'PAYROLL EXAMPLE CO', 1050], ['11/26/2026', -50, 'SHOP SAME', 850], ['11/26/2026', -50, 'SHOP SAME', 900]]));
  const later = { vault: B.parseBankCsv(fs.readFileSync(path.join(tmp, 'vault.csv'), 'utf8')) };
  const r2 = I.classify(rb.data, later), a2 = acc(r2, 'vault');
  check('L3 a later download: only the 2 new rows are new, 5 known', a2.known === 5 && a2.fresh.length === 2 && a2.fresh.map((x) => x.amountCents).sort().join() === '-800,-900', snap([a2.known, a2.fresh.map((x) => x.amountCents)]));
  // the command line prints counts only
  const out = cp.spawnSync(process.execPath, [path.join(__dirname, 'bankimport.js'), (() => { const f = path.join(tmp, 'data.json'); fs.writeFileSync(f, JSON.stringify(rb.data)); return f; })(), tmp], { encoding: 'utf8' });
  check('L3 the command line works and prints counts only', out.status === 0 && /vault \(vault\): 7 rows/.test(out.stdout) && /2 new/.test(out.stdout) && !/SHOP|ALEX|PAYROLL/.test(out.stdout), out.stdout + out.stderr);
  const miss = cp.spawnSync(process.execPath, [path.join(__dirname, 'bankimport.js'), path.join(tmp, 'nope.json'), tmp], { encoding: 'utf8' });
  check('L3 a missing data file is a clear message, not a crash', miss.status === 1 && /Could not read/.test(miss.stdout) && !/at Object|node:internal/.test(miss.stdout + miss.stderr));
  fs.rmSync(tmp, { recursive: true });
}

// ---------- L4 size, speed, order and repeats ----------
{
  const N = 6000, data = mk(); data.transactions = [];
  const rows = [];
  for (let i = 0; i < N; i++) { const day = 1 + (i % 28), m = 1 + (i % 11); rows.push(['0' + (m < 10 ? m : 1) + '/' + String(day).padStart(2, '0') + '/2026', -(1 + (i % 97)), 'SHOP ' + (i % 13)]); }
  const fix = rows.map((r) => [r[0].length === 9 ? '0' + r[0] : r[0], r[1], r[2]]);
  const parsed = { vault: P(vaultCsv, fix) };
  const t0 = Date.now(), r1 = I.classify(data, parsed), ms = Date.now() - t0;
  check('L4 6,000 rows all new, fast', acc(r1, 'vault').fresh.length === parsed.vault.rows.length && ms < 3000, ms + ' ms');
  const want = parsed.vault.rows.length;
  // put half of them in the tracker as known
  parsed.vault.rows.slice(0, want / 2).forEach((x, i) => data.transactions.push(bankEntry(i + 1, 'vault', x.date, x.amountCents, x.description)));
  const r2 = I.classify(data, parsed), a2 = acc(r2, 'vault');
  check('L4 half known, half new, counts add up', a2.known === want / 2 && a2.fresh.length === want / 2 && a2.known + a2.fresh.length === want);
  const shuffled = { vault: Object.assign({}, parsed.vault, { rows: parsed.vault.rows.slice().sort(() => Math.random() - 0.5) }) };
  const a3 = acc(I.classify(data, shuffled), 'vault');
  check('L4 the same counts when the rows come in any order', a3.known === a2.known && a3.fresh.length === a2.fresh.length);
  check('L4 the same input twice gives the same answer', snap(I.classify(data, parsed)) === snap(r2));
  check('L4 100 repeated runs never drift', (() => { const base = I.summarize(r2); for (let i = 0; i < 100; i++) if (I.summarize(I.classify(data, parsed)) !== base) return false; return true; })());
}

// ---------- L5 hostile input ----------
{
  const okParsed = { vault: P(vaultCsv, [['11/02/2026', 200, 'PAYROLL X']]) };
  for (const [name, d] of [['null data', null], ['undefined', undefined], ['a string', 'x'], ['empty object', {}], ['transactions not a list', { accounts: mk().accounts, transactions: 5 }], ['accounts not a list', { accounts: 'x', transactions: [] }]]) {
    let r, threw = false;
    try { r = I.classify(d, okParsed); } catch (e) { threw = true; }
    check('L5 ' + name + ' never crashes', !threw && r && Array.isArray(r.errors) && Array.isArray(r.accounts));
  }
  const d = mk(); d.transactions.push(null, 5, 'x', [], { accountId: 'vault' }, { accountId: 'vault', source: 'bank', amountCents: 'a', date: '2026-11-02' }, { accountId: 'vault', source: 'bank', amountCents: 1.5, date: '2026-11-02' }, { accountId: 'vault', source: 'bank', amountCents: 5, date: 20261102 });
  let threw = false, r; try { r = I.classify(d, okParsed); } catch (e) { threw = true; }
  check('L5 broken entries in the file are ignored, never a crash', !threw && acc(r, 'vault').known === 1 && acc(r, 'vault').fresh.length === 0);
  const huge = mk(); huge.transactions[0].bankText = 'Z'.repeat(100000);
  check('L5 a huge text does not crash', (() => { try { I.classify(huge, okParsed); return true; } catch (e) { return false; } })());
  check('L5 unicode and emoji rows work', acc(I.classify(mk(), { vault: P(vaultCsv, [['11/04/2026', -3, 'CAFÉ ☕ 日本']]) }), 'vault').fresh.length === 1);
  check('L5 a row text with regex symbols and quotes is fine', acc(I.classify(mk(), { vault: P(vaultCsv, [['11/04/2026', -3, 'A+B (C) [D] $E ^F']]) }), 'vault').fresh.length === 1);
  const p = P(vaultCsv, [['11/04/2026', -3, 'X']]); p.skipped = 'oops';
  check('L5 a damaged skipped list does not crash', (() => { try { return acc(I.classify(mk(), { vault: p }), 'vault').pending === 0; } catch (e) { return false; } })());
  check('L5 a fingerprint cannot be fooled by separators in the text', I.fingerprint('a|2026-01-01', '2026-01-02', 1, 'z') !== I.fingerprint('a', '2026-01-01|2026-01-02', 1, 'z') && I.fingerprint('a', '2026-01-01', 1, 'q') !== I.fingerprint('a', '2026-01-01', -1, 'q'));
}

console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);