# LC Display — écran public de suivi des commandes (module payant)

## Objectif
Un grand écran (TV/tablette) dans le restaurant affiche les numéros de commande « En préparation » et « Prêtes ». Le module s'active restaurant par restaurant par l'agence, comme les autres modules d'abonnement.

## Ce que verra l'utilisateur
- **Agence** : un nouveau module « LC Display — Écran de suivi » dans les modules du restaurant, **désactivé par défaut** (opt-in strict, comme la caisse).
- **Restaurant (module actif)** : Espace → « Écrans de suivi » : créer un écran (nom, thème clair/sombre, message promo optionnel), obtenir un lien/QR à ouvrir sur la TV, révoquer un écran.
- **Écran public** : deux colonnes « En préparation » / « Prête — à retirer », numéros en grand, couleurs du restaurant, animation et son discret quand une commande passe à « Prête », disparition automatique quelques minutes après le retrait.
- Module coupé ou écran révoqué : message « Écran indisponible », aucune donnée affichée.

## Confidentialité
L'écran ne montre jamais nom, téléphone, adresse, articles ni montant : seulement numéro, statut et mode (emporter/sur place). Commandes de test et livraisons exclues.

## Détails techniques
- `features.ts` : clé `display`, ajoutée à `OPT_IN_FEATURES`.
- Migration : table `display_screens` (restaurant_id, name, token_hash, theme, promo_text, revoked_at, created_at) avec GRANT + RLS staff via `can_access_restaurant` ; écriture gérant/agence.
- Lien d'écran : `/{slug}/display?ecran=<jeton>` ; jeton aléatoire, seul le hash SHA-256 est stocké ; rotation = révocation.
- Lecture : fonction serveur publique `getDisplayBoard({slug, token})` (client admin) qui vérifie jeton + module + restaurant actif et renvoie un DTO minimal `{order_number, status, mode}` des commandes du jour non test, statuts acceptée/en préparation/prête.
- Rafraîchissement : interrogation de cette fonction toutes les 10 s, mise en pause quand l'onglet est masqué (pas de Realtime anonyme sur `orders`).
- Route `src/routes/$slug.display.tsx` (BrandTheme, plein écran, anti-veille Wake Lock) + redirection du chemin court `/display` dans `src/server.ts`.
- Page gestion `src/routes/_authenticated/espace/$slug/ecrans.tsx`, chaque fonction serveur revérifie membre + module.
- Tests : module off ⇒ refus, jeton révoqué/faux ⇒ refus, DTO sans champ privé, test/livraison exclus, opt-in par défaut.
- Mémoire + AGENTS.md : règle LC Display (DTO minimal, opt-in).

## Hors périmètre
Facturation automatique du module (l'activation reste manuelle par l'agence, comme les autres modules) ; tarif à préciser.
