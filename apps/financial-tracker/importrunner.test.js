// Run:  node importrunner.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const R = require('./importrunner.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'importrunner.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------- L1 static ----------
check('L1 only reads: no write, delete, rename or copy of any kind', !/writeFile|appendFile|unlink|rename|rmSync|rmdir|mkdir|createWriteStream|copyFile|truncate/.test(src));
check('L1 never reads the clock or the network', !/new Date|Date\.now|http|require\('net'\)/.test(src));
check('L1 no personal names in the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra/i.test(src));

// ---------- fixtures (made-up) ----------
const vaultCsv = (rows) => 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n' + rows.map((r) => (r[1] < 0 ? 'DEBIT' : 'CREDIT') + ',' + r[0] + ',"' + r[2] + '",' + r[1] + ',X,' + (r[3] == null ? '' : r[3]) + ',,').join('\n') + '\n';
const sofiCsv = (rows) => 'Date,Description,Type,Amount,Current balance,Status\n' + rows.map((r) => r[0] + ',' + r[2] + ',X,' + r[1] + ',' + (r[3] == null ? 0 : r[3]) + ',Posted').join('\n') + '\n';
const acct = (id, kind) => ({ id, name: id, kind, role: { vault: 'vault', flex: 'flex', funds: 'funds' }[id] || 'none', openingCents: 0, openingDate: '2026-01-01', closed: false });
const bk = (n, id, date, cents, text) => ({ id: 'b-' + id + '-' + String(n).padStart(5, '0'), accountId: id, date, amountCents: cents, description: text, bankText: text, type: 'transaction', source: 'bank' });
const mk = () => ({ schemaVersion: 2, accounts: [acct('vault', 'bank'), acct('flex', 'bank'), acct('funds', 'savings'), acct('cc', 'credit_card'), acct('cc2', 'credit_card'), acct('brex', 'receivable')], transactions: [bk(1, 'vault', '2026-11-01', -777, 'FILLER'), bk(2, 'vault', '2026-11-30', -888, 'LATE')] });
const TODAY = '2026-12-20';
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'irun-'));
const w = (d, n, t) => fs.writeFileSync(path.join(d, n), t);
const fillRows = [['11/30/2026', -8.88, 'LATE'], ['11/01/2026', -7.77, 'FILLER']];
const hashDir = (d) => crypto.createHash('sha256').update(fs.readdirSync(d).sort().map((n) => n + ':' + fs.readFileSync(path.join(d, n))).join('|')).digest('hex');
const snap = (x) => JSON.stringify(x);

// ---------- L2 reading the folder ----------
{
  const d = tmpDir();
  w(d, 'vault.csv', vaultCsv([['11/05/2026', -12.5, 'SHOP A']].concat(fillRows)));
  w(d, 'flex.csv', sofiCsv([['2026-11-04', -4, 'SOFI A']]));
  const rf = R.readFolder(d);
  check('readFolder: found files are parsed, missing ones are listed as missing', rf.errors.length === 0 && rf.files.length === 5 && rf.files.find((f) => f.file === 'vault').status === 'found' && rf.files.find((f) => f.file === 'vault').rows === 3 && rf.files.find((f) => f.file === 'flex').rows === 1 && ['funds', 'freedom', 'savor'].every((n) => rf.files.find((f) => f.file === n).status === 'missing'), snap(rf.files));
  check('readFolder: only the found files are in parsed', Object.keys(rf.parsed).sort().join() === 'flex,vault');
  check('readFolder: the layout and problem count are reported', rf.files.find((f) => f.file === 'vault').layout === 'chase_checking' && rf.files.find((f) => f.file === 'vault').problems === 0 && rf.files.find((f) => f.file === 'flex').layout === 'sofi');
  check('readFolder: problem rows are counted', (() => { const d2 = tmpDir(); w(d2, 'vault.csv', vaultCsv([['11/05/2026', -1, 'X']]) + 'CREDIT,13/45/2026,"BAD",1,X,1,,\n'); const r = R.readFolder(d2); fs.rmSync(d2, { recursive: true }); return r.files.find((f) => f.file === 'vault').problems === 1; })());
  const before = hashDir(d);
  R.readFolder(d); R.run({ folder: d, data: mk(), today: TODAY });
  check('reading and running never change a single byte in the folder', hashDir(d) === before);
  fs.rmSync(d, { recursive: true });
}
// folder problems
{
  check('no folder, a number, null: a clear error each', R.readFolder('').errors[0] === 'no folder was chosen' && R.readFolder(5).errors[0] === 'no folder was chosen' && R.readFolder(null).errors.length === 1 && R.readFolder(undefined).errors.length === 1);
  check('a folder that does not exist', R.readFolder(path.join(os.tmpdir(), 'no-such-folder-xyz')).errors[0] === 'that folder cannot be read');
  const d = tmpDir(); w(d, 'afile.txt', 'x');
  check('a file instead of a folder', R.readFolder(path.join(d, 'afile.txt')).errors[0] === 'that is not a folder');
  const e = R.run({ folder: d, data: mk(), today: TODAY });
  check('an empty folder: a clear message naming the five files, and the usual answer shape', !e.ok && /none of the five bank files/.test(e.errors[0]) && Array.isArray(e.files) && e.files.length === 5 && /^ERROR /.test(e.summary) && e.data === undefined && e.balance === null);
  fs.mkdirSync(path.join(d, 'vault.csv'));
  check('a FOLDER named vault.csv is not a file: it counts as missing', R.readFolder(d).files.find((f) => f.file === 'vault').status === 'missing');
  fs.rmSync(d, { recursive: true });
  const big = tmpDir(); w(big, 'vault.csv', 'x'.repeat(2000));
  const rb = R.readFolder(big, 1000);
  check('a file over the size limit is refused by name and not read', rb.errors.length === 1 && /vault\.csv is too big/.test(rb.errors[0]) && rb.files[0].status === 'too big' && !rb.parsed.vault);
  check('the limit is generous by default (20 MB) and a bad limit falls back to it', R.MAX_FILE_BYTES === 20 * 1024 * 1024 && R.readFolder(big, -5).errors.length === 0 && R.readFolder(big, 'x').errors.length === 0);
  const exact = tmpDir(); w(exact, 'vault.csv', 'x'.repeat(1000));
  check('a file exactly at the limit is accepted, one byte more is refused', R.readFolder(exact, 1000).errors.length === 0 && (() => { w(exact, 'vault.csv', 'x'.repeat(1001)); return R.readFolder(exact, 1000).errors.length === 1; })());
  const orig = fs.readFileSync; let rd;
  fs.readFileSync = function (p) { if (String(p).endsWith('vault.csv')) throw new Error('disk trouble'); return orig.apply(fs, arguments); };
  try { rd = R.readFolder(exact); } finally { fs.readFileSync = orig; }
  check('a file that cannot be read is reported by name, the others are still tried', rd.errors.length === 1 && /vault\.csv could not be read/.test(rd.errors[0]) && rd.files.find((f) => f.file === 'vault').status === 'unreadable' && rd.files.length === 5);
  fs.rmSync(exact, { recursive: true });
  const two = tmpDir(); w(two, 'vault.csv', 'x'.repeat(2000)); w(two, 'flex.csv', sofiCsv([['2026-11-04', -4, 'S']]));
  const stop = R.run({ folder: two, data: mk(), today: TODAY, maxBytes: 1000 });
  check('run: one unreadable or too-big file stops the whole run, even when another file is fine', !stop.ok && /vault\.csv is too big/.test(stop.errors[0]) && stop.changed === false && stop.data === undefined);
  fs.rmSync(two, { recursive: true });
  fs.rmSync(big, { recursive: true });
}
// running
{
  const d = tmpDir();
  w(d, 'vault.csv', vaultCsv([['11/05/2026', -12.5, 'SHOP A WEB ID: 123456789'], ['11/03/2026', -3, 'SHOP B']].concat(fillRows)));
  const data = mk(), before = snap(data);
  const r = R.run({ folder: d, data, today: TODAY });
  check('run: a preview of one file: 2 rows would be added, nothing is saved', r.ok && r.changed && r.accounts.length === 1 && r.accounts[0].added === 2 && r.accounts[0].known === 2 && snap(data) === before);
  check('run: the new data is left out of a preview', r.data === undefined && r.log && r.log.added.length === 2);
  const full = R.run({ folder: d, data, today: TODAY, includeData: true });
  check('run: includeData brings the new data back, valid, with the 2 new entries', full.ok && full.data.transactions.length === 4 && L.validate(full.data).length === 0);
  check('run: the answer carries the file list and the summary text, counts only', r.files.length === 5 && /vault \(vault\): 4 rows in the file - 2 already known, 2 added/.test(r.summary) && !/SHOP/.test(r.summary), r.summary);
  check('run: the whole answer survives JSON (it travels between the processes)', snap(JSON.parse(snap(r))) === snap(r) && snap(JSON.parse(snap(full))) === snap(full));
  check('run: the balance result is there', r.balance && Array.isArray(r.balance.accounts) && Array.isArray(r.balanceLines));
  const again = R.run({ folder: d, data: full.data, today: TODAY });
  check('run: the same files again change nothing', again.ok && !again.changed);
  const bad = R.run({ folder: d, data, today: 'tomorrow' });
  check('run: a bad date is a clear error and the answer shape is intact', !bad.ok && /valid date/.test(bad.errors[0]) && bad.data === undefined && Array.isArray(bad.files));
  check('run: not a tracker file is refused', !R.run({ folder: d, data: null, today: TODAY }).ok && !R.run({ folder: d, data: {}, today: TODAY }).ok && !R.run({ folder: d, today: TODAY }).ok);
  check('run: junk options never crash', [null, undefined, 'x', 5, [], {}].every((j) => { try { const x = R.run(j); return x && x.ok === false && Array.isArray(x.errors); } catch (e) { return false; } }));
  check('run: decisions that are not an object are refused', !R.run({ folder: d, data, today: TODAY, decisions: [1] }).ok);
  check('run: a decision for an item that is not there is refused and nothing changes', (() => { const x = R.run({ folder: d, data, today: TODAY, decisions: { nope: [] } }); return !x.ok && x.changed === false; })());
  const wrong = tmpDir(); w(wrong, 'vault.csv', sofiCsv([['2026-11-04', -4, 'X']]));
  const wr = R.run({ folder: wrong, data, today: TODAY });
  check('run: a file in the wrong slot is refused by name', !wr.ok && /vault\.csv/.test(wr.errors[0]) && wr.files[0].status === 'found');
  fs.rmSync(wrong, { recursive: true });
  const cc = mk(); cc.transactions.push(bk(1, 'cc', '2026-11-01', -777, 'FILLER'), bk(2, 'cc', '2026-11-30', -888, 'LATE'));
  const cd = tmpDir(); w(cd, 'freedom.csv', 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/30/2026,11/30/2026,LATE,Food,Sale,-8.88,\n11/05/2026,11/05/2026,SHOP,Food,Sale,-30,\n11/01/2026,11/01/2026,FILLER,Food,Sale,-7.77,\n');
  const co = R.run({ folder: cd, data: cc, today: TODAY, cardOwed: { cc: 3000 + 777 + 888 } });
  check('run: the optional card amount reaches the balance check', co.ok && co.balance.accounts.length === 1 && co.balance.accounts[0].accountId === 'cc' && co.balance.accounts[0].status === 'ok', snap(co.balanceLines));
  fs.rmSync(cd, { recursive: true });
  fs.rmSync(d, { recursive: true });
}

// ---------- L4 size and speed ----------
{
  const d = tmpDir(), N = 3000, rows = [];
  for (let i = 0; i < N; i++) rows.push([String(1 + (i % 9)).padStart(2, '0') + '/' + String(1 + (i % 28)).padStart(2, '0') + '/2026', -(1 + (i % 97)), 'SHOP ' + (i % 13) + ' ' + i]);
  w(d, 'vault.csv', vaultCsv(rows.concat([['11/30/2026', -8.88, 'LATE'], ['01/01/2026', -7.77, 'FILLER']])));
  const data = mk(); data.transactions = [bk(1, 'vault', '2026-01-01', -777, 'FILLER'), bk(2, 'vault', '2026-11-30', -888, 'LATE')];
  const t0 = Date.now(), r = R.run({ folder: d, data, today: TODAY }), ms = Date.now() - t0;
  check('L4 a 3,000-row file is read and previewed, fast', r.ok && r.accounts[0].added === N && ms < 10000, ms + ' ms');
  check('L4 the same input twice gives the same answer', snap(R.run({ folder: d, data, today: TODAY }).accounts) === snap(r.accounts));
  check('L4 100 reads of a small folder never drift', (() => { const s = tmpDir(); w(s, 'vault.csv', vaultCsv([['11/05/2026', -1, 'X']].concat(fillRows))); const base = snap(R.readFolder(s).files); for (let i = 0; i < 100; i++) if (snap(R.readFolder(s).files) !== base) { fs.rmSync(s, { recursive: true }); return false; } fs.rmSync(s, { recursive: true }); return true; })());
  fs.rmSync(d, { recursive: true });
}

// ---------- L5 hostile files ----------
{
  const d = tmpDir();
  const tryFile = (name, content) => { w(d, 'vault.csv', content); let r, threw = false; try { r = R.run({ folder: d, data: mk(), today: TODAY }); } catch (e) { threw = true; } return { r, threw }; };
  for (const [name, content] of [['empty', ''], ['only a header', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n'], ['binary garbage', Buffer.from([0, 255, 1, 254, 2, 253, 10, 13, 0])], ['one huge line', 'x'.repeat(500000)], ['a BOM and CRLF line ends', '\uFEFF' + vaultCsv([['11/05/2026', -1, 'X']].concat(fillRows)).replace(/\n/g, '\r\n')], ['emoji and unicode', vaultCsv([['11/05/2026', -1, 'CAFÉ ☕ 日本']].concat(fillRows))], ['quotes and commas', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,11/05/2026,"A ""quoted"", comma",-1,X,,,\n']]) {
    const x = tryFile(name, content);
    check('L5 ' + name + ': no crash, and the answer has the usual shape', !x.threw && x.r && typeof x.r.ok === 'boolean' && Array.isArray(x.r.errors) && Array.isArray(x.r.files) && typeof x.r.summary === 'string', x.threw ? 'threw' : '');
  }
  const bom = tryFile('bom', '\uFEFF' + vaultCsv([['11/05/2026', -1, 'X']].concat(fillRows)).replace(/\n/g, '\r\n'));
  check('L5 a file with a BOM and CRLF line ends is read like any other', bom.r.ok && bom.r.accounts[0].added === 1, snap(bom.r.errors));
  const uni = tryFile('uni', vaultCsv([['11/05/2026', -1, 'CAFÉ ☕ 日本']].concat(fillRows)));
  check('L5 unicode rows import', uni.r.ok && uni.r.accounts[0].added === 1);
  fs.rmSync(d, { recursive: true });
}

// ---------- the new-rows list ----------
{
  const d = tmpDir();
  w(d, 'vault.csv', vaultCsv([['11/05/2026', -12.5, 'SHOP A'], ['11/07/2026', 3, 'SHOP B']].concat(fillRows)));
  w(d, 'flex.csv', sofiCsv([['2026-11-04', -4, 'SOFI A']]));
  const data = mk(), before = snap(data);
  const r = R.run({ folder: d, data, today: TODAY });
  const n = r.newRows;
  check('newRows: one per added entry, accounts in file order, newest first', n.length === 3 && n.map((x) => x.account + ' ' + x.date).join('|') === 'vault 2026-11-07|vault 2026-11-05|flex 2026-11-04', snap(n));
  check('newRows: description and signed cents', n[0].amountCents === 300 && n[1].amountCents === -1250 && /shop a/i.test(n[1].description) && n[0].transfer === false, snap(n));
  check('newRows: no data in the answer and the input is untouched', r.data === undefined && snap(data) === before);
  w(d, 'vault.csv', vaultCsv([['11/10/2026', -100, 'SoFi Bank TRANSFER']].concat(fillRows)));
  w(d, 'flex.csv', sofiCsv([['2026-11-10', 100, 'JPMORGAN CHASE']]));
  const t = R.run({ folder: d, data: mk(), today: TODAY }).newRows;
  check('newRows: both halves of a new transfer are marked', t.length === 2 && t.every((x) => x.transfer === true), snap(t));
  w(d, 'vault.csv', vaultCsv(fillRows)); fs.unlinkSync(path.join(d, 'flex.csv'));
  check('newRows: empty when nothing is new', snap(R.run({ folder: d, data: mk(), today: TODAY }).newRows) === '[]');
  check('newRows: empty when the import cannot run', (R.run({ folder: d, data: null, today: TODAY }).newRows || []).length === 0);
  fs.rmSync(d, { recursive: true });
}

// ---------- the unclear items ----------
{
  const d = tmpDir();
  const typed = (id, date, cents) => ({ id, accountId: 'vault', date, amountCents: cents, description: 'typed ' + id, type: 'transaction' });
  const data = mk(); data.transactions.push(typed('t1', '2026-11-05', -5400), typed('t2', '2026-11-08', -2000), typed('t3', '2026-11-03', -9900));
  w(d, 'vault.csv', vaultCsv([['11/30/2026', -8.88, 'LATE'], ['11/09/2026', -20, 'CAFE B'], ['11/08/2026', -20, 'CAFE A'], ['11/06/2026', -45, 'MARKET'], ['11/01/2026', -7.77, 'FILLER']]));
  const r = R.run({ folder: d, data, today: TODAY }), v = r.reviews;
  check('reviews: one of each kind', v.map((x) => x.type).sort().join() === 'ambiguous,near-miss,no-bank-row', snap(v));
  const amb = v.find((x) => x.type === 'ambiguous'), near = v.find((x) => x.type === 'near-miss'), none = v.find((x) => x.type === 'no-bank-row');
  check('reviews: your entry, the rows and which fit', amb.entries[0].description === 'typed t2' && amb.entries[0].amountCents === -2000 && amb.entries[0].account === 'vault' && amb.entries[0].fits.join() === '1,2' && amb.rows.length === 2 && amb.rows.every((x) => x.account === 'vault' && x.amountCents === -2000 && /^CAFE/.test(x.description)), snap(amb));
  check('reviews: a near miss shows the bank amount', near.entries[0].fits.join() === '1' && near.rows[0].amountCents === -4500 && near.entries[0].amountCents === -5400, snap(near));
  check('reviews: nothing at the bank has no rows', none.rows.length === 0 && none.entries[0].fits.length === 0);
  check('reviews: each item and entry can be pointed at', v.every((x) => typeof x.key === 'string' && x.key) && amb.entries[0].id === 't2');
  const done = R.run({ folder: d, data, today: TODAY, decisions: { [amb.key]: [{ typedId: 't2', action: 'merge', rowIndex: 1 }], [none.key]: [{ typedId: 't3', action: 'remove' }] } });
  check('reviews: decided items leave the list, the rest stay', done.ok === true && done.reviews.map((x) => x.type).join() === 'near-miss', snap(done.errors));
  const bad = R.run({ folder: d, data, today: TODAY, decisions: { [amb.key]: [{ typedId: 't2', action: 'merge', rowIndex: 7 }] } });
  check('reviews: a choice that does not fit is refused with the reason', bad.ok === false && /does not fit/.test(bad.summary), snap(bad.summary));
  check('reviews: the engine items are not sent to the page', r.items === undefined && r.data === undefined);
  check('reviews: empty when the import cannot run', (R.run({ folder: d, data: null, today: TODAY }).reviews || []).length === 0);
  fs.rmSync(d, { recursive: true });
}

console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);