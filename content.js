/**
 * KB Feedback — panneau flottant dans la page ServiceNow.
 *
 * La page n'est lue qu'à l'affichage du panneau et sur clic de « Relire la page » :
 * aucun observateur ne tourne en continu.
 */
(function () {
  'use strict';

  var HOST_ID = 'kb-feedback-root';
  var S = globalThis.KBScraper;

  var shadow = null;
  var refs = {};
  var articles = [];
  var unchecked = {}; // clé article -> true si décoché
  var statusTimer = null;

  var CSS = `
    * { box-sizing: border-box; }
    .wrap {
      width: 380px; max-width: calc(100vw - 32px); color: #0f172a; background: #fff;
      font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
      border: 1px solid #cbd5e1; border-radius: 12px; overflow: hidden;
      box-shadow: 0 18px 40px rgba(15, 23, 42, .22);
    }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 9px 12px; background: #1d4ed8; color: #fff; }
    .brand { display: flex; align-items: center; gap: 7px; font-weight: 600; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #34d399;
      box-shadow: 0 0 0 3px rgba(52, 211, 153, .28); }
    .head button { width: 24px; height: 24px; border: 0; border-radius: 6px; cursor: pointer;
      background: rgba(255, 255, 255, .16); color: #fff; font-size: 14px; line-height: 1; }
    .head button:hover { background: rgba(255, 255, 255, .3); }
    .body { display: flex; flex-direction: column; gap: 10px; padding: 12px;
      max-height: min(72vh, 620px); overflow-y: auto; }
    .wrap.collapsed .body { display: none; }
    .field { display: flex; flex-direction: column; gap: 4px; }
    .label { font-size: 11px; font-weight: 600; text-transform: uppercase;
      letter-spacing: .04em; color: #64748b; }
    input, textarea { width: 100%; font: inherit; color: #0f172a; background: #f8fafc;
      border: 1px solid #cbd5e1; border-radius: 8px; padding: 7px 9px; resize: vertical; }
    input:focus, textarea:focus { outline: 2px solid #93c5fd; background: #fff; }
    .block { display: flex; flex-direction: column; gap: 6px; }
    .block-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .kb-list { display: flex; flex-direction: column; gap: 5px; }
    .kb-item { display: flex; gap: 8px; align-items: flex-start; padding: 6px 8px;
      background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 8px; }
    .kb-item input { width: auto; margin: 2px 0 0; }
    .kb-meta { min-width: 0; }
    .kb-num { font-size: 12px; font-weight: 600; color: #1d4ed8; }
    .kb-title { font-size: 12px; color: #334155; overflow-wrap: anywhere; }
    .empty { padding: 8px; font-size: 12px; color: #94a3b8; background: #f8fafc;
      border: 1px dashed #cbd5e1; border-radius: 8px; }
    .ghost { font: inherit; font-size: 12px; padding: 4px 9px; cursor: pointer;
      background: #fff; border: 1px solid #cbd5e1; border-radius: 7px; color: #1e293b; }
    .ghost:hover { background: #f1f5f9; }
    .foot { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .primary { font: inherit; font-weight: 600; padding: 7px 14px; cursor: pointer;
      background: #1d4ed8; border: 1px solid #1d4ed8; border-radius: 8px; color: #fff; }
    .primary:hover { background: #1e40af; }
    .status { font-size: 12px; color: #047857; }
    .status.error { color: #b91c1c; }
    .journal { margin-left: auto; font-size: 11px; color: #64748b; }
    .hint { font-size: 11px; color: #94a3b8; }
    .check { display: flex; align-items: center; gap: 7px; font-size: 12px; color: #334155; }
    .check input { width: auto; margin: 0; }
  `;

  var HTML = `
    <div class="wrap" id="wrap">
      <div class="head">
        <div class="brand"><span class="dot"></span> KB Feedback</div>
        <div>
          <button data-act="collapse" title="Réduire / déplier">–</button>
          <button data-act="close" title="Fermer le panneau">×</button>
        </div>
      </div>
      <div class="body">
        <label class="field">
          <span class="label">Incident</span>
          <input id="recordNumber" type="text" placeholder="INC0012345">
        </label>
        <label class="field">
          <span class="label">Description brève</span>
          <textarea id="shortDescription" rows="2" placeholder="Description courte de l'incident"></textarea>
        </label>
        <div class="block">
          <div class="block-head">
            <span class="label">Article(s) KB de l'incident</span>
            <button class="ghost" data-act="rescan">Relire la page</button>
          </div>
          <div class="kb-list" id="kbList"></div>
          <input id="kbManual" type="text" placeholder="N° KB manuel (KB0012345) si non détecté">
        </div>
        <label class="field">
          <span class="label">Ce qui ne va pas sur la KB</span>
          <textarea id="issue" rows="4" placeholder="Ex. l'étape 3 ne correspond plus à l'écran actuel, le lien vers l'outil est obsolète…"></textarea>
        </label>
        <div class="foot">
          <button class="primary" data-act="save">Enregistrer</button>
          <span class="status" id="status"></span>
          <span class="journal" id="journal"></span>
        </div>
        <label class="check">
          <input type="checkbox" id="autoSend">
          <span>Envoyer aussi vers Google Sheets à l'enregistrement</span>
        </label>
        <div class="hint">Ouvrez « Enregistrements connexes » → « KB articles », puis « Relire la page ».
          Journal, export XLSX et URL de la Web App via l'icône de l'extension.</div>
      </div>
    </div>
  `;

  function send(message) {
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage(message, function (response) {
          void chrome.runtime.lastError; // le worker peut être en veille
          resolve(response || null);
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  function setStatus(text, isError) {
    if (!refs.status) return;
    refs.status.textContent = text || '';
    refs.status.className = 'status' + (isError ? ' error' : '');
    clearTimeout(statusTimer);
    statusTimer = setTimeout(function () {
      refs.status.textContent = '';
      refs.status.className = 'status';
    }, 6000);
  }

  function showJournalCount() {
    send({ type: 'kbwatch:count' }).then(function (response) {
      if (!refs.journal || !response) return;
      var count = response.count || 0;
      refs.journal.textContent = 'Journal : ' + count + ' ligne' + (count > 1 ? 's' : '');
    });
  }

  function articleKey(article) {
    return (article.number || article.sysId || article.url).toLowerCase();
  }

  function selectedArticles() {
    return articles.filter(function (article) {
      return !unchecked[articleKey(article)];
    });
  }

  function renderArticles() {
    if (!refs.kbList) return;
    refs.kbList.textContent = '';

    if (!articles.length) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent =
        'Aucun article KB détecté. Ouvrez « Enregistrements connexes » → « KB articles », puis « Relire la page ».';
      refs.kbList.appendChild(empty);
      return;
    }

    articles.forEach(function (article) {
      var item = document.createElement('label');
      item.className = 'kb-item';

      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = !unchecked[articleKey(article)];
      box.addEventListener('change', function () {
        if (box.checked) delete unchecked[articleKey(article)];
        else unchecked[articleKey(article)] = true;
      });

      var meta = document.createElement('div');
      meta.className = 'kb-meta';

      var num = document.createElement('div');
      num.className = 'kb-num';
      num.textContent = article.number || 'KB (sys_id ' + String(article.sysId || '').slice(0, 8) + ')';
      meta.appendChild(num);

      if (article.title) {
        var title = document.createElement('div');
        title.className = 'kb-title';
        title.textContent = article.title;
        meta.appendChild(title);
      }

      item.appendChild(box);
      item.appendChild(meta);
      refs.kbList.appendChild(item);
    });
  }

  /** Ne remplit que les champs encore vides : la saisie manuelle n'est jamais écrasée. */
  function readPage() {
    if (!S) return;
    var data = { recordNumber: '', shortDescription: '', kbArticles: [] };
    try {
      data = S.scan(document);
    } catch (e) {
      /* page sans les éléments attendus */
    }
    articles = data.kbArticles || [];
    if (refs.recordNumber && !refs.recordNumber.value && data.recordNumber) {
      refs.recordNumber.value = data.recordNumber;
    }
    if (refs.shortDescription && !refs.shortDescription.value && data.shortDescription) {
      refs.shortDescription.value = data.shortDescription;
    }
    renderArticles();
  }

  function save() {
    var issue = refs.issue.value.trim();
    var manual = refs.kbManual.value.trim();

    if (!issue) {
      setStatus('Renseignez « ce qui ne va pas sur la KB ».', true);
      refs.issue.focus();
      return;
    }

    var targets = selectedArticles();
    if (!targets.length && manual) targets = [{ number: manual.toUpperCase(), title: '', url: '' }];
    if (!targets.length) {
      setStatus('Sélectionnez un article KB ou saisissez un numéro.', true);
      return;
    }

    var rows = targets.map(function (article) {
      return {
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2),
        createdAt: new Date().toISOString(),
        incident: refs.recordNumber.value.trim(),
        shortDescription: refs.shortDescription.value.trim(),
        kbNumber: article.number || '',
        kbTitle: article.title || '',
        kbUrl: article.url || '',
        issue: issue,
        pageUrl: location.href
      };
    });

    send({ type: 'kbwatch:save', rows: rows }).then(function (response) {
      if (!response || !response.ok) {
        setStatus('Enregistrement impossible. Rechargez la page (extension mise à jour ?).', true);
        return;
      }
      setStatus(rows.length + ' ligne' + (rows.length > 1 ? 's' : '') + ' enregistrée' + (rows.length > 1 ? 's' : ''));
      refs.issue.value = '';
      refs.kbManual.value = '';
      showJournalCount();
      if (refs.autoSend.checked) sendToSheets();
    });
  }

  /** Envoie tout le journal : Apps Script ignore les lignes déjà présentes. */
  function sendToSheets() {
    send({ type: 'kbwatch:sheets' }).then(function (result) {
      if (result && result.ok) {
        setStatus(
          'Enregistré + envoyé vers Google Sheets (' +
            (result.added || 0) +
            ' ajoutée(s), ' +
            (result.skipped || 0) +
            ' déjà présente(s)).'
        );
        return;
      }
      setStatus('Enregistré localement. Envoi Sheets : ' + ((result && result.error) || 'échec inconnu'), true);
    });
  }

  function mount() {
    if (shadow || !document.documentElement) return;

    var host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;';
    shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<style>' + CSS + '</style>' + HTML;

    [
      'wrap',
      'recordNumber',
      'shortDescription',
      'kbList',
      'kbManual',
      'issue',
      'autoSend',
      'status',
      'journal'
    ].forEach(
      function (id) {
        refs[id] = shadow.getElementById(id);
      }
    );

    shadow.querySelector('[data-act="save"]').addEventListener('click', save);
    shadow.querySelector('[data-act="rescan"]').addEventListener('click', function () {
      readPage();
      setStatus('Page relue.');
    });
    shadow.querySelector('[data-act="collapse"]').addEventListener('click', function () {
      var collapsed = refs.wrap.classList.toggle('collapsed');
      try {
        localStorage.setItem('kbfeedback:collapsed', collapsed ? '1' : '0');
      } catch (e) {
        /* stockage indisponible */
      }
    });
    shadow.querySelector('[data-act="close"]').addEventListener('click', function () {
      host.remove();
      shadow = null;
      refs = {};
    });

    refs.autoSend.addEventListener('change', function () {
      try {
        chrome.storage.local.set({ autoSendSheets: refs.autoSend.checked });
      } catch (e) {
        /* stockage indisponible */
      }
    });

    try {
      if (localStorage.getItem('kbfeedback:collapsed') === '1') refs.wrap.classList.add('collapsed');
    } catch (e) {
      /* stockage indisponible */
    }

    document.documentElement.appendChild(host);
    readPage();
    showJournalCount();
    try {
      chrome.storage.local.get(['autoSendSheets'], function (data) {
        void chrome.runtime.lastError;
        if (refs.autoSend) refs.autoSend.checked = !!(data && data.autoSendSheets);
      });
    } catch (e) {
      /* stockage indisponible */
    }
  }

  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (message && message.type === 'kbwatch:show') {
      mount();
      if (refs.wrap) refs.wrap.classList.remove('collapsed');
      sendResponse({ ok: true });
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
})();
