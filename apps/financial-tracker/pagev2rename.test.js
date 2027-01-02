// Run:  node pagev2rename.test.js     (needs jsdom, like renderer.test.js)
// The REAL index.html in a simulated browser: renaming entries in the Ledgers table on a v2 file.
// Double-click, Enter saves, Escape / clicking away cancels, transfers rename both sides,
// the original text shows on hover, descriptions are shown as plain text (never as HTML).
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const M = require('./tests/helpers/migrate.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const rd = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
let html = rd('index.html');
for (const f of ['dates.js', 'bills.js', 'core/groceries.js', 'ledger.js', 'v2view.js', 'nicknames.js', 'settingscheck.js']) html = html.replace('<script src="' + f + '"></script>', () => '<script>' + rd(f) + '</script>');
html = html.replace(/<script[^>]*\bsrc=[^>]*><\/script>/g, '');
const tick = () => new Promise(r => setImmediate(r));
const tx = (accountId, date, amount, balance, extra) => Object.assign({ id: accountId + '-' + date + '-' + amount, accountId, date, description: 'd ' + date + ' ' + amount, amount, balance, type: 'transaction' }, extra || {});
const old = { accounts: {}, settings: {}, paychecks: [], fixedExpenses: [], transactions: [ tx('vault', '2026-03-01', 1000, 1000), tx('vault', '2026-03-02', -100, 950), tx('cc', '2026-03-03', 40, 40) ] };
const v2 = M.convert(old, { today: '2026-10-29' }).data;
v2.transactions.push(
  { id: 'bank1', accountId: 'vault', date: '2026-04-01', description: 'Coffee Shop', bankText: 'COFFEE SHOP #123 ref 77', amountCents: -450, type: 'transaction' },
  { id: 'evil1', accountId: 'vault', date: '2026-04-02', description: '<img src=x onerror=window.__pwned=1>', amountCents: -100, type: 'transaction' },
  { id: 'mig1', accountId: 'vault', date: '2026-04-03', description: '<b>migration text</b>', amountCents: 25, type: 'migration_adjustment' });
const withT = L.addTransfer(v2, { fromId: 'vault', toId: 'flex', amountCents: 2000, date: '2026-04-05', description: 'move money', makeId: ((n) => () => 'xf' + (++n))(0) }).data;
const v2file = withT;
const hand = v2file.transactions.find(t => t.accountId === 'vault' && t.description.startsWith('d 2026-03-01'));
const halves = v2file.transactions.filter(t => t.id === 'xf1' || t.id === 'xf2');

function makePage() {
  const timers = new Map(); let tid = 1; const errors = [];
  const api = { saved: [], handlers: {}, saveResult: () => ({ ok: true }), saveData: async (j) => { api.saved.push(j); const r = api.saveResult(j); if (r instanceof Error) throw r; return r; }, createNewFile: async () => ({ ok: true }), loadFile: async () => ({ ok: false, canceled: true }), importFile: async () => ({ ok: false }), openBackupsFolder: async () => '', getAppInfo: async () => ({}), openExternal: async () => {}, flushDone: () => Promise.resolve(),
    onInitialData: (cb) => { api.handlers.initial = cb; }, onLoadProblem: (cb) => { api.handlers.problem = cb; }, onFlushRequest: (cb) => { api.handlers.flush = cb; } };
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errors.push(String(e.message || e).slice(0, 200)));
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, url: 'http://localhost/', beforeParse(w) {
    w.electronAPI = api; w.Chart = class { constructor() {} destroy() {} update() {} }; w.Chart.register = () => {}; w.ExcelJS = {};
    w.confirm = () => true;
    w.setTimeout = (fn, ms) => { const id = tid++; timers.set(id, { fn, ms }); return id; }; w.clearTimeout = (id) => { timers.delete(id); };
    w.HTMLCanvasElement.prototype.getContext = () => null; } });
  const w = dom.window, App = w.eval('App'), Views = w.eval('Views');
  const toasts = []; App.showToast = (m) => { toasts.push(m); };
  const $ = (id) => w.document.getElementById(id);
  const open = async (file) => { await tick(); api.handlers.initial({ path: 'C:\\x\\f.json', data: JSON.stringify(file) }); await tick(); };
  const ledger = (acct) => { App.currentView = 'ledgers'; Views.ledgers.currentAccount = acct; App.renderCurrentView(); };
  const cell = (id) => w.document.querySelector('td.desc[data-id="' + id + '"]');
  const dbl = (id) => { const c = cell(id); c.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true })); return c; };
  const input = () => w.document.querySelector('input.desc-edit');
  const key = (inp, k) => inp.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };
  const lastSaved = () => JSON.parse(api.saved[api.saved.length - 1]);
  const tableText = () => { const t = w.document.querySelector('#view-container .data-table'); return t ? t.textContent : ''; };
  return { w, App, Views, api, toasts, errors, $, open, ledger, cell, dbl, input, key, settle, lastSaved, tableText };
}
const gt = (file, id) => file.transactions.find(t => t.id === id);

