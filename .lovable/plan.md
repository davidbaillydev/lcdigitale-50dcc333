# Premier lot — KAITO Manager pour restaurants indépendants

## Objectif

Donner au gérant une lecture utile de son activité et des pistes concrètes pour son restaurant, sans automatiser les commandes, les paiements ni les communications commerciales.

## Ce qui sera livré

1. **Une page KAITO Manager par restaurant**, accessible au gérant et à l’agence depuis la navigation professionnelle, dans l’identité LC Digitale existante. Interface adaptée au téléphone et à la tablette, sans changer les autres écrans.
2. **Des indicateurs calculés à partir des commandes enregistrées** : nombre de commandes retenues, valeur des commandes, panier moyen, meilleurs produits et répartition par canal/mode. Distinguer paiements enregistrés en ligne, règlements déclarés en caisse, remboursements et paiements restant à confirmer ; ne jamais les présenter comme des reversements bancaires vérifiés. Séparer les devises, exclure les tests et montrer explicitement la période et les limites des données.
3. **Un bilan KAITO à la demande**, avec quelques questions métier prédéfinies et une question libre sur l’activité sélectionnée. Les calculs restent déterministes ; l’IA explique les chiffres et propose des pistes, sans inventer d’appels, de marges, de stocks ou de prévisions. Aucun appel IA au simple affichage de la page ; coût en crédits indiqué avant l’action.
4. **Des protections adaptées à cette V1** : contrôle serveur du rôle et du restaurant, lecture des données sous les droits de l’utilisateur, transmission à l’IA d’agrégats uniquement, sans coordonnées clients. Aucune action de création de commande, remise, modification de carte, envoi e-mail/SMS ou manipulation fiscale. Pas d’historique persistant des conversations ni de nouvelle table dans ce lot.
5. **Une validation avant livraison** : tests des calculs, exclusions, devises et autorisations ; vérification connectée sur des données existantes en lecture seule ; contrôle téléphone/tablette, chargement, état vide, erreur et réponse IA. Aucune vente de test, clôture de caisse ou publication.

## Détails techniques

- Créer une route privée dédiée sous `_authenticated`, sans réécrire le tableau de bord historique ni la page de conversion.
- Ajouter des fonctions serveur authentifiées pour la lecture paginée des snapshots nécessaires et un module pur d’agrégation, avec tests ciblés dans `src/test`.
- Vérifier le rôle gérant/agence pour chaque restaurant côté serveur ; ne pas donner accès aux caissiers ou à l’équipe cuisine.
- Définir explicitement les populations de commandes et de règlements dans le nouveau module. Ne pas changer les états des commandes existantes ni déduire un paiement d’un statut de préparation.
- Présenter les montants d’origine et les remboursements séparément ; une référence prestataire ou un statut local ne constitue pas un rapprochement bancaire réalisé pendant cette V1.
- Charger les données initiales par les conventions TanStack Query existantes ; utiliser les composants, couleurs et typographies de l’espace professionnel.
- Utiliser le SDK Lovable AI Gateway, son modèle texte par défaut disponible et une réponse progressive. L’IA reçoit uniquement les agrégats autorisés correspondant au restaurant, à la période et à la devise sélectionnés. Pas d’accès SQL libre ni d’outil d’écriture.
- L’analyse est lancée volontairement, sans génération automatique ni relance aveugle en cas de résultat incertain ; limiter la taille de la demande et préserver les entrées en cas d’erreur.

## Hors périmètre

Les correctifs de sécurité de l’audit nécessitant un périmètre distinct, la refonte des rapports existants, la réactivation de Vapi, les changements de paiements, le hors-ligne fiscal multiappareils, LC TABLE, le catalogue central synchronisé et les applications Android supplémentaires restent hors de ce premier lot. Aucun finding de sécurité ne sera corrigé ou ignoré sans sélection explicite conformément à la consigne existante.

## Après validation

Implémenter uniquement ce lot, présenter le résultat vérifié et les limites éventuelles. Toute publication et toute extension à un autre module attendront une demande distincte.