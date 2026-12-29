// Run:  node pageimport.test.js     (needs jsdom)
// The REAL index.html: the preview card for importing bank files. It must never save anything.
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const M = require('./migrate.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const rd = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
let html = rd('index.html');
for (const f of ['dates.js', 'bills.js', 'ledger.js', 'v2view.js', 'nicknames.js', 'importview.js', 'settingscheck.js']) html = html.replace('<script src="' + f + '"></script>', () => '<script>' + rd(f) + '</script>');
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
  check('new rows: account, date, description, signed amount', cells.join(' / ') === 'VAULT|2026-12-02|<b>Shop</b>|−$12.50 / FLEX|2026-12-01|Move (transfer)|+$5.00' && !p.$('import-new').querySelector('b'), cells.join(' / '));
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
  check('unclear: reason, your entry and both rows, as plain text', /Several could match/.test(win.textContent) && win.textContent.includes('Yours: VAULT, 2026-12-08, −$20.00, <b>lunch</b> (could be bank row 1 or 2)') && win.textContent.includes('Bank row 2: VAULT, 2026-12-09, −$20.00, CAFE') && !win.querySelector('b'));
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