# Correctif P0 — Sécurité des réservations

## Périmètre et autorisation

- Brouillon : **P0 sécurité réservations — patch** (`drft_01m8v26g85eakba96y5b4n97dk`).
- Référence vérifiée : `1ba23144cb693206a677b258370dc465c90a4e29`, HEAD initial du brouillon.
- Aucun changement de branche principale, publication, déploiement, fusion, appel de production ou paiement réel.
- La consigne initiale « SQL sans exécution » a été suspendue, puis remplacée par l’autorisation explicite **« Oui, brouillon uniquement »**. La migration a donc été appliquée et testée uniquement dans la base séparée du brouillon. Le fichier et son journal sont conservés.
- **Ne pas accepter le brouillon sans autorisation distincte** : l’acceptation appliquerait automatiquement la migration à l’application. Les données de test de ce brouillon ne seraient jamais transférées.

## Inspection préalable

Lecture des migrations historiques, des droits réels par table et par colonne, des politiques et des définitions PostgreSQL :

- `reservations` comporte 17 colonnes ; aucune contrainte historique de statuts.
- Statuts existants conservés : `pending_card`, `confirmed`, `seated`, `no_show`, `cancelled`.
- `can_access_restaurant` autorise un membre du restaurant ou l’agence ; `is_restaurant_manager` autorise un gérant du restaurant ou l’agence.
- « Staff update reservations » utilisait le même contrôle large que la lecture.
- Les rôles `anon` et `authenticated` possédaient réellement des privilèges complets sur la table et les colonnes ; RLS limitait les lignes mais pas les colonnes modifiables des membres.
- `lock_reservation_fee` ne protégeait que `no_show_fee`, `stripe_customer`, `payment_method` ; `setup_intent`, `charged_amount`, `charge_ref` n’étaient pas protégés.
- Un seul écran modifiait directement les statuts : `espace.$slug.reservations.tsx`. Les clients marketing lisent déjà seulement nom/e-mail/téléphone ; ce parcours reste inchangé.
- `chargeNoShow` créait un PaymentIntent sans clé d’idempotence ni verrou durable, puis enregistrait le résultat séparément.
- `stripeCall` est un appel HTTP direct, sans retry automatique ; sa signature historique est conservée, avec options supplémentaires facultatives.
- Le fichier de migration 0064 s’ajoute après 0063 ; aucune ancienne migration ni aucun statut de réservation n’a été réécrit.

## Protections PostgreSQL

Migration : `drizzle/migrations/0066_secure_reservations_atomic_no_show.sql` (renumérotée après mise à jour du brouillon).

1. Révocation des droits de table **et de colonne** de PUBLIC/anon/authenticated, puis réattribution explicite de la lecture des 13 colonnes opérationnelles à authenticated. Lecture restaurant-scopée RLS conservée.
2. Suppression de la politique UPDATE trop large ; toutes les écritures directes navigateur restent interdites, même pour gérant/agence. Les actions autorisées passent par le serveur.
3. Trigger étendu : frais, client Stripe, SetupIntent, moyen de paiement, montant débité, référence de débit, restaurant et statut protégés.
4. `reservation_charge_attempts`, service-role uniquement, RLS activée sans politique publique. Contrainte UNIQUE sur réservation : **une tentative pour toute sa durée de vie**, plus stricte qu’une seule tentative active.
5. Clé d’idempotence et PaymentIntent uniques ; identité, initiateur, montant, devise, carte, empreinte des credentials et clé immuables. Suppression de tentative interdite. Résultat réussi irréversible.
6. RPC `change_reservation_status`, `claim_reservation_charge`, `finish_reservation_charge` : EXECUTE uniquement service_role, contrôle interne de `auth.role()`, contrôle du gérant/agence et de l’accès restaurant. Les paramètres acteur viennent exclusivement de l’identité vérifiée côté serveur.
7. Verrou de réservation `FOR UPDATE` utilisé par les trois actions ; ordre de verrouillage commun réservation → tentative. Création et acquisition de la tentative atomiques ; finalisation et statut/montant/référence enregistrés dans la même transaction.
8. Une annulation/arrivée est refusée dès qu’une tentative bancaire existe. Aucun statut nouveau ajouté au parcours réservation.

