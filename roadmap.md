# Roadmap

- [x] Corriger les ruptures pour les viandes intégrées directement aux sandwichs/tacos, sans bloquer les autres choix ni modifier les prix ; tests des règles et des droits, affichage vérifié sur Best Food sans commande réelle ni stock modifié, non publié.

- [x] Afficher les viandes liées et leur disponibilité sous chaque plat dans les ruptures, notamment Tacos L, XL et XXL ; 7 tests réussis, affichage vérifié sur Indian Food sur ordinateur et téléphone, sans modifier les stocks réels ni publier.

- [x] Ajouter les viandes aux ruptures cuisine, avec disponibilité par groupe existant ; 11 tests réussis, liste et recherche vérifiées sur Indian Food sur ordinateur et téléphone, sans modification de stock réel ni publication.

- [x] Premier lot Food 360° : KAITO Manager consultatif, chiffres par restaurant/devise et analyse IA à la demande ; contrôles serveur et tests ciblés, bilan réel Miami, filtres et téléphone/tablette vérifiés. Aucun changement aux commandes, paiements, caisse ou campagnes ; non publié.

- [x] Sécurité ciblée : PIN cuisine vérifié côté serveur et accès direct bloqué sans preuve ; tarifs/structures et remises réservés à l’agence ; montants enregistrés protégés. Tests serveur et parcours cuisine/gérant/agence vérifiés, sans vente fiscale ni clôture Miami. Restaurant de vérification désactivé, accès retirés, traces techniques conservées. Aucune publication.

