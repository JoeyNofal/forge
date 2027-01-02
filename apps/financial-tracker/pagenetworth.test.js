// Run:  node pagenetworth.test.js     (needs jsdom, like renderer.test.js)
// The REAL index.html in a simulated browser: the Net Worth card on the Dashboard (v2 files only).
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const M = require('./tests/helpers/migrate.js'), L = require('./ledger.js'), D = require('./dates.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const rd = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
let html = rd('index.html');
for (const f of ['dates.js', 'bills.js', 'core/groceries.js', 'ledger.js', 'v2view.js', 'nicknames.js', 'settingscheck.js']) html = html.replace('<script src="' + f + '"></script>', () => '<script>' + rd(f) + '</script>');
html = html.replace(/<script[^>]*\bsrc=[^>]*><\/script>/g, '');
const tick = () => new Promise(r => setImmediate(r));
const tx = (accountId, date, amount, balance) => ({ id: accountId + '-' + date + '-' + amount, accountId, date, description: 'd ' + date + ' ' + amount, amount, balance, type: 'transaction' });
const old = { accounts: {}, settings: {}, paychecks: [], fixedExpenses: [], transactions: [ tx('vault', '2026-03-01', 1000, 1000), tx('vault', '2026-03-02', -100, 900), tx('cc', '2026-03-03', 40, 40), tx('flex', '2026-03-04', 250, 250) ] };
const v2 = M.convert(old, { today: '2026-10-29' }).data;
const today = D.todayStr();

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
  const open = async (file) => { await tick(); api.handlers.initial({ path: 'C:\\x\\f.json', data: JSON.stringify(file) }); await tick(); };
  const dash = () => { App.currentView = 'dashboard'; App.renderCurrentView(); };
  const $ = (id) => w.document.getElementById(id);
  return { w, App, Views, api, toasts, errors, open, dash, $ };
}

(async () => {
  const exp = L.netWorthParts(v2, today);
  { const p = makePage(); await p.open(v2); p.dash();
    const card = p.$('networth-card');
    check('the Net Worth card is on the Dashboard of a v2 file', !!card && /Net Worth/.test(card.textContent));
    check('the big number is net worth as of today', p.$('networth-amount').textContent === p.App.fmt(L.fromCents(exp.netCents)), p.$('networth-amount') && p.$('networth-amount').textContent);
    check('the small line shows assets and owed', p.$('networth-split').textContent === 'Assets ' + p.App.fmt(L.fromCents(exp.assetsCents)) + ' · Owed ' + p.App.fmt(L.fromCents(exp.owedCents)), p.$('networth-split') && p.$('networth-split').textContent);
    check('it sits above the Account Balances card', (() => { const c = p.w.document.querySelector('#view-container'); const t = c.textContent; return t.indexOf('Net Worth') >= 0 && t.indexOf('Net Worth') < t.indexOf('Account Balances'); })());
    check('a positive net worth is drawn as positive', /\bpos\b/.test(p.$('networth-amount').className) && exp.netCents > 0);
    check('no page errors', p.errors.length === 0, p.errors.join('|'));

    // it follows the ledger: card spending lowers net worth by exactly that amount
    const before = L.netWorthCents(p.App.v2Raw, today);
    const r = L.addTransaction(p.App.v2Raw, { accountId: 'cc', date: '2026-04-01', description: 'new buy', amountCents: -12345, makeId: () => 'nw1' });
    await p.App.commitV2(r.data, 'ok'); p.dash();
    check('after a saved entry the card shows the new net worth', p.$('networth-amount').textContent === p.App.fmt(L.fromCents(before - 12345)), p.$('networth-amount').textContent);
    check('spending on a card moved the Owed part up by that amount', p.$('networth-split').textContent.includes('Owed ' + p.App.fmt(L.fromCents(exp.owedCents + 12345))), p.$('networth-split').textContent);
    // a transfer between own accounts leaves net worth unchanged
    const t = L.addTransfer(p.App.v2Raw, { fromId: 'vault', toId: 'cc', amountCents: 5000, date: '2026-04-02', description: 'pay', makeId: ((n) => () => 'nx' + (++n))(0) });
    const netNow = L.netWorthCents(p.App.v2Raw, today);
    await p.App.commitV2(t.data, 'ok'); p.dash();
    check('a card payment leaves net worth unchanged', p.$('networth-amount').textContent === p.App.fmt(L.fromCents(netNow)));
  }

  // negative net worth
  { const f = JSON.parse(JSON.stringify(v2)); f.accounts.find(a => a.id === 'cc').openingCents += 99999999;
    const p = makePage(); await p.open(f); p.dash();
    check('a negative net worth is drawn as negative', /\bneg\b/.test(p.$('networth-amount').className) && L.netWorthCents(f, today) < 0 && p.$('networth-amount').textContent === p.App.fmt(L.fromCents(L.netWorthCents(f, today))), p.$('networth-amount').textContent); }

  // a v1 file has no such card
  { const p = makePage(); await p.open(old); p.dash();
    check('an old v1 file has no Net Worth card', !p.$('networth-card') && !/Net Worth/.test(p.w.document.querySelector('#view-container').textContent) && p.errors.length === 0, p.errors.join('|')); }

  // junk date must not break the Dashboard (netWorthParts null -> no card)
  { const p = makePage(); await p.open(v2); p.w.eval('FTDates.todayStr = () => "bad"'); let threw = false; try { p.dash(); } catch (e) { threw = true; }
    check('if net worth cannot be worked out the Dashboard still draws, without the card', !threw && !p.$('networth-card')); }

  console.log(passed + '/' + (passed + failed) + ' passed');
  process.exit(failed ? 1 : 0);
})();