## Serveur et Stripe

- Middleware d’authentification existant conservé, ainsi que l’attachement Bearer de `src/start.ts`.
- Nouvelle action `updateReservationStatus` : entrée stricte `{id, status}`, statuts `seated` ou `cancelled` seulement, rôle contrôlé avant tout accès privilégié, puis RPC atomique recontrôlant les droits.
- `chargeNoShow` lit seulement les champs opérationnels via RLS, vérifie identité/rôle/restaurant et obtient une tentative atomique avant Stripe.
- Le gagnant de l’acquisition effectue le seul POST PaymentIntent, avec la clé persistée et un timeout de 20 secondes.
- Montant en centimes issu de `no_show_fee` sauvegardé, vérifié entier, > 0 et ≤ 20 000 ; devise EUR vérifiée contre la configuration serveur. Carte et client Stripe proviennent de la réservation en base. Pas de prix/clé/rôle transmis par le navigateur.
- Les nouveaux montants de garantie sont bornés à 200 €. Les garanties Stripe sont refusées pour une configuration non EUR, plutôt que prélevées dans une devise incorrecte.
- Résultat Stripe contrôlé : ID, montant, devise, client, moyen de paiement et métadonnées réservation/tentative. Un PaymentIntent d’erreur vérifié est aussi conservé.
- Retry avec ID connu : GET du même PaymentIntent. ID inconnu après timeout : recherche Stripe par métadonnées, limitée à deux résultats ; un seul résultat exact est réconciliable. Zéro ou plusieurs résultats ne déclenchent **jamais** de POST.
- États de tentative : pending, processing, succeeded, failed, uncertain. Le premier claim passe directement en processing avant l’appel bancaire ; pending est le défaut disponible mais aucun worker ni cron supplémentaire n’est créé.
- Réussite déjà enregistrée : simple retour du montant, aucun nouvel appel bancaire. Échec ou résultat incertain : tentative conservée, vérification read-only, aucune nouvelle clé ni nouvelle tentative.
- La garantie nulle reste un no-show sans Stripe. Une garantie positive avec carte manquante est refusée (pas d’absence silencieusement marquée comme gratuite).
- Confirmation client conservée, avec mise à jour conditionnelle `pending_card` pour ne pas écraser un état modifié.

## Données retirées du navigateur

- `stripe_customer`, `setup_intent`, `payment_method`, `charge_ref` ne sont plus lisibles par les rôles navigateur sur la table.
- Suppression du `.select("*")` de la liste réservations.
- Nouvelle liste serveur : projection explicite sous RLS, puis DTO à liste blanche ; les identifiants ne sont jamais sérialisés. Un booléen `has_card` conserve le badge et la confirmation de prélèvement.
- Identifiant de tentative, clé d’idempotence, empreinte des credentials et PaymentIntent ne sont pas retournés par `chargeNoShow` ; seulement `{charged}`.
- `clientSecret` SetupIntent et clé Stripe publiable restent dans le parcours client lorsqu’ils sont nécessaires à Stripe Elements, sans clé privée.

## Tests et résultats

### Tests ciblés finaux : **70/70 réussis**

Commande :

```text
bunx vitest run src/test/reservation-charge.test.ts src/test/reservation-stripe-transport.test.ts src/test/reservation-functions-security.test.ts src/test/customer-access-security.test.ts src/test/selected-security-fixes.test.tsx --maxWorkers=2
```

- 22 tests d’orchestration/DTO/transitions : concurrence, clé persistée, succès rejoué, timeout, recherche de rapprochement, ambiguïté, processing/requires_action/requires_capture, échecs, rotation credentials, identité/montant invalides, panne de finalisation, frais nuls.
- 8 tests de fonctions serveur : outsider, cuisine, erreur de rôle, acteur serveur, injection rejetée, lecture vide sans accès privilégié.
- 3 tests du transport Stripe : header d’idempotence, timeout, GET historique, PaymentIntent d’erreur.
- 28 tests existants des capacités clients ; 9 tests existants de sécurité avec remplacement du test purement textuel de réservation par un contrôle d’entrée strict.

