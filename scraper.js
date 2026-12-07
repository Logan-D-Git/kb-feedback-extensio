/**
 * KB Feedback — lecture du DOM ServiceNow.
 *
 * Aucune API chrome.* ici : uniquement de la lecture DOM. ServiceNow affiche les
 * listes connexes dans des iframes de même origine, d'où le parcours récursif.
 */
(function (root) {
  'use strict';

  var KB_LINK_RE = /kb_(?:view|article|knowledge)\.do/i;
  var KB_NUMBER_RE = /\bKB[0-9]{6,10}\b/i;
  var RECORD_NUMBER_RE = /\b(?:INC|PRB|CHG|RITM|SCTASK|SCREQ|TASK)[0-9]{6,10}\b/i;

  // Conteneurs d'une liste connexe (« Enregistrements connexes »).
  var RELATED_SELECTOR = [
    '[id*="related"]',
    '[id*="Related"]',
    '[class*="related"]',
    '[class*="Related"]',
    '[id*="kb"]',
    '[id*="KB"]',
    '.list-container',
    'table.list_table',
    'table.list'
  ].join(',');

  var NAV_SELECTOR = '#gsft_nav, nav, header, .navbar, #gsft_main_menu, #gsft_header';

  function clean(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function queryAll(node, selector) {
    try {
      return node.querySelectorAll(selector);
    } catch (e) {
      return [];
    }
  }

  /** La page et toutes ses iframes de même origine. */
  function collectDocuments(rootDoc) {
    var docs = [];
    (function walk(doc, depth) {
      if (!doc || depth > 4 || !doc.documentElement || docs.indexOf(doc) !== -1) return;
      docs.push(doc);
      var frames = queryAll(doc, 'iframe, frame');
      for (var i = 0; i < frames.length; i++) {
        var inner = null;
        try {
          inner = frames[i].contentDocument;
        } catch (e) {
          inner = null; // autre origine
        }
        if (inner) walk(inner, depth + 1);
      }
    })(rootDoc, 0);
    return docs;
  }

  function elementValue(el) {
    if (!el) return '';
    try {
      if (typeof el.value === 'string' && el.value.trim()) return clean(el.value);
    } catch (e) {
      /* ignore */
    }
    var text = clean(el.textContent);
    if (text) return text;
    try {
      return clean(el.getAttribute('value'));
    } catch (e) {
      return '';
    }
  }

  /** Élément dont l'id est « <table>.<champ> » ou « sys_readonly.<table>.<champ> ». */
  function fieldElement(doc, field) {
    var parts = field.split('.');
    var suffix = '.' + parts.slice(1).join('.');
    var direct = null;
    try {
      direct = doc.getElementById(field) || doc.querySelector('[name="' + field + '"]');
    } catch (e) {
      direct = null;
    }
    if (direct) return direct;

    var nodes = queryAll(doc, '[id$="' + suffix + '"]');
    for (var i = 0; i < nodes.length; i++) {
      var id = nodes[i].id || '';
      if (id === parts[0] + suffix || id === 'sys_readonly.' + parts[0] + suffix) return nodes[i];
    }
    return null;
  }

  function firstFieldValue(docs, fields) {
    for (var d = 0; d < docs.length; d++) {
      for (var f = 0; f < fields.length; f++) {
        var value = elementValue(fieldElement(docs[d], fields[f]));
        if (value) return value;
      }
    }
    return '';
  }

  /** Repli : description lue dans le titre de l'onglet. */
  function titleDescription(docs) {
    for (var i = 0; i < docs.length; i++) {
      var title = clean(docs[i].title).replace(/\s+[-|–]\s+ServiceNow.*$/i, '');
      var number = title.match(RECORD_NUMBER_RE);
      if (number) title = title.slice(title.indexOf(number[0]) + number[0].length);
      title = title.replace(/^[\s\-–|·:]+/, '').trim();
      if (title.length > 2 && !/^(incidents?|service desk|home|base de connaissances)$/i.test(title)) {
        return title.slice(0, 300);
      }
    }
    return '';
  }

  function parseKbHref(href) {
    var decoded = href;
    try {
      decoded = decodeURIComponent(href);
    } catch (e) {
      /* on garde tel quel */
    }
    var article = decoded.match(/sysparm_article=(KB[0-9]{6,10})/i);
    var sysId = decoded.match(/(?:sys_kb_id|sys_id)=([0-9a-f]{32})/i);
    return {
      number: article ? article[1].toUpperCase() : '',
      sysId: sysId ? sysId[1].toLowerCase() : ''
    };
  }

  function cellTexts(row) {
    if (!row) return [];
    var texts = [];
    var cells = queryAll(row, 'td, .list_cell, .cell, div[class*="cell"]');
    for (var i = 0; i < cells.length; i++) {
      var text = clean(cells[i].textContent);
      if (text) texts.push(text);
    }
    if (!texts.length) {
      var rowText = clean(row.textContent);
      if (rowText) texts.push(rowText);
    }
    return texts;
  }

  function isNoiseText(text) {
    if (!text) return true;
    if (KB_NUMBER_RE.test(text) && text.length < 20) return true;
    if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/.test(text)) return true;
    return /^(oui|non|yes|no|true|false|actif|inactive?|[-–—])$/i.test(text);
  }

  /** Titre = cellule la plus longue qui ne soit ni un numéro, ni une date, ni un booléen. */
  function bestTitle(cellTextsList) {
    var best = '';
    for (var i = 0; i < cellTextsList.length; i++) {
      var text = cellTextsList[i];
      if (isNoiseText(text) || text.length > 400) continue;
      if (text.length > best.length) best = text;
    }
    return best;
  }

  function articleFromAnchor(anchor) {
    var href = '';
    try {
      href = anchor.getAttribute('href') || '';
    } catch (e) {
      href = '';
    }
    if (!href || !KB_LINK_RE.test(href)) return null;

    var fromHref = parseKbHref(href);
    var anchorText = clean(anchor.textContent);
    var row = null;
    try {
      row = anchor.closest('tr, .list_row, li');
    } catch (e) {
      row = null;
    }
    var cells = cellTexts(row);
    var rowText = cells.join(' ');

    var numberMatch = anchorText.match(KB_NUMBER_RE) || rowText.match(KB_NUMBER_RE);
    var number = numberMatch ? numberMatch[0].toUpperCase() : fromHref.number;
    if (!number && !fromHref.sysId) return null;

    var title = '';
    if (anchorText && !(KB_NUMBER_RE.test(anchorText) && anchorText.length < 20)) title = anchorText;
    if (!title) title = bestTitle(cells);

    var url = href;
    try {
      url = anchor.href || href;
    } catch (e) {
      url = href;
    }

    return { number: number, title: title.slice(0, 400), url: url, sysId: fromHref.sysId };
  }

  function addArticle(map, order, article) {
    if (!article) return;
    var key = (article.number || article.sysId || article.url).toLowerCase();
    if (!key) return;
    if (!map[key]) {
      map[key] = article;
      order.push(key);
      return;
    }
    // Complète une entrée déjà rencontrée (numéro dans une iframe, titre ailleurs).
    if (!map[key].title && article.title) map[key].title = article.title;
  }

  function collectArticles(docs, selector, skipNav) {
    var map = {};
    var order = [];
    for (var d = 0; d < docs.length; d++) {
      var anchors = queryAll(docs[d], selector);
      for (var i = 0; i < anchors.length; i++) {
        var anchor = anchors[i];
        if (skipNav && anchor.closest && anchor.closest(NAV_SELECTOR)) continue;
        addArticle(map, order, articleFromAnchor(anchor));
      }
    }
    return order.map(function (key) {
      return map[key];
    });
  }

  /** Liens KB des listes connexes ; à défaut, tous les liens de la page (hors navigation). */
  function getKBArticles(docs) {
    var related = RELATED_SELECTOR.split(',')
      .map(function (selector) {
        return selector.trim() + ' a[href]';
      })
      .join(',');
    var articles = collectArticles(docs, related, false);
    return articles.length ? articles : collectArticles(docs, 'a[href]', true);
  }

  function scan(rootDoc) {
    var docs = collectDocuments(rootDoc);
    var recordNumber = firstFieldValue(docs, ['incident.number', 'sys_readonly.incident.number']);
    return {
      recordNumber: (recordNumber.match(RECORD_NUMBER_RE) || [''])[0],
      shortDescription:
        firstFieldValue(docs, [
          'incident.short_description',
          'sys_readonly.incident.short_description'
        ]) || titleDescription(docs),
      kbArticles: getKBArticles(docs),
      url: (rootDoc.location && rootDoc.location.href) || ''
    };
  }

  root.KBScraper = { scan: scan };
})(typeof globalThis !== 'undefined' ? globalThis : this);
