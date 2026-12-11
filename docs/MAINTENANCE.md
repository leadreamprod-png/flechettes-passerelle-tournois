# Procédure de maintenance

## Publier une modification

1. Modifier les fichiers, lancer `npm test` (et `npm run test:e2e` si l'interface ou la synchro change).
2. **Incrémenter `VERSION` dans `sw.js`** (ex. `oche-v2.0.1`) — sinon les iPhones gardent l'ancienne version en cache.
3. Commit + push sur `main` → GitHub Actions teste puis déploie (2 minutes).
4. Sur l'iPhone : fermer puis rouvrir l'app (la nouvelle version est chargée au lancement suivant).

## Surveillance Firebase (1 fois par mois, 2 minutes)

Console Firebase → Realtime Database → **Utilisation** : connexions simultanées (limite Spark : 100), stockage, téléchargements.

## Nettoyage des anciennes sessions (facultatif, quelques fois par an)

Chaque TV crée une entrée `sessions/<code>` de quelques Ko. Pour tout effacer : console Firebase → Realtime Database → Données → survoler `sessions` → **Supprimer**, puis idem pour `w`. Les TV et iPhones recréent leurs entrées à la connexion suivante (les TV ouvertes doivent juste être rechargées).

## Sauvegarde des données joueurs

Les profils, l'historique et les tournois sont stockés **sur l'iPhone uniquement**.
Réglages → **Exporter une sauvegarde** (fichier JSON) → l'enregistrer dans Fichiers/iCloud. Réimport : Réglages → Importer (fusion sans doublon).
Attention : supprimer l'app de l'écran d'accueil efface ses données.

## Dépannage

| Symptôme | Cause probable | Action |
|---|---|---|
| Pastille TV orange « TV ↻ » | réseau du bar instable | rien : renvoi automatique ; le jeu continue |
| Pastille rouge « Refusé » | ce code TV a déjà été pris par un autre iPhone | sur la TV : « Nouveau code », puis reconnecter |
| TV bloquée sur « Reconnexion… » | Wi-Fi de la TV coupé | vérifier le réseau de la TV ; la page se reconnecte seule |
| Ancienne version sur l'iPhone | `VERSION` de `sw.js` non incrémentée | l'incrémenter et redéployer |
| Écran TV en veille | réglages d'économie d'énergie de la TV | désactiver la mise en veille auto (Wake Lock n'est pas supporté partout) |

## Fichiers à ne pas modifier sans tests

`js/engine.js` (règles) → `npm test` obligatoire. `firebase/database.rules.json` → republier les règles dans la console et refaire le test « second téléphone refusé ».
