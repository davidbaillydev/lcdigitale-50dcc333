# Caisse — écran de vente professionnel

Reprendre la clarté de la référence Beez360, avec une composition plus soignée et adaptée au service sur tablette Android. Cette étape concerne uniquement l’écran de vente.

- **Organisation nette** : bandeau compact avec identité du restaurant et état de la caisse ; navigation secondaire discrète ; catégories et recherche immédiatement accessibles, sans accumulation de boutons.
- **Carte plus lisible** : grille régulière de produits, photos existantes bien cadrées, noms et prix clairement séparés ; présentation soignée même sans photo ; sélection et quantités visibles sans masquer les articles.
- **Commande toujours à portée** : panier fixe à droite en paysage, adapté au portrait ; options lisibles, grandes commandes de quantité, choix sur place/à emporter et total mis en évidence ; une action principale « Encaisser ».
- **Finition et contrôle** : couleurs LC Digitale, thèmes clair/sombre, états vides et chargements soignés ; vérification connectée du parcours catégories → article/options → panier → ouverture du paiement, en portrait et paysage Android, sans encaisser une vente réelle.

## Périmètre préservé

Aucun changement des prix, calculs, moyens de paiement, droits, fidélité, mode hors ligne, impressions ou gestion fiscale (Ventes, Z, grands totaux, JET, logs, archives, intégrité et documentation). Pas de publication automatique. Les fonctions métier supplémentaires proposées précédemment ne font pas partie de cette étape.

## Mise en œuvre technique

Changements ciblés dans la présentation de la caisse et ses composants, avec les composants et tokens existants. Conservation des actions et états métier actuels ; tests caisse existants et contrôles navigateur sur une session autorisée.