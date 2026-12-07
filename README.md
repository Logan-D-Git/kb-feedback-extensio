# KB Feedback — extension Chrome pour ServiceNow (adeo)

Extension destinée au support : sur un incident ServiceNow, elle lit **la description
brève** et **le(s) article(s) KB** de l'onglet « Enregistrements connexes » →
« KB articles », permet de décrire **ce qui ne va pas dans la procédure**, puis envoie
les lignes vers une **Google Sheet** (via une Web App Apps Script) et/ou les exporte
en **XLSX**.

Aucun accès à l'API ServiceNow : la lecture se fait dans le DOM de la page ouverte,
avec la session de l'utilisateur.

## 1. Périmètre : instance adeo uniquement

L'extension ne s'active que sur `https://adeo.service-now.com/*`. Dans `manifest.json` :

- `host_permissions` : `https://adeo.service-now.com/*` (ServiceNow),
  `https://script.google.com/*` et `https://script.googleusercontent.com/*`
  (Web App Apps Script — ces deux hôtes sont nécessaires pour que l'envoi ne soit pas
  bloqué par le CORS d'Apps Script) ;
- `content_scripts[0].matches` : `https://adeo.service-now.com/*` seulement.

Pour changer d'instance plus tard, remplacer ces valeurs (une ligne chacune).

## 2. Installer dans Chrome (chargement en direct, sans store)

1. Ouvrir Chrome et taper `chrome://extensions` dans la barre d'adresse.
2. En haut à droite, activer **Mode développeur** (indispensable hors Chrome Web Store).
3. Cliquer sur **Charger l'extension non empaquetée** (en haut à gauche).
4. Sélectionner **le dossier qui contient `manifest.json`** (ce projet), puis valider.
5. La carte « KB Feedback — procédures défectueuses (ServiceNow) » apparaît. Les
   erreurs éventuelles sont affichées sur cette carte.
6. Épingler l'icône : icône **puzzle** à droite de la barre d'adresse → épingle à côté
   de **KB Feedback**.

Mise à jour après modification : icône **↻** sur la carte de l'extension, puis
**recharger l'onglet ServiceNow** (F5) pour réinjecter le script de page.

### Partager avec les collègues du réseau adeo

L'extension n'est pas sur le Chrome Web Store : il faut copier le dossier.

1. Compresser le dossier en `.zip` (ou le déposer sur un partage réseau adeo).
2. Chaque collègue le décompresse dans un dossier **stable** (ne pas le déplacer
   ensuite) et suit les étapes ci-dessus.

Pour que **tous** les collègues puissent écrire dans la même Google Sheet, l'URL de la
Web App doit être accessible : voir le réglage « Qui a accès » à l'étape 3 ci-dessous.

## 3. Créer la Web App Apps Script (une fois, par équipe)

1. Créer/ouvrir la Google Sheet cible.
2. Menu **Extensions → Apps Script**.
3. Remplacer le contenu de `Code.gs` par le fichier [`apps-script/Code.gs`](apps-script/Code.gs)
   de ce projet, puis enregistrer (💾).
4. **Déployer → Nouveau déploiement → type « Application web »** :

   - **Exécuter en tant que** : *moi* (le compte propriétaire de la Sheet) ;
   - **Qui a accès** : *Tout le monde* — ou *Toute personne dans adeo* si votre
     Google Workspace interdit l'accès externe. Dans les deux cas, les collègues du
     réseau adeo peuvent envoyer leurs lignes.
5. **Déployer**, autoriser les accès demandés, puis **copier l'URL** de la Web App
   (elle finit par `/exec`).
6. Vérifier dans un navigateur que cette URL affiche
   `{"ok":true,"message":"KB Feedback : Web App opérationnelle.",...}`.
7. Dans l'extension : icône → coller l'URL dans le champ en haut →
   **Enregistrer l'URL**.

À chaque modification du script, créer un **nouveau déploiement** (l'URL d'un
déploiement existant ne change pas si l'on modifie le code, mais un nouveau
déploiement garantit la version en ligne).

### Comportement de l'envoi

- L'extension envoie **tout le journal** ; le script **ignore les lignes dont l'ID est
  déjà présent** dans la Sheet (pas de doublon si l'on renvoie plusieurs fois).
- L'onglet `Anomalies KB` est créé automatiquement avec ses en-têtes et ses largeurs
  de colonnes.
- Colonnes : ID, Date, Incident, Description brève, Article KB, Titre KB,
  Ce qui ne va pas, Lien KB, URL de la page.

## 4. Utilisation

1. Ouvrir un incident dans ServiceNow → onglet **Enregistrements connexes** →
   **KB articles**. Le panneau **KB Feedback** apparaît en bas à droite.
2. Vérifier les champs lus : **Incident**, **Description brève**, cocher le ou les
   **articles KB** (un champ **N° KB manuel** existe si rien n'est détecté).
3. Décrire le problème dans **« Ce qui ne va pas sur la KB »**.
4. **Enregistrer** : une ligne par article KB coché est ajoutée au journal local.
   Si la case **« Envoyer aussi vers Google Sheets à l'enregistrement »** est cochée,
   l'envoi se fait immédiatement.
5. Icône de l'extension : journal complet, **Envoyer vers Google Sheets**,
   **Exporter en XLSX**, **Copier pour Google Sheets**, suppression de lignes.

La page n'est relue **qu'à l'ouverture du panneau et au clic sur « Relire la page »** :
aucune surveillance permanente du DOM.

## Structure du code

| Fichier | Rôle |
| --- | --- |
| `manifest.json` | Manifeste MV3 : instance autorisée, hôtes Apps Script, popup, service worker |
| `src/scraper.js` | Lecture DOM : champs `incident.number` / `short_description` et liens KB, en parcourant la page et ses iframes (les listes connexes ServiceNow sont des iframes) |
| `src/content.js` | Panneau flottant en Shadow DOM : relecture à la demande, cochage, saisie, enregistrement, envoi auto |
| `src/sheets.js` | Validation de l'URL de la Web App, mise en forme des lignes, `POST` vers Apps Script |
| `src/background.js` | Journal dans `chrome.storage.local`, envoi Google Sheets, téléchargement XLSX |
| `src/popup.html/js/css` | Journal, réglage de l'URL Apps Script, envoi, export XLSX, copie TSV |
| `apps-script/Code.gs` | Web App à coller dans le projet Apps Script de la Sheet |
| `vendor/xlsx.full.min.js` | SheetJS (licence Apache-2.0, `vendor/LICENSE.sheetjs`) — local, pas de code distant |

Permissions : `storage` (journal local), `downloads` (export XLSX), `clipboardWrite`
(copie vers Google Sheets), plus les trois hôtes ci-dessus.

## Limites connues

- **Le scraping dépend de l'interface ServiceNow.** Sur une instance personnalisée,
  la détection peut ne rien trouver : les champs restent saisissables à la main.
- La liste « KB articles » n'est chargée par ServiceNow qu'à l'ouverture de l'onglet :
  l'ouvrir avant de cliquer sur **Relire la page**.
- L'URL de la Web App fait office de **secret** : toute personne qui la possède peut
  ajouter des lignes. Ne pas la diffuser hors du réseau adeo.
- Apps Script impose des quotas d'exécution (compte Google) et le script acquiert un
  verrou pendant l'écriture : les envois simultanés sont sérialisés, pas perdus.
- Le XLSX est **régénéré en entier** à chaque export ; le journal local n'est pas vidé
  automatiquement.
- Les données restent locales (`chrome.storage.local`) jusqu'à l'envoi vers la Sheet.

## Vérifications effectuées

- `node --check` sur les scripts de l'extension et sur `apps-script/Code.gs`,
  manifeste JSON valide, fichiers référencés présents.
- Cohérence des hôtes du manifeste (adeo + Apps Script) et des clés de colonnes entre
  `src/sheets.js` et `apps-script/Code.gs`.
- Envoi testé avec un `fetch` simulé : méthode `POST`, `Content-Type: text/plain`,
  corps `{version:1, rows:[…]}`, lecture de `{ok, added, skipped}`, et remontée des
  erreurs (URL invalide, `ok:false`, réponse non JSON, HTTP 500).
- Scraper testé sous jsdom sur 4 maquettes (liste KB en iframe, champs dans l'iframe
  `gsft_main`, repli sans la navigation, page sans KB).
- Génération XLSX vérifiée avec le SheetJS embarqué : fichier `.xlsx` valide relu avec
  les 8 colonnes attendues.

Non vérifié ici : chargement réel dans Chrome, et appel réel vers votre Web App
(l'environnement de développement n'a ni navigateur avec extensions ni accès à votre
compte Google). Si les champs ne se remplissent pas, fournir un extrait HTML de
l'onglet KB ; si l'envoi échoue, tester d'abord l'URL `/exec` dans un navigateur.
