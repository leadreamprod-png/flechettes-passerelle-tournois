# Installation et mise en service

Durée estimée : 15 minutes, une seule fois. Trois actions nécessitent votre compte (GitHub, Google/Firebase) : elles ne peuvent pas être faites à votre place.

## 1. Hébergement HTTPS — GitHub Pages (gratuit)

GitHub Pages n'est gratuit que pour un **dépôt public** (un dépôt privé exige un forfait payant).
Le code ne contient aucun secret : le rendre public ne pose pas de problème de sécurité.

1. GitHub → dépôt `flechettes-passerelle-tournois` → **Settings → General → Danger Zone → Change visibility → Public**.
   (Alternative : créer un nouveau dépôt public, par ex. `oche`, et y pousser la branche `main`.)
2. **Settings → Pages → Build and deployment → Source : GitHub Actions**.
3. Onglet **Actions** → workflow « Tests et déploiement » → *Run workflow* (ou pousser un commit).
4. L'adresse publique apparaît dans le résumé du workflow :
   `https://leadreamprod-png.github.io/flechettes-passerelle-tournois/`
   L'écran TV est à `…/tv.html`.

Le workflow exécute d'abord les 23 tests des règles ; le déploiement est bloqué s'ils échouent.

## 2. Synchronisation TV — Firebase Realtime Database (forfait gratuit Spark)

1. <https://console.firebase.google.com> → **Ajouter un projet** (ex. `oche-darts`), Google Analytics inutile.
2. Menu **Build → Realtime Database → Créer une base de données** → emplacement **europe-west1 (Belgique)** → démarrer en **mode verrouillé**.
3. Onglet **Règles** : remplacer tout le contenu par celui de `firebase/database.rules.json` → **Publier**.
4. Copier l'adresse affichée en haut de l'onglet **Données**, de la forme
   `https://oche-darts-default-rtdb.europe-west1.firebasedatabase.app`.
5. Au choix :
   - la mettre dans `js/config.js` (`dbUrl: '…'`) puis pousser → toutes les TV et iPhones l'utilisent automatiquement ;
   - ou la saisir dans l'app : **Réglages → Synchronisation TV** (stockée sur l'iPhone uniquement ; la TV doit alors être ouverte avec `tv.html?db=<adresse encodée>`). La première option est recommandée.

Aucune clé d'API ni compte de service n'est nécessaire : l'app utilise l'API REST publique, protégée par les règles (voir docs/ARCHITECTURE.md).

## 3. iPhone

1. Safari → ouvrir l'adresse publique.
2. Bouton **Partager → Sur l'écran d'accueil**. L'icône OCHE lance l'app en plein écran.
3. Ouvrir l'app une fois en ligne : elle est ensuite disponible hors connexion.

Remarque iOS : l'app installée et Safari ont des stockages séparés. Utilisez toujours l'icône de l'écran d'accueil.

## 4. Au bar : afficher sur la TV

1. Navigateur de la TV → `…/tv.html` (à ajouter en favori la première fois).
2. La TV affiche un **code à 6 chiffres** (conservé si la page est rechargée ; bouton « Nouveau code » pour en changer).
3. iPhone → bouton **TV** → saisir le code → **Connecter**. L'indicateur passe au vert.
4. Bouton « Plein écran » sur la TV (ou touche F).
5. Les spectateurs peuvent scanner le QR code de l'écran d'attente pour suivre la partie sur leur téléphone.

### Si la TV n'a pas de navigateur utilisable

- **Apple TV** : pas de navigateur web. Utiliser la recopie AirPlay depuis l'iPhone (Centre de contrôle → Recopie de l'écran) — elle montre aussi les commandes — ou depuis un Mac/PC ouvrant `tv.html`.
- **Android TV / Google TV** : installer un navigateur depuis le Play Store si aucun n'est présent.
- **Clé HDMI / PC / Mac** branché à la TV : ouvrir `tv.html` dans Chrome ou Safari, c'est la solution la plus fiable.

## 5. Vérification finale (5 minutes, à faire une fois sur le matériel réel)

Voir la liste « Tests matériels restant à réaliser » dans docs/RAPPORT_TESTS.md.
