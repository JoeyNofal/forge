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
      add(tr, 'td', (r.amountCents < 0 ? '−' : '+') + '$' + (Math.abs(r.amountCents) / 100).toFixed(2));
    }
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
      let text, rows = [];
      try {
        const res = await api.importRun({ folder, data: App.v2WithExtras(App.v2Raw), today: root.FTDates.todayStr() });
        rows = res && Array.isArray(res.newRows) ? res.newRows : [];
        text = res && typeof res.summary === 'string' && res.summary ? res.summary : 'The check gave no answer.';
      } catch (e) { text = 'The check could not run: ' + (e && e.message ? e.message : String(e)); }
      if (mine !== run || !card.isConnected) return;
      el('import-result').textContent = text;
      listRows(el('import-new'), rows);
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