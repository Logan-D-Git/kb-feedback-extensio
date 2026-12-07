/**
 * KB Feedback — Web App Google Apps Script.
 *
 * Mise en place :
 *  1. Ouvrir la Google Sheet cible → Extensions → Apps Script.
 *  2. Coller tout ce fichier dans Code.gs (remplacer le contenu par défaut).
 *  3. Déployer → Nouveau déploiement → type « Application web ».
 *     - Exécuter en tant que : moi
 *     - Qui a accès : Tout le monde (ou « Toute personne dans adeo » selon les
 *       restrictions Google Workspace du domaine)
 *  4. Copier l'URL /exec obtenue et la coller dans la popup de l'extension.
 * lien de l'url ! https://script.google.com/a/macros/ext.leroymerlin.fr/s/AKfycbxQ8Y5ZEryxN8BwSMCCsS6GPT1Rl9wAYdj3NAhYi5PrtYJMmm_FcSeVBPSAfSqhkHrRwQ/exec
 * Le script ignore les lignes dont l'ID est déjà présent : renvoyer tout le
 * journal est sans risque de doublon.
 */

// Laisser vide si le script est lié à la Sheet (Extensions → Apps Script).
var SHEET_ID = '';

// Onglet utilisé (créé automatiquement s'il n'existe pas).
var SHEET_NAME = 'Anomalies KB';

// L'ordre des colonnes du classeur ; « key » = nom du champ envoyé par l'extension.
var COLUMNS = [
  { header: 'ID', key: 'id' },
  { header: 'Date', key: 'date' },
  { header: 'Incident', key: 'incident' },
  { header: 'Description brève', key: 'shortDescription' },
  { header: 'Article KB', key: 'kbNumber' },
  { header: 'Titre KB', key: 'kbTitle' },
  { header: 'Ce qui ne va pas', key: 'issue' },
  { header: 'Lien KB', key: 'kbUrl' },
  { header: 'URL de la page', key: 'pageUrl' }
];

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    return json_({ ok: false, error: 'Serveur occupé, réessayez dans un instant.' });
  }

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return json_({ ok: false, error: 'Corps de requête vide.' });
    }

    var body = JSON.parse(e.postData.contents);
    var rows = (body && body.rows) || [];
    if (!rows.length) return json_({ ok: true, added: 0, skipped: 0 });

    var sheet = getSheet_();
    var known = existingIds_(sheet);
    var values = [];
    var skipped = 0;

    rows.forEach(function (row) {
      var id = String((row && row.id) || '');
      if (!id || known[id]) {
        skipped++;
        return;
      }
      known[id] = true;
      values.push(
        COLUMNS.map(function (column) {
          var value = row[column.key];
          return value === undefined || value === null ? '' : String(value);
        })
      );
    });

    if (values.length) {
      sheet.getRange(sheet.getLastRow() + 1, 1, values.length, COLUMNS.length).setValues(values);
    }

    return json_({ ok: true, added: values.length, skipped: skipped });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

/** Permet de vérifier dans un navigateur que le déploiement répond. */
function doGet() {
  var sheet = getSheet_();
  return json_({
    ok: true,
    message: 'KB Feedback : Web App opérationnelle.',
    lignes: Math.max(sheet.getLastRow() - 1, 0)
  });
}

function getSheet_() {
  var spreadsheet = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(SHEET_NAME);

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(
      COLUMNS.map(function (column) {
        return column.header;
      })
    );
    var header = sheet.getRange(1, 1, 1, COLUMNS.length);
    header.setFontWeight('bold');
    header.setBackground('#1d4ed8');
    header.setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 240);
    sheet.setColumnWidth(4, 320);
    sheet.setColumnWidth(7, 420);
  }
  return sheet;
}

function existingIds_(sheet) {
  var ids = {};
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return ids;
  var values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  values.forEach(function (row) {
    var id = String(row[0] || '');
    if (id) ids[id] = true;
  });
  return ids;
}

function json_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}
