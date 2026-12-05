# LC Loyalty — fidélité en points et carte dans le wallet (module payant)

## Objectif
Chaque commande réellement payée rapporte des points, convertibles en euros de remise. Le client garde une carte de fidélité dématérialisée sur son téléphone : une carte web personnelle avec QR code, à ajouter à l'écran d'accueil, utilisable sur le site, la borne et la caisse. Aucun compte payant n'est nécessaire.

## Ce que verra l'utilisateur
- **Agence** : module « LC Loyalty — Fidélité » (100 € / an), désactivé par défaut. Réglages par restaurant : points gagnés par euro (ex. 1 pt / €), valeur d'un point (ex. 100 pts = 5 €), minimum d'utilisation, expiration (ex. 12 mois).
- **Client, site** : après sa commande, bouton « Obtenir ma carte fidélité » (téléphone + consentement). Au panier, s'il est reconnu : « Vous avez 6,50 € de cagnotte — Utiliser ».
- **Client, borne et caisse** : il présente le QR de sa carte ; le solde s'affiche et peut être utilisé.
- **Carte** : page personnelle aux logo et couleurs du restaurant, solde à jour à chaque ouverture, ajoutable à l'écran d'accueil comme une app. Lien envoyé par e-mail pour la retrouver.
- **Gérant** : onglet « Fidélité » dans Clients : membres, soldes, historique, ajustement manuel motivé.

## Règles
- Points crédités uniquement quand la commande passe à « payée » (en ligne, borne, caisse) ; jamais sur commande test, annulée ou impayée.
- Remboursement ⇒ points retirés au prorata ; points utilisés sur une commande annulée ⇒ rendus.
- Une seule remise par commande : la cagnotte se cumule avec les codes promo/remises automatiques seulement si le restaurant l'autorise (désactivé par défaut).
- Total recalculé côté serveur dans createOrder/createKioskOrder/caisse.
- RGPD : consentement daté, suppression du compte fidélité sur demande.

## Détails techniques
- `features.ts` : clé `loyalty`, ajoutée à `OPT_IN_FEATURES`.
- Tables : `loyalty_accounts` (restaurant, téléphone normalisé, customer_id, solde, jeton de carte haché), `loyalty_ledger` (append-only, unique par commande+type pour l'idempotence : earn/redeem/reverse/expire/adjust), réglages dans `restaurants.config.loyalty`. Accès service-role ; lecture staff via RLS `can_access_restaurant`.
- Crédit branché sur le passage « payé » (fonction SQL appelée par trigger sur orders.payment_status), débit réservé au createOrder, inversion dans record_refund.
- Expiration : planifiée une fois par jour.
- Carte : route publique `/{slug}/fidelite/{jeton}` (jeton aléatoire, seul le hash est stocké), installable sur l'écran d'accueil ; QR = ce jeton, jamais le téléphone.
- Reconnaissance site : téléphone + code reçu par e-mail ou lien de la carte ; borne/caisse : scan du QR par la caméra.
- Tests : idempotence du crédit, pas de points sur test/impayé, remboursement, expiration, recalcul serveur, opt-in par défaut.

## Hors périmètre
Apple Wallet / Google Wallet (possibles plus tard, nécessitent des comptes développeur) ; fidélité partagée entre restaurants d'un même groupe ; facturation automatique du module.
