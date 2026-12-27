// Run:  node installerconfig.test.js     (from apps/financial-tracker)
// Checks the Windows installer settings and the pieces the installed app needs. Read-only.
const fs = require('fs'), path = require('path');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const here = __dirname;
const rd = (f) => fs.readFileSync(path.join(here, f), 'utf8');
const pkg = JSON.parse(rd('package.json'));
const b = pkg.build || {};
const files = Array.isArray(b.files) ? b.files : [];

// ---------- L1: installer settings ----------
check('L1 app name is Copper', b.productName === 'Copper');
check('L1 the window title is Copper', /<title>Copper<\/title>/.test(rd('index.html')));
check('L1 the build makes an installer (nsis), not a portable file', JSON.stringify((b.win || {}).target) === JSON.stringify(['nsis']));
const n = b.nsis || {};
check('L1 one-click install', n.oneClick === true);
check('L1 installs for the current user only', n.perMachine === false);
check('L1 never asks for administrator rights', n.allowElevation === false);
check('L1 Desktop and Start Menu shortcuts named Copper', n.createDesktopShortcut === true && n.createStartMenuShortcut === true && n.shortcutName === 'Copper');
check('L1 appId is set', typeof b.appId === 'string' && b.appId.length > 5);

// ---------- L1: tool versions ----------
const dev = pkg.devDependencies || {};
const exact = (v) => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v);
check('L1 Electron is pinned to one exact version (no ^ or ~)', exact(dev.electron), String(dev.electron));
check('L1 Electron is a supported line (43 or newer)', exact(dev.electron) && Number(dev.electron.split('.')[0]) >= 43, String(dev.electron));
check('L1 electron-builder (makes the installer) is installed and pinned exactly', exact(dev['electron-builder']), String(dev['electron-builder']));
check('L1 the app has no run-time packages (the installer ships only the listed files)', !pkg.dependencies || Object.keys(pkg.dependencies).length === 0);
let lock = null; try { lock = JSON.parse(rd('package-lock.json')); } catch (e) { /* checked below */ }
const lp = (lock && lock.packages) || {};
check('L1 package-lock.json matches the pinned Electron', !!(lp['node_modules/electron'] && lp['node_modules/electron'].version === dev.electron), String(lp['node_modules/electron'] && lp['node_modules/electron'].version));
check('L1 package-lock.json matches the pinned electron-builder', !!(lp['node_modules/electron-builder'] && lp['node_modules/electron-builder'].version === dev['electron-builder']));

// ---------- L1: the icon ----------
const iconPath = path.join(here, 'icon.png');
check('L1 icon.png exists', fs.existsSync(iconPath));
let w = 0, h = 0, isPng = false;
try {
  const buf = fs.readFileSync(iconPath);
  isPng = buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && buf.slice(12, 16).toString() === 'IHDR';
  w = buf.readUInt32BE(16); h = buf.readUInt32BE(20);
} catch (e) { /* the checks below fail */ }
check('L1 icon.png is a real PNG', isPng);
check('L1 icon.png is square and at least 256 pixels (the installer needs that)', w === h && w >= 256, w + 'x' + h);
check('L1 the build uses icon.png', (b.win || {}).icon === 'icon.png');
check('L1 icon.svg (the drawing) is kept', fs.existsSync(path.join(here, 'icon.svg')));

// ---------- L1: everything the app needs is packaged ----------
check('L1 icon.png is packaged (the window icon)', files.includes('icon.png'));
const localScripts = [...rd('index.html').matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).filter(s => !/^https?:/.test(s));
check('L1 index.html loads local scripts', localScripts.length >= 8, String(localScripts.length));
for (const s of localScripts) {
  const covered = files.includes(s) || files.some(f => f.endsWith('/**/*') && s.startsWith(f.slice(0, -4)));
  check('L1 packaged: ' + s, covered);
}
for (const f of ['main.js', 'preload.js', 'session.js', 'datastore.js', 'installedenv.js']) {
  for (const m of rd(f).matchAll(/require\('\.\/([^']+)'\)/g)) {
    const need = m[1].endsWith('.js') ? m[1] : m[1] + '.js';
    check('L1 packaged: ' + need + ' (needed by ' + f + ')', files.includes(need));
  }
}
check('L1 the packaged entry file is main.js and it is listed', pkg.main === 'main.js' && files.includes('main.js'));
for (const f of files.filter(x => !x.includes('*'))) check('L1 listed file exists: ' + f, fs.existsSync(path.join(here, f)));
check('L1 no test files or tools are packaged', !files.some(f => /\.test\.js$|^bank(build|open|classify|loan|match|write|statement)|^migrate|^nicknamehelp|^nicknameimport|^numbers/.test(f)));

// ---------- L1: the test chain runs this suite ----------
check('L1 npm test runs installerconfig.test.js', /node installerconfig\.test\.js/.test(pkg.scripts.test));

// ---------- L2: where an installed app looks for the FORGE .env file ----------
const ie = require('./installedenv.js');
check('L2 default location is the real FORGE shared .env', ie.FORGE_ENV_FILE === 'D:\\Projects\\Forge\\shared\\.env');
check('L2 no variable -> the default', ie.installedEnvFile({}) === ie.FORGE_ENV_FILE);
check('L2 FORGE_ENV_FILE variable overrides it', ie.installedEnvFile({ FORGE_ENV_FILE: 'E:\\x\\.env' }) === 'E:\\x\\.env');
check('L2 a blank variable is ignored', ie.installedEnvFile({ FORGE_ENV_FILE: '   ' }) === ie.FORGE_ENV_FILE);
check('L2 spaces around the variable are trimmed', ie.installedEnvFile({ FORGE_ENV_FILE: '  E:\\y\\.env ' }) === 'E:\\y\\.env');
check('L2 a non-text variable is ignored', ie.installedEnvFile({ FORGE_ENV_FILE: 5 }) === ie.FORGE_ENV_FILE);
check('L2 main.js has no drive-letter path (the default lives only in installedenv.js)', !/[A-Z]:\\\\/.test(rd('main.js')) && !/[A-Z]:\\\\/.test(rd('session.js')));
check('L2 main.js reads that file only when the app is installed', /app\.isPackaged\s*\?\s*readDotEnvValue\(installedEnvFile\(process\.env\)/.test(rd('main.js')));

console.log(failed === 0 ? passed + '/' + passed + ' passed' : passed + '/' + (passed + failed) + ' passed, ' + failed + ' FAILED');
process.exit(failed === 0 ? 0 : 1);