(async () => {
  // L1/L2: what the table looks like
  { const p = makePage(); await p.open(v2file); p.ledger('vault');
    check('every ordinary description cell can be double-clicked (data-id, ondblclick)', !!p.cell('bank1') && !!p.cell(hand.id) && /startRename/.test(p.cell('bank1').getAttribute('ondblclick') || ''));
    check('a description that looks like HTML is shown as text, never as a tag', !p.w.document.querySelector('#view-container img') && p.tableText().includes('<img src=x') && !p.w.__pwned);
    p.Views.ledgers.showMigration = true; p.ledger('vault');
    check('migration rows show their text as plain text and are not editable', p.tableText().includes('<b>migration text</b>') && !p.w.document.querySelector('#view-container .migration-entry b') && !p.w.document.querySelector('.migration-entry td.desc[data-id]'));
    check('hover text: a bank entry shows its original bank wording', /Original: COFFEE SHOP #123 ref 77/.test(p.cell('bank1').title));
    check('hover text: an entry never renamed shows only the how-to', p.cell(hand.id).title === 'Double-click to rename');
    check('no page errors while drawing', p.errors.length === 0, p.errors.join('|')); }

  // L2: Enter saves
  { const p = makePage(); await p.open(v2file); p.ledger('vault');
    p.dbl(hand.id); const inp = p.input();
    check('double-click opens ONE edit box holding the current text', !!inp && inp.value === hand.description && p.w.document.querySelectorAll('input.desc-edit').length === 1);
    p.dbl('bank1');
    check('a second double-click while editing does not open another box', p.w.document.querySelectorAll('input.desc-edit').length === 1);
    inp.value = '  Opening   deposit '; p.key(inp, 'Enter'); await p.settle();
    const f = p.lastSaved(), e = gt(f, hand.id);
    check('Enter saves the tidied name and nothing else about the entry', api0(p) === 1 && e.description === 'Opening deposit' && e.amountCents === hand.amountCents && e.date === hand.date && e.accountId === hand.accountId);
    check('the old text is kept and the entry is marked', e.originalDescription === hand.description && e.renamedByHand === true);
    check('every other entry in the saved file is untouched', f.transactions.filter(t => t.id !== hand.id).every(t => JSON.stringify(t) === JSON.stringify(gt(v2file, t.id))) && f.transactions.length === v2file.transactions.length);
    check('the saved file is valid and balances are unchanged', L.validate(f).length === 0 && JSON.stringify(f.accounts) === JSON.stringify(v2file.accounts));
    check('the screen shows the new name, the box is gone, a toast says saved', p.tableText().includes('Opening deposit') && !p.input() && p.toasts.some(m => /Renamed and saved/.test(m)));
    check('the hover now shows the original wording', new RegExp('Original: ' + hand.description.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(p.cell(hand.id).title));
    check('Views.ledgers.editing is cleared', p.Views.ledgers.editing === false);
    // reopening the saved file in a fresh page
    const q = makePage(); await q.open(f); q.ledger('vault');
    check('after reopening the saved file the new name is still shown', q.tableText().includes('Opening deposit') && q.errors.length === 0);
    check('no page errors', p.errors.length === 0, p.errors.join('|')); }
  function api0(p) { return p.api.saved.length; }

  // Escape, clicking away, empty, same text: nothing saved
  for (const how of ['escape', 'blur', 'empty', 'same', 'spaces']) {
    const p = makePage(); await p.open(v2file); p.ledger('vault');
    p.dbl('bank1'); const inp = p.input();
    if (how === 'escape') { inp.value = 'Changed'; p.key(inp, 'Escape'); }
    else if (how === 'blur') { inp.value = 'Changed'; inp.dispatchEvent(new p.w.FocusEvent('blur')); }
    else if (how === 'empty') { inp.value = ''; p.key(inp, 'Enter'); }
    else if (how === 'spaces') { inp.value = '   '; p.key(inp, 'Enter'); }
    else { inp.value = 'Coffee Shop'; p.key(inp, 'Enter'); }
    await p.settle();
    check(how + ': nothing is saved', p.api.saved.length === 0);
    check(how + ': the old name is still on screen and the box is gone', p.tableText().includes('Coffee Shop') && !p.tableText().includes('Changed') && !p.input() && p.Views.ledgers.editing === false);
    if (how === 'empty' || how === 'spaces') check(how + ': a clear error toast is shown', p.toasts.some(m => /Could not rename/.test(m)), p.toasts.join('|'));
    check(how + ': the entry in memory is untouched', JSON.stringify(gt(p.App.v2Raw, 'bank1')) === JSON.stringify(gt(v2file, 'bank1')));
    check(how + ': the box can be opened again afterwards', (p.dbl('bank1'), !!p.input())); }

  // transfers rename both sides
  { const p = makePage(); await p.open(v2file); p.ledger('vault');
    const vaultHalf = halves.find(h => h.accountId === 'vault'), flexHalf = halves.find(h => h.accountId === 'flex');
    p.dbl(vaultHalf.id); const inp = p.input(); inp.value = 'Moved to flex'; p.key(inp, 'Enter'); await p.settle();
    const f = p.lastSaved();
    check('renaming one half of a transfer renames BOTH halves in the saved file', gt(f, vaultHalf.id).description === 'Moved to flex' && gt(f, flexHalf.id).description === 'Moved to flex' && L.validate(f).length === 0);
    check('the toast says both sides', p.toasts.some(m => /Both sides/.test(m)));
    p.ledger('flex');
    check('the other account\'s ledger shows the new name too', p.tableText().includes('Moved to flex')); }

  // a failed save changes nothing
  { const p = makePage(); await p.open(v2file); p.ledger('vault');
    p.api.saveResult = () => ({ ok: false, error: 'disk full' });
    p.dbl('bank1'); const inp = p.input(); inp.value = 'New name'; p.key(inp, 'Enter'); await p.settle();
    check('a failed save shows NOT saved and changes nothing on screen or in memory', p.toasts.some(m => /NOT saved/.test(m)) && p.tableText().includes('Coffee Shop') && !p.tableText().includes('New name') && gt(p.App.v2Raw, 'bank1').description === 'Coffee Shop');
    check('after a failed save editing is possible again', (p.dbl('bank1'), !!p.input()) && p.Views.ledgers.editing === true); }

  // old (v1) files: no editing
  { const p = makePage(); await p.open(old); p.ledger('vault');
    check('on an old v1 file the cells are not editable and double-click does nothing', !p.w.document.querySelector('td.desc[data-id]') && (p.w.document.querySelector('td.desc').dispatchEvent(new p.w.MouseEvent('dblclick', { bubbles: true })), !p.input()) && p.errors.length === 0, p.errors.join('|')); }

  // starting an edit directly with junk never throws
  { const p = makePage(); await p.open(v2file); p.ledger('vault');
    let threw = false; try { p.Views.ledgers.startRename(null); p.Views.ledgers.startRename({}); p.Views.ledgers.startRename({ dataset: { id: 'nope' } }); } catch (e) { threw = true; }
    check('startRename with nothing / unknown ids is ignored', !threw && !p.input() && p.Views.ledgers.editing === false); }

  console.log(passed + '/' + (passed + failed) + ' passed');
  process.exit(failed ? 1 : 0);
})();