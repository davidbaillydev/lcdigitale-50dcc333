# LC Loyalty — fidélité en points et carte dans le wallet (module payant)

## Objectif
Chaque commande réellement payée rapporte des points, convertibles en euros de remise. Le client garde une carte de fidélité dématérialisée dans le wallet de son téléphone (Apple Wallet / Google Wallet), utilisable sur le site, la borne et la caisse.

## Ce que verra l'utilisateur
- **Agence** : module « LC Loyalty — Fidélité » (100 € / an), désactivé par défaut. Réglages par restaurant : points gagnés par euro (ex. 1 pt / €), valeur d'un point (ex. 100 pts = 5 €), minimum d'utilisation, expiration (ex. 12 mois).
- **Client, site** : après sa commande, bouton « Ajouter ma carte fidélité au wallet » (téléphone + consentement). Au panier, s'il est reconnu : « Vous avez 6,50 € de cagnotte — Utiliser ».
- **Client, borne et caisse** : il présente le QR de sa carte wallet ; le solde s'affiche et peut être utilisé.
- **Carte wallet** : logo et couleurs du restaurant, solde mis à jour automatiquement.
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
- Wallet : Google Wallet (API Generic Pass, compte de service Google) et Apple Wallet (.pkpass signé, certificat Pass Type ID Apple Developer). Mise à jour du solde via les API de mise à jour de pass. QR = jeton signé de la carte, jamais le téléphone.
- Reconnaissance site : téléphone + code reçu par e-mail ou lien de la carte ; borne/caisse : scan du QR par la caméra.
- Tests : idempotence du crédit, pas de points sur test/impayé, remboursement, expiration, recalcul serveur, opt-in par défaut.

## Prérequis à fournir
- Compte Apple Developer (99 $/an) et certificat Pass Type ID pour Apple Wallet.
- Compte Google Cloud avec Google Wallet API activé pour Google Wallet.
Sans eux, la carte reste accessible par lien/QR web en attendant.

## Hors périmètre
Fidélité partagée entre restaurants d'un même groupe ; facturation automatique du module.
