// Run:  node pageimport.test.js     (needs jsdom)
// The REAL index.html: the preview card for importing bank files. It must never save anything.
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const M = require('./tests/helpers/migrate.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const rd = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
let html = rd('index.html');
for (const f of ['dates.js', 'bills.js', 'core/groceries.js', 'ledger.js', 'v2view.js', 'nicknames.js', 'bankundo.js', 'importview.js', 'settingscheck.js']) html = html.replace('<script src="' + f + '"></script>', () => '<script>' + rd(f) + '</script>');
html = html.replace(/<script[^>]*\bsrc=[^>]*><\/script>/g, '');
const tick = () => new Promise(r => setImmediate(r));
const tx = (accountId, date, amount, balance) => ({ id: accountId + date + amount, accountId, date, description: 'd', amount, balance, type: 'transaction' });
const old = { accounts: {}, settings: {}, paychecks: [], fixedExpenses: [], transactions: [tx('vault', '2026-03-01', 1000, 1000)] };
const v2 = M.convert(old, { today: '2026-10-29' }).data;

async function makePage(file, opts) {
  const o = opts || {};
  const api = { saved: [], runs: [], asked: [], handlers: {}, answer: async () => ({ ok: true, summary: 'SUMMARY <b>x</b>' }), pick: async () => ({ ok: true, folder: 'C:\\bank' }),
    saveData: async (j) => { api.saved.push(j); return { ok: true }; }, flushDone: () => Promise.resolve(), getAppInfo: async () => ({}),
    importChooseFolder: async (s) => { api.asked.push(s); return api.pick(); }, importRun: async (r) => { api.runs.push(r); return api.answer(r); },
    onInitialData: (cb) => { api.handlers.initial = cb; }, onLoadProblem: () => {}, onFlushRequest: () => {} };
  const errors = [];
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errors.push(String(e.message || e).slice(0, 200)));
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, url: 'http://localhost/', beforeParse(w) {
    if (o.folder) w.localStorage.setItem('ft.importFolder', o.folder);
    w.electronAPI = api; w.Chart = class { destroy() {} }; w.Chart.register = () => {}; w.ExcelJS = {};
    w.setTimeout = () => 0; w.clearTimeout = () => {}; w.HTMLCanvasElement.prototype.getContext = () => null; } });
  const w = dom.window; await tick();
  const App = w.eval('App');
  api.handlers.initial({ path: 'C:\\f.json', data: JSON.stringify(file) }); await tick();
  const go = (view) => { App.currentView = view; App.renderCurrentView(); };
  go('inputs');
  const $ = (id) => w.document.getElementById(id);
  const click = async (id) => { $(id).click(); await tick(); await tick(); };
  return { w, App, api, errors, $, go, click };
}

