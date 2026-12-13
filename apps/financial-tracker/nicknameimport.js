#!/usr/bin/env node
// nicknameimport.js - adds a LIST of nickname rules to a COPY of your data file in one step (and can apply them).
// It never changes the file you give it: the result goes to a NEW file, which must not exist yet.
//
//   node nicknameimport.js <data-file.json> <rules.json> --write <new-file.json> [--apply]
//
// rules.json is a list: [ { "match": "words in the bank text", "show": "name to show", "amount": "750.00" (optional) }, ... ]
// Printed: counts and rule numbers only, never your names or text.
'use strict';
const fs = require('fs'), path = require('path');
const NK = require('./nicknames.js'), L = require('./ledger.js'), B = require('./bankcsv.js');

// The rules as written in rules.json -> tidied rules. All or nothing: { ok:true, rules } or { ok:false, errors:[{ index, error }] }.
function parseRules(list) {
  if (!Array.isArray(list)) return { ok: false, errors: [{ index: 0, error: 'the rules file is not a list' }] };
  const errors = [], mapped = [];
  list.forEach((r, i) => {
    const index = i + 1;
    if (!r || typeof r !== 'object' || Array.isArray(r)) { errors.push({ index, error: 'not a rule' }); mapped.push(null); return; }
    const out = { match: r.match, show: r.show };
    if (r.amount !== undefined && r.amount !== null && r.amount !== '') {
      const s = String(r.amount).trim().replace(/[$,]/g, '');
      const cents = /^\d+(\.\d{1,2})?$/.test(s) ? B.toCents(s) : null;
      if (!cents || cents <= 0) { errors.push({ index, error: 'the amount must be a plain amount above 0, like 750 or 750.50' }); mapped.push(null); return; }
      out.amountCents = cents;
    }
    mapped.push(out);
  });
  if (errors.length) return { ok: false, errors };
  return NK.tidyRules(mapped);
}

// Add `list` (the new rules) after the rules already in `data`. Returns
//   { ok:true, data, added, wins:[{ index, wins }], silent:[index...], renamed, byHand }  or  { ok:false, errors:[{ index, error }] }
// wins = how many entries that rule would name; silent = rules that would name nothing (wrong words, or another rule always wins).
function importRules(data, list, options) {
  const o = options || {};
  if (!data || typeof data !== 'object' || data.schemaVersion !== 2 || !Array.isArray(data.transactions)) return { ok: false, errors: [{ index: 0, error: 'this is not a version 2 data file' }] };
  const have = NK.tidyRules(data.nicknames === undefined ? [] : data.nicknames);
  if (!have.ok) return { ok: false, errors: [{ index: 0, error: 'the nickname list already in the file is not usable' }] };
  const add = parseRules(list);
  if (!add.ok) return { ok: false, errors: add.errors };
  const all = NK.tidyRules(have.rules.concat(add.rules));
  if (!all.ok) return { ok: false, errors: all.errors.map((e) => ({ index: e.index > have.rules.length ? e.index - have.rules.length : 0, error: e.error })) };
  const firstNew = have.rules.length, wins = add.rules.map((_, i) => ({ index: i + 1, wins: 0 }));
  for (const x of data.transactions) {
    if (!x || typeof x !== 'object' || typeof x.bankText !== 'string' || !x.bankText.trim() || x.type === 'migration_adjustment' || x.renamedByHand === true) continue;
    const r = NK.pick(all.rules, x.bankText, x.amountCents);
    const at = r ? all.rules.indexOf(r) : -1;
    if (at >= firstNew) wins[at - firstNew].wins++;
  }
  const withRules = Object.assign({}, data, { nicknames: all.rules });
  let out = withRules, renamed = 0, byHand = 0;
  if (o.apply) {
    const ap = NK.applyToTransactions(withRules, all.rules);
    out = ap.data; renamed = ap.changed; byHand = ap.byHand;
  }
  return { ok: true, data: out, added: add.rules.length, wins, silent: wins.filter((w) => w.wins === 0).map((w) => w.index), renamed, byHand };
}

