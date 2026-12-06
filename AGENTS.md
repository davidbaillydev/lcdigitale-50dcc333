<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Menu simulation uses the manager-guarded editor draft, a shared pure item configurator and memory-only order snapshots; never mount the live cart provider or call order/payment/analytics services there. Why: tests must not affect customer carts, kitchen or sales.
- Admin card tests use a separate authenticated agency-only endpoint sharing createOrder calculations, immutable orders.is_test audit and simulated paid state; retain kitchen/courier/tickets but exclude revenue, invoices, refunds, promo usage, emails and POS. Why: operational testing cannot impersonate a bank settlement or alter commercial records.
- HTML and ESC/POS tickets share ticket.ts presentation helpers; optional catalog/group context restores missing option labels by stable IDs only, with snapshot-name fallback. Preserve kitchen visibility, prices and non-fiscal warnings. Why: previews and physical tickets must agree without changing orders/payments.
- Hours/delivery/config use jsonb; public pages use `/$slug`. `getCatalog(restaurant)` resolves restaurants.menu over catalogs.ts/menu_key. Servers recompute totals, never trusting client prices.
- Item schedules use shared Paris-time checks: now for immediate orders, validated slots for planned orders; end is exclusive, overnight belongs to its start day. Why: all channels agree.
- Customer orders are inserted by a public server function with the admin client; staff read/update orders via RLS (`can_access_restaurant`) and Realtime filtered by restaurant_id.
- Agency admins use user_roles and agency-verified invitations only; restaurant roles use restaurant_members. Why: no public privilege grants.
- Site/kiosk/courier use BrandTheme; authenticated screens/dialogs use editorial tokens with restaurant logos. Why: recognizable restaurants, consistent administration.
- Menu imports stay staged until saved; a pure draft merge preserves existing records, deduplicates exact names and allocates collision-checked IDs. Google keys stay private; Lovable fallback only for invalid key, quota or outage, never refusals; warning saved. Why: protect menus, keys and AI use.
- Private screens live under `src/routes/_authenticated/`: `/admin/*` (agency only, has_role gate in admin.tsx beforeLoad) and `/espace/*` (restaurateurs: per-restaurant pages check membership); every server function re-checks the role. Why: UI gates are UX, server checks are the boundary.
- Restaurateur accounts are invite-only (public signup disabled; inviteMember adds restaurant_members, invite lands on /reset-password). Team lists expose only that restaurant's members. Why: no cross-restaurant email exposure or self-signup.
- Ordering rules (modes, payments, lead times, delivery zones/fees, config.pickupMinOrder — null = pas de minimum à emporter) live in restaurants.config/delivery, edited by RestaurantSettingsForm, enforced server-side in createOrder/createKioskOrder. Why: one source of truth for site, kiosk, kitchen.
- Website online payment scope uses optional payments.onlineDeliveryOnly and shared mode-aware onlinePaymentEnabled; absent means all modes, independent of kiosk terminal/QR rules. Why: opt-in restrictions preserve existing restaurant configurations and are enforced before payment initialization.
- Promotions (codes promo, offer first order, announcement) are stored server-side: codes in `restaurant_promo_codes` (service-role only), offer/banner in restaurants.config.marketing; discounts are recomputed in createOrder/createKioskOrder via promo.server.ts. Why: the browser preview is never trusted for the final total.
- Sales/customers read via browser RLS, exports built client-side; customers dedupe on normalized email/phone with dated consent. Why: RGPD traceability.
- Marketing campaigns use agency-only Brevo sends, immutable wave snapshots, atomic progress claims and rechecked consent; ambiguous sends block retries, unsubscribe links are HMAC-signed. Why: prevent duplicates and enforce consent.
- Agency-only actions (payment keys, banner — private Storage path in brand, preserved on edits —, print settings, campaigns, team invites/roles, kitchen PIN) check has_role admin on the server; managers keep orders, menu, hours/delivery, reports, clients, promos. Why: owners delegate, costly or sensitive settings stay with the agency.
- Phone orders (Vapi voice assistant) arrive via /api/public/vapi/$restaurantId, authenticated by a per-restaurant x-vapi-secret stored in `restaurant_voice_channels` (service-role only, agency-managed); source 'phone', server prices; web voice SDK (public key + assistant id) is client-only. Why: never trust callers, no SSR import.
- Legal pages come from src/lib/legal.ts templates + restaurants.legal (agency writes); orders store CGV acceptance server-side. Why: compliant by default, traceable.
- Reservations: public fns insert via admin + Stripe SetupIntent (restaurant keys, no charge); staff use RLS + Realtime; no-show is an off-session PaymentIntent. Why: guarantee without fees.
- Public restaurant data: Query cache 15 min, Realtime for live data. Why: fewer reads, fresh data.
- Kitchen and courier PINs: hashed in service-role-only tables (`restaurant_kitchen_pins`, `restaurant_courier_pins`) with attempt lockout; courier sessions are HMAC tokens keyed on the PIN hash. Why: no extra accounts, PIN change revokes sessions.
- Invoice transmission stays disabled pending provider and compliance validation; PDFs alone are not fiscal compliance.
- Settings share themed navigation with mounted hidden sections and scoped save actions. Why: changing themes retains drafts without implying a global save.
- Read subdirectory AGENTS.md before edits; they contain scoped rules.
- Public home and checkout share LoyaltyBanner, gated by featuresOf(...).loyalty. Why: one branded presentation and strict module opt-in across both pages, including empty carts and embeds.
- Kiosk licensing uses separate agency-only RLS records and server-validated annual billing snapshots; manual invoice tracking never confirms payments or gates kiosk access. Why: protect operations and financial separation.
- Menu structure templates are agency-published detached snapshots; managers map imported items explicitly, inline size/extra groups remain draft-only until saveMenu. Why: reuse formats across restaurants without live links, source assets or unintended option-table writes.
- The public directory reuses existing restaurant data and professional entry routes; presentation/search stay client-side and never infer opening status from an active listing. Why: redesigns must not invent availability or change access permissions.
- Restaurant modules live in restaurants.enabled_features (missing key = enabled), agency-written, re-checked by server functions. Why: subscription gating must not rely on hidden UI.
- Address autocomplete uses the free official BAN API (api-adresse.data.gouv.fr), debounced client-side with pure helpers in address-autocomplete.ts; selection fills fields and validates the delivery zone immediately. Why: official French addresses at zero cost, no key, no server proxy.
- Agency gains reports use paginated, agency-authorized order snapshots; service fees, paid amounts, saved Mollie application fees and refunds remain distinct from unverified bank payouts, with current configuration shown separately. Why: calculated fees and restaurant receipts are not proof of agency settlement.
- Integrated counter POS (/espace/$slug/caisse) is a strict opt-in subscription module (`enabled_features.pos === true`, agency-written; legacy `config.pos.enabled === true` still honoured, absent = off, Hiboutik unchanged); sales insert source pos, paid, linked to a pos_sessions row whose Z report is computed server-side. Why: no impact on existing restaurants; not NF525-certified yet.
- Kiosk card payments resolve the provider account per restaurant, then an optional per-kiosk reader from config.kioskReaders selected by ?borne=<id> (remembered on the device); unknown/no id falls back to the restaurant reader. Why: one physical terminal per kiosk without changing counter/QR flows.
- Zoho commission drafts: agency-checked; dedupe via per-restaurant/month reference_number read from Zoho. Why: no duplicates.
- POS hashes/JET are DB-atomic; exports agency-only, legacy explicit, attestation unsigned. Why: integrity is not compliance.
- On-site loyalty enrollment (kiosk/POS, enrollLoyaltyOnSite) only creates new accounts; an already-registered phone never gets a card there. Why: typing someone's number must not hand over their balance.
- Cashier membership uses can_use_pos, not can_access_restaurant; POS checks roles per request, restricts employee tickets/drafts to their author and keeps session management, reports, manual discounts and voids manager-only. Why: employee settlement must not grant manager or kitchen powers.
- Counter POS back office (/espace/$slug/caisse/gestion, sections in URL search) is manager/agency-only via assertPosAccess(managerOnly) and reads existing POS chains server-side; prints are logged to the JET (print/reprint/report), archive creation stays agency-only. Why: one control screen without new mutable fiscal tables.
- Counter POS offline (src/lib/pos-offline.ts): provisional HL-n tickets replayed via createPosOrder (same requestId) get definitive numbers; no discount/loyalty offline, Z blocked while pending. Why: fiscal numbering stays server-side.
- POS sale presentation uses PosProductTile and scoped .pos-register styles, horizontal categories, independently scrolling catalog/cart and a mobile pane switch; secondary controls remain role-filtered in the actions dialog. Why: tablet checkout stays visible without changing sale logic or other screens.
- Fiscal archives are also copied to an external Scaleway Object Storage vault (S3 API via aws4fetch, Object Lock COMPLIANCE 6 years, registry pos_vault_copies agency-read); auditors get presigned 7-day links in an HTML dossier, never DB access. Vault failure never blocks archive creation; the pos-archives cron backfills. Why: independent, immutable custody outside the app database.

- Apps: private bucket app-releases, agency-only app_releases, opt-in enabled_features.apps; 1h signed URLs after access check. Why: no public APKs.
