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
    table.style.cssText = 'width:100%;font-size:0.75rem;margin-top:8px';
    const head = add(table, 'tr');
    for (const h of ['Account', 'Date', 'Description', 'Amount (+ in / − out)']) add(head, 'th', h).style.textAlign = 'left';
    for (const r of rows) {
      const tr = add(table, 'tr');
      add(tr, 'td', r.account);
      add(tr, 'td', r.date);
      add(tr, 'td', r.description + (r.transfer ? ' (transfer)' : ''));
      add(tr, 'td', money(r.amountCents));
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
        add(part, 'div', 'Yours: ' + e.account + ', ' + e.date + ', ' + money(e.amountCents) + ', ' + e.description + (e.fits.length ? ' (could be bank row ' + e.fits.join(' or ') + ')' : ''), 'margin-top:4px');
        const sel = add(part, 'select', undefined, 'margin-top:4px;max-width:100%'); sel.className = 'review-pick';
        for (const [value, label] of options(it, e)) add(sel, 'option', label).value = value;
        picks.push({ key: it.key, id: e.id, sel });
      }
      it.rows.forEach((r, k) => add(part, 'div', 'Bank row ' + (k + 1) + ': ' + r.account + ', ' + r.date + ', ' + money(r.amountCents) + ', ' + r.description, 'margin-top:4px;color:var(--text3)'));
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
      + '<pre id="import-result" style="white-space:pre-wrap;font-size:0.75rem;margin-top:10px"></pre>'
      + '<div id="import-action"></div>'
      + '<div id="import-unclear"></div>'
      + '<div id="import-new"></div>';
    host.appendChild(card);
    const el = (id) => card.querySelector('#' + id);
    let folder = remembered();
    let choices = {};   // your decisions, kept only while this card is on screen
    const show = () => {
      el('import-folder').textContent = folder ? 'Folder: ' + folder : 'No folder chosen yet.';
      el('import-check').disabled = !folder;
    };

    let shown = '';   // the summary on screen: an import only goes ahead if it still says the same
    const request = () => ({ folder, data: App.v2WithExtras(App.v2Raw), today: root.FTDates.todayStr(), decisions: choices });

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
        if (!await App.commitV2(res.data, 'Bank files imported and saved')) stop('Nothing was imported: saving failed.');
      } catch (e) { stop('Nothing was imported: ' + (e && e.message ? e.message : String(e))); }
      finally { el('import-choose').disabled = false; el('import-check').disabled = !folder; }
    }

    async function check() {
      if (!folder || !App.v2Raw) return;
      const mine = ++run;
      el('import-result').textContent = 'Checking...';
      el('import-new').textContent = '';
      el('import-unclear').textContent = '';
      el('import-action').textContent = '';
      closeReview(doc);
      let text, rows = [], unclear = [], failed = false, canImport = false;
      try {
        const res = await api.importRun(request());
        canImport = !!res && res.ok === true && res.changed === true && !!api.importBackup;
        failed = !!res && res.ok === false;
        rows = res && Array.isArray(res.newRows) ? res.newRows : [];
        unclear = res && Array.isArray(res.reviews) ? res.reviews : [];
        text = res && typeof res.summary === 'string' && res.summary ? res.summary : 'The check gave no answer.';
      } catch (e) { text = 'The check could not run: ' + (e && e.message ? e.message : String(e)); }
      if (mine !== run || !card.isConnected) return;
      el('import-result').textContent = text;
      shown = text;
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
  }

  root.FTImportView = { mount, KEY };
})(window);