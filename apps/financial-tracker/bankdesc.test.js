// Run:  node bankdesc.test.js     (from apps/financial-tracker)
const fs = require('fs'), path = require('path');
const D = require('./bankdesc.js'), BB = require('./tests/helpers/rebuild.js');
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) passed++; else { failed++; console.log('FAIL: ' + name + (extra ? '  -> ' + extra : '')); } }
const src = fs.readFileSync(path.join(__dirname, 'bankdesc.js'), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const c = D.cleanDescription;

// ---------- L1 static ----------
check('L1 pure: no files, clock, network or other modules', !/require\(|writeFile|new Date|Date\.now|http/.test(src.replace("'use strict';", '')));
check('L1 bankbuild uses this very function (one copy, not two)', BB.cleanDescription === D.cleanDescription);
check('L1 no personal names in the code', !/shireen|hazem|ibrahim|nofal|rayne|cassandra/i.test(src));

// ---------- L2 what is dropped ----------
check('a web id is dropped', c('SHOP A WEB ID: 123456789') === 'SHOP A');
check('a web id in lower case too', c('shop a web id: 555') === 'shop a');
check('a ppd id is dropped', c('PPD ID: 9876543210 PAYROLL') === 'PAYROLL');
check('a transaction number is dropped', c('STORE transaction #: 123456 DONE') === 'STORE DONE');
check('a long number (8+ digits) is dropped', c('Zelle payment to ALEX EXAMPLE 99999999999') === 'Zelle payment to ALEX EXAMPLE');
check('a mixed letters-and-digits reference of 8+ characters is dropped', c('REF AB12CD34EF SHOP') === 'REF SHOP');
check('a masked number is dropped', c('SHOP ####1234') === 'SHOP');
check('a trailing day/month is dropped', c('Payment to Chase card ending in 1111 11/26') === 'Payment to Chase card ending in 1111');
check('exactly 8 digits are dropped, 7 are kept', c('A 12345678 B') === 'A B' && c('A 1234567 B') === 'A 1234567 B');
check('a mixed reference of exactly 8 characters is dropped, 7 are kept', c('REF AB12CD34 SHOP') === 'REF SHOP' && c('REF AB12CD3 SHOP') === 'REF AB12CD3 SHOP');
check('a single # number stays, only a mask of two or more # is dropped', c('STORE #12') === 'STORE #12' && c('STORE ##12') === 'STORE');
check('when everything is dropped the original comes back with its spaces collapsed', c('12345678   99999999') === '12345678 99999999');
// ---------- what is kept ----------
check('short numbers stay', c('STORE 42') === 'STORE 42');
check('a long word without digits stays', c('ABCDEFGHIJ SHOP') === 'ABCDEFGHIJ SHOP');
check('a date in the middle stays', c('PAID 11/26 TO BOB') === 'PAID 11/26 TO BOB');
check('unicode and emoji stay', c('CAFÉ ☕ 日本') === 'CAFÉ ☕ 日本');
check('spaces are collapsed and trimmed', c('  A   B  ') === 'A B');
check('a text that would become empty gives back the original, tidied', c('12345678') === '12345678' && c('####1234') === '####1234' && c('WEB ID: 123456789') === 'WEB ID: 123456789');
check('nothing or junk gives an empty text, never a crash', c(null) === '' && c(undefined) === '' && c('') === '' && c('   ') === '' && c(5) === '5' && c({}) === '[object Object]');
check('at most 200 characters', c('x'.repeat(300)).length === 200 && c('x'.repeat(200)).length === 200 && c('x'.repeat(199)).length === 199);
check('cleaning twice gives the same text (idempotent) on typical bank texts', ['SHOP A WEB ID: 123456789', 'Payment to Chase card ending in 1111 11/26', 'REF AB12CD34EF SHOP', 'STORE 42', 'CAFÉ ☕ 日本', '  A   B  '].every((t) => c(c(t)) === c(t)));
// ---------- L4 / L5 ----------
{
  const big = 'WEB ID: 123456789 '.repeat(20000);
  const t0 = Date.now(); const r = c(big); const ms = Date.now() - t0;
  check('L4 a 360,000-character text is handled, fast, and capped', r.length <= 200 && ms < 3000, ms + ' ms');
  check('L4 10,000 calls are fast and the same every time', (() => { const t = Date.now(); let last; for (let i = 0; i < 10000; i++) last = c('SHOP ' + (i % 7) + ' WEB ID: 123456789 11/26'); return last === c('SHOP ' + (9999 % 7) + ' WEB ID: 123456789 11/26') && last === 'SHOP ' + (9999 % 7) && Date.now() - t < 3000; })());
  check('L5 symbols, quotes, regex characters and newlines never crash', ['A+B (C) [D] $E ^F', 'a "quoted", comma', 'line\nbreak\ttab', '\\d+ .* ?', '\u0000\u0001 weird'].every((t) => { try { return typeof c(t) === 'string'; } catch (e) { return false; } }));
}

console.log(passed + '/' + (passed + failed) + ' passed');
process.exit(failed ? 1 : 0);