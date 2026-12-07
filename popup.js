/**
 * KB Feedback — popup : journal, export XLSX, copie pour Google Sheets.
 */
'use strict';

const STORAGE_KEY = 'entries';
const COLUMNS = [
  'Date',
  'Incident',
  'Description brève',
  'Article KB',
  'Titre KB',
  'Ce qui ne va pas',
  'Lien KB',
  'URL de la page'
];

const els = {
  summary: document.getElementById('summary'),
  scriptUrl: document.getElementById('scriptUrl'),
  status: document.getElementById('status'),
  table: document.getElementById('table'),
  rows: document.getElementById('rows'),
  empty: document.getElementById('empty')
};

let entries = [];
let statusTimer = null;

const pad = (n) => String(n).padStart(2, '0');
const formatDate = (iso) => KBSheets.formatDate(iso);

function fileStamp() {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(
    date.getMinutes()
  )}`;
}

function setStatus(text, isError) {
  els.status.textContent = text || '';
  els.status.className = 'status' + (isError ? ' error' : '');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    els.status.textContent = '';
    els.status.className = 'status';
  }, 7000);
}

function send(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        void chrome.runtime.lastError;
        resolve(response || null);
      });
    } catch (e) {
      resolve(null);
    }
  });
}

function sorted(entriesList) {
  return entriesList
    .slice()
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

async function load() {
  const data = await chrome.storage.local.get([STORAGE_KEY, 'appsScriptUrl']);
  entries = sorted(Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : []);
  els.scriptUrl.value = data.appsScriptUrl || '';
  render();
}

async function saveScriptUrl() {
  const url = KBSheets.normalizeUrl(els.scriptUrl.value);
  if (!url) {
    setStatus("URL invalide : collez l'URL …/macros/s/…/exec du déploiement Apps Script.", true);
    return;
  }
  els.scriptUrl.value = url;
  await chrome.storage.local.set({ appsScriptUrl: url });
  setStatus('URL de la Web App enregistrée.');
}

async function sendSheets() {
  if (!entries.length) {
    setStatus('Aucune ligne à envoyer.', true);
    return;
  }
  const { appsScriptUrl } = await chrome.storage.local.get('appsScriptUrl');
  if (!appsScriptUrl) {
    setStatus("Enregistrez d'abord l'URL de la Web App Apps Script.", true);
    return;
  }

  setStatus('Envoi vers Google Sheets…');
  const response = await send({ type: 'kbwatch:sheets' });
  if (response && response.ok) {
    setStatus(
      `${response.added} ligne(s) ajoutée(s), ${response.skipped} déjà présente(s) dans la Sheet.`
    );
    return;
  }
  setStatus('Envoi impossible : ' + ((response && response.error) || 'erreur inconnue'), true);
}

function textCell(text, className) {
  const td = document.createElement('td');
  if (className) td.className = className;
  const span = document.createElement('span');
  span.className = 'cell-text';
  span.textContent = text || '';
  if (text) span.title = text;
  td.appendChild(span);
  return td;
}

function render() {
  els.rows.textContent = '';
  els.table.hidden = !entries.length;
  els.empty.hidden = entries.length > 0;
  els.summary.textContent = entries.length
    ? `${entries.length} ligne${entries.length > 1 ? 's' : ''} enregistrée${entries.length > 1 ? 's' : ''}`
    : 'Journal vide';

  entries.forEach((entry) => {
    const tr = document.createElement('tr');
    tr.appendChild(textCell(formatDate(entry.createdAt), 'date'));
    tr.appendChild(textCell(entry.incident, 'number'));
    tr.appendChild(textCell(entry.shortDescription));

    const kbCell = document.createElement('td');
    const kbNumber = document.createElement('span');
    kbNumber.className = 'number';
    kbNumber.textContent = entry.kbNumber || '—';
    kbCell.appendChild(kbNumber);
    if (entry.kbTitle) {
      const kbTitle = document.createElement('span');
      kbTitle.className = 'kb-title';
      kbTitle.textContent = entry.kbTitle;
      kbCell.appendChild(kbTitle);
    }
    tr.appendChild(kbCell);

    tr.appendChild(textCell(entry.issue));

    const actionCell = document.createElement('td');
    const remove = document.createElement('button');
    remove.className = 'remove';
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = 'Supprimer cette ligne';
    remove.addEventListener('click', () => removeEntry(entry.id));
    actionCell.appendChild(remove);
    tr.appendChild(actionCell);

    els.rows.appendChild(tr);
  });
}

function sheetRows() {
  return entries.map((entry) => ({
    Date: formatDate(entry.createdAt),
    Incident: entry.incident || '',
    'Description brève': entry.shortDescription || '',
    'Article KB': entry.kbNumber || '',
    'Titre KB': entry.kbTitle || '',
    'Ce qui ne va pas': entry.issue || '',
    'Lien KB': entry.kbUrl || '',
    'URL de la page': entry.pageUrl || ''
  }));
}

async function exportXlsx() {
  if (!entries.length) {
    setStatus('Aucune ligne à exporter.', true);
    return;
  }

  const data = sheetRows();
  const worksheet = XLSX.utils.json_to_sheet(data, { header: COLUMNS });
  worksheet['!cols'] = [
    { wch: 17 },
    { wch: 14 },
    { wch: 46 },
    { wch: 13 },
    { wch: 40 },
    { wch: 58 },
    { wch: 50 },
    { wch: 50 }
  ];
  worksheet['!autofilter'] = {
    ref: XLSX.utils.encode_range({ s: { c: 0, r: 0 }, e: { c: COLUMNS.length - 1, r: data.length } })
  };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Anomalies KB');

  const base64 = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
  const filename = `kb-feedback-${fileStamp()}.xlsx`;
  const response = await send({ type: 'kbwatch:export', base64, filename });

  if (response && response.ok) setStatus(`Fichier XLSX exporté (${entries.length} ligne(s)).`);
  else setStatus("Export impossible. Rouvrez la popup et réessayez.", true);
}

async function copyTsv() {
  if (!entries.length) {
    setStatus('Aucune ligne à copier.', true);
    return;
  }

  const clean = (value) => String(value ?? '').replace(/[\t\r\n]+/g, ' ');
  const text = [COLUMNS.join('\t')]
    .concat(sheetRows().map((row) => COLUMNS.map((column) => clean(row[column])).join('\t')))
    .join('\n');

  const done = () => setStatus('Copié. Collez dans Google Sheets (Ctrl+V / Cmd+V).');

  try {
    await navigator.clipboard.writeText(text);
    done();
  } catch (e) {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
    done();
  }
}

async function removeEntry(id) {
  entries = entries.filter((entry) => entry.id !== id);
  await chrome.storage.local.set({ [STORAGE_KEY]: entries });
  render();
  setStatus('Ligne supprimée.');
}

async function clearJournal() {
  if (!entries.length) {
    setStatus('Le journal est déjà vide.', true);
    return;
  }
  if (!window.confirm(`Supprimer les ${entries.length} ligne(s) du journal ?`)) return;
  entries = [];
  await chrome.storage.local.set({ [STORAGE_KEY]: [] });
  render();
  setStatus('Journal vidé.');
}

async function openPanel() {
  let tab = null;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch (e) {
    tab = null;
  }
  if (!tab) {
    setStatus('Aucun onglet actif.', true);
    return;
  }

  try {
    const response = await chrome.tabs.sendMessage(tab.id, { type: 'kbwatch:show' });
    if (response && response.ok) {
      window.close();
      return;
    }
  } catch (e) {
    /* content script absent : onglet hors instance, ou page chargée avant l'installation */
  }
  setStatus("Panneau indisponible ici. Ouvrez un incident ServiceNow et rechargez l'onglet.", true);
}

document.getElementById('saveUrl').addEventListener('click', saveScriptUrl);
document.getElementById('sendSheets').addEventListener('click', sendSheets);
document.getElementById('export').addEventListener('click', exportXlsx);
document.getElementById('copy').addEventListener('click', copyTsv);
document.getElementById('clear').addEventListener('click', clearJournal);
document.getElementById('openPanel').addEventListener('click', openPanel);

load();
