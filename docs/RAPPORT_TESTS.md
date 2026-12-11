# Rapport de tests — OCHE Darts V2

Date : 11 décembre 2026 · Environnement : Node 22, Chrome 158 headless (Linux) · Banc Firebase simulé (`tests/mock-firebase.js`).

## Synthèse

| Catégorie | Résultat |
|---|---|
| Tests automatisés des règles (`npm test`) | **23 / 23 réussis** |
| Tests de la détection caméra sur images synthétiques | **5 / 5 réussis** · précision 98,7 % sur 149 lancers simulés |
| Tests de bout en bout navigateur (`npm run test:e2e`) | **20 / 20 réussis** |
| Latence iPhone → TV mesurée sur banc local | ~135 ms (hors réseau Internet réel) |
| Tests sur matériel réel (iPhone, TV, Firebase réel) | **non réalisés — voir la liste ci-dessous** |

## 1. Règles du jeu (Node, `tests/engine.test.js`)

- X01 : score, 180, bust sous zéro, bust à 1 et fin sur simple en double-out, sortie simple, double-in, meilleur checkout.
- Legs et sets : leg gagné, alternance du joueur qui commence, set gagné → remise à zéro des legs, fin de match.
- Checkouts : 170 = T20 T20 Bull, sorties à 1 fléchette ; **vérification exhaustive de 2 à 170** (somme exacte, fin sur double) ; liste des scores impossibles conforme (159, 162, 163, 165, 166, 168, 169).
- Cricket : fermeture, points uniquement si un adversaire n'a pas fermé, victoire refusée si score inférieur.
- Shanghai : numéro de manche, victoire immédiate S+D+T, fin après N manches.
- Tour du cadran 1 → 20 → Bull ; Count Up 8 manches ; Halve-It (départ 40, division, cibles double/triple) ; Bermuda 13 cibles dont 25 simple et Bull 50.
- Bob's 27 : touches, pénalité, élimination, 21 manches avec Double Bull, **compteur de manches correct quand le 1er joueur est éliminé** (bug du prototype corrigé).
- Killer : armement, attaque, perte de vies, dernier survivant, refus à 1 joueur.
- Saisies invalides refusées (21, triple bull, double raté, négatif, multiplicateur 4, texte, vide), maximum 3 fléchettes.
- 1 à 10 joueurs, noms vides remplacés, vue TV sans commande et < 4 Ko, résumé pour statistiques.

## 2. Bout en bout (Chrome, `tests/e2e.js`)

| Scénario | Résultat |
|---|---|
| iPhone 390×844 : accueil, 9 modes, aucune erreur console, pas de défilement horizontal | ✔ |
| Partie 501 complète à la cible tactile (dont un vrai clic au centre = Bull 50), annulation, rechargement → reprise | ✔ |
| Les 9 modes démarrent, saisie clavier D1 | ✔ |
| Erreurs de saisie : code TV non numérique filtré, 4e fléchette refusée, nom vide | ✔ |
| Synchro entre deux navigateurs avec code 6 chiffres, animation 180, TV sans commandes | ✔ |
| Panne serveur 5 s pendant le jeu → reconnexion auto TV + renvoi iPhone | ✔ |
| iPhone hors ligne (mode avion simulé) : le jeu continue, synchro au retour | ✔ |
| Rechargement TV : même code, état restauré | ✔ |
| Sécurité : écriture d'un 2e téléphone refusée, clé illisible, liste des sessions refusée, aucun secret dans le code | ✔ |
| Fin de leg visible sur TV, leg suivant | ✔ |
| Mise à jour reçue en un rechargement malgré un cache HTTP de 10 min (comme GitHub Pages) | ✔ |
| Caméra simulée (vidéo .y4m injectée dans Chrome) : calibration 4 points, T20 · T10 · Bull détectés et saisis, retrait → joueur suivant | ✔ |
| Navigation : « ‹ Retour » toujours visible en haut des fenêtres, retour Safari et touche Échap restent dans l’app | ✔ |
| Cricket : tableau des marques sur TV | ✔ |
| TV 1280×720, 1920×1080, 3840×2160 avec 10 joueurs : aucun débordement | ✔ |
| Mode spectateur (QR) sur téléphone | ✔ |
| Tournoi 3 joueurs : exempt, vainqueur propagé, annulation retirée du tableau | ✔ |
| Mode local sans serveur (BroadcastChannel) | ✔ |
| Hors connexion : app et TV rechargées sans réseau (service worker) | ✔ |
| Aucune adresse Mac mini / réseau local / domaine externe dans les fichiers de production | ✔ |

Anomalies détectées et corrigées pendant les tests : saisie du tournoi effacée par un changement d'option ; première annonce TV ignorée (180 non animé) ; libellé « 0L » peu lisible ; superposition d'annonce persistant sur une nouvelle partie ; annonce peu lisible sans fond.

Captures : `tests/report/*.png` · Détail machine : `tests/report/e2e-results.json`.

## 3. Détection caméra (expérimental)

- Méthode : calibration par 4 touches (bord extérieur du double au milieu du 20, 6, 3, 11) → homographie ; analyse de la seule zone de la cible (≤ 320 px) ; différence de couleur entre deux images stables ; pointe = extrémité la plus fine de la tache ; retrait des fléchettes = retour à l'image de la cible vide.
- Vérifié : géométrie exacte, 98,7 % de bons segments sur 149 lancers synthétiques (hors ±3 mm autour des fils), insensibilité à un changement global de lumière et à une main devant la cible, chaîne complète dans Chrome avec une caméra simulée.
- Corrigé pendant les tests : en niveaux de gris, une fléchette bleue sur un segment rouge disparaissait (précision 24 %) → passage à la comparaison des couleurs ; résolution trop faible (T10 en bord d'anneau lu S10) → analyse recadrée sur la cible.
- **Non vérifié** : précision sur une vraie cible. Les images synthétiques sont plus simples que la réalité (ombres des fléchettes, reflets, empennages transparents, angle très rasant du support latéral, autofocus). Une fléchette hors cible n'est pas détectée.

## 4. Tests matériels restant à réaliser (impossibles à automatiser ici)

| # | Test | Pourquoi non fait |
|---|---|---|
| 1 | Installation sur l'écran d'accueil de l'iPhone 14 Pro et fonctionnement hors ligne réel | Safari iOS / WebKit non disponible dans l'environnement de test (Chrome uniquement) |
| 2 | Règles `database.rules.json` sur un vrai projet Firebase (écriture acceptée, 2e téléphone refusé) | projet Firebase à créer avec votre compte |
| 3 | Flux SSE + CORS de Firebase réel depuis Safari et depuis le navigateur de la TV | idem |
| 4 | Navigateur des TV Samsung / LG / Android TV du bar | matériel |
| 5 | Annonces vocales françaises et vibrations sur iPhone | matériel (iOS ne vibre pas depuis le web) |
| 6 | AirPlay en secours | matériel |
| 7 | Latence réelle via Internet (4G/5G ↔ Wi-Fi du bar) | réseau réel |
| 8 | Caméra iPhone sur support : taux de bonnes détections sur 30 lancers réels, éclairage du bar | matériel (cible + support) |

Procédure courte : ouvrir `tv.html` sur la TV, connecter l'iPhone, jouer un 501 à deux joueurs avec un 180, un bust, une annulation ; couper le Wi-Fi de la TV 10 s ; vérifier la reprise.
