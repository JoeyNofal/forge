// importview.js - the "Import bank files" card on the Inputs tab (v2 files only).
// It first shows what an import WOULD do. Only the Import button saves, after a fresh backup.
'use strict';
(function (root) {
  const KEY = 'ft.importFolder';
  let run = 0;   // only the newest check may write on the screen

  function remembered() { try { return root.localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function remember(folder) { try { root.localStorage.setItem(KEY, folder); } catch (e) { /* not being able to remember is harmless */ } }

  // A closed "Show the new rows" list. Everything is written as plain text.
  function listRows(box, rows) {
    box.textContent = '';
    if (!rows.length) return;
    const doc = box.ownerDocument;
    const add = (parent, tag, text) => { const n = doc.createElement(tag); if (text !== undefined) n.textContent = text; parent.appendChild(n); return n; };
    const det = add(box, 'details');
    add(det, 'summary', 'Show the new rows (' + rows.length + ')').style.cursor = 'pointer';
    const table = add(det, 'table');
    const head = add(table, 'tr');
    for (const h of ['Account', 'Date', 'Description', 'Amount (+ in / − out)']) add(head, 'th', h);
    head.lastChild.className = 'num';
    for (const r of rows) {
      const tr = add(table, 'tr');
      add(tr, 'td', r.account);
      add(tr, 'td', day(r.date));
      add(tr, 'td', r.description + (r.transfer ? ' (transfer)' : ''));
      add(tr, 'td', money(r.amountCents)).className = 'num';
    }
  }

  const WHY = {
    'ambiguous': 'Several could match, so it cannot tell which.',
    'near-miss': 'The amount is close to the bank\'s but not the same. A typo?',
    'no-bank-row': 'You typed this, but the bank file has nothing like it.',
    'transfer-pair': 'A transfer you typed. Both halves are decided together.',
    'bank-changed': 'The bank now shows this differently from before.',
  };
  const money = (c) => (c < 0 ? '−' : '+') + '$' + (Math.abs(c) / 100).toFixed(2);

  function closeReview(doc) { const o = doc.getElementById('import-review'); if (o) o.remove(); }

  // What you can do with one of your entries. Value: '', 'merge:<row>', 'different', 'keep', 'remove'.
  function options(it, e) {
    const list = [['', 'Decide later']];
    for (const n of e.fits) list.push(['merge:' + (n - 1), 'Same thing as bank row ' + n + ' (merge)']);
    if (e.fits.length && it.type !== 'bank-changed') list.push(['different', 'Not the same as ' + (e.fits.length > 1 ? 'these rows' : 'that row')]);
    list.push(['keep', 'Keep mine, it is real'], ['remove', 'Remove mine']);
    return list;
  }
  const toDecision = (id, v) => v.startsWith('merge:') ? { typedId: id, action: 'merge', rowIndex: +v.slice(6) } : { typedId: id, action: v };

  // The review window: you choose, then the PREVIEW is worked out again. Nothing is saved.
  function openReview(doc, items, apply) {
    closeReview(doc);
    const add = (parent, tag, text, css) => { const n = doc.createElement(tag); if (text !== undefined) n.textContent = text; if (css) n.style.cssText = css; parent.appendChild(n); return n; };
    const over = add(doc.body, 'div'); over.id = 'import-review'; over.className = 'modal-overlay open';
    const box = add(over, 'div', undefined, 'max-height:85vh;overflow:auto;width:min(640px,92vw)'); box.className = 'modal';
    add(box, 'div', 'Unclear entries (' + items.length + ')').className = 'modal-title';
    add(box, 'div', 'Choose what to do with each of your entries. This only changes the preview; nothing is saved.', 'font-size:0.75rem;color:var(--text3)');
    const picks = [];
    items.forEach((it, i) => {
      const part = add(box, 'div', undefined, 'margin-top:16px;font-size:0.8rem'); part.className = 'review-item';
      add(part, 'strong', (i + 1) + '. ' + (WHY[it.type] || it.type));
      for (const e of it.entries) {
        add(part, 'div', 'Yours: ' + e.account + ', ' + day(e.date) + ', ' + money(e.amountCents) + ', ' + e.description + (e.fits.length ? ' (could be bank row ' + e.fits.join(' or ') + ')' : ''), 'margin-top:4px');
        const sel = add(part, 'select', undefined, 'margin-top:4px;max-width:100%'); sel.className = 'review-pick';
        for (const [value, label] of options(it, e)) add(sel, 'option', label).value = value;
        picks.push({ key: it.key, id: e.id, sel });
      }
      it.rows.forEach((r, k) => add(part, 'div', 'Bank row ' + (k + 1) + ': ' + r.account + ', ' + day(r.date) + ', ' + money(r.amountCents) + ', ' + r.description, 'margin-top:4px;color:var(--text3)'));
    });
    const actions = add(box, 'div'); actions.className = 'modal-actions';
    const close = add(actions, 'button', 'Close'); close.className = 'btn btn-secondary btn-sm'; close.id = 'import-review-close';
    close.addEventListener('click', () => closeReview(doc));
    const use = add(actions, 'button', 'Update the preview'); use.className = 'btn btn-primary btn-sm'; use.id = 'import-review-apply';
    use.addEventListener('click', () => {
      const chosen = {};
      for (const p of picks) if (p.sel.value) (chosen[p.key] = chosen[p.key] || []).push(toDecision(p.id, p.sel.value));
      closeReview(doc);
      apply(chosen);
    });
  }

  const CSS = '#import-card table{width:100%;border-collapse:collapse;font-size:0.9rem;margin-top:8px}'
    + '#import-card th,#import-card td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--border)}'
    + '#import-card th{color:var(--text3);font-weight:500;font-size:0.78rem}'
    + '#import-card .num{text-align:right;white-space:nowrap}'
    + '#import-card summary{cursor:pointer;margin-top:10px;color:var(--text2)}'
    + '#import-card input{background:transparent;color:var(--text);border:1px solid var(--border);border-radius:8px;padding:7px 10px}'
    + '.review-item{border:1px solid var(--border);border-radius:10px;padding:12px}';
  const day = (d) => (root.FTDates && root.FTDates.fmtDate(d)) || d;
  const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);

  // The plain-language answer: a headline, one row per bank account, then anything you should know.
  function report(box, res, name) {
    const doc = box.ownerDocument;
    const add = (parent, tag, text, css) => { const n = doc.createElement(tag); if (text !== undefined) n.textContent = text; if (css) n.style.cssText = css; parent.appendChild(n); return n; };
    box.textContent = '';
    const added = res.accounts.reduce((n, a) => n + a.added, 0);
    const open = (res.open || []).length;
    add(box, 'div', !res.changed ? '✓ You are up to date. Nothing new to import.' : added ? many(added, 'new entry', 'new entries') + ' ready to import' : 'Some changes are ready to import', 'font-size:1.15rem;font-weight:600;margin-bottom:4px');
    const columns = [['New', 'added'], ['Matched to yours', 'merged'], ['Updated', 'reworded'], ['Removed', 'removed'], ['Waiting for you', 'held']]
      .filter((c) => c[1] === 'added' || res.accounts.some((a) => a[c[1]]));
    const table = add(box, 'table'); table.id = 'import-accounts';
    const head = add(table, 'tr');
    add(head, 'th', 'Account');
    for (const c of columns) add(head, 'th', c[0]).className = 'num';
    add(head, 'th', 'Balance');
    const checks = (res.balance && res.balance.accounts) || [];
    for (const a of res.accounts) {
      const tr = add(table, 'tr');
      add(tr, 'td', name(a.accountId));
      for (const c of columns) add(tr, 'td', String(a[c[1]])).className = 'num';
      const b = checks.find((x) => x.accountId === a.accountId);
      const state = !b ? ['—', 'var(--text3)'] : b.status === 'ok' ? ['✓ Matches the bank', 'var(--green)'] : b.status === 'mismatch' ? ['⚠ Does not match', 'var(--red)'] : ['Not checked yet', 'var(--text3)'];
      add(tr, 'td', state[0], 'color:' + state[1]);
    }
    const note = (text, colour) => add(box, 'div', text, 'margin-top:8px;font-size:0.85rem;color:' + (colour || 'var(--text2)'));
    for (const b of checks) {
      if (b.kind === 'card' && b.status === 'mismatch') note(name(b.accountId) + ': Copper would show ' + money(b.first.ledgerCents).slice(1) + ' owed, you typed ' + money(b.first.bankCents).slice(1) + '. A recent or pending charge or payment may not be in the bank file yet.', 'var(--red)');
    }
    for (const w of res.warnings || []) if (!/but you said/.test(w)) note('⚠ ' + w, 'var(--red)');   // card amounts are explained above
    if (open) note(many(open, 'entry needs', 'entries need') + ' your choice. Until then, those are left alone.');
    if (res.linked) note(many(res.linked, 'transfer', 'transfers') + ' between your accounts linked.');
    if (res.waiting) note(many(res.waiting, 'recent entry of yours is', 'recent entries of yours are') + ' not at the bank yet.');
    const missing = (res.files || []).filter((f) => f.status === 'missing').map((f) => f.file + '.csv');
    if (missing.length) note('Not in this folder: ' + missing.join(', '));
    const det = add(box, 'details'); det.id = 'import-details';
    add(det, 'summary', 'Technical details');
    add(det, 'pre', res.summary, 'white-space:pre-wrap;font-size:0.72rem;color:var(--text3);margin-top:6px');
  }

  function mount(App) {
    const doc = root.document, api = root.electronAPI;
    const host = doc.getElementById('view-container');
    if (!App || !App.v2Raw || !host || !api || !api.importRun || !api.importChooseFolder || doc.getElementById('import-card')) return;
    const card = doc.createElement('div');
    card.className = 'card'; card.id = 'import-card'; card.style.marginTop = '16px';
    card.innerHTML = '<div class="section-title">Import bank files</div>'
      + '<div style="font-size:0.75rem;color:var(--text3);margin:6px 0 10px">Check shows what an import would do. Nothing is saved until you press Import.</div>'
      + '<button class="btn btn-secondary btn-sm" id="import-choose">Choose folder</button> '
      + '<button class="btn btn-secondary btn-sm" id="import-check">Check again</button>'
      + '<div id="import-folder" style="font-size:0.72rem;color:var(--text3);margin-top:8px"></div>'
      + '<div id="import-cards" style="margin-top:10px"></div>'
      + '<div id="import-result" style="white-space:pre-wrap;margin-top:12px"></div>'
      + '<div id="import-action"></div>'
      + '<div id="import-unclear"></div>'
      + '<div id="import-new"></div>'
      + '<div id="import-undo" style="margin-top:14px"></div>'
      + '<div id="import-remembered"></div>';
    host.appendChild(card);
    const style = doc.createElement('style'); style.textContent = CSS; card.appendChild(style);
    const el = (id) => card.querySelector('#' + id);
    let folder = remembered();
    let choices = {};   // your decisions, kept only while this card is on screen
    const show = () => {
      el('import-folder').textContent = folder ? 'Folder: ' + folder : 'No folder chosen yet.';
      el('import-check').disabled = !folder;
    };

    let shown = '';   // the summary on screen: an import only goes ahead if it still says the same
    // Optional: what each card app says you owe right now. Blank means "don't check that card".
    const cards = (App.v2Raw.accounts || []).filter((a) => a && (a.id === 'cc' || a.id === 'cc2') && !a.closed);
    for (const a of cards) {
      const label = doc.createElement('label');
      label.style.cssText = 'display:inline-block;margin:0 14px 6px 0;font-size:0.82rem;color:var(--text2)';
      label.textContent = a.name + ' app says you owe (optional) ';
      const input = doc.createElement('input');
      input.type = 'text'; input.inputMode = 'decimal'; input.className = 'form-input'; input.id = 'import-owed-' + a.id;
      input.placeholder = '$'; input.style.cssText = 'width:120px;display:block;margin-top:4px';
      input.addEventListener('change', () => check());
      label.appendChild(input);
      el('import-cards').appendChild(label);
    }
    // The typed amounts in cents, plus the names of any boxes that are not a plain amount.
    function cardOwed() {
      const owed = {}, bad = [];
      for (const a of cards) {
        const text = el('import-owed-' + a.id).value.replace(/[$,\s]/g, '');
        if (!text) continue;
        if (/^-?\d{1,9}(\.\d{1,2})?$/.test(text)) owed[a.id] = Math.round(Number(text) * 100);
        else bad.push(a.name);
      }
      return { owed, bad };
    }
    const request = () => ({ folder, data: App.v2WithExtras(App.v2Raw), today: root.FTDates.todayStr(), decisions: choices, cardOwed: cardOwed().owed });

    // The first press asks "are you sure"; the second one imports.
    function offerImport() {
      const b = doc.createElement('button');
      b.className = 'btn btn-primary btn-sm'; b.id = 'import-go'; b.style.marginBottom = '8px';
      b.textContent = 'Import';
      let sure = false;
      b.addEventListener('click', () => {
        if (!sure) { sure = true; b.textContent = 'Yes, import and save now'; return; }
        b.disabled = true; doImport();
      });
      el('import-action').appendChild(b);
    }

    async function doImport() {
      const mine = ++run, seq = App.editSeq || 0;
      const stop = (why) => { el('import-action').textContent = ''; el('import-result').textContent = why; };
      el('import-choose').disabled = el('import-check').disabled = true;
      try {
        const res = await api.importRun(Object.assign(request(), { includeData: true }));
        if (mine !== run || !card.isConnected) return;
        if (!res || !res.ok || !res.changed || !res.data) return stop('Nothing was imported.\n' + ((res && res.summary) || ''));
        if (res.summary !== shown) return stop('Nothing was imported: something changed since you checked. Press "Check again".');
        const backup = await api.importBackup();
        if (mine !== run || !card.isConnected) return;
        if (!backup || !backup.ok) return stop('Nothing was imported: the backup failed (' + ((backup && backup.error) || 'no answer') + ').');
        if ((App.editSeq || 0) !== seq) return stop('Nothing was imported: you changed something meanwhile. Press "Check again".');
        const kept = App.data.groceries;
        if (res.data.groceries) App.data.groceries = Object.assign({}, res.data.groceries);
        if (!await App.commitV2(res.data, 'Bank files imported and saved')) { App.data.groceries = kept; stop('Nothing was imported: saving failed.'); }
      } catch (e) { stop('Nothing was imported: ' + (e && e.message ? e.message : String(e))); }
      finally { el('import-choose').disabled = false; el('import-check').disabled = !folder; }
    }

    // "Undo last import": shown whenever the file still has the record of one. Two presses, backup first.
    function offerUndo() {
      const last = root.FTBankUndo && api.importBackup ? root.FTBankUndo.describe(App.v2Raw) : null;
      if (!last) return;
      const b = doc.createElement('button');
      b.className = 'btn btn-secondary btn-sm'; b.id = 'import-undo-go';
      const label = 'Undo last import (' + day(last.date) + ': ' + many(last.added, 'entry', 'entries') + ' added)';
      b.textContent = label;
      let sure = false;
      b.addEventListener('click', async () => {
        if (!sure) { sure = true; b.textContent = 'Yes, undo it (renames made on those entries are lost too)'; return; }
        b.disabled = true; run++;
        const stop = (why) => { el('import-result').style.whiteSpace = 'pre-wrap'; el('import-result').textContent = why; el('import-action').textContent = ''; b.disabled = false; sure = false; b.textContent = label; };
        try {
          const res = root.FTBankUndo.undo(App.v2WithExtras(App.v2Raw));
          if (!res.ok) return stop('Nothing was undone: ' + res.errors.join('; '));
          const seq = App.editSeq || 0, raw = App.v2Raw;
          const backup = await api.importBackup();
          if (!card.isConnected) return;
          if (!backup || !backup.ok) return stop('Nothing was undone: the backup failed (' + ((backup && backup.error) || 'no answer') + ').');
          if (App.v2Raw !== raw || (App.editSeq || 0) !== seq) return stop('Nothing was undone: something changed meanwhile. Try again.');
          const kept = App.data.groceries;
          if (res.data.groceries) App.data.groceries = Object.assign({}, res.data.groceries);
          if (!await App.commitV2(res.data, 'Last import undone')) { App.data.groceries = kept; stop('Nothing was undone: saving failed.'); }
        } catch (e) { stop('Nothing was undone: ' + (e && e.message ? e.message : String(e))); }
      });
      el('import-undo').appendChild(b);
    }

    // The choices the file remembers ("keep mine", "not the same"). Removing one means you get asked again.
    function listRemembered() {
      const all = (Array.isArray(App.v2Raw.importChoices) ? App.v2Raw.importChoices : []).filter((c) => c && typeof c.id === 'string');
      if (!all.length) return;
      const add = (parent, tag, text) => { const n = doc.createElement(tag); if (text !== undefined) n.textContent = text; parent.appendChild(n); return n; };
      const det = add(el('import-remembered'), 'details');
      add(det, 'summary', 'Remembered choices (' + all.length + ')');
      const table = add(det, 'table');
      const entries = new Map((App.v2Raw.transactions || []).filter(Boolean).map((t) => [t.id, t]));
      const WHAT = { keep: 'Keep mine, it is real', different: 'Not the same as the bank row', stale: 'Keep the old bank entry' };
      for (const c of all) {
        const t = entries.get(c.typedId), tr = add(table, 'tr');
        let about = t ? day(t.date) + ', ' + money(t.amountCents) + ', ' + t.description : 'an entry that is no longer there';
        if (c.kind === 'different') { try { const k = JSON.parse(c.rowKey); about += ' (bank row: ' + day(k[1]) + ', ' + k[3] + ')'; } catch (e) { /* an unreadable row is simply left out */ } }
        add(tr, 'td', WHAT[c.kind] || String(c.kind));
        add(tr, 'td', about);
        const b = add(add(tr, 'td'), 'button', 'Remove');
        b.className = 'btn btn-secondary btn-sm remembered-remove';
        b.addEventListener('click', async () => {
          b.disabled = true;
          const raw = Object.assign({}, App.v2Raw, { importChoices: App.v2Raw.importChoices.filter((x) => !(x && x.id === c.id)) });
          if (!await App.commitV2(raw, 'Choice removed - you will be asked again')) b.disabled = false;
        });
      }
    }

    async function check() {
      if (!folder || !App.v2Raw) return;
      const mine = ++run;
      const wrong = cardOwed().bad;
      el('import-result').textContent = 'Checking...';
      el('import-new').textContent = '';
      el('import-unclear').textContent = '';
      el('import-action').textContent = '';
      closeReview(doc);
      let text, rows = [], unclear = [], failed = false, canImport = false, nice = null;
      try {
        const res = await api.importRun(request());
        if (res && res.ok === true && Array.isArray(res.accounts) && res.accounts.length) nice = res;
        canImport = !!res && res.ok === true && res.changed === true && !!api.importBackup;
        failed = !!res && res.ok === false;
        rows = res && Array.isArray(res.newRows) ? res.newRows : [];
        unclear = res && Array.isArray(res.reviews) ? res.reviews : [];
        text = res && typeof res.summary === 'string' && res.summary ? res.summary : 'The check gave no answer.';
      } catch (e) { text = 'The check could not run: ' + (e && e.message ? e.message : String(e)); }
      if (mine !== run || !card.isConnected) return;
      if (wrong.length) {
        el('import-result').textContent = 'Type a plain amount for ' + wrong.join(' and ') + ', like 123.45, or leave the box empty.';
        return;
      }
      shown = text;
      if (nice) {
        report(el('import-result'), nice, (id) => App.acctName(id, id));
        el('import-result').style.whiteSpace = 'normal';
      } else {
        el('import-result').style.whiteSpace = 'pre-wrap';
        el('import-result').textContent = text;
      }
      if (canImport) offerImport();
      listRows(el('import-new'), rows);
      if (unclear.length) {
        const b = doc.createElement('button');
        b.className = 'btn btn-secondary btn-sm'; b.id = 'import-open-review'; b.style.marginBottom = '8px';
        b.textContent = 'Review unclear entries (' + unclear.length + ')';
        b.addEventListener('click', () => openReview(doc, unclear, (chosen) => { Object.assign(choices, chosen); check(); }));
        el('import-unclear').appendChild(b);
      }
      const made = Object.values(choices).reduce((n, list) => n + list.length, 0);
      if (made) {
        const c = doc.createElement('button');
        c.className = 'btn btn-secondary btn-sm'; c.id = 'import-clear'; c.style.margin = '0 0 8px 6px';
        c.textContent = 'Clear my choices (' + made + ')';
        c.addEventListener('click', () => { choices = {}; check(); });
        el('import-unclear').appendChild(c);
        if (failed) el('import-result').textContent += '\nPress "Clear my choices" and choose again.';
      }
    }

    el('import-choose').addEventListener('click', async () => {
      let picked;
      try { picked = await api.importChooseFolder(folder); }
      catch (e) { el('import-result').textContent = 'The folder window could not open: ' + (e && e.message ? e.message : String(e)); return; }
      if (!picked || !picked.ok || !picked.folder) return;   // cancelled
      folder = picked.folder; choices = {}; remember(folder); show(); await check();
    });
    el('import-check').addEventListener('click', check);
    show();
    offerUndo();
    listRemembered();
  }

  root.FTImportView = { mount, KEY };
})(window);