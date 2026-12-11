# Architecture et choix techniques

## Principe

```
iPhone (PWA, autorité du jeu)                       TV (navigateur, lecture seule)
  engine.js → état complet (localStorage)             tv.html
  sync.js Publisher ── PATCH REST ──►  Firebase  ──► EventSource (SSE) ── sync.js Subscriber
                       (vue TV compacte)   RTDB        reconnexion auto + chien de garde
  BroadcastChannel ───────────────────────────────►  même appareil (mode local / tests)
```

- L'iPhone est la seule source de vérité : il calcule tout, sauvegarde localement et **publie uniquement une vue d'affichage** (`OcheEngine.tvView`, < 4 Ko) : noms, scores, volée en cours, checkout, dernier événement. Aucune commande n'est envoyée à la TV.
- Le jeu ne dépend jamais du réseau : en cas de coupure, la partie continue ; le dernier état est renvoyé automatiquement (reprise exponentielle 1 s → 15 s, événement `online`).
- La TV écoute via **Server-Sent Events** (API REST de Firebase), pris en charge nativement par les navigateurs, sans SDK. Le navigateur se reconnecte seul ; un chien de garde relance le flux si aucun message (y compris les keep-alive) n'arrive pendant 70 s ; repli en interrogation toutes les 2,5 s si `EventSource` est absent.
- Aucune bibliothèque externe, aucun CDN : tout fonctionne hors ligne après la première visite.

## Sécurité (firebase/database.rules.json)

- Lecture : uniquement `sessions/<6 chiffres>` ; impossible de lister les sessions.
- Écriture : le premier iPhone qui écrit sur un code y attache une clé aléatoire de 144 bits (`w/<code>/k`, illisible) ; toute écriture ultérieure doit fournir la même clé. Un autre téléphone ne peut donc pas détourner une TV déjà connectée.
- Données exposées : prénoms et scores de la partie en cours, lisibles par quiconque connaît le code à 6 chiffres. Ne pas saisir de données sensibles comme nom de joueur.
- Aucun secret côté client : l'adresse de la base est publique par conception.
- Limite connue : pas de limitation de taille fine ni d'effacement automatique des vieilles sessions (voir MAINTENANCE.md).

Ces règles sont reproduites dans le banc de test `tests/mock-firebase.js` ; elles **n'ont pas encore été exécutées sur un vrai projet Firebase** (à vérifier lors de la mise en service : voir le rapport de tests).

## Comparatif des solutions (décembre 2026)

| Besoin | Solution retenue | Alternatives examinées |
|---|---|---|
| Hébergement HTTPS | **GitHub Pages** : gratuit pour un dépôt public, déploiement par GitHub Actions déjà dans le dépôt | Firebase Hosting (même compte que la base, CLI à installer) ; Cloudflare Pages (gratuit, compte supplémentaire). Quotas exacts de ces deux options non revérifiés ici. |
| Synchronisation temps réel | **Firebase Realtime Database, forfait Spark** : gratuit sans carte bancaire, REST + SSE natifs, règles de sécurité déclaratives. Limite vérifiée : 100 connexions simultanées sur Spark (une TV = 1 connexion SSE ; l'iPhone écrit en REST, sans connexion permanente). | Supabase Realtime (WebSocket + SDK, projets gratuits mis en pause en cas d'inactivité — à revérifier) ; WebRTC pair-à-pair (pas de serveur de données, mais serveur de signalisation nécessaire, échecs fréquents derrière certains réseaux, prise en charge incertaine sur TV) ; services pub/sub publics sans compte (sujets publics, quotas journaliers bas). |
| Hors ligne | Service worker + localStorage | IndexedDB (inutile à ce volume) |

Coût estimé : 0 € pour un usage bar/compétition (quelques TV simultanées, quelques Mo par soirée).

## Compatibilité TV (non testée sur matériel)

| Plateforme | Attendu | Statut |
|---|---|---|
| Samsung (Tizen), LG (webOS) | navigateur intégré basé sur Chromium/WebKit : SSE et CSS utilisés pris en charge sur les modèles récents | **à tester** |
| Android TV / Google TV | dépend du navigateur installé (aucun par défaut sur certains modèles) | **à tester** |
| Apple TV | pas de navigateur → AirPlay depuis iPhone/Mac | solution de secours |
| PC / Mac / clé HDMI avec Chrome, Edge, Safari, Firefox | complet | Chrome testé automatiquement |

Le code TV (`tv.js`) évite volontairement la syntaxe JavaScript récente (`?.`, `??`) pour les navigateurs de TV plus anciens.
