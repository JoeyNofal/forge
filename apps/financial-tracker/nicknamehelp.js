#!/usr/bin/env node
// nicknamehelp.js - READ-ONLY helper: lists the bank-text patterns in YOUR data file that are worth a nickname,
// with the exact "Bank text contains" words to type and the amounts that repeat. It never writes anything.
// It prints your real bank text on YOUR screen only: do not paste its output into a chat.
//
//   node nicknamehelp.js <data-file.json> [--top 30] [--min 3] [--account vault]
'use strict';
const fs = require('fs');
const NK = require('./nicknames.js');

const money = (c) => '$' + (c / 100).toFixed(2);
const WORD = /^[a-z][a-z'&.\-]*$/i;

// The leading plain words of the ORIGINAL bank text (up to 4), stopping at the first number, #, * or other symbol.
// Because they are the first words as written, "contains these words" always matches the entries they came from.
function stemOf(bankText) {
  if (typeof bankText !== 'string') return null;
  const words = [];
  for (const tok of bankText.trim().split(/\s+/)) {
    if (!WORD.test(tok)) break;
    words.push(tok.toLowerCase());
    if (words.length === 4) break;
  }
  const s = words.join(' ');
  return s.length >= 4 ? s : null;
}

// Group the entries that could get a nickname. Returns { ok, groups, stats } or { ok:false, error }.
//   options: { min (default 3), account (an account id, optional) }
function analyse(data, options) {
  const o = options || {};
  const min = Number.isInteger(o.min) && o.min >= 1 ? o.min : 3;
  if (!data || typeof data !== 'object' || data.schemaVersion !== 2 || !Array.isArray(data.transactions)) return { ok: false, error: 'this is not a version 2 data file' };
  const t = NK.tidyRules(data.nicknames === undefined ? [] : data.nicknames);
  const rules = t.ok ? t.rules : [];
  const names = {};
  for (const a of Array.isArray(data.accounts) ? data.accounts : []) if (a && typeof a.id === 'string') names[a.id] = typeof a.name === 'string' ? a.name : a.id;
  const stats = { eligible: 0, covered: 0, byHand: 0, noWords: 0, inGroups: 0, rulesIgnored: !t.ok };
  const groups = new Map(), pool = [];
  for (const x of data.transactions) {
    if (!x || typeof x !== 'object' || typeof x.bankText !== 'string' || !x.bankText.trim() || x.type === 'migration_adjustment') continue;
    if (o.account && x.accountId !== o.account) continue;
    stats.eligible++;
    if (x.renamedByHand === true) { stats.byHand++; continue; }
    if (NK.pick(rules, x.bankText, x.amountCents)) { stats.covered++; continue; }
    const stem = stemOf(x.bankText);
    if (!stem) { stats.noWords++; continue; }
    pool.push({ stem, text: x.bankText, amount: x.amountCents });
    let g = groups.get(stem);
    if (!g) { g = { stem, count: 0, accounts: {}, amounts: new Map(), first: x.date, last: x.date, matching: 0 }; groups.set(stem, g); }
    g.count++;
    g.accounts[x.accountId] = (g.accounts[x.accountId] || 0) + 1;
    if (Number.isSafeInteger(x.amountCents)) { const k = Math.abs(x.amountCents); g.amounts.set(k, (g.amounts.get(k) || 0) + 1); }
    if (typeof x.date === 'string') { if (x.date < g.first) g.first = x.date; if (x.date > g.last) g.last = x.date; }
  }
  const list = [...groups.values()].filter((g) => g.count >= min);
  for (const g of list) {
    g.top = [...g.amounts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3).map(([cents, count]) => ({ cents, count }));
    g.accountText = Object.keys(g.accounts).sort((a, b) => g.accounts[b] - g.accounts[a] || (a < b ? -1 : 1)).map((id) => (names[id] || id) + ' ' + g.accounts[id]).join(', ');
    g.amountRuleUseful = g.top.length > 0 && g.top[0].count >= 3 && g.top[0].count < g.count;
    // entries from OTHER groups that the same words would also catch (a warning that the wording is broad)
    const probe = [{ match: g.stem, show: 'x' }];
    g.alsoMatches = pool.reduce((acc, p) => acc + (p.stem !== g.stem && NK.pick(probe, p.text, p.amount) ? 1 : 0), 0);
    stats.inGroups += g.count;
  }
  list.sort((a, b) => b.count - a.count || (a.stem < b.stem ? -1 : a.stem > b.stem ? 1 : 0));
  return { ok: true, groups: list, stats, rulesCount: rules.length };
}

function render(res, top) {
  if (!res.ok) return 'CANNOT READ: ' + res.error;
  const s = res.stats, n = Number.isInteger(top) && top > 0 ? top : 30;
  const L = [];
  L.push('This shows your real bank text on YOUR screen only. Do not paste it into a chat.');
  L.push(s.eligible + ' bank entries looked at: ' + s.covered + ' already named by your rules, ' + s.byHand + ' named by hand, ' + s.noWords + ' with no usable words, ' + s.inGroups + ' in the groups below (groups smaller than the minimum are not listed).');
  if (s.rulesIgnored) L.push('(The nickname list in the file is not usable, so it was ignored.)');
  if (!res.groups.length) { L.push('Nothing left to suggest.'); return L.join('\n'); }
  L.push('');
  L.push('  #  entries  accounts / "Bank text contains" words to type / repeating amounts');
  res.groups.slice(0, n).forEach((g, i) => {
    L.push(String(i + 1).padStart(3) + '  ' + String(g.count).padStart(6) + '   ' + g.accountText + '  |  ' + g.stem + '  |  ' + g.first + ' to ' + g.last);
    const amts = g.top.map((a) => money(a.cents) + ' x' + a.count).join(', ');
    L.push('                 amounts: ' + (amts || 'none') + (g.amountRuleUseful ? '   <- the same amount repeats: you can add an "Exact amount" rule too' : '') + (g.alsoMatches ? '   (these words also match ' + g.alsoMatches + (g.alsoMatches === 1 ? ' entry' : ' entries') + ' in other groups)' : ''));
  });
  if (res.groups.length > n) L.push('  ... and ' + (res.groups.length - n) + ' more smaller groups (use --top ' + res.groups.length + ' to see them all)');
  return L.join('\n');
}

module.exports = { stemOf, analyse, render };

if (require.main === module) {
  const a = process.argv.slice(2);
  const val = (flag) => { const i = a.indexOf(flag); return i >= 0 ? a[i + 1] : undefined; };
  const file = a.find((x, i) => !x.startsWith('--') && !['--top', '--min', '--account'].includes(a[i - 1]));
  if (!file) { console.log('Usage: node nicknamehelp.js <data-file.json> [--top 30] [--min 3] [--account vault]'); process.exit(2); }
  const num = (s, d) => (s === undefined ? d : /^\d+$/.test(s) && +s >= 1 ? +s : NaN);
  const top = num(val('--top'), 30), min = num(val('--min'), 3);
  if (Number.isNaN(top) || Number.isNaN(min)) { console.log('--top and --min need a whole number of 1 or more'); process.exit(2); }
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.log('Could not read ' + file + ' (' + (e && e.code ? e.code : 'not valid JSON') + ')'); process.exit(2); }
  const res = analyse(data, { min, account: val('--account') });
  console.log(render(res, top));
  process.exit(res.ok ? 0 : 2);
}