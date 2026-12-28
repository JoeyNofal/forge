// importview.js - the "Import bank files" card on the Inputs tab (v2 files only).
// PREVIEW ONLY: it asks what an import WOULD do and shows the answer. It never saves anything.
'use strict';
(function (root) {
  const KEY = 'ft.importFolder';
  let run = 0;   // only the newest check may write on the screen

  function remembered() { try { return root.localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function remember(folder) { try { root.localStorage.setItem(KEY, folder); } catch (e) { /* not being able to remember is harmless */ } }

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
      + '<pre id="import-result" style="white-space:pre-wrap;font-size:0.75rem;margin-top:10px"></pre>';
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
      let text;
      try {
        const res = await api.importRun({ folder, data: App.v2WithExtras(App.v2Raw), today: root.FTDates.todayStr() });
        text = res && typeof res.summary === 'string' && res.summary ? res.summary : 'The check gave no answer.';
      } catch (e) { text = 'The check could not run: ' + (e && e.message ? e.message : String(e)); }
      if (mine === run && card.isConnected) el('import-result').textContent = text;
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