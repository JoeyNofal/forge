// bankbuild.js - READ-ONLY preview: rebuilds the five bank accounts from the bank CSV files and PROVES the result.
// It never writes anything (writing comes in a later step). For each bank account the new ledger must show the
// bank's own balance at the end of EVERY day; for each card it must end at what you owe now.
//   Run:  node bankbuild.js <v2-file.json> <csv-folder> --owed freedom=0 --owed savor=0
'use strict';
const fs = require('fs'), path = require('path');
const B = require('../../bankcsv.js'), O = require('../../bankopen.js'), NK = require('../../nicknames.js');

// file name -> [tracker account id, kind]
const PLAN = [['vault', 'vault', 'bank'], ['flex', 'flex', 'bank'], ['funds', 'funds', 'bank'], ['freedom', 'cc', 'card'], ['savor', 'cc2', 'card']];
const FAR = '2199-12-31';
const money = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toFixed(2);
const pad = (n) => String(n).padStart(5, '0');

// Bank text without reference numbers, so the entry reads nicely. The original text is kept in bankText.
const { cleanDescription } = require('../../bankdesc.js');

// folder -> inputs (one per account) or { error }
function loadInputs(folder, owed, zero) {
  const inputs = [];
  for (const [name, accountId, kind] of PLAN) {
    let text;
    try { text = fs.readFileSync(path.join(folder, name + '.csv'), 'utf8'); } catch (e) { return { error: name + '.csv not found in ' + folder }; }
    const p = B.parseBankCsv(text);
    if (!p.format) return { error: name + '.csv: ' + p.problems[0].reason };
    if (p.problems.length || p.skipped.length) return { error: name + '.csv has ' + p.problems.length + ' problem row(s) and ' + p.skipped.length + ' skipped row(s) - fix these first' };
    const opening = kind === 'bank' ? O.openingFromBalances(p.rows) : O.cardOpening(p.rows, name, owed, zero);
    if (opening.error) return { error: name + '.csv: ' + opening.error + (opening.error === 'needs --owed' ? ' (add --owed ' + name + '=<amount> or --owed-zero-after ' + name + '=last-payment)' : '') };
    if (kind === 'bank' && !opening.matches) return { error: name + '.csv: its running balance does not add up (file incomplete?)' };
    const newestFirst = p.rows.length < 2 || p.rows[0].date >= p.rows[p.rows.length - 1].date;
    inputs.push({ name, accountId, kind, rows: p.rows, opening, chrono: newestFirst ? p.rows.slice().reverse() : p.rows.slice(), owed: kind === 'card' ? opening.endCents : null, assumed: opening.assumed || null });
  }
  return { inputs };
}

// Pure. Returns { data, removed, detached, added, nickInfo } and never changes `data`.
// nicks = tidied nickname rules (optional): an entry whose original bank text fits a rule gets that rule's name.
function rebuild(data, inputs, nicks) {
  const nd = JSON.parse(JSON.stringify(data));
  const five = new Set(inputs.map((i) => i.accountId));
  const old = Array.isArray(nd.transactions) ? nd.transactions : [];
  const removed = old.filter((t) => t && five.has(t.accountId));
  const keep = old.filter((t) => !(t && five.has(t.accountId)));
  const gone = new Set(removed.map((t) => t.id));
  let detached = 0;
  for (const t of keep) if (t && t.linkedId && gone.has(t.linkedId)) { delete t.linkedId; delete t.transferId; t.note = (t.note ? t.note + ' | ' : '') + 'its transfer partner was replaced by bank rows'; detached++; }
  const added = [];
  const usedNicks = new Set();
  let nicknamed = 0;
  for (const inp of inputs) {
    const a = nd.accounts.find((x) => x && x.id === inp.accountId);
    if (!a) throw new Error('the tracker file has no account "' + inp.accountId + '"');
    a.openingCents = inp.opening.openingCents; a.openingDate = inp.opening.openingDate;
    inp.chrono.forEach((r, i) => {
      const bankText = String(r.description).slice(0, 300);
      const nick = nicks ? NK.pick(nicks, bankText, r.amountCents) : null;
      if (nick) { usedNicks.add(nick); nicknamed++; }
      const e = { id: 'b-' + inp.accountId + '-' + pad(i + 1), accountId: inp.accountId, date: r.date, amountCents: r.amountCents, description: nick ? nick.show : cleanDescription(r.description), bankText, type: 'transaction', source: 'bank' };
      if (r.type) e.bankType = r.type;
      if (r.category) e.category = r.category;
      added.push(e);
    });
  }
  nd.transactions = keep.concat(added);
  let nickInfo = null;
  if (nicks && nicks.length) { nd.nicknames = JSON.parse(JSON.stringify(nicks)); nickInfo = { entries: nicknamed, rules: nicks.length, unused: nicks.filter((x) => !usedNicks.has(x)).length }; }
  return { data: nd, removed, detached, added, nickInfo };
}

module.exports = { cleanDescription, loadInputs, rebuild };
