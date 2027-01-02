// Run:  node pagev2ledgerorder.test.js     (needs jsdom, like renderer.test.js)
// The Ledgers table is newest first. Several entries on the SAME day must also be newest-first, so the TOP row
// always shows the account's current balance (it used to show the balance after the day's FIRST entry).
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const L = require('./ledger.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const rd = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
let html = rd('index.html');
for (const f of ['dates.js', 'bills.js', 'core/groceries.js', 'ledger.js', 'v2view.js', 'nicknames.js', 'settingscheck.js', 'paycheckrec.js']) html = html.replace('<script src="' + f + '"></script>', () => '<script>' + rd(f) + '</script>');
html = html.replace(/<script[^>]*\bsrc=[^>]*><\/script>/g, '');
const tick = () => new Promise(r => setImmediate(r));
const acct = (id, name, kind, role, open) => ({ id, name, kind, role, openingCents: open, openingDate: '2026-01-01', closed: false });
const e = (id, accountId, date, description, amountCents) => ({ id, accountId, date, description, amountCents, type: 'transaction' });
const file = {
  schemaVersion: 2,
  accounts: [acct('vault', 'VAULT', 'bank', 'vault', 100000), acct('flex', 'FLEX', 'bank', 'flex', 0), acct('funds', 'FUNDS', 'savings', 'funds', 0), acct('cc', 'FREEDOM', 'credit_card', 'none', 0)],
  transactions: [
    e('a1', 'cc', '2026-12-05', 'first charge', -10000),
    e('a2', 'cc', '2026-12-07', 'second charge same day', -7583),      // owed 175.83 after this one
    e('a3', 'cc', '2026-12-07', 'payment same day', 17583),            // owed 0.00 after the payment (inserted later)
    e('v0', 'vault', '2026-12-01', 'older', -100),
    e('v1', 'vault', '2026-12-02', 'day one', -200),
    e('v2', 'vault', '2026-12-02', 'day two', -300),
    e('v3', 'vault', '2026-12-02', 'day three', 50)
  ]
};
function makePage() {
  const errors = []; const api = { saved: [], handlers: {}, saveData: async (j) => { api.saved.push(j); return { ok: true }; }, createNewFile: async () => ({ ok: true }), loadFile: async () => ({ ok: false }), importFile: async () => ({ ok: false }), openBackupsFolder: async () => '', getAppInfo: async () => ({}), openExternal: async () => {}, flushDone: () => Promise.resolve(), onInitialData: (cb) => { api.handlers.initial = cb; }, onLoadProblem: () => {}, onFlushRequest: () => {} };
  const vc = new VirtualConsole(); vc.on('jsdomError', x => errors.push(String(x.message || x).slice(0, 200)));
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, url: 'http://localhost/', beforeParse(w) { w.electronAPI = api; w.Chart = class { constructor() {} destroy() {} update() {} }; w.Chart.register = () => {}; w.ExcelJS = {}; w.confirm = () => true; w.HTMLCanvasElement.prototype.getContext = () => null; } });
  const w = dom.window, App = w.eval('App'), Views = w.eval('Views'); App.showToast = () => {};
  const open = async (f) => { await tick(); api.handlers.initial({ path: 'C:\\x\\f.json', data: JSON.stringify(f) }); await tick(); };
  const rows = (acctId) => { App.currentView = 'ledgers'; Views.ledgers.currentAccount = acctId; App.renderCurrentView(); return [...w.document.querySelectorAll('#view-container .data-table tbody tr')].filter((tr) => tr.querySelector('td.desc')).map((tr) => ({ desc: tr.querySelector('td.desc').textContent.trim(), cells: [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()) })); };
  return { w, App, Views, errors, open, rows };
}
(async () => {
  const p = makePage(); await p.open(file);
  const cc = p.rows('cc');
  check('FREEDOM lists the newest entry first, and same-day entries newest first too', cc.map((r) => r.desc).join('|') === 'payment same day|second charge same day|first charge', cc.map((r) => r.desc).join('|'));
  check('the TOP row of FREEDOM shows the current balance, $0.00 (not the mid-day $175.83)', cc[0].cells[cc[0].cells.length - 2] === '$0.00', JSON.stringify(cc[0].cells));
  check('the row below it shows $175.83 (after the second charge, before the payment)', cc[1].cells[cc[1].cells.length - 2] === '$175.83', JSON.stringify(cc[1].cells));
  const v = p.rows('vault');
  check('VAULT lists same-day entries newest first (day three, day two, day one, older)', v.map((r) => r.desc).join('|') === 'day three|day two|day one|older', v.map((r) => r.desc).join('|'));
  const expect = L.balanceCents(file, 'vault', '2026-12-31') / 100;
  check('the top VAULT row shows the account balance (' + expect.toFixed(2) + ')', v[0].cells[v[0].cells.length - 2].replace(/[$,]/g, '') === expect.toFixed(2), JSON.stringify(v[0].cells));
  const bals = (id) => p.rows(id).map((r) => r.cells[r.cells.length - 2]).join(' | ');
  check('VAULT: going down the table the balance column steps back one entry at a time', bals('vault') === '$994.50 | $994.00 | $997.00 | $999.00', bals('vault'));
  check('FREEDOM: going down the table the balance column steps back one entry at a time', bals('cc') === '$0.00 | $175.83 | $100.00', bals('cc'));
  check('no page errors', p.errors.length === 0, p.errors.join('|'));
  // an old v1 file keeps its old order (newest first, ties as before)
  const old = { accounts: {}, settings: {}, paychecks: [], fixedExpenses: [], transactions: [
    { id: 'o1', accountId: 'vault', date: '2026-03-01', description: 'first', amount: 10, balance: 10, type: 'transaction' },
    { id: 'o2', accountId: 'vault', date: '2026-03-02', description: 'tie a', amount: 10, balance: 20, type: 'transaction' },
    { id: 'o3', accountId: 'vault', date: '2026-03-02', description: 'tie b', amount: 10, balance: 30, type: 'transaction' }] };
  const q = makePage(); await q.open(old);
  check('an old v1 file keeps its order exactly as before (newest date first, same-day entries as stored)', q.rows('vault').map((r) => r.desc).join('|') === 'tie a|tie b|first', q.rows('vault').map((r) => r.desc).join('|'));
  console.log(passed + '/' + (passed + failed) + ' passed');
  process.exit(failed ? 1 : 0);
})();