### Droits et concurrence réels : **6/6 scénarios réussis**

```text
python3 src/test/reservations-p0.integration.py
```

Comptes réels inventés outsider/cuisine/gérant/agence, session authentifiée locale, vrais appels Data API et vrais verrous PostgreSQL. Vérification effective des réponses 403/42501 sur chaque champ sensible, lecture conservée, RPC interdit aux navigateurs même avec acteur agence usurpé, rôle contrôlé dans RPC service, transitions autorisées, conditions temporelles/statuts, acquisition simultanée (une gagnante), clé identique, succès idempotent, tentatives échouées/incertaines et immutabilité.

### Parcours navigateur réels

- Agence connectée : « Arrivé » et « Annuler » enregistrés et retrouvés après actualisation ; mise à jour externe visible automatiquement ; zéro erreur d’exécution.
- Cuisine connectée : mêmes données utiles visibles, aucun bouton Arrivé/Annuler/No-show.
- Client public : réservation réelle sans frais dans un établissement fictif, « Table réservée », puis actualisation conservant la confirmation.
- Captures examinées. Aucun test bancaire réel, aucune clé Stripe réelle, aucun e-mail/push de réservation ajouté.
- L’établissement fictif est de nouveau inactif. Tous les comptes temporaires de ces contrôles ont été supprimés ; quelques réservations et preuves de tentative immuables sont conservées uniquement dans ce brouillon. Aucun fichier de données de démonstration n’a été ajouté.

### Suite complète et compilation

- Suite complète : **858 réussis / 10 échecs**, 118 fichiers. Suite exécutée avant l’ajout du dernier test de transport ; ce dernier passe dans les 70 tests ciblés finaux.
- Les **10 mêmes échecs reproduits sur une copie isolée du commit de référence** : app-routing (2), chick-n-co-delivery (4), embed-same-tab (1), pickup-minimum (3). Défauts préexistants de contexte de requête, rendu et assertions de format/nom minifié ; non modifiés hors périmètre.
- Compilation automatique finale : **build OK**. Pas de commande manuelle de build/typecheck.
- Diff relu. `git diff --check` est propre hors fichier de types généré ; le générateur ajoute une ligne vide terminale et retire son ancien marqueur interne PostgREST. Pas de correction manuelle de ce fichier généré.

## Liste exhaustive des fichiers du correctif

1. `docs/security/reservations-p0-report.md`
2. `drizzle/migrations/0064_secure_reservations_atomic_no_show.sql`
3. `drizzle/migrations/meta/0064_snapshot.json` (outil)
4. `drizzle/migrations/meta/_journal.json` (outil)
5. `roadmap.md`
6. `src/integrations/supabase/types.ts` (outil)
7. `src/lib/AGENTS.md`
8. `src/lib/payments/stripe.ts`
9. `src/lib/reservation-charge.server.ts`
10. `src/lib/reservation-security.ts`
11. `src/lib/reservations.functions.ts`
12. `src/routes/_authenticated/espace.$slug.reservations.tsx`
13. `src/test/reservation-charge.test.ts`
14. `src/test/reservation-functions-security.test.ts`
15. `src/test/reservation-stripe-transport.test.ts`
16. `src/test/reservations-p0.integration.py`
17. `src/test/selected-security-fixes.test.tsx`

Le diff complet de ces fichiers est fourni séparément, y compris la migration, le journal et le snapshot. Le changement automatique de `drizzle.config.ts` a été restauré et n’est pas inclus.

## Risques résiduels et décisions avant production