// Write the result to a NEW file only, then read it back and prove nothing but names (and the nickname list) changed.
function writeNew(inPath, outPath, original, result) {
  if (path.resolve(inPath) === path.resolve(outPath)) return { ok: false, error: 'the new file must not be the file you started from' };
  if (!/\.json$/i.test(outPath) || /\.removed\.json$/i.test(outPath)) return { ok: false, error: 'the new file name must end in .json' };
  if (!fs.existsSync(path.dirname(path.resolve(outPath)))) return { ok: false, error: 'the folder for the new file does not exist' };
  if (fs.existsSync(outPath)) return { ok: false, error: 'a file with that name already exists (nothing was written)' };
  try { fs.writeFileSync(outPath, JSON.stringify(result.data, null, 2), { flag: 'wx' }); } catch (e) { return { ok: false, error: 'could not create the new file (' + (e && e.code ? e.code : 'error') + ')' }; }
  const bad = (m) => { try { fs.unlinkSync(outPath); } catch (e) { /* the file we just made */ } return { ok: false, error: 'check after writing failed, the new file was removed: ' + m }; };
  let back;
  try { back = JSON.parse(fs.readFileSync(outPath, 'utf8')); } catch (e) { return bad('it could not be read back'); }
  if (JSON.stringify(back) !== JSON.stringify(result.data)) return bad('it does not match what was meant to be written');
  if (L.validate(back).length) return bad('the ledger shape is not valid');
  if (back.transactions.length !== original.transactions.length) return bad('the number of entries changed');
  for (let i = 0; i < back.transactions.length; i++) {
    const a = back.transactions[i], b = original.transactions[i];
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') { if (JSON.stringify(a) !== JSON.stringify(b)) return bad('an entry changed'); continue; }
    const keys = new Set(Object.keys(a).concat(Object.keys(b)));
    keys.delete('description');
    for (const k of keys) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return bad('something other than a name changed');
  }
  const keys = new Set(Object.keys(back).concat(Object.keys(original))); keys.delete('transactions'); keys.delete('nicknames');
  for (const k of keys) if (JSON.stringify(back[k]) !== JSON.stringify(original[k])) return bad('something outside the entries changed');
  if (L.netWorthCents(back, '2199-12-31') !== L.netWorthCents(original, '2199-12-31')) return bad('net worth changed');
  return { ok: true };
}

module.exports = { parseRules, importRules, writeNew };

if (require.main === module) {
  const a = process.argv.slice(2);
  const pos = a.filter((x, i) => !x.startsWith('--') && a[i - 1] !== '--write');
  const wi = a.indexOf('--write');
  const outPath = wi >= 0 ? a[wi + 1] : undefined;
  if (pos.length !== 2 || !outPath || outPath.startsWith('--')) { console.log('Usage: node nicknameimport.js <data-file.json> <rules.json> --write <new-file.json> [--apply]'); process.exit(2); }
  const read = (p, what) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { console.log('Could not read the ' + what + ' (' + (e && e.code ? e.code : 'not valid JSON') + ')'); process.exit(2); } };
  const data = read(pos[0], 'data file'), list = read(pos[1], 'rules file');
  const r = importRules(data, list, { apply: a.includes('--apply') });
  if (!r.ok) { console.log('Not written. Problem(s):\n' + r.errors.map((e) => '  ' + (e.index ? 'rule ' + e.index + ': ' : '') + e.error).join('\n')); process.exit(2); }
  const w = writeNew(pos[0], outPath, data, r);
  const lines = ['rules added: ' + r.added + (a.includes('--apply') ? ' | entries renamed: ' + r.renamed + ' | named by hand and left alone: ' + r.byHand : ' | (not applied: use --apply, or press Apply in Settings)')];
  lines.push('entries each new rule would name: ' + r.wins.map((x) => x.index + ':' + x.wins).join('  '));
  lines.push(r.silent.length ? 'WARNING: these rules name NOTHING (wrong words, or another rule always wins): ' + r.silent.join(', ') : 'every rule names at least one entry');
  lines.push(w.ok ? 'WRITTEN and VERIFIED: ' + outPath + '  (only names changed; ledger valid; net worth unchanged; the file you started from was not touched)' : 'NOT WRITTEN: ' + w.error);
  console.log(lines.join('\n'));
  process.exit(w.ok ? 0 : 2);
}