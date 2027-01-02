// Run:  node pagenicknames.test.js     (needs jsdom, like renderer.test.js)
// The REAL index.html in a simulated browser: the Nicknames card on the Settings page (v2 files only).
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const M = require('./tests/helpers/migrate.js'), L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const rd = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
let html = rd('index.html');
for (const f of ['dates.js', 'bills.js', 'core/groceries.js', 'ledger.js', 'v2view.js', 'nicknames.js', 'settingscheck.js', 'paycheckrec.js']) html = html.replace('<script src="' + f + '"></script>', () => '<script>' + rd(f) + '</script>');
html = html.replace(/<script[^>]*\bsrc=[^>]*><\/script>/g, '');
const tick = () => new Promise(r => setImmediate(r));
const tx = (accountId, date, amount, balance) => ({ id: accountId + '-' + date + '-' + amount, accountId, date, description: 'd ' + date + ' ' + amount, amount, balance, type: 'transaction' });
const old = { accounts: {}, settings: {}, paychecks: [], fixedExpenses: [], transactions: [ tx('vault', '2026-03-01', 1000, 1000), tx('flex', '2026-03-04', 250, 250) ] };
const v2 = M.convert(old, { today: '2026-10-29' }).data;
v2.transactions.push(
  { id: 'b1', accountId: 'vault', date: '2026-04-01', description: 'Coffee Shop', bankText: 'COFFEE SHOP #1 ref 77', amountCents: -450, type: 'transaction', source: 'bank' },
  { id: 'b2', accountId: 'vault', date: '2026-04-02', description: 'Coffee Shop', bankText: 'Coffee Shop #2', amountCents: -300, type: 'transaction', source: 'bank' },
  { id: 'b3', accountId: 'flex', date: '2026-04-03', description: 'PAYROLL EXAMPLE', bankText: 'PAYROLL EXAMPLE CO', amountCents: 12345, type: 'transaction', source: 'bank' },
  { id: 'h1', accountId: 'vault', date: '2026-04-04', description: 'My own words', bankText: 'COFFEE ANOTHER', amountCents: -100, type: 'transaction', source: 'bank', renamedByHand: true },
  { id: 'z1', accountId: 'flex', date: '2026-04-05', description: 'Zelle to Sam', bankText: 'Zelle payment to Sam', amountCents: -75000, type: 'transaction', source: 'bank' },
  { id: 'z2', accountId: 'flex', date: '2026-04-06', description: 'Zelle to Sam', bankText: 'Zelle payment to Sam', amountCents: -2500, type: 'transaction', source: 'bank' });
const file0 = v2;

