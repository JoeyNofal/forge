// importview.js - the "Import bank files" card on the Inputs tab (v2 files only).
// PREVIEW ONLY: it asks what an import WOULD do and shows the answer. It never saves anything.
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

  // The review window. It only SHOWS the unclear items; everything is written as plain text.
  function openReview(doc, items) {
    closeReview(doc);
    const add = (parent, tag, text, css) => { const n = doc.createElement(tag); if (text !== undefined) n.textContent = text; if (css) n.style.cssText = css; parent.appendChild(n); return n; };
    const over = add(doc.body, 'div'); over.id = 'import-review'; over.className = 'modal-overlay open';
    const box = add(over, 'div', undefined, 'max-height:85vh;overflow:auto;width:min(640px,92vw)'); box.className = 'modal';
    add(box, 'div', 'Unclear entries (' + items.length + ')').className = 'modal-title';
    add(box, 'div', 'These are held back for now. Choosing what to do comes in the next step.', 'font-size:0.75rem;color:var(--text3)');
    items.forEach((it, i) => {
      const part = add(box, 'div', undefined, 'margin-top:16px;font-size:0.8rem'); part.className = 'review-item';
      add(part, 'strong', (i + 1) + '. ' + (WHY[it.type] || it.type));
      for (const e of it.entries) add(part, 'div', 'Yours: ' + e.account + ', ' + e.date + ', ' + money(e.amountCents) + ', ' + e.description + (e.fits.length ? ' (could be bank row ' + e.fits.join(' or ') + ')' : ''), 'margin-top:4px');
      it.rows.forEach((r, k) => add(part, 'div', 'Bank row ' + (k + 1) + ': ' + r.account + ', ' + r.date + ', ' + money(r.amountCents) + ', ' + r.description, 'margin-top:4px;color:var(--text3)'));
    });
    const actions = add(box, 'div'); actions.className = 'modal-actions';
    const close = add(actions, 'button', 'Close'); close.className = 'btn btn-secondary btn-sm'; close.id = 'import-review-close';
    close.addEventListener('click', () => closeReview(doc));
  }

  function mount(App) {
    const doc = root.document, api = root.electronAPI;
    const host = doc.getElementById('view-container');
    if (!App || !App.v2Raw || !host || !api || !api.importRun || !api.importChooseFolder || doc.getElementById('import-card')) return;
    const card = doc.createElement('div');
    card.className = 'card'; card.id = 'import-card'; card.style.marginTop = '16px';
    card.innerHTML = '<div class="section-title">Import bank files</div>'
      + '<div style="font-size:0.75rem;color:var(--text3);margin:6px 0 10px">Preview only: this shows what an import would do. Nothing is saved.</div>'
      + '<button class="btn btn-secondary btn-sm" id="import-choose">Choose folder</button> '
      + '<button class="btn btn-secondary btn-sm" id="import-check">Check again</button>'
      + '<div id="import-folder" style="font-size:0.72rem;color:var(--text3);margin-top:8px"></div>'
      + '<pre id="import-result" style="white-space:pre-wrap;font-size:0.75rem;margin-top:10px"></pre>'
      + '<div id="import-unclear"></div>'
      + '<div id="import-new"></div>';
    host.appendChild(card);
    const el = (id) => card.querySelector('#' + id);
    let folder = remembered();
    const show = () => {
      el('import-folder').textContent = folder ? 'Folder: ' + folder : 'No folder chosen yet.';
      el('import-check').disabled = !folder;
    };

    async function check() {
      if (!folder || !App.v2Raw) return;
      const mine = ++run;
      el('import-result').textContent = 'Checking...';
      el('import-new').textContent = '';
      el('import-unclear').textContent = '';
      closeReview(doc);
      let text, rows = [], unclear = [];
      try {
        const res = await api.importRun({ folder, data: App.v2WithExtras(App.v2Raw), today: root.FTDates.todayStr() });
        rows = res && Array.isArray(res.newRows) ? res.newRows : [];
        unclear = res && Array.isArray(res.reviews) ? res.reviews : [];
        text = res && typeof res.summary === 'string' && res.summary ? res.summary : 'The check gave no answer.';
      } catch (e) { text = 'The check could not run: ' + (e && e.message ? e.message : String(e)); }
      if (mine !== run || !card.isConnected) return;
      el('import-result').textContent = text;
      listRows(el('import-new'), rows);
      if (unclear.length) {
        const b = doc.createElement('button');
        b.className = 'btn btn-secondary btn-sm'; b.id = 'import-open-review'; b.style.marginBottom = '8px';
        b.textContent = 'Review unclear entries (' + unclear.length + ')';
        b.addEventListener('click', () => openReview(doc, unclear));
        el('import-unclear').appendChild(b);
      }
    }

    el('import-choose').addEventListener('click', async () => {
      let picked;
      try { picked = await api.importChooseFolder(folder); }
      catch (e) { el('import-result').textContent = 'The folder window could not open: ' + (e && e.message ? e.message : String(e)); return; }
      if (!picked || !picked.ok || !picked.folder) return;   // cancelled
      folder = picked.folder; remember(folder); show(); await check();
    });
    el('import-check').addEventListener('click', check);
    show();
  }

  root.FTImportView = { mount, KEY };
})(window);