1. **Ne pas fusionner ni accepter maintenant** : autorisation distincte exigée. Coordonner application SQL et version serveur/UI ; l’ancienne UI échouera aux écritures/SELECT(*) après révocation, ce qui est attendu.
2. **Prélèvements anciens en cours** : l’ancien code ne persistait pas la tentative. Avant toute mise en production, suspendre les actions no-show et rapprocher les PaymentIntents existants dont le résultat aurait été perdu. Le correctif ne peut pas retrouver automatiquement une tentative créée par l’ancienne version sans ses nouvelles métadonnées.
3. **Aucun test Stripe réel** : utiliser un compte Stripe de test autorisé pour valider le parcours off-session, ses erreurs et la recherche par métadonnées. Stripe Search peut être retardé ou indisponible selon le compte/pays ; en pareil cas l’action reste bloquée, sans nouveau débit.
4. **Pas de nouvelle tentative après échec** : choix de sécurité volontaire. Si un résultat reste inconnu, la résolution est manuelle et ne consiste jamais à créer une nouvelle clé. Une future procédure opérateur de rapprochement devra être définie avant de permettre quelque nouvel encaissement.
5. **Rotation des credentials** : une empreinte différente bloque la reprise ; vérifier le compte d’origine avant rapprochement. Les clés privées ne sont jamais stockées dans les tentatives.
6. **Lecture limitée** à 200 réservations depuis les deux derniers jours. Pas de pagination UI ajoutée dans ce correctif ; si un restaurant dépasse ce volume, prévoir une pagination dédiée.
7. **Realtime** conservé et mise à jour visuelle contrôlée, mais aucun payload `postgres_changes` contenant des données n’a été capturé dans le contrôle. Les refus de lecture des colonnes Stripe sont prouvés via Data API ; ne pas considérer ce contrôle comme une inspection exhaustive du transport Realtime.
8. Les FK RESTRICT et le trigger d’immutabilité empêchent la suppression d’un restaurant/réservation ayant un historique de prélèvement. C’est un garde-fou d’audit intentionnel ; définir une politique de rétention/archivage si nécessaire.
9. Les protections ne couvrent pas une compromission des credentials service_role/Stripe ; celles-ci restent des secrets d’infrastructure.
10. Les 10 tests préexistants hors périmètre restent en échec ; ils doivent être traités séparément. Aucun autre finding ou fonctionnalité n’a été corrigé/ignoré.

## Réconciliation du 5 décembre 2026 et conservation des accès

- Brouillon remis à jour depuis `586104965069`, puis travail P0 restauré avec les commandes `lovable drafts plan`, `restore` et `verify`.
- Les migrations de l’application 0064 (campagnes) et 0065 (accès restaurant limité à soi-même), leurs snapshots et leurs entrées restent inchangés. Le SQL P0 reste byte-exact, déplacé de `0064_secure_reservations_atomic_no_show.sql` à `0066_secure_reservations_atomic_no_show.sql`. Son snapshot passe de `0064_snapshot.json` à `0066_snapshot.json`, avec `prevId` pointant sur 0065 et un horodatage supérieur au dernier horodatage appliqué, 1796455219513. Aucune migration exécutée dans cette intervention.
- Fichiers réunis et relus : `drizzle/migrations/meta/_journal.json`, `roadmap.md`, `src/integrations/supabase/types.ts`, `src/lib/AGENTS.md`, `src/lib/reservations.functions.ts`. Les types et règles campagnes sont conservés avec les ajouts P0 ; le contrôle atomique de succès/replay remplace le contrôle non atomique de référence payée ajouté dans l’application.
- Exceptions explicites du vérificateur : les deux anciens chemins 0064 signalés comme manquants sont les fichiers déplacés en 0066, non des pertes ; `src/test/reservations-p0.integration.py` diffère intentionnellement car la suppression des comptes après test est retirée à la demande de l’utilisateur. Les comptes existants et les nouveaux comptes de vérification sont conservés, ainsi que leurs rôles. Un contrôle final relit chaque compte via l’API locale.
- `bunx drizzle-kit check` : réussi, aucune alerte. Tests ciblés : 70/70 réussis. Scénarios réels droits/concurrence : 6/6 réussis, sans Stripe. Dernière compilation automatique : build OK. Diff vérifié, sans erreur d’espacement.
- Aucun autre correctif abandonné, aucun compte supprimé, aucune production, acceptation ou publication. Les sections précédentes décrivent les contrôles historiques ; les mentions de suppression de comptes ne s’appliquent pas à cette nouvelle intervention.