function makePage() {
  const timers = new Map(); let tid = 1; const errors = [];
  const api = { saved: [], handlers: {}, saveResult: () => ({ ok: true }), saveData: async (j) => { api.saved.push(j); return api.saveResult(j); }, createNewFile: async () => ({ ok: true }), loadFile: async () => ({ ok: false, canceled: true }), importFile: async () => ({ ok: false }), openBackupsFolder: async () => '', getAppInfo: async () => ({}), openExternal: async () => {}, flushDone: () => Promise.resolve(),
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
  const settings = () => { App.currentView = 'settings'; App.renderCurrentView(); };
  const settle = async () => { for (let i = 0; i < 6; i++) await tick(); };
  const fill = (m, s, a) => { $('nk-match').value = m; $('nk-show').value = s; $('nk-amount').value = a == null ? '' : a; };
  const add = async (m, s, a) => { fill(m, s, a); $('nk-save').click(); await settle(); };
  const lastSaved = () => JSON.parse(api.saved[api.saved.length - 1]);
  const cardText = () => { const c = $('nicknames-card'); return c ? c.textContent : ''; };
  return { w, App, Views, api, toasts, errors, $, open, settings, settle, fill, add, lastSaved, cardText };
}
const gt = (file, id) => file.transactions.find(t => t.id === id);

(async () => {
  // ---- the card ----
  { const p = makePage(); await p.open(file0); p.settings();
    check('the Nicknames card is on the Settings page of a v2 file, empty at first', !!p.$('nicknames-card') && !!p.$('nick-empty') && !!p.$('nk-match') && !!p.$('nk-show') && !!p.$('nk-amount') && !!p.$('nk-apply'));
    check('it sits after the Accounts card', (() => { const t = p.w.document.querySelector('#view-container').textContent; return t.indexOf('Add an account') >= 0 && t.indexOf('Add an account') < t.indexOf('Add a nickname'); })());
    check('no page errors', p.errors.length === 0, p.errors.join('|')); }
  { const p = makePage(); await p.open(old); p.settings();
    check('an old v1 file has no Nicknames card', !p.$('nicknames-card') && p.errors.length === 0, p.errors.join('|')); }

  // ---- adding ----
  { const p = makePage(); await p.open(file0); p.settings();
    await p.add('  COFFEE  ', ' Coffee ', '');
    let f = p.lastSaved();
    check('adding saves a tidied rule in the file', p.api.saved.length === 1 && JSON.stringify(f.nicknames) === JSON.stringify([{ match: 'COFFEE', show: 'Coffee' }]) && p.toasts.some((m) => /Nickname added and saved/.test(m)));
    check('the list shows the rule and the boxes are empty again', /COFFEE/.test(p.cardText()) && /Any amount/.test(p.cardText()) && p.$('nk-match').value === '' && p.$('nk-show').value === '' && !p.$('nick-empty'));
    check('the ledger part of the file is untouched by a nickname save', JSON.stringify(f.transactions) === JSON.stringify(file0.transactions) && JSON.stringify(f.accounts) === JSON.stringify(file0.accounts));
    await p.add('payroll', 'Paycheck', '$1,200.50');
    f = p.lastSaved();
    check('a dollar amount with $ and commas is stored as exact cents', f.nicknames.length === 2 && f.nicknames[1].amountCents === 120050, JSON.stringify(f.nicknames[1]));
    check('the amount shows in the list', /exactly \$1,200\.50/.test(p.cardText()), p.cardText());
    await p.add('rent word', 'Rent', '750');
    check('a whole-dollar amount works (750 -> 75000 cents)', p.lastSaved().nicknames[2].amountCents === 75000);
    const n = p.api.saved.length;
    for (const [m, s, a, why] of [['x', 'y', '12.345', 'three decimals'], ['x', 'y', '0', 'zero'], ['x', 'y', 'abc', 'text'], ['x', 'y', '-5', 'negative'], ['', 'y', '', 'empty text'], ['   ', 'y', '', 'blank text'], ['x', '', '', 'empty name'], ['x', 'y', '1e3', 'exponent']]) {
      await p.add(m, s, a);
      check('refused: ' + why, p.api.saved.length === n && p.toasts[p.toasts.length - 1].startsWith('Not saved'), p.toasts[p.toasts.length - 1]);
    }
    await p.add('x', 'y', '0');
    check('a zero amount is refused with the amount message (not a generic one)', /more than \$0\.00/.test(p.toasts[p.toasts.length - 1]), p.toasts[p.toasts.length - 1]);
    await p.add('COFFEE', 'Other', '');
    check('the same words twice are refused and say which nickname', p.api.saved.length === n && /nickname 4: same as nickname 1/.test(p.toasts[p.toasts.length - 1]), p.toasts[p.toasts.length - 1]);
    check('the same words with a different amount are allowed', (await p.add('COFFEE', 'Big coffee', '9.99'), p.api.saved.length === n + 1 && p.lastSaved().nicknames.length === 4));
    check('no page errors', p.errors.length === 0, p.errors.join('|')); }

  // ---- text is shown as text ----
  { const p = makePage(); await p.open(file0); p.settings();
    await p.add('<img src=x onerror=window.__pwned=1>', 'a "quoted" <b>name</b>', '');
    check('markup in a rule is shown as plain text', !p.w.document.querySelector('#nicknames-card img') && !p.w.document.querySelector('#nicknames-card strong b') && p.cardText().includes('<img src=x') && !p.w.__pwned);
    p.Views.settings.editNickname(0);
    check('editing puts the exact text (with quotes) back in the boxes', p.$('nk-match').value === '<img src=x onerror=window.__pwned=1>' && p.$('nk-show').value === 'a "quoted" <b>name</b>');
    p.Views.settings.cancelNicknameEdit();
    await p.add('say "hi" now', 'Greeting', '');
    p.Views.settings.editNickname(1);
    check('a double quote in the bank words survives the edit box', p.$('nk-match').value === 'say "hi" now' && p.$('nk-show').value === 'Greeting'); }

  // ---- editing / cancel / remove ----
  { const p = makePage(); await p.open(file0); p.settings();
    await p.add('coffee', 'Coffee', ''); await p.add('payroll', 'Paycheck', '');
    const btns = () => [...p.w.document.querySelectorAll('#nicknames-card .expense-item button')].filter((b) => b.textContent.trim() === 'Edit');
    btns()[1].click();
    check('Edit fills the boxes, renames the button and offers Cancel', p.$('nk-match').value === 'payroll' && p.$('nk-show').value === 'Paycheck' && p.$('nk-save').textContent.trim() === 'Save changes' && !!p.$('nk-cancel') && /Edit nickname/.test(p.cardText()));
    const n = p.api.saved.length;
    p.$('nk-cancel').click();
    check('Cancel saves nothing and goes back to the add form', p.api.saved.length === n && !p.$('nk-cancel') && p.$('nk-save').textContent.includes('Add Nickname') && p.$('nk-match').value === '');
    btns()[1].click(); p.fill('payroll', 'Salary', '5'); p.$('nk-save').click(); await p.settle();
    let f = p.lastSaved();
    check('saving an edit replaces that rule in place (same position, same count)', p.api.saved.length === n + 1 && f.nicknames.length === 2 && f.nicknames[1].show === 'Salary' && f.nicknames[1].amountCents === 500 && f.nicknames[0].show === 'Coffee' && p.toasts.some((m) => /Nickname updated and saved/.test(m)));
    check('after saving the edit the form is back to adding', p.$('nk-save').textContent.includes('Add Nickname') && !p.$('nk-cancel'));
    btns()[0].click(); p.fill('payroll', 'Clash', '5'); p.$('nk-save').click(); await p.settle();
    check('an edit that clashes with another rule is refused and the edit stays open', p.api.saved.length === n + 1 && /nickname 2: same as nickname 1/.test(p.toasts[p.toasts.length - 1]) && !!p.$('nk-cancel'), p.toasts[p.toasts.length - 1]);
    p.$('nk-cancel').click();
    const rm = () => [...p.w.document.querySelectorAll('#nicknames-card .expense-item button')].filter((b) => b.textContent.trim() === 'Remove');
    await p.add('fuel', 'Gas', '');
    check('three rules now', p.lastSaved().nicknames.length === 3);
    rm()[1].click(); await p.settle();
    f = p.lastSaved();
    check('Remove takes out exactly the chosen rule (the middle one) and saves', f.nicknames.length === 2 && f.nicknames[0].show === 'Coffee' && f.nicknames[1].show === 'Gas' && p.toasts.some((m) => /Nickname removed and saved/.test(m)));
    rm()[0].click(); await p.settle();
    rm()[0].click(); await p.settle();
    check('removing the last one leaves an empty list and the empty message', p.lastSaved().nicknames.length === 0 && !!p.$('nick-empty'));
    check('no page errors', p.errors.length === 0, p.errors.join('|')); }

  // ---- apply to existing entries ----
  { const p = makePage(); await p.open(file0); p.settings();
    p.$('nk-apply').click(); await p.settle();
    check('applying with no nicknames says so and saves nothing', p.api.saved.length === 0 && /Add a nickname first/.test(p.toasts[p.toasts.length - 1]));
    await p.add('coffee shop', 'Coffee', ''); await p.add('payroll', 'Paycheck', ''); await p.add('coffee another', 'Should not apply', ''); await p.add('zelle payment to sam', 'Rent', '750');
    const n = p.api.saved.length;
    p.$('nk-apply').click(); await p.settle();
    const f = p.lastSaved();
    check('apply names the matching entries (bank text, case ignored; amount rule exact)', p.api.saved.length === n + 1 && gt(f, 'b1').description === 'Coffee' && gt(f, 'b2').description === 'Coffee' && gt(f, 'b3').description === 'Paycheck' && gt(f, 'z1').description === 'Rent' && gt(f, 'z2').description === 'Zelle to Sam');
    check('an entry you named by hand is left alone and counted in the message', gt(f, 'h1').description === 'My own words' && /4 entries renamed and saved \(1 you named by hand left alone\)/.test(p.toasts[p.toasts.length - 1]), p.toasts[p.toasts.length - 1]);
    check('amounts, dates, accounts, bank text and balances are unchanged', f.transactions.every((t, i) => { const o = file0.transactions[i]; return t.id === o.id && t.amountCents === o.amountCents && t.date === o.date && t.accountId === o.accountId && t.bankText === o.bankText; }) && JSON.stringify(f.accounts) === JSON.stringify(file0.accounts) && L.validate(f).length === 0);
    check('the nickname list is still in the saved file', f.nicknames.length === 4);
    p.$('nk-apply').click(); await p.settle();
    check('applying again changes nothing and says so', p.api.saved.length === n + 1 && /Nothing to rename \(1 you named by hand left alone\)/.test(p.toasts[p.toasts.length - 1]), p.toasts[p.toasts.length - 1]);
    p.App.currentView = 'ledgers'; p.Views.ledgers.currentAccount = 'vault'; p.App.renderCurrentView();
    const cell = p.w.document.querySelector('td.desc[data-id="b1"]');
    check('the Ledgers page shows the nickname and the original bank text on hover', !!cell && cell.textContent === 'Coffee' && /Original: COFFEE SHOP #1 ref 77/.test(cell.title), cell && cell.title);
    check('no page errors', p.errors.length === 0, p.errors.join('|')); }

  // ---- saving other things never loses or overwrites the nicknames ----
  { const p = makePage(); await p.open(file0); p.settings();
    await p.add('coffee', 'Coffee', '');
    p.App.data.nicknames = [{ match: 'STALE', show: 'Stale copy' }];
    await p.App.saveFile(); await p.settle();
    const f = p.lastSaved();
    check('a normal save keeps the nicknames from the file, never a stale copy in the page data', JSON.stringify(f.nicknames) === JSON.stringify([{ match: 'COFFEE'.toLowerCase(), show: 'Coffee' }]) || (f.nicknames.length === 1 && f.nicknames[0].show === 'Coffee'), JSON.stringify(f.nicknames));
    const q = makePage(); await q.open(f); q.settings();
    check('reopening the saved file shows the same nicknames', /Coffee/.test(q.cardText()) && !/Stale/.test(q.cardText())); }

  // ---- a failed save changes nothing ----
  { const p = makePage(); await p.open(file0); p.settings();
    await p.add('coffee', 'Coffee', '');
    p.api.saveResult = () => ({ ok: false, error: 'disk full' });
    const before = JSON.stringify(p.App.v2Raw.nicknames);
    await p.add('payroll', 'Paycheck', '');
    check('a failed add shows NOT saved and changes nothing in memory', p.toasts.some((m) => /NOT saved/.test(m)) && JSON.stringify(p.App.v2Raw.nicknames) === before);
    p.Views.settings.editNickname(0); p.fill('coffee', 'Changed', ''); p.$('nk-save').click(); await p.settle();
    check('a failed edit keeps the edit open so it can be retried', p.Views.settings.nickEditing === 0 && JSON.stringify(p.App.v2Raw.nicknames) === before);
    p.api.saveResult = () => ({ ok: true }); p.$('nk-save').click(); await p.settle();
    check('retrying works and replaces the rule (not a second copy)', p.lastSaved().nicknames.length === 1 && p.lastSaved().nicknames[0].show === 'Changed');
    p.api.saveResult = () => ({ ok: false, error: 'disk full' });
    const rmBtn = [...p.w.document.querySelectorAll('#nicknames-card .expense-item button')].find((b) => b.textContent.trim() === 'Remove'); rmBtn.click(); await p.settle();
    check('a failed remove keeps the rule', p.App.v2Raw.nicknames.length === 1);
    p.api.saveResult = () => ({ ok: true }); await p.add('second', 'Second', ''); p.api.saveResult = () => ({ ok: false, error: 'disk full' });
    p.Views.settings.editNickname(0);
    [...p.w.document.querySelectorAll('#nicknames-card .expense-item button')].filter((b) => b.textContent.trim() === 'Remove')[1].click(); await p.settle();
    check('a failed remove does not end an edit that was open', p.Views.settings.nickEditing === 0 && p.App.v2Raw.nicknames.length === 2);
    p.$('nk-apply').click(); await p.settle();
    check('a failed apply changes no names in memory', gt(p.App.v2Raw, 'b1').description === 'Coffee Shop' && p.toasts.some((m) => /NOT saved/.test(m))); }

  // ---- junk calls never throw ----
  { const p = makePage(); await p.open(file0); p.settings();
    let threw = false; try { p.Views.settings.editNickname(5); p.Views.settings.editNickname(-1); p.Views.settings.editNickname('x'); await p.Views.settings.removeNickname(9); await p.Views.settings.removeNickname(-3); } catch (e) { threw = true; }
    check('editing or removing a rule that does not exist is ignored', !threw && p.api.saved.length === 0 && p.Views.settings.nickEditing === -1); }

// ---- grocery stores card ----
  { const p = makePage(); await p.open(old); p.settings();
    check('stores: an old v1 file has no card', !p.$('grocery-stores')); }
  { const p = makePage(); await p.open(file0); p.settings();
    p.$('grocery-stores').value = '  Test Mart \nab\n\nCorner <Shop>\nTest Mart';
    p.$('grocery-stores-save').click(); await p.settle();
    check('stores: saved tidied, short and repeated lines dropped', p.api.saved.length === 1 && JSON.stringify(p.lastSaved().groceryStores) === JSON.stringify(['Test Mart', 'Corner <Shop>']));
    check('stores: entries are untouched', p.lastSaved().transactions.length === file0.transactions.length);
    p.settings();
    check('stores: shown again after saving', p.$('grocery-stores').value === 'Test Mart\nCorner <Shop>' && p.errors.length === 0, p.errors.join('|')); }

  console.log(passed + '/' + (passed + failed) + ' passed');
  process.exit(failed ? 1 : 0);
})();