(async () => {
  let p = await makePage(v2);
  check('v2: the card is on the Inputs tab, once', p.w.document.querySelectorAll('#import-card').length === 1);
  p.go('inputs');
  check('drawing the tab again does not double the card', p.w.document.querySelectorAll('#import-card').length === 1);
  check('no folder yet: says so and Check again is off', /No folder/.test(p.$('import-folder').textContent) && p.$('import-check').disabled);

  p.api.pick = async () => ({ ok: false, canceled: true });
  await p.click('import-choose');
  check('cancel does nothing', p.api.runs.length === 0 && p.$('import-result').textContent === '' && /No folder/.test(p.$('import-folder').textContent) && p.w.localStorage.getItem('ft.importFolder') === null);

  p.api.pick = async () => ({ ok: true, folder: 'C:\\bank' });
  p.App.data.settings.hourlyRate = 123.45;   // a setting that is on screen but not yet in the file
  const rawBefore = JSON.stringify(p.App.v2Raw), dataBefore = JSON.stringify(p.App.data);
  await p.click('import-choose');
  check('choosing runs one check on that folder', p.api.runs.length === 1 && p.api.runs[0].folder === 'C:\\bank');
  const r = p.api.runs[0] || {};
  check('it sends the whole v2 file and a plain date, and does not ask for the new data', r.data && r.data.schemaVersion === 2 && Array.isArray(r.data.accounts) && r.data.transactions.length === v2.transactions.length && /^\d{4}-\d\d-\d\d$/.test(r.today) && r.includeData === undefined);
  check('settings as they are on screen are sent along', r.data && r.data.settings.hourlyRate === 123.45);
  check('the answer is shown as plain text, not as HTML', p.$('import-result').textContent === 'SUMMARY <b>x</b>' && !p.$('import-result').querySelector('b'));
  check('the folder is shown and remembered', /C:\\bank/.test(p.$('import-folder').textContent) && p.w.localStorage.getItem('ft.importFolder') === 'C:\\bank' && !p.$('import-check').disabled);
  check('nothing was saved or changed', p.api.saved.length === 0 && JSON.stringify(p.App.v2Raw) === rawBefore && JSON.stringify(p.App.data) === dataBefore && !p.App.dirty);

  await p.click('import-check');
  check('Check again runs again without asking for a folder', p.api.runs.length === 2 && p.api.asked.length === 2);

  p.api.answer = async () => { throw new Error('boom'); };
  await p.click('import-check');
  check('a failed check says why', /could not run: boom/.test(p.$('import-result').textContent));
  p.api.answer = async () => null;
  await p.click('import-check');
  check('an empty answer is reported', /no answer/.test(p.$('import-result').textContent));
  p.api.pick = async () => { throw new Error('nope'); };
  await p.click('import-choose');
  check('a folder window that fails is reported', /could not open: nope/.test(p.$('import-result').textContent));

  // a slow old answer must not replace a newer one
  const waiting = [];
  p.api.answer = () => new Promise(res => waiting.push(res));
  await p.click('import-check'); await p.click('import-check');
  waiting[1]({ summary: 'NEW' }); await tick(); waiting[0]({ summary: 'OLD' }); await tick();
  check('the newest check wins', p.$('import-result').textContent === 'NEW', p.$('import-result').textContent);
  const rows = [{ account: 'VAULT', date: '2026-12-02', description: '<b>Shop</b>', amountCents: -1250, transfer: false }, { account: 'FLEX', date: '2026-12-01', description: 'Move', amountCents: 500, transfer: true }];
  p.api.answer = async () => ({ summary: 'S', newRows: rows });
  await p.click('import-check');
  const det = p.$('import-new').querySelector('details');
  check('new rows: a closed list with the count', !!det && !det.open && det.querySelector('summary').textContent === 'Show the new rows (2)');
  const cells = [...p.$('import-new').querySelectorAll('tr')].slice(1).map(tr => [...tr.children].map(c => c.textContent).join('|'));
  const d = (x) => p.w.FTDates.fmtDate(x);
  check('new rows: account, date, description, signed amount', cells.join(' / ') === 'VAULT|' + d('2026-12-02') + '|<b>Shop</b>|−$12.50 / FLEX|' + d('2026-12-01') + '|Move (transfer)|+$5.00' && !p.$('import-new').querySelector('b'), cells.join(' / '));
  p.api.answer = async () => ({ summary: 'S', newRows: [] });
  await p.click('import-check');
  check('no new rows: no list, and the old one is gone', p.$('import-new').innerHTML === '');
  const item = { type: 'ambiguous', entries: [{ account: 'VAULT', date: '2026-12-08', description: '<b>lunch</b>', amountCents: -2000, fits: [1, 2] }], rows: [{ account: 'VAULT', date: '2026-12-08', description: 'CAFE', amountCents: -2000 }, { account: 'VAULT', date: '2026-12-09', description: 'CAFE', amountCents: -2000 }] };
  p.api.answer = async () => ({ summary: 'S', reviews: [item] });
  await p.click('import-check');
  check('unclear: a button with the count, window closed until asked', p.$('import-open-review').textContent === 'Review unclear entries (1)' && !p.$('import-review'));
  await p.click('import-open-review');
  await p.click('import-open-review');
  const win = p.$('import-review');
  check('unclear: one window', p.w.document.querySelectorAll('#import-review').length === 1 && win.classList.contains('open'));
  check('unclear: reason, your entry and both rows, as plain text', /Several could match/.test(win.textContent) && win.textContent.includes('Yours: VAULT, ' + p.w.FTDates.fmtDate('2026-12-08') + ', −$20.00, <b>lunch</b> (could be bank row 1 or 2)') && win.textContent.includes('Bank row 2: VAULT, ' + p.w.FTDates.fmtDate('2026-12-09') + ', −$20.00, CAFE') && !win.querySelector('b'));
  await p.click('import-review-close');
  check('unclear: Close removes the window', !p.$('import-review'));
  await p.click('import-open-review');
  p.api.answer = async () => ({ summary: 'S', reviews: [] });
  await p.click('import-check');
  check('unclear: a new check closes the window and drops the button', !p.$('import-review') && !p.$('import-open-review'));
  check('nothing was saved by any of this', p.api.saved.length === 0);
  // choosing
  const two = { key: 'K1', type: 'ambiguous', entries: [{ id: 't2', account: 'VAULT', date: '2026-12-08', description: 'lunch', amountCents: -2000, fits: [1, 2] }], rows: item.rows };
  const solo = { key: 'K2', type: 'no-bank-row', entries: [{ id: 't3', account: 'VAULT', date: '2026-12-02', description: 'mystery', amountCents: -9900, fits: [] }], rows: [] };
  const changed = { key: 'K3', type: 'bank-changed', entries: [{ id: 't4', account: 'VAULT', date: '2026-12-02', description: 'x', amountCents: -1, fits: [1] }], rows: [item.rows[0]] };
  p.api.answer = async () => ({ ok: true, summary: 'S', reviews: [two, solo, changed] });
  await p.click('import-check');
  await p.click('import-open-review');
  const sels = () => [...p.$('import-review').querySelectorAll('select.review-pick')];
  const values = (s) => [...s.options].map(o => o.value).join();
  check('choose: the offered actions fit each case', sels().map(values).join(' | ') === ',merge:0,merge:1,different,keep,remove | ,keep,remove | ,merge:0,keep,remove', sels().map(values).join(' | '));
  check('choose: everything starts at Decide later', sels().every(s => s.value === ''));
  sels()[0].value = 'merge:1'; sels()[1].value = 'remove';
  const before = p.api.runs.length;
  await p.click('import-review-apply');
  const sent = p.api.runs[p.api.runs.length - 1].decisions;
  check('choose: the preview runs again with exactly those decisions', p.api.runs.length === before + 1 && JSON.stringify(sent) === JSON.stringify({ K1: [{ typedId: 't2', action: 'merge', rowIndex: 1 }], K2: [{ typedId: 't3', action: 'remove' }] }), JSON.stringify(sent));
  check('choose: window closes, a clear button counts them', !p.$('import-review') && p.$('import-clear').textContent === 'Clear my choices (2)');
  p.api.answer = async () => ({ ok: false, summary: 'WHY NOT', reviews: [] });
  await p.click('import-check');
  check('choose: a refused choice says why and how to get out', p.$('import-result').textContent.startsWith('WHY NOT') && /Clear my choices/.test(p.$('import-result').textContent));
  p.api.answer = async () => ({ ok: true, summary: 'S', reviews: [two] });
  await p.click('import-clear');
  check('choose: clearing sends no decisions and drops the button', JSON.stringify(p.api.runs[p.api.runs.length - 1].decisions) === '{}' && !p.$('import-clear'));
  await p.click('import-open-review'); sels()[0].value = 'keep'; await p.click('import-review-apply');
  p.api.pick = async () => ({ ok: true, folder: 'C:\\other' });
  await p.click('import-choose');
  check('choose: another folder forgets the choices', JSON.stringify(p.api.runs[p.api.runs.length - 1].decisions) === '{}');
  check('choosing saved nothing', p.api.saved.length === 0 && !p.App.dirty);
  // importing for real (the real runner, a made-up folder)
  {
    const R = require('./importrunner'), os = require('os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ftimp-'));
    fs.writeFileSync(path.join(dir, 'vault.csv'), 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,03/05/2026,"SHOP",-20.00,DEBIT_CARD,980.00,,\nCREDIT,03/01/2026,"START",1000.00,ACH_CREDIT,1000.00,,\n');
    const file = Object.assign({}, v2, { importChoices: [], importLog: [], groceries: {}, groceryStores: ['shop'] });
    const q = await makePage(file);
    let order = [], backupOk = true;
    q.api.answer = async (r) => R.run(Object.assign({}, r, { folder: dir }));
    q.api.saveData = async (j) => { order.push('save'); q.api.saved.push(j); return { ok: true }; };
    q.w.electronAPI.importBackup = async () => { order.push('backup'); return backupOk ? { ok: true } : { ok: false, error: 'disk full' }; };
    await q.click('import-choose');
    check('import: offered after a check that would change something', q.$('import-go') && q.$('import-go').textContent === 'Import', q.$('import-result').textContent);
    await q.click('import-go');
    check('import: the first press only asks', q.api.saved.length === 0 && order.length === 0 && /Yes, import/.test(q.$('import-go').textContent));
    backupOk = false; await q.click('import-go'); await tick();
    check('import: no backup, no import', q.api.saved.length === 0 && /backup failed \(disk full\)/.test(q.$('import-result').textContent));
    backupOk = true; order = []; await q.click('import-check');
    q.api.answer = async (r) => Object.assign(R.run(Object.assign({}, r, { folder: dir })), { summary: 'other' });
    await q.click('import-go'); await q.click('import-go'); await tick();
    check('import: stops if things changed since the check', q.api.saved.length === 0 && order.length === 0 && /something changed/.test(q.$('import-result').textContent));
    q.api.answer = async (r) => R.run(Object.assign({}, r, { folder: dir }));
    await q.click('import-check'); await q.click('import-go'); await q.click('import-go'); await tick(); await tick();
    check('groceries: the import saves the filled month', (JSON.parse(q.api.saved[q.api.saved.length - 1] || '{}').groceries || {})['2026-03'] === 20 && q.App.data.groceries['2026-03'] === 20);
    const written = q.api.saved.length ? JSON.parse(q.api.saved[0]) : {};
    check('import: backup first, then one save with the new row and the undo record', order.join() === 'backup,save' && written.transactions.length === v2.transactions.length + 1 && written.importLog.length === 1 && written.schemaVersion === 2, order.join());
    check('import: the app now holds the imported file', q.App.v2Raw.transactions.length === v2.transactions.length + 1 && q.App.v2Raw.importLog.length === 1);
    q.App.data.importLog = []; q.App.data.importChoices = [{ stale: true }];
    const again = q.App.v2WithExtras(q.App.v2Raw);
    check('a stale copy on the page can never overwrite the undo record or the choices', again.importLog.length === 1 && again.importChoices.length === 0);
    await q.click('import-check');
    check('import: checking again finds nothing to do and offers no button', !q.$('import-go') && /nothing would change/.test(q.$('import-result').textContent), q.$('import-result').textContent);
    // undo
    q.go('inputs');
    check('undo: offered with what the import added', q.$('import-undo-go') && /^Undo last import \(.*: 1 entry added\)$/.test(q.$('import-undo-go').textContent), q.$('import-undo-go') && q.$('import-undo-go').textContent);
    order = []; q.api.saved.length = 0;
    await q.click('import-undo-go');
    check('undo: the first press only asks', order.length === 0 && /Yes, undo/.test(q.$('import-undo-go').textContent));
    backupOk = false; await q.click('import-undo-go'); await tick();
    check('undo: no backup, no undo', q.api.saved.length === 0 && /backup failed/.test(q.$('import-result').textContent) && /^Undo last import/.test(q.$('import-undo-go').textContent) && !q.$('import-undo-go').disabled);
    backupOk = true; order = [];
    await q.click('import-undo-go'); await q.click('import-undo-go'); await tick(); await tick();
    check('undo: backup, one save, back to before, and no more undo', order.join() === 'backup,save' && q.App.v2Raw.transactions.length === v2.transactions.length && q.App.v2Raw.importLog.length === 0 && !q.$('import-undo-go'), order.join());
    check('groceries: undo takes the month back out', !('2026-03' in q.App.data.groceries));
    check('import: no page errors', q.errors.length === 0, q.errors.join(' | '));
    fs.rmSync(dir, { recursive: true });
  }

  // the plain-language report
  const acc = (id, o) => Object.assign({ accountId: id, added: 0, merged: 0, reworded: 0, removed: 0, held: 0 }, o);
  const full = { ok: true, changed: true, summary: 'RAW <i>', accounts: [acc('vault', { added: 2, held: 1 }), acc('flex', { added: 1 }), acc('cc', {})],
    balance: { accounts: [{ accountId: 'vault', status: 'skipped' }, { accountId: 'flex', status: 'ok' }] }, warnings: ['<b>careful</b>'], open: [1], linked: 2, waiting: 0, files: [{ file: 'funds', status: 'missing' }] };
  p.api.answer = async () => full;
  await p.click('import-check');
  const box = p.$('import-result'), name = (id) => p.App.acctName(id, id);
  const table = () => [...p.$('import-accounts').querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent).join('|')).join(' / ');
  check('report: headline counts the new entries', box.firstChild.textContent === '3 new entries ready to import', box.firstChild.textContent);
  check('report: one row per account, only the columns that matter', table() === 'Account|New|Waiting for you|Balance / ' + name('vault') + '|2|1|Not checked yet / ' + name('flex') + '|1|0|✓ Matches the bank / ' + name('cc') + '|0|0|—', table());
  check('report: notes in plain words', box.textContent.includes('1 entry needs your choice') && box.textContent.includes('2 transfers between your accounts linked') && box.textContent.includes('Not in this folder: funds.csv') && box.textContent.includes('⚠ <b>careful</b>') && !box.querySelector('b') && !box.querySelector('i'));
  check('report: the old text is tucked away, closed', !p.$('import-details').open && p.$('import-details').querySelector('pre').textContent === 'RAW <i>');
  p.api.answer = async () => Object.assign({}, full, { changed: false, accounts: [acc('vault', {})], balance: { accounts: [{ accountId: 'vault', status: 'mismatch' }] }, warnings: [], open: [], linked: 0, files: [] });
  await p.click('import-check');
  check('report: up to date, and a mismatch is flagged', /up to date/.test(box.firstChild.textContent) && /Does not match/.test(table()) && !/your choice/.test(box.textContent));
  // what the card app says you owe
  {
    const file = JSON.parse(JSON.stringify(v2));
    for (const [id, name] of [['cc', 'FREEDOM'], ['cc2', 'SAVOR']]) if (!file.accounts.some(a => a.id === id)) file.accounts.push({ id, name, kind: 'credit_card', role: 'none', openingCents: 0, openingDate: '2026-01-01', closed: false });
    const q = await makePage(file, { folder: 'C:\\bank' });
    const type = async (id, v) => { const i = q.$('import-owed-' + id); i.value = v; i.dispatchEvent(new q.w.Event('change')); await tick(); await tick(); };
    check('card boxes: one for each open card, empty', !!q.$('import-owed-cc') && !!q.$('import-owed-cc2') && q.$('import-owed-cc').value === '' && q.api.runs.length === 0);
    await q.click('import-check');
    check('card boxes: empty boxes send nothing', JSON.stringify(q.api.runs[0].cardOwed) === '{}');
    await type('cc', '$1,234.50'); await type('cc2', '-7');
    const last = q.api.runs[q.api.runs.length - 1].cardOwed;
    check('card boxes: typing checks again, in cents', last.cc === 123450 && last.cc2 === -700, JSON.stringify(last));
    q.api.answer = async () => ({ ok: true, changed: true, summary: 'S', accounts: [{ accountId: 'cc', added: 0 }], balance: { accounts: [{ accountId: 'cc', kind: 'card', status: 'mismatch', first: { ledgerCents: 5000, bankCents: 123450 } }] }, warnings: ['balance check: freedom (cc): the ledger says you owe $50.00 but you said $1,234.50', 'other warning'] });
    q.w.electronAPI.importBackup = async () => ({ ok: true });
    await q.click('import-check');
    check('card boxes: a mismatch is explained with both amounts', q.$('import-result').textContent.includes('Copper would show $50.00 owed, you typed $1234.50') && /Does not match/.test(q.$('import-result').textContent), q.$('import-result').textContent);
    check('card boxes: said once, other warnings stay', !/but you said/.test(q.$('import-details').previousSibling.textContent + [...q.$('import-result').children].filter(n => n.id !== 'import-details').map(n => n.textContent).join()) && q.$('import-result').textContent.includes('other warning'));
    await type('cc', 'abc');
    check('card boxes: text that is not an amount is refused, and Import is not offered', /Type a plain amount for /.test(q.$('import-result').textContent) && !q.$('import-go') && !('cc' in q.api.runs[q.api.runs.length - 1].cardOwed));
    check('card boxes: nothing saved, no errors', q.api.saved.length === 0 && q.errors.length === 0, q.errors.join());
  }

  // remembered choices
  {
    const id = v2.transactions[0].id;
    const file = Object.assign({}, v2, { importChoices: [{ id: 'ic-1', kind: 'keep', typedId: id }, { id: 'ic-2', kind: 'different', typedId: 'gone', rowKey: JSON.stringify(['vault', '2026-03-09', -100, '<b>cafe</b>']) }] });
    const q = await makePage(file);
    const det = () => q.$('import-remembered').querySelector('details');
    const lines = () => [...det().querySelectorAll('tr')].map(tr => tr.children[0].textContent + '|' + tr.children[1].textContent);
    check('remembered: a closed list with the count', det() && !det().open && det().querySelector('summary').textContent === 'Remembered choices (2)');
    check('remembered: what, and about which entry, as plain text', lines()[0] === 'Keep mine, it is real|' + q.w.FTDates.fmtDate('2026-03-01') + ', +$1000.00, d' && lines()[1].includes('no longer there (bank row: ') && lines()[1].includes('<b>cafe</b>') && !det().querySelector('b'), lines().join(' / '));
    det().querySelector('.remembered-remove').click(); await tick(); await tick();
    const written = q.api.saved.length ? JSON.parse(q.api.saved[0]) : {};
    check('remembered: Remove saves the file without that one only', q.api.saved.length === 1 && written.importChoices.map(c => c.id).join() === 'ic-2' && written.transactions.length === v2.transactions.length && det().querySelector('summary').textContent === 'Remembered choices (1)');
    q.api.saveData = async () => ({ ok: false, error: 'locked' });
    det().querySelector('.remembered-remove').click(); await tick(); await tick();
    check('remembered: a failed save keeps it', q.App.v2Raw.importChoices.length === 1 && !det().querySelector('.remembered-remove').disabled && q.errors.length === 0);
  }
  check('nothing remembered: no list', p.$('import-remembered') && p.$('import-remembered').innerHTML === '');

  p.go('dashboard');
  check('the card is only on the Inputs tab', !p.$('import-card'));
  check('no page errors', p.errors.length === 0, p.errors.join(' | '));

  p = await makePage(v2, { folder: 'D:\\saved' });
  check('the last folder is remembered next time', /D:\\saved/.test(p.$('import-folder').textContent) && !p.$('import-check').disabled && p.api.runs.length === 0);
  p.api.pick = async () => ({ ok: false, canceled: true });
  await p.click('import-choose');
  check('the folder window starts in the last folder', p.api.asked[0] === 'D:\\saved');

  p = await makePage(old);
  check('old-format files get no card', !p.$('import-card') && !!p.$('txn-amount'));

  console.log(passed + '/' + (passed + failed) + ' passed');
  process.exit(failed ? 1 : 0);
})();