# OCHE — Fléchettes (Darts V2)

Application de fléchettes installable sur iPhone (PWA) avec un **écran TV indépendant** :
l'iPhone sert de télécommande, la TV du bar affiche les scores en très grand.
Aucun Mac mini, aucun serveur local et aucun abonnement ne sont nécessaires en production.

| | |
|---|---|
| Jeux | X01 (301 / 501 / 701 / libre, sortie simple ou double, double-in), Cricket, Shanghai, Tour du cadran, Count Up, Halve-It, Killer, Bob's 27, Bermuda |
| Match | 1 à 10 joueurs, legs et sets (X01, Cricket), tournois à élimination directe (2 à 32 joueurs, exempts automatiques) |
| Saisie | cible tactile (anneau noir = raté), clavier S/D/T, bouton « Ratés », annulation illimitée (y compris bust, leg et victoire) ; **caméra (expérimental)** : téléphone fixé sur un support, calibration en 4 points, détection automatique des fléchettes, joueur suivant au retrait |
| Aides | calcul automatique, suggestions de checkout (2 à 170), gestion des busts, annonces vocales facultatives, vibrations |
| Données | profils persistants, historique, statistiques (moyenne/3, 9 premières, 180/140+/100+, meilleur checkout), sauvegarde/reprise automatique, export/import JSON |
| TV | page `tv.html` 16:9 en lecture seule, code de session à 6 chiffres, QR code spectateurs, animations (180, bust, leg, victoire), reconnexion automatique |
| Hors ligne | l'app complète fonctionne sans réseau après la première visite (service worker) |

## Démarrage rapide

1. **Héberger** les fichiers sur une adresse HTTPS (GitHub Pages : voir [docs/INSTALLATION.md](docs/INSTALLATION.md)).
2. **Synchronisation TV** : créer une base Firebase Realtime Database gratuite, coller les règles de `firebase/database.rules.json`, renseigner l'adresse dans `js/config.js` (ou dans l'app : Réglages → Synchronisation TV).
3. Sur l'**iPhone** : ouvrir l'adresse dans Safari → Partager → *Sur l'écran d'accueil*.
4. Au **bar** : ouvrir `…/tv.html` dans le navigateur de la TV → un code à 6 chiffres s'affiche → sur l'iPhone, bouton **TV** → saisir le code.

Sans base Firebase, l'app fonctionne entièrement sur l'iPhone ; la TV n'est alors possible qu'en recopie AirPlay ou sur le même appareil (mode local).

## Arborescence

```
index.html, tv.html      interfaces iPhone et TV
js/engine.js             règles des 9 jeux, legs/sets, checkouts, stats (pur, testé sous Node)
js/app.js                application iPhone (profils, tournoi, historique, réglages)
js/sync.js               synchronisation REST + SSE (Firebase), BroadcastChannel (local)
js/tv.js, js/qr.js       écran TV, générateur de QR code sans dépendance
js/vision.js             détection caméra (calibration, homographie, détection de fléchette)
js/config.js             adresse publique de la base (aucun secret)
sw.js, manifest.webmanifest, icons/   PWA hors ligne
firebase/database.rules.json          règles de sécurité de la base
tests/                   tests des règles (Node) et de bout en bout (Chrome), banc Firebase simulé
legacy/                  prototype d'origine conservé (DARTS_CLONE_AUTONOME.html)
docs/                    installation, architecture, maintenance, rapport de tests
```

## Tests

```bash
npm test            # 28 tests : règles + détection caméra (Node ≥ 18, aucune dépendance)
npm run test:e2e    # 20 scénarios navigateur (nécessite Playwright + Chrome)
```

Résultats détaillés : [docs/RAPPORT_TESTS.md](docs/RAPPORT_TESTS.md).
