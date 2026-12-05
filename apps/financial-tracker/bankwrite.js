// bankwrite.js - writes the rebuilt file, ONLY if the proof passed, and ONLY as a new file (never overwrites).
// It also writes a log next to it holding every old entry that was replaced, so nothing is lost.
// After writing it reads the file back and proves it again; if anything is wrong it removes what it just made.
'use strict';
const fs = require('fs'), path = require('path');
const L = require('./ledger.js'), D = require('./bankbuild.js');

function writeRebuilt(p, outPath, opts) {
  if (!p || p.error) return { ok: false, error: 'nothing to write' + (p && p.error ? ': ' + p.error : '') };
  if (!p.proof || !p.proof.ok || !p.data) return { ok: false, error: 'the proof did not pass, so nothing is written' };
  if (typeof outPath !== 'string' || !outPath) return { ok: false, error: 'no output path given' };
  const out = path.resolve(outPath);
  const norm = (x) => (process.platform === 'win32' ? x.toLowerCase() : x);
  if (opts && opts.inputPath && norm(path.resolve(opts.inputPath)) === norm(out)) return { ok: false, error: 'the output file cannot be the input file' };
  if (!/\.json$/i.test(out)) return { ok: false, error: 'the output file name must end in .json' };
  if (/\.removed\.json$/i.test(out)) return { ok: false, error: 'the output file name cannot end in .removed.json (that is the log)' };
  if (!fs.existsSync(path.dirname(out))) return { ok: false, error: 'the output folder does not exist' };
  const logPath = out.replace(/\.json$/i, '') + '.removed.json';
  if (fs.existsSync(out)) return { ok: false, error: 'that file already exists (it will not be overwritten)' };
  if (fs.existsSync(logPath)) return { ok: false, error: 'the log file already exists (it will not be overwritten): ' + path.basename(logPath) };
  const text = JSON.stringify(p.data, null, 2) + '\n';
  const log = { note: 'Entries of the five bank accounts that were replaced by bank rows. Nothing else was removed.', source: opts && opts.inputPath ? path.basename(opts.inputPath) : null, removedCount: p.rebuilt.removed.length, detachedCount: p.rebuilt.detached, removed: p.rebuilt.removed };
  const logText = JSON.stringify(log, null, 2) + '\n';
  try { fs.writeFileSync(out, text, { flag: 'wx', encoding: 'utf8' }); }
  catch (e) { return { ok: false, error: e && e.code === 'EEXIST' ? 'that file already exists (it will not be overwritten)' : 'could not write: ' + (e && e.message) }; }
  const cleanup = () => { try { fs.unlinkSync(out); } catch (e) { /* already gone */ } try { if (fs.existsSync(logPath) && fs.statSync(logPath).isFile()) fs.unlinkSync(logPath); } catch (e) { /* already gone */ } };
  try { fs.writeFileSync(logPath, logText, { flag: 'wx', encoding: 'utf8' }); }
  catch (e) { try { fs.unlinkSync(out); } catch (e2) { /* already gone */ } return { ok: false, error: 'could not write the log, so nothing was kept: ' + (e && e.message) }; }
  const fails = [];
  try {
    const back = JSON.parse(fs.readFileSync(out, 'utf8'));
    if (JSON.stringify(back) !== JSON.stringify(p.data)) fails.push('the saved file differs from what was built');
    if (L.validate(back).length) fails.push('the saved file fails the shape check');
    const again = D.prove(back, p.inputs);
    if (!again.ok) fails.push('the saved file does not match the bank any more');
    const backLog = JSON.parse(fs.readFileSync(logPath, 'utf8'));
    if (backLog.removedCount !== log.removedCount || !Array.isArray(backLog.removed) || backLog.removed.length !== log.removedCount) fails.push('the log was not saved correctly');
  } catch (e) { fails.push('the saved file could not be read back: ' + (e && e.message)); }
  if (fails.length) { cleanup(); return { ok: false, error: 'verification failed, nothing was kept: ' + fails.join('; ') }; }
  return { ok: true, path: out, logPath, bytes: Buffer.byteLength(text), entries: p.data.transactions.length, accounts: p.data.accounts.length, removed: log.removedCount };
}

module.exports = { writeRebuilt };