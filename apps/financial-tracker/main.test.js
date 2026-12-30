// Run:  node main.test.js     (from apps/financial-tracker)
// Runs the REAL main.js against a fake "electron", inside a temporary copy of the app folder,
// so it can never touch your real data file or your real .env.
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const here = __dirname;
const rd = (f) => fs.readFileSync(path.join(here, f), 'utf8');

// ---------- L1 static ----------
const mainSrc = rd('main.js'), preSrc = rd('preload.js'), html = rd('index.html');
check('L1 main.js: no Claude/Anthropic API code', !/anthropic|claude-api|api\.anthropic|x-api-key/i.test(mainSrc));
check('L1 main.js: no raw https requests', !/require\('https'\)|https\.request/.test(mainSrc));
check('L1 main.js: DevTools not opened', !/openDevTools/.test(mainSrc));
check('L1 main.js: no hardcoded drive path', !/[A-Z]:\\\\/.test(mainSrc) && !/\b[A-Z]:\//.test(mainSrc));
check('L1 main.js: never writes files itself (only via session/datastore)', !/writeFileSync|createWriteStream|appendFile/.test(mainSrc));
check('L1 main.js: no secrets words', !/sk-ant|AIza|apiKey/i.test(mainSrc));
check('L1 preload.js: no claudeAPI', !/claude/i.test(preSrc));
check('L1 index.html: no claudeAPI / anthropicApiKey', !/claudeAPI|anthropicApiKey/.test(html));
for (const ch of ['save-data', 'create-new-file', 'load-file', 'import-file', 'open-backups-folder', 'flush-done', 'open-external', 'get-app-info', 'import-choose-folder', 'import-run', 'import-backup'])
  check('L1 channel "' + ch + '" is the same in main.js and preload.js', mainSrc.includes("'" + ch + "'") && preSrc.includes("'" + ch + "'"));
for (const ch of ['initial-data', 'load-problem', 'flush-request'])
  check('L1 pushed message "' + ch + '" is sent by main.js and heard by preload.js', mainSrc.includes("'" + ch + "'") && preSrc.includes("'" + ch + "'"));
for (const id of ['load-problem', 'lp-title', 'lp-msg', 'lp-path', 'lp-choose', 'lp-create', 'lp-backups'])
  check('L1 index.html has #' + id, html.includes('id="' + id + '"'));

check('L1 index.html loads no scripts from the internet', !/<script[^>]*\bsrc=["']https?:/i.test(html));
check('L1 index.html loads nothing from the internet (no http/https src or href at all)', !/(?:src|href)=["']https?:/i.test(html));
const fontUrls = [...html.matchAll(/url\("(vendor\/fonts\/[^"]+)"\)/g)].map(m => m[1]);
check('L1 index.html declares 8 local fonts and every font file exists', fontUrls.length === 8 && fontUrls.every(u => fs.existsSync(path.join(here, u)) && fs.statSync(path.join(here, u)).size > 5000));
check('L1 the three font license files are included', ['dm-sans', 'dm-serif-display', 'dm-mono'].every(n => fs.existsSync(path.join(here, 'vendor', 'fonts', 'LICENSE-' + n + '.txt'))));
check('L1 index.html loads dates.js and uses it for fmtDate and fmtDateInput', html.includes('<script src="dates.js"></script>') && html.includes('FTDates.fmtDate(d)') && html.includes('FTDates.fmtDateInput(d)'));
check('L1 package.json packages dates.js and bills.js', /"dates\.js"/.test(rd('package.json')) && /"bills\.js"/.test(rd('package.json')));
check('L1 index.html loads bills.js and the bills list comes from it', html.includes('<script src="bills.js"></script>') && html.includes('FTBills.upcomingBills('));
check('L1 package.json packages vendor subfolders too', /vendor\/\*\*\/\*/.test(rd('package.json')));
for (const f of ['vendor/chart.umd.js', 'vendor/exceljs.min.js'])
  check('L1 ' + f + ' exists and is not tiny', fs.existsSync(path.join(here, f)) && fs.statSync(path.join(here, f)).size > 100000);
check('L1 package.json packages the vendor folder', /vendor\//.test(rd('package.json')));

// ---------- harness: a temp copy of the app + a fake electron ----------
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ft-main-'));
let caseN = 0;
function setupCase(opts) {
  opts = opts || {};
  const base = path.join(root, 'k' + (caseN++));
  const appDir = path.join(base, 'apps', 'financial-tracker');
  fs.mkdirSync(appDir, { recursive: true });
  for (const f of ['main.js', 'datastore.js', 'session.js', 'installedenv.js', 'importrunner.js', 'bankapply.js', 'bankcsv.js', 'bankimport.js', 'bankadopt.js', 'bankchoices.js', 'bankchanged.js', 'bankbalance.js', 'bankdesc.js', 'banklink.js', 'ledger.js', 'nicknames.js', 'dates.js']) fs.copyFileSync(path.join(here, f), path.join(appDir, f));
  const docs = path.join(base, 'Documents'); fs.mkdirSync(docs);
  if (opts.envLine !== undefined) fs.writeFileSync(path.join(base, '.env'), opts.envLine);
  if (opts.sharedEnvLine !== undefined) { fs.mkdirSync(path.join(base, 'shared')); fs.writeFileSync(path.join(base, 'shared', '.env'), opts.sharedEnvLine); }
  const sent = [], winHandlers = {}, wcHandlers = {}, appHandlers = {}, ipc = {}, timers = [], opened = [];
  let closeCalls = 0, closedNow = 0, lockAsked = 0, quitCalls = 0, focusCalls = 0, restoreCalls = 0;
  const electron = {
    app: { isPackaged: !!opts.packaged, getPath: () => docs, getVersion: () => '9.9.9', whenReady: () => Promise.resolve(), on(e, cb) { appHandlers[e] = cb; }, quit() { quitCalls++; }, requestSingleInstanceLock: () => { lockAsked++; return opts.lock !== false; } },
    BrowserWindow: class {
      constructor(o) { this.opts = o; this.webContents = { send: (c, p) => sent.push([c, p]), on: (e, cb) => { wcHandlers[e] = cb; } }; BrowserWindow.last = this; }
      loadFile() {}
      on(e, cb) { winHandlers[e] = cb; }
      isDestroyed() { return false; }
      isMinimized() { return !!opts.minimized; }
      restore() { restoreCalls++; }
      focus() { focusCalls++; }
      close() { closeCalls++; const ev = { prevented: false, preventDefault() { this.prevented = true; } }; winHandlers.close && winHandlers.close(ev); if (!ev.prevented) closedNow++; }
      static getAllWindows() { return [BrowserWindow.last]; }
    },
    ipcMain: { handle: (n, fn) => { ipc[n] = fn; } },
    dialog: { showOpenDialog: async (w, o) => { electron._lastDialogOpts = o; return electron._dialog; } },
    shell: { openPath: async (p) => { opened.push(p); return electron._openPathResult || ''; }, openExternal: async (u) => { opened.push('EXT ' + u); } },
    _dialog: { canceled: true, filePaths: [] }, _openPathResult: ''
  };
  const BrowserWindow = electron.BrowserWindow;
  const realSetTimeout = global.setTimeout;
  const origLoad = Module._load;
  Module._load = function (req, parent, isMain) { return req === 'electron' ? electron : origLoad.call(this, req, parent, isMain); };
  global.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  const argvBackup = process.argv; process.argv = ['electron', '.'].concat(opts.argv || []);
  const envBackup = process.env.FINANCIAL_DATA_PATH; if (opts.sysEnv !== undefined) process.env.FINANCIAL_DATA_PATH = opts.sysEnv; else delete process.env.FINANCIAL_DATA_PATH;
  const forgeBackup = process.env.FORGE_ENV_FILE; if (opts.forgeEnv !== undefined) process.env.FORGE_ENV_FILE = opts.forgeEnv; else delete process.env.FORGE_ENV_FILE;
  const restoreEnv = () => { process.argv = argvBackup; if (envBackup === undefined) delete process.env.FINANCIAL_DATA_PATH; else process.env.FINANCIAL_DATA_PATH = envBackup; if (forgeBackup === undefined) delete process.env.FORGE_ENV_FILE; else process.env.FORGE_ENV_FILE = forgeBackup; };
  try { require(path.join(appDir, 'main.js')); } finally { Module._load = origLoad; }  // the fake setTimeout stays installed so we can see the 3-second close fallback
  return { restoreEnv, base, docs, sent, ipc, timers, opened, electron, winHandlers, wcHandlers, appHandlers, closes: () => ({ closeCalls, closedNow }), counts: () => ({ lockAsked, quitCalls, focusCalls, restoreCalls }) };
}
const tick = () => new Promise(r => setImmediate(r));
const good = (k) => JSON.stringify({ accounts: { vault: 1 }, transactions: Array.from({ length: k === undefined ? 3 : k }, (_, i) => ({ id: 'a' + i, amount: i })), settings: {} });
async function start(c) { await tick(); await tick(); c.restoreEnv(); c.wcHandlers['did-finish-load'](); }
const last = (c, ch) => { const m = c.sent.filter(x => x[0] === ch); return m.length ? m[m.length - 1][1] : null; };

(async () => {
  // ---------- L2: normal start ----------
  let data = path.join(root, 'real1.json'); fs.writeFileSync(data, good(4));
  let c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  await start(c);
  let m = last(c, 'initial-data');
  check('L2 good file: initial-data sent with the file text', m && m.path === data && JSON.parse(m.data).transactions.length === 4);
  check('L2 good file: no load-problem sent', last(c, 'load-problem') === null);
  check('L2 good file: a startup backup was made', fs.existsSync(path.join(path.dirname(data), 'backups')) && fs.readdirSync(path.join(path.dirname(data), 'backups')).length === 1);
  check('L2 window opened with context isolation, no node integration', c.electron.BrowserWindow.last.opts.webPreferences.contextIsolation === true && c.electron.BrowserWindow.last.opts.webPreferences.nodeIntegration === false);
  let r = await c.ipc['save-data']({}, good(5));
  check('L2 save-data writes the file', r.ok === true && JSON.parse(fs.readFileSync(data, 'utf8')).transactions.length === 5);
  const bdir = path.join(path.dirname(data), 'backups'), countB = () => fs.existsSync(bdir) ? fs.readdirSync(bdir).length : 0;
  const tickOn = () => { for (const t = Date.now(); Date.now() - t < 5;) { /* each backup needs its own time stamp */ } };
  const n0 = countB(); tickOn(); const b1 = await c.ipc['import-backup']({}); tickOn(); const b2 = await c.ipc['import-backup']({});
  check('L2 import-backup copies the data file every time, even minutes apart', b1.ok === true && b2.ok === true && countB() === n0 + 2 && fs.readFileSync(path.join(bdir, b2.file), 'utf8') === fs.readFileSync(data, 'utf8'), JSON.stringify([b1, b2, n0, countB()]));
  r = await c.ipc['save-data']({}, '');
  check('L2 save-data refuses empty text, file intact', r.ok === false && JSON.parse(fs.readFileSync(data, 'utf8')).transactions.length === 5);
  r = await c.ipc['save-data']({}, JSON.stringify({ transactions: [] }));
  check('L2 save-data refuses to erase all transactions', r.ok === false && /erase/.test(r.error));
  r = await c.ipc['get-app-info']();
  check('L2 get-app-info reports path, state, version', r.path === data && r.state === 'ready' && r.version === '9.9.9');

  // ---------- L2: corrupt file ----------
  fs.mkdirSync(path.join(root, 'badd')); const bad = path.join(root, 'badd', 'bad.json'); fs.writeFileSync(bad, '{"transactions": [ {"id":');
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + bad + '\n' });
  await start(c);
  m = last(c, 'load-problem');
  check('L2 corrupt file: load-problem sent, no initial-data', m && m.state === 'corrupt' && m.path === bad && last(c, 'initial-data') === null);
  r = await c.ipc['save-data']({}, good(9));
  check('L2 corrupt file: save refused and file byte-identical', r.ok === false && fs.readFileSync(bad, 'utf8') === '{"transactions": [ {"id":');
  r = await c.ipc['create-new-file']({}, good(0));
  check('L2 corrupt file: create-new-file refused', r.ok === false && fs.readFileSync(bad, 'utf8') === '{"transactions": [ {"id":');
  check('L2 corrupt file: no backup folder invented', !fs.existsSync(path.join(root, 'badd', 'backups')));

  // ---------- L2: missing file ----------
  const gone = path.join(root, 'nothing-here', 'f.json');
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + gone + '\n' });
  await start(c);
  m = last(c, 'load-problem');
  check('L2 missing file: load-problem(missing) sent, NOTHING created', m && m.state === 'missing' && !fs.existsSync(gone) && !fs.existsSync(path.dirname(gone)));
  r = await c.ipc['save-data']({}, good(1));
  check('L2 missing file: save refused, still nothing created', r.ok === false && !fs.existsSync(gone));
  r = await c.ipc['create-new-file']({}, good(0));
  check('L2 missing file: create-new-file makes it, then saving works', r.ok === true && (await c.ipc['save-data']({}, good(2))).ok === true && JSON.parse(fs.readFileSync(gone, 'utf8')).transactions.length === 2);

  // ---------- L2: where the path comes from ----------
  c = setupCase({});
  await start(c);
  m = last(c, 'load-problem');
  check('L2 no .env, no variable: falls back to Documents folder, reports missing, creates nothing', m && m.state === 'missing' && m.path === path.join(c.docs, 'FinancialTracker', 'financial-tracker-data.json') && !fs.existsSync(path.join(c.docs, 'FinancialTracker')));
  const stale = path.join(root, 'stale.json'); fs.writeFileSync(stale, good(1));
  data = path.join(root, 'right.json'); fs.writeFileSync(data, good(6));
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n', sysEnv: stale });
  await start(c);
  check('L2 .env beats a stale Windows variable (lesson 12)', last(c, 'initial-data').path === data);
  c = setupCase({ sysEnv: stale });
  await start(c);
  check('L2 Windows variable used when .env has none', last(c, 'initial-data').path === stale);

  // ---------- L2: FORGE keeps its settings in shared\.env ----------
  const sh = path.join(root, 'sh.json'); fs.writeFileSync(sh, good(11));
  c = setupCase({ sharedEnvLine: 'ANTHROPIC_API_KEY=abc\nFINANCIAL_DATA_PATH=' + sh + '\n' });
  await start(c);
  check('L2 shared\\.env is read (where ASSET keeps FINANCIAL_DATA_PATH)', last(c, 'initial-data') && last(c, 'initial-data').path === sh);
  c = setupCase({ sharedEnvLine: 'FINANCIAL_DATA_PATH=' + sh + '\n', envLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  await start(c);
  check('L2 shared\\.env wins over a root .env', last(c, 'initial-data').path === sh);
  c = setupCase({ sharedEnvLine: 'GEMINI_API_KEY=x\n', envLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  await start(c);
  check('L2 shared\\.env without the setting -> root .env is used', last(c, 'initial-data').path === data);
  c = setupCase({ sharedEnvLine: 'FINANCIAL_DATA_PATH=' + sh + '\n', sysEnv: stale });
  await start(c);
  check('L2 shared\\.env beats a stale Windows variable', last(c, 'initial-data').path === sh);

  // ---------- L2: an INSTALLED app reads the real FORGE shared\.env ----------
  // (every installed case names its own FORGE_ENV_FILE, so these tests can never read your real file)
  const fe = path.join(root, 'forge-env.env'); fs.writeFileSync(fe, 'GEMINI_API_KEY=x\nFINANCIAL_DATA_PATH=' + sh + '\n');
  const feNone = path.join(root, 'forge-env-nosetting.env'); fs.writeFileSync(feNone, 'GEMINI_API_KEY=x\n');
  c = setupCase({ packaged: true, forgeEnv: fe });
  await start(c);
  check('L2 installed app: reads FINANCIAL_DATA_PATH from the FORGE .env file', last(c, 'initial-data') && last(c, 'initial-data').path === sh);
  c = setupCase({ packaged: false, forgeEnv: fe });
  await start(c);
  check('L2 NOT installed (run from the repo): the FORGE .env file is ignored, so the Documents fallback shows "missing"', last(c, 'initial-data') === null && last(c, 'load-problem') && last(c, 'load-problem').state === 'missing');
  c = setupCase({ packaged: true, forgeEnv: fe, sharedEnvLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  await start(c);
  check('L2 installed app: a shared\\.env found next to the app still wins', last(c, 'initial-data').path === data);
  c = setupCase({ packaged: true, forgeEnv: fe, sysEnv: stale });
  await start(c);
  check('L2 installed app: the FORGE .env file beats a stale Windows variable', last(c, 'initial-data').path === sh);
  c = setupCase({ packaged: true, forgeEnv: feNone, sysEnv: data });
  await start(c);
  check('L2 installed app: FORGE .env without the setting -> the Windows variable is used', last(c, 'initial-data').path === data);
  c = setupCase({ packaged: true, forgeEnv: feNone });
  await start(c);
  check('L2 installed app: no setting anywhere -> Documents fallback, "missing" screen, nothing created', last(c, 'load-problem') && last(c, 'load-problem').state === 'missing' && !fs.existsSync(path.join(c.docs, 'FinancialTracker')));
  c = setupCase({ packaged: true, forgeEnv: path.join(root, 'no-such-forge.env') });
  await start(c);
  check('L2 installed app: FORGE .env file not there -> "missing" screen (no crash)', last(c, 'load-problem') && last(c, 'load-problem').state === 'missing');
  const viaArg2 = path.join(root, 'viaArg2.json'); fs.writeFileSync(viaArg2, good(2));
  c = setupCase({ packaged: true, forgeEnv: fe, argv: ['--data-file', viaArg2] });
  await start(c);
  check('L2 installed app: --data-file still beats the FORGE .env file', last(c, 'initial-data').path === viaArg2);

  // ---------- L2: only one copy of the app at a time ----------
  data = path.join(root, 'single.json'); fs.writeFileSync(data, good(2));
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  await start(c);
  check('L2 normal launch: asks for the one-copy lock once, does not quit, opens its window', c.counts().lockAsked === 1 && c.counts().quitCalls === 0 && !!c.electron.BrowserWindow.last && last(c, 'initial-data') !== null);
  check('L2 normal launch: listens for a second launch', typeof c.appHandlers['second-instance'] === 'function');
  c.appHandlers['second-instance']();
  check('L2 a second launch brings the open window forward (no restore when it is not minimized)', c.counts().focusCalls === 1 && c.counts().restoreCalls === 0);
  c.appHandlers['second-instance']();
  check('L2 a second launch again: focus again', c.counts().focusCalls === 2);
  const cm = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n', minimized: true });
  await start(cm);
  cm.appHandlers['second-instance']();
  check('L2 a second launch restores a minimized window, then focuses it', cm.counts().restoreCalls === 1 && cm.counts().focusCalls === 1);
  const cc = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  await start(cc);
  cc.winHandlers.closed();
  let noThrow = true; try { cc.appHandlers['second-instance'](); } catch (e) { noThrow = false; }
  check('L2 a second launch after the window is gone does nothing and does not crash', noThrow && cc.counts().focusCalls === 0);
  const c2 = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n', lock: false });
  await tick(); await tick(); c2.restoreEnv();
  check('L2 second copy (lock refused): quits at once', c2.counts().lockAsked === 1 && c2.counts().quitCalls === 1);
  check('L2 second copy: opens no window, sends nothing, never reads the data file', !c2.electron.BrowserWindow.last && c2.sent.length === 0);
  check('L2 second copy: listens for nothing and creates nothing in Documents', c2.appHandlers['second-instance'] === undefined && fs.readdirSync(c2.docs).length === 0);
  const ca = setupCase({ argv: ['--data-file', data] });
  await start(ca);
  check('L2 --data-file launch is exempt: no lock asked, no quit, window opens', ca.counts().lockAsked === 0 && ca.counts().quitCalls === 0 && last(ca, 'initial-data') !== null);
  check('L2 --data-file launch: does not listen for second launches', ca.appHandlers['second-instance'] === undefined);
  const cb = setupCase({ argv: ['--data-file=' + data], lock: false });
  await start(cb);
  check('L2 --data-file=PATH launch is exempt too (even if another copy runs)', cb.counts().lockAsked === 0 && cb.counts().quitCalls === 0 && last(cb, 'initial-data') !== null);
  check('L1 window title starts as Copper', c.electron.BrowserWindow.last.opts.title === 'Copper');
  check('L1 main.js uses the single-copy lock and the second-instance event', /requestSingleInstanceLock\(\)/.test(rd('main.js')) && /'second-instance'/.test(rd('main.js')));

  // ---------- L2: --data-file launch option ----------
  const viaArg = path.join(root, 'viaarg.json'); fs.writeFileSync(viaArg, good(7));
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n', argv: ['--data-file', viaArg] });
  await start(c);
  check('L2 --data-file <path> beats .env', last(c, 'initial-data').path === viaArg);
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n', argv: ['--data-file=' + viaArg] });
  await start(c);
  check('L2 --data-file=<path> form works', last(c, 'initial-data').path === viaArg);
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n', argv: ['--data-file'] });
  await start(c);
  check('L2 --data-file with no value is ignored (falls back to .env)', last(c, 'initial-data').path === data);
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n', argv: ['--data-file=', '--other'] });
  await start(c);
  check('L2 empty --data-file= is ignored', last(c, 'initial-data').path === data);
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n', argv: ['--data-file', path.join(root, 'no', 'such.json')] });
  await start(c);
  check('L2 --data-file pointing at a missing file -> missing screen, the .env file is NOT used instead', last(c, 'load-problem') && last(c, 'load-problem').state === 'missing' && last(c, 'initial-data') === null);

  // ---------- L2: choosing another file ----------
  data = path.join(root, 'cur.json'); fs.writeFileSync(data, good(2));
  const other = path.join(root, 'other.json'); fs.writeFileSync(other, good(8));
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  await start(c);
  c.electron._dialog = { canceled: true, filePaths: [] };
  r = await c.ipc['load-file']();
  check('L2 load-file cancelled -> canceled, session unchanged', r.ok === false && r.canceled === true && (await c.ipc['save-data']({}, good(3))).ok === true);
  c.electron._dialog = { canceled: false, filePaths: [bad] };
  r = await c.ipc['load-file']();
  check('L2 load-file with a corrupt file -> problem, old session still saves to the OLD file', r.ok === false && r.problem && r.problem.state === 'corrupt' && (await c.ipc['save-data']({}, good(4))).ok === true && JSON.parse(fs.readFileSync(data, 'utf8')).transactions.length === 4 && fs.readFileSync(bad, 'utf8') === '{"transactions": [ {"id":');
  c.electron._dialog = { canceled: false, filePaths: [other] };
  r = await c.ipc['load-file']();
  check('L2 load-file with a good file switches, saves go to the new file only', r.ok === true && JSON.parse(r.data).transactions.length === 8 && (await c.ipc['save-data']({}, good(9))).ok && JSON.parse(fs.readFileSync(other, 'utf8')).transactions.length === 9 && JSON.parse(fs.readFileSync(data, 'utf8')).transactions.length === 4);
  // recovery from a problem start
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + bad + '\n' });
  await start(c);
  c.electron._dialog = { canceled: false, filePaths: [other] };
  r = await c.ipc['load-file']();
  check('L2 problem start recovers by choosing a good file', r.ok === true && (await c.ipc['save-data']({}, good(10))).ok === true);

  // ---------- L2: import, external, backups folder ----------
  c.electron._dialog = { canceled: false, filePaths: [bad] };
  r = await c.ipc['import-file']();
  check('L2 import-file of a corrupt file -> ok:false, no throw', r.ok === false && typeof r.error === 'string');
  c.electron._dialog = { canceled: false, filePaths: [other] };
  r = await c.ipc['import-file']();
  check('L2 import-file of a good file returns its text', r.ok === true && JSON.parse(r.data).transactions.length === 10);
  c.electron._dialog = { canceled: true, filePaths: [] };
  check('L2 import-file cancelled', (await c.ipc['import-file']()).ok === false);
  await c.ipc['open-external']({}, 'https://example.com'); await c.ipc['open-external']({}, 'file:///C:/Windows/system32/calc.exe'); await c.ipc['open-external']({}, 'javascript:alert(1)'); await c.ipc['open-external']({}, undefined); await c.ipc['open-external']({}, { toString() { return 'https://x' } });
  check('L2 open-external opens https only', c.opened.filter(x => x.startsWith('EXT')).join('|') === 'EXT https://example.com');
  c.opened.length = 0;
  check('L2 open-backups-folder opens the backups folder', (await c.ipc['open-backups-folder']()) === '' && c.opened[0] === path.join(path.dirname(other), 'backups'));
  c.opened.length = 0; c.electron._openPathResult = 'Failed to open';
  await c.ipc['open-backups-folder']();
  check('L2 no backups folder yet -> opens the data folder instead', c.opened.length === 2 && c.opened[1] === path.dirname(other));

  // ---------- L2: closing the window ----------
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  await start(c);
  const win = c.electron.BrowserWindow.last;
  win.close();
  check('L2 closing is held back and the page is asked to save first', c.closes().closedNow === 0 && c.sent.some(x => x[0] === 'flush-request'));
  await c.ipc['flush-done']();
  check('L2 once the page says it is done, the window really closes', c.closes().closedNow === 1);
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  await start(c);
  c.electron.BrowserWindow.last.close();
  const fallback = c.timers.find(t => t.ms === 3000);
  check('L2 a 3-second fallback timer exists (never stuck open)', !!fallback);
  fallback.fn();
  check('L2 fallback closes the window if the page never answers', c.closes().closedNow === 1);

  // ---------- L4 sustained ----------
  data = path.join(root, 'sust.json'); fs.writeFileSync(data, good(1));
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  await start(c);
  let ok = 0; for (let i = 0; i < 200; i++) { if ((await c.ipc['save-data']({}, good(i + 1))).ok) ok++; }
  check('L4 200 saves through the real handler all ok', ok === 200 && JSON.parse(fs.readFileSync(data, 'utf8')).transactions.length === 200);
  const all = await Promise.all(Array.from({ length: 50 }, (_, i) => c.ipc['save-data']({}, good(300 + i))));
  check('L4 50 saves fired at once: all ok, file valid', all.every(x => x.ok) && JSON.parse(fs.readFileSync(data, 'utf8')).transactions.length >= 300);
  check('L4 backups stay capped', fs.readdirSync(path.join(path.dirname(data), 'backups')).length <= 30);
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + bad + '\n' });
  await start(c);
  let refused = 0; for (let i = 0; i < 200; i++) { if (!(await c.ipc['save-data']({}, good(i + 1))).ok) refused++; }
  check('L4 200 saves against a corrupt file all refused, file untouched', refused === 200 && fs.readFileSync(bad, 'utf8') === '{"transactions": [ {"id":');

  // ---------- L5 extreme ----------
  c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + data + '\n' });
  for (const h of ['save-data', 'create-new-file', 'load-file', 'import-file', 'open-backups-folder', 'get-app-info', 'open-external']) check('L5 handler ' + h + ' registered before the window loads', typeof c.ipc[h] === 'function' || h === 'flush-done');
  await tick(); await tick(); c.restoreEnv();
  for (const badArg of [undefined, null, 5, {}, [], '   ', 'undefined', 'null']) {
    const x = await c.ipc['save-data']({}, badArg);
    check('L5 save-data(' + JSON.stringify(badArg) + ') refused without throwing', x.ok === false);
  }
  r = await c.ipc['save-data']({}, good(2));
  check('L5 save before the page finished loading is refused (session not opened), nothing written', r.ok === false);
  const before = fs.readFileSync(data, 'utf8');
  check('L5 data file unchanged by all of that', before.length > 10 && JSON.parse(before).transactions.length >= 300);
  c.wcHandlers['did-finish-load'](); c.wcHandlers['did-finish-load']();
  check('L5 page reloading twice just re-sends the data', c.sent.filter(x => x[0] === 'initial-data').length === 2);
  const win2 = c.electron.BrowserWindow.last;
  for (let i = 0; i < 20; i++) win2.close();
  check('L5 20 rapid close attempts never close before the page answers', c.closes().closedNow === 0);

  // ---------- L2: bank import (read-only) ----------
  {
    const bdir = path.join(root, 'bankcsv'); fs.mkdirSync(bdir);
    fs.writeFileSync(path.join(bdir, 'vault.csv'), 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,11/05/2026,"SHOP A",-12.50,X,,,\nDEBIT,11/01/2026,"FILLER",-7.77,X,,,\n');
    const idata = { schemaVersion: 2, accounts: [{ id: 'vault', name: 'vault', kind: 'bank', role: 'vault', openingCents: 0, openingDate: '2026-01-01', closed: false }], transactions: [{ id: 'b-vault-00001', accountId: 'vault', date: '2026-11-01', amountCents: -777, description: 'FILLER', bankText: 'FILLER', type: 'transaction', source: 'bank' }] };
    const dfile = path.join(root, 'imp-cur.json'); fs.writeFileSync(dfile, good(3));
    c = setupCase({ envLine: 'FINANCIAL_DATA_PATH=' + dfile + '\n' });
    await start(c);
    const hash = (p) => require('crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    const h0 = hash(dfile), b0 = hash(path.join(bdir, 'vault.csv'));
    c.electron._dialog = { canceled: true, filePaths: [] };
    r = await c.ipc['import-choose-folder']({}, 'C:\\start\\here');
    check('import: choosing a folder and cancelling gives canceled', r.ok === false && r.canceled === true);
    check('import: the dialog is a folder picker that starts where the page said', c.electron._lastDialogOpts.properties.join() === 'openDirectory' && c.electron._lastDialogOpts.defaultPath === 'C:\\start\\here');
    c.electron._dialog = { canceled: false, filePaths: [bdir] };
    r = await c.ipc['import-choose-folder']({});
    check('import: a chosen folder comes back, and with no start folder the Downloads folder is offered', r.ok === true && r.folder === bdir && typeof c.electron._lastDialogOpts.defaultPath === 'string' && c.electron._lastDialogOpts.defaultPath.length > 0);
    c.electron._dialog = { canceled: false, filePaths: [] };
    r = await c.ipc['import-choose-folder']({}, 5);
    check('import: an empty answer from the dialog is treated as cancelled, and a start folder of the wrong type is ignored', r.ok === false && r.canceled === true && c.electron._lastDialogOpts.defaultPath !== 5);
    r = await c.ipc['import-run']({}, { folder: bdir, data: idata, today: '2026-12-21' });
    check('import: a preview runs on the data the page sends: one new row, nothing saved', r.ok === true && r.changed === true && r.accounts[0].added === 1 && r.data === undefined && r.files.length === 5 && /1 added/.test(r.summary), JSON.stringify(r.errors));
    r = await c.ipc['import-run']({}, { folder: bdir, data: idata, today: '2026-12-21', includeData: true });
    check('import: includeData brings the new data back (2 entries)', r.ok === true && r.data.transactions.length === 2);
    r = await c.ipc['import-run']({}, { folder: bdir, data: idata, today: '2026-12-21', includeData: 'yes' });
    check('import: includeData must be exactly true', r.ok === true && r.data === undefined);
    check('import: the data file and the bank file are untouched', hash(dfile) === h0 && hash(path.join(bdir, 'vault.csv')) === b0 && fs.readdirSync(bdir).join() === 'vault.csv');
    for (const bad of [null, undefined, 'x', 5, []]) { r = await c.ipc['import-run']({}, bad); check('import: a junk request (' + JSON.stringify(bad) + ') is a clean error with the usual shape', r.ok === false && Array.isArray(r.errors) && Array.isArray(r.files) && typeof r.summary === 'string' && !/could not run/.test(r.errors[0])); }
    r = await c.ipc['import-run']({}, { folder: path.join(root, 'nope'), data: idata, today: '2026-12-21' });
    check('import: a folder that is not there is a clean error', r.ok === false && /cannot be read/.test(r.errors[0]));
    r = await c.ipc['import-run']({}, { get decisions() { throw new Error('boom'); }, folder: bdir, data: idata, today: '2026-12-21' });
    check('import: if the runner itself throws, the answer is a clean error, never a crash', r.ok === false && /the import could not run: boom/.test(r.errors[0]) && r.balance === null && r.summary.startsWith('ERROR '));
    check('import: preload exposes both calls', /importChooseFolder:[^\n]*import-choose-folder/.test(preSrc) && /importRun:[^\n]*import-run/.test(preSrc));
    check('import: main.js hands the runner nothing but the five named fields', /importrunner\.run\(\{ folder: r\.folder, data: r\.data, decisions: r\.decisions, today: r\.today, cardOwed: r\.cardOwed, includeData: r\.includeData === true \}\)/.test(mainSrc));
  }

  console.log(failed === 0 ? passed + '/' + passed + ' passed' : passed + '/' + (passed + failed) + ' passed, ' + failed + ' FAILED');
  fs.rmSync(root, { recursive: true, force: true });
  process.exit(failed === 0 ? 0 : 1);
})().catch(e => { console.log('TEST CRASHED: ' + e.stack); process.exit(2); });