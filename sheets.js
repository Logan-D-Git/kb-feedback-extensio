/**
 * KB Feedback — envoi des lignes vers une Web App Google Apps Script.
 *
 * Aucune API chrome.* ici : utilisable et testable isolément. L'appel est fait
 * depuis le service worker, qui bénéficie des host_permissions du manifeste
 * (script.google.com) et n'est donc pas bloqué par le CORS d'Apps Script.
 */
(function (root) {
  'use strict';

  var SCRIPT_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

  function pad(number) {
    return String(number).padStart(2, '0');
  }

  function formatDate(iso) {
    var date = new Date(iso || '');
    if (isNaN(date.getTime())) return String(iso || '');
    return (
      date.getFullYear() +
      '-' +
      pad(date.getMonth() + 1) +
      '-' +
      pad(date.getDate()) +
      ' ' +
      pad(date.getHours()) +
      ':' +
      pad(date.getMinutes())
    );
  }

  /** Ne retient que les URL de déploiement « …/macros/s/…/exec ». */
  function normalizeUrl(input) {
    var url = String(input || '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
    return SCRIPT_URL_RE.test(url) ? url : '';
  }

  function toSheetRow(entry) {
    return {
      id: entry.id || '',
      date: formatDate(entry.createdAt),
      incident: entry.incident || '',
      shortDescription: entry.shortDescription || '',
      kbNumber: entry.kbNumber || '',
      kbTitle: entry.kbTitle || '',
      issue: entry.issue || '',
      kbUrl: entry.kbUrl || '',
      pageUrl: entry.pageUrl || ''
    };
  }

  async function postRows(url, rows) {
    var target = normalizeUrl(url);
    if (!target) {
      return { ok: false, error: "URL de Web App Apps Script invalide (…/macros/s/…/exec attendu)." };
    }
    if (!Array.isArray(rows) || !rows.length) {
      return { ok: false, error: 'Aucune ligne à envoyer.' };
    }

    var response;
    try {
      response = await fetch(target, {
        method: 'POST',
        // text/plain évite la requête préalable CORS qu'Apps Script ne gère pas.
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ version: 1, rows: rows }),
        redirect: 'follow'
      });
    } catch (error) {
      return { ok: false, error: 'Réseau indisponible : ' + error };
    }

    var text = '';
    try {
      text = await response.text();
    } catch (e) {
      text = '';
    }

    if (!response.ok) {
      return { ok: false, error: 'HTTP ' + response.status + (text ? ' — ' + text.slice(0, 120) : '') };
    }

    var payload = null;
    try {
      payload = JSON.parse(text);
    } catch (e) {
      payload = null;
    }
    if (!payload) {
      return {
        ok: false,
        error: 'Réponse inattendue de la Web App (déploiement non autorisé en accès public ?).'
      };
    }
    if (payload.ok === false) {
      return { ok: false, error: payload.error || 'Erreur renvoyée par Apps Script.' };
    }

    return { ok: true, added: payload.added || 0, skipped: payload.skipped || 0 };
  }

  root.KBSheets = { postRows: postRows, normalizeUrl: normalizeUrl, toSheetRow: toSheetRow, formatDate: formatDate };
})(typeof globalThis !== 'undefined' ? globalThis : this);