- [x] Fermer les 4 sessions de caisse restées ouvertes (Chick'N Co Gaillac, Express Saveur, french poulet braise, ISTANBUL), puis remettre leur module caisse à « désactivé » comme avant.
- [x] Chez Miami Crousty Léguevin : ouvrir la caisse, encaisser un ticket en **mode formation**, vérifier qu'il ne compte ni dans les ventes ni dans le Z, puis clôturer.
- [x] Mode formation accessible au caissier sans caisse ouverte (écran « Caisse fermée » avec bouton d'entraînement), sans vente ni numéro fiscal.
- [x] Distribution LC Caisse : compte Play Console **personnel** créé (titulaire contact@lcdigitale.fr, nom légal BAILLY DAVID, Montpellier, statut professionnel, site validé).
- [x] Pages légales publiques des applications publiées (confidentialité + conditions d'utilisation) : liens accessibles pour le contrôle Google Play.
- [ ] Créer la fiche LC Caisse dans le Play Console (catégorie, descriptions, icône 512 px, captures tablette, liens légaux), puis téléverser le paquet signé.
- [ ] Archiver une clé de signature d'éditeur et signer l'APK avec elle, puis produire un paquet de publication pour le Play Store. Clé définitive générée et archivée ; il reste à enregistrer les deux secrets dans l'atelier de compilation pour que le paquet de publication se génère.
- [x] Onglet « Applications » (console agence + espace restaurant) avec logos, dépôt APK et activation par restaurant.
- [ ] Assistant vocal Kaito éteint sur les 15 sites : rallumer chez Miami Crousty Léguevin et/ou Wok & Sushi (identifiants encore enregistrés), puis redéfinir le numéro de téléphone de l'assistant. En attente du choix.
- [ ] Avis « nouvelle version » dans les apps (LC Display reste dans le navigateur, décision du 16/12).
- (ancien plan) Rubrique « Applications » (APK hors Play Store) : console agence pour déposer les versions, activation par restaurant, bouton d'installation et QR code dans l'espace restaurant, mise à jour depuis l'app, liens privés. Chaque app (Caisse, Cuisine, Borne, Livreur) a sa propre identité soignée : icône, couleur et carte de présentation. En attente de la validation du plan.
- [x] Écran « Avant de payer » (borne + site) : une question selon ce qui manque, format supérieur au prix carte, interrupteur par restaurant éteint par défaut ; publication demandée.
- [x] Activer « Avant de payer » sur French Poulet Braisé, republier et vérifier la proposition sur borne et site sans créer de commande : format supérieur 15 € → 17 €, accompagnement 15 € → 17,50 €, proposition unique sur borne et site mobile sans débordement.
- [x] Annonces Kaito aux restaurants : brouillons dans la console agence, publication explicite, fenêtre « J'ai compris », bandeau cuisine, e-mail gérants et suivi de lecture. Affichage non vérifié à l'écran (pas de compte de test) ; aucun envoi réel effectué.
- [x] Annonces Kaito aux clients : brouillon client, bandeau refermable sur le site de commande, e-mails par vagues aux clients consentants (rien publié ni envoyé).
- [x] Play Store : paquets signés pour LC Cuisine, LC Borne et LC Livreur (atelier unique), numéro de version automatique, icônes d'installation propres à chaque appli ; application Android LC Livreur créée. Compilation Android non exécutée ici : à valider au premier lancement de l'atelier.
- [x] Dossier Play Store dans les fichiers : guide de publication, textes des 4 applis, icônes, bannières, captures LC Borne et écran de connexion LC Livreur.
- [ ] Play Store, en attente de l'agence : enregistrer les deux secrets de signature dans GitHub, lancer les ateliers, créer les 4 applications dans la Play Console, test fermé 12 testeurs / 14 jours (compte personnel).
- [ ] Restaurant de démonstration (données fictives) pour les captures LC Caisse, LC Cuisine, LC Livreur et l'accès d'essai exigé par Google — en attente de l'accord de l'agence.

- [x] Tarifs existants des plats, formats et suppléments modifiables par le gérant ; structures, TVA, remises et commandes enregistrées protégées. 25 tests ciblés réussis, droits vérifiés en transaction annulée et écran ordinateur/téléphone contrôlé avec rôle gérant simulé, sans enregistrer de prix réel. Brouillon Kaito restaurant déposé, non publié ni envoyé ; application non publiée.

## Factures automatiques (18 décembre 2026)
- [x] Volet 1 : QR code « Ma facture » sur les tickets borne et caisse, page « Retrouver ma facture », société renseignée par le client, ligne « Besoin d'une facture ? » dans les e-mails. Pages vérifiées sur ordinateur et téléphone ; QR non essayé sur une imprimante réelle.
- [x] Facture accessible quel que soit le moyen de paiement dès que la commande est réglée ; moyen de paiement réel imprimé pour les ventes en caisse.
- [x] Volet 2 : agent de réponse aux e-mails (arrêté par défaut), page « Factures automatiques » dans la console agence, anti-doublon, passage toutes les 15 minutes. Règles testées ; aucun e-mail réel traité.
- [ ] Relier la boîte contact@lcdigitale.fr à l'application (validation de l'agence), rattacher les adresses des restaurants dans « Boîtes surveillées », puis allumer l'agent.
- [ ] Publier l'application : en attente de l'accord de l'agence.

## PayLiv — Mobile Money Afrique (19 décembre 2026)
Choix de l'agence : un compte PayLiv par restaurant, paiement intégré au site, frais à la charge du restaurant.
- [x] Clés PayLiv par restaurant (test, production, secret de confirmation) et bouton « Tester la connexion » dans la console agence ; proposé d'office aux restaurants hors zone euro. Refus d'une clé invalide constaté auprès de PayLiv ; acceptation d'une vraie clé non essayée (aucune clé fournie).
- [x] Clé de test PayLiv saisie par l'agence : « Connexion réussie · mode Test » constaté en production.
- [x] Paiement Mobile Money intégré au site : opérateur et numéro, demande envoyée au téléphone, attente sur la page, code reçu ou page sécurisée selon l'opérateur, confirmation signée + statut relu chez PayLiv. Règles testées et écran contrôlé ; aucun paiement réel ni de test effectué (PayLiv pas encore activé sur un restaurant).
- [x] Paiement vérifié directement auprès de PayLiv avec la clé secrète du restaurant ; secret de notification facultatif (la clé de test n'en fournit pas) ; relecture planifiée des paiements en attente.
- [ ] En attente de l'agence : activer PayLiv sur Express Saveur après publication, puis faire une commande d'essai en mode Test (valide la forme réelle des réponses PayLiv).
- [ ] Borne et caisse (QR code), remboursements Mobile Money.
- [ ] Publier l'application : en attente de l'accord de l'agence.
- [x] Afrique : Mobile Money proposé pour tous les modes (à emporter, sur place, livraison), livraison adossée au Mobile Money ; Europe inchangée (carte).
- [x] Réglages de paiement distincts Europe (carte) / Afrique (Mobile Money) ; Express Saveur configuré : Mobile Money autorisé, PayLiv activé en mode Test.
- [ ] En attente de l'agence : zones et frais de livraison en FCFA (Express Saveur, Le panier de M'Béto), clé PayLiv du Panier de M'Béto, passage en clé de production avant de vrais clients.
