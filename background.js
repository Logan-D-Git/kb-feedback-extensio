/**
 * KB Feedback — service worker : journal (chrome.storage.local), envoi Google
 * Sheets et export XLSX.
 */
importScripts('/src/sheets.js');

const STORAGE_KEY = 'entries';
const URL_KEY = 'appsScriptUrl';

async function getEntries() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  return Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
}

/** Envoie tout le journal : Apps Script ignore les lignes déjà présentes (id). */
async function sendToSheet() {
  const settings = await chrome.storage.local.get([STORAGE_KEY, URL_KEY]);
  const entries = Array.isArray(settings[STORAGE_KEY]) ? settings[STORAGE_KEY] : [];
  const url = settings[URL_KEY] || '';

  if (!url) {
    return { ok: false, error: "Renseignez l'URL de la Web App dans la popup de l'extension." };
  }
  if (!entries.length) {
    return { ok: false, error: 'Aucune ligne à envoyer.' };
  }
  return KBSheets.postRows(url, entries.map(KBSheets.toSheetRow));
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message && message.type;

  if (type === 'kbwatch:count') {
    getEntries()
      .then((entries) => sendResponse({ ok: true, count: entries.length }))
      .catch(() => sendResponse({ ok: false, count: 0 }));
    return true;
  }

  if (type === 'kbwatch:save') {
    const rows = (Array.isArray(message.rows) ? message.rows : []).filter(
      (row) => row && typeof row === 'object'
    );
    getEntries()
      .then(async (entries) => {
        const merged = entries.concat(rows);
        await chrome.storage.local.set({ [STORAGE_KEY]: merged });
        sendResponse({ ok: true, count: merged.length });
      })
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (type === 'kbwatch:sheets') {
    sendToSheet()
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (type === 'kbwatch:export') {
    const url =
      'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + message.base64;
    chrome.downloads
      .download({ url, filename: message.filename || 'kb-feedback.xlsx', saveAs: true })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  return undefined;
});
