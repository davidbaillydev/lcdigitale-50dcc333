// Pages légales des applications LC Digitale : politique de confidentialité et conditions d'utilisation.
// Module pur (aucun accès réseau, aucun code serveur) : il sert au rendu SSR des pages publiques.
import type { AppKey } from "./apps-catalog";

export type AppLegalKey = "confidentialite" | "conditions";

export const APP_LEGAL_TITLES: Record<AppLegalKey, string> = {
  confidentialite: "Politique de confidentialité",
  conditions: "Conditions d'utilisation",
};

export const APP_LEGAL_UPDATED = "6 décembre 2026";

export type AppLegalSection = { id: string; title: string; body: string[] };

const AGENCY = {
  brand: "LC Digitale",
  legal: "BAILLY DAVID, entreprise individuelle",
  trade: "La Communication Digitale",
  address: "53 rue Xavier Montrouzier, 34070 Montpellier, France",
  siret: "891 522 187 00030",
  email: "contact@lcdigitale.fr",
};

/** Identifiant Android de chaque application ; null quand l'application reste dans le navigateur. */
const PACKAGE: Record<AppKey, string | null> = {
  caisse: "fr.lcdigitale.caisse",
  cuisine: "fr.lcdigitale.cuisine",
  borne: "fr.lcdigitale.borne",
  livreur: "fr.lcdigitale.livreur",
  display: null,
};

export const appPackage = (app: AppKey): string | null => PACKAGE[app];

const ROLE: Record<AppKey, string> = {
  caisse: "l'encaissement au comptoir",
  cuisine: "la réception et la préparation des commandes",
  borne: "la commande en libre-service sur borne tactile",
  livreur: "le suivi des courses et des livraisons",
  display: "l'affichage en salle des numéros de commande",
};

const DATA: Record<AppKey, string[]> = {
  caisse: [
    "Comptes : adresse email, mot de passe ou code de connexion, nom affiché et rôle (caissier ou gérant).",
    "Ventes : articles encaissés, montants, mode de paiement, numéro de ticket et heures d'ouverture et de clôture de la session de caisse.",
    "Fidélité : le numéro de téléphone que vous saisissez au comptoir pour retrouver une carte, et les points associés.",
    "Impression : la configuration de vos imprimantes (adresse réseau ou appareil Bluetooth) est enregistrée sur la tablette.",
    "Mode hors ligne : les tickets en attente de synchronisation sont conservés sur la tablette, puis effacés de l'appareil une fois transmis au serveur.",
    "Journal : chaque opération de caisse (ouverture, clôture, impression, annulation) est datée et horodatée.",
  ],
  cuisine: [
    "Accès : code PIN de l'écran cuisine, vérifié et chiffré côté serveur, jamais enregistré en clair sur l'appareil.",
    "Commandes à préparer : articles, quantités, compléments, notes et mode de remise (retrait, livraison ou sur place).",
    "Suivi de service : heure d'arrivée de chaque commande et heure de transmission des plats.",
    "Impression : la configuration de vos imprimantes (adresse réseau ou appareil Bluetooth) est enregistrée sur l'appareil.",
  ],
  borne: [
    "Commandes saisies sur la borne : articles, compléments, montants et mode de remise choisi par le client.",
    "Identification de la borne : son numéro et son libellé, pour distinguer plusieurs bornes dans le même établissement.",
    "Tickets client : la file de tickets à imprimer est conservée localement sur l'appareil jusqu'à l'impression.",
    "Aucune donnée de carte bancaire n'est saisie ni conservée par l'application.",
  ],
  livreur: [
    "Courses du jour : adresse de livraison, nom et téléphone du client, contenu de la commande et montant à encaisser.",
    "Compte livreur : email, mot de passe ou code de connexion, et session ouverte par le restaurant.",
    "Aucune géolocalisation continue n'est activée par l'application.",
  ],
  display: [
    "Numéros de commande en préparation ou prêts à retirer, et le libellé de l'établissement.",
    "Aucun nom de client, aucun numéro de téléphone et aucune donnée de paiement ne sont affichés.",
  ],
};

const id = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const section = (title: string, body: string[]): AppLegalSection => ({ id: id(title), title, body });

function privacy(app: AppKey): AppLegalSection[] {
  const pkg = appPackage(app);
  const name = app === "caisse" ? "LC Caisse" : app === "cuisine" ? "LC Cuisine" : app === "borne" ? "LC Borne" : app === "livreur" ? "LC Livreur" : "LC Display";
  return [
    section("Responsable du traitement", [
      `${AGENCY.legal}, exerçant sous l'enseigne ${AGENCY.trade}, dont le siège est ${AGENCY.address} (SIRET ${AGENCY.siret}).`,
      `Contact données personnelles : ${AGENCY.email}.`,
      `L'application ${name} est un outil de travail réservé aux professionnels de la restauration. Elle n'est pas destinée aux mineurs.`,
    ]),
    section("Ce que nous collectons", [
      `L'application ${name} sert à ${ROLE[app]}. Elle traite uniquement les données nécessaires à ce usage :`,
      ...DATA[app],
      pkg ? `L'application est distribuée sous l'identifiant ${pkg}.` : "Cette application s'utilise dans le navigateur, sans installation.",
    ]),
    section("Ce que nous ne collectons pas", [
      "Pas de publicité, pas de traceur tiers, pas de revente de données, pas de profilage commercial.",
      "Pas de géolocalisation en continu, pas de lecture des contacts, pas d'accès au microphone ni à la caméra pour le fonctionnement de l'application.",
      "Les numéros de carte bancaire ne transitent ni ne sont stockés par l'application : le paiement est réalisé directement par le prestataire du restaurant.",
    ]),
    section("Finalités et bases légales", [
      "Faire fonctionner l'application et donner accès à l'espace du restaurant — exécution du contrat.",
      "Conserver les ventes, les justificatifs et les journaux — obligation légale (Code de commerce, art. L123-22).",
      "Assurer la maintenance, le support et la sécurité du service — intérêt légitime.",
      "Prévenir la fraude et les abus d'accès — intérêt légitime.",
    ]),
    section("Durées de conservation", [
      "Pièces comptables, tickets et journaux de caisse : 10 ans (Code de commerce, art. L123-22).",
      "Archives d'encaissement scellées : 6 ans dans un coffre-fort d'archivage externe.",
      "Comptes et accès : pendant la relation contractuelle, puis 3 ans en cas d'inactivité.",
      "Numéros de téléphone de fidélité : jusqu'à la demande de suppression du client.",
      "Tickets en attente de synchronisation : supprimés de l'appareil dès la transmission au serveur.",
    ]),
    section("Destinataires des données", [
      "Le personnel du restaurant, avec des rôles et des autorisations limités.",
      `${AGENCY.brand}, en qualité de prestataire technique et de mainteneur de la plateforme.`,
      "Le prestataire de paiement choisi par le restaurant (Stripe, Mollie, SumUp, PayPal ou Lyra) pour les seuls encaissements.",
      "Le service d'archivage Scaleway (France) pour les copies légales inaltérables.",
      "Google, si l'application est publiée sur le Play Store, pour la distribution : téléchargement, version installée et diagnostics de crash.",
    ]),
    section("Hébergement et transferts hors Union européenne", [
      "Les données sont hébergées dans l'Union européenne (Amazon Web Services, région Irlande) sur l'infrastructure Lovable / Cloudflare.",
      "Un transfert hors Union européenne n'intervient que pour les prestataires de paiement ou l'assistant vocal, et il est encadré par les clauses contractuelles types de la Commission européenne ou le Data Privacy Framework.",
    ]),
    section("Sécurité", [
      "Échanges chiffrés en HTTPS, accès cloisonnés par rôles, codes PIN hachés et sessions à durée limitée.",
      "Journaux d'opérations inaltérables et copies d'archivage verrouillées en lecture seule.",
      "En cas de perte ou de vol de la tablette, prévenez l'agence : l'accès est révoqué immédiatement.",
    ]),
    section("Vos droits", [
      "Vous disposez des droits d'accès, de rectification, d'effacement, de limitation, d'opposition et de portabilité, ainsi que du droit de retirer votre consentement et de définir des directives post-mortem.",
      `Pour les exercer : ${AGENCY.email}. Réponse sous un mois.`,
      "Vous pouvez introduire une réclamation auprès de la CNIL (3 place de Fontenoy, TSA 80715, 75334 Paris cedex 07 — www.cnil.fr).",
    ]),
  ];
}

function terms(app: AppKey): AppLegalSection[] {
  const pkg = appPackage(app);
  const name = app === "caisse" ? "LC Caisse" : app === "cuisine" ? "LC Cuisine" : app === "borne" ? "LC Borne" : app === "livreur" ? "LC Livreur" : "LC Display";
  return [
    section("Objet", [
      `Les présentes conditions d'utilisation régissent l'accès à ${name}, application éditée par ${AGENCY.legal} (${AGENCY.trade}), ${AGENCY.address}, SIRET ${AGENCY.siret}.`,
      `${name} est un outil professionnel destiné à ${ROLE[app]} pour le compte d'un établissement de restauration.`,
      pkg ? `L'application est distribuée sous l'identifiant ${pkg}.` : "Cette application s'utilise dans le navigateur, sans installation.",
    ]),
    section("Qui peut l'utiliser", [
      "L'application est mise à disposition d'un établissement qui a souscrit la formule correspondante auprès de LC Digitale et dont le module a été activé par l'agence.",
      "L'usage est réservé aux personnes disposant d'un compte ou d'un code d'accès délivré par le restaurant ou par l'agence.",
    ]),
    section("Comptes et accès", [
      "Les comptes restaurateurs sont créés sur invitation. Chaque accès est personnel : il est interdit de partager un mot de passe, un code ou un code PIN.",
      "Le responsable de l'établissement est tenu de signaler sans délai à l'agence toute personne qui n'a plus besoin d'accéder à l'application, et toute perte de matériel.",
      "L'agence peut suspendre un accès en cas d'impayé, de manquement aux présentes conditions ou de risque pour la sécurité des données.",
    ]),
    section("Matériel et installation", [
      "L'application s'installe sur une tablette Android, ou s'utilise dans le navigateur pour les versions web.",
      "L'impression suppose un matériel compatible (imprimante réseau ou Bluetooth). L'agence aide au réglage, mais le matériel reste sous la responsabilité du client.",
      "Les mises à jour sont publiées par l'agence. Il appartient au client d'installer les versions proposées, à la main ou via le store utilisé.",
    ]),
    section("Fonctionnement et limites connues", [
      "Le mode hors ligne conserve les ventes en attente sur l'appareil et les transmet au serveur dès que la connexion revient. Les numéros de ticket définitifs sont attribués côté serveur.",
      "Le mode formation reproduit l'écran de travail sans enregistrer de vente réelle et sans impression fiscale.",
      "Aucune obligation de résultat n'est attachée à la disponibilité du réseau, du matériel ou des prestataires de paiement.",
    ]),
    section("Obligations du client", [
      "Vérifier l'exactitude des prix, des taxes et des paramètres de l'établissement avant la mise en service.",
      "Conserver la confidentialité des accès et former son personnel à l'utilisation de l'application.",
      "Utiliser l'application dans le seul cadre de l'activité de l'établissement et ne pas tenter de la contourner, de la copier ou de l'intercepter.",
    ]),
    section("Conformité fiscale", [
      "L'application assure la continuité des numéros de ticket, l'inaltérabilité des ventes enregistrées et l'archivage des justificatifs.",
      "Elle n'est pas certifiée NF 525 par un organisme accrédité. Le client reste seul responsable de la conformité de sa tenue de caisse au regard de ses obligations fiscales, et doit vérifier auprès de son administration ou de son conseil les conditions d'utilisation d'un système de caisse.",
    ]),
    section("Propriété intellectuelle", [
      "L'application, son interface, ses logos, ses textes et sa documentation sont la propriété de LC Digitale ou de ses partenaires.",
      "Aucune licence autre qu'un droit d'usage personnel et non exclusif n'est accordée. Toute reproduction, adaptation, extraction ou distribution sans autorisation écrite est interdite.",
    ]),
    section("Disponibilité et maintenance", [
      "L'application est fournie sans obligation de disponibilité continue. Des interventions de maintenance peuvent interrompre le service ; elles sont annoncées lorsqu'elles sont planifiées.",
      "Le client est informé des incidents qui affectent son établissement par le canal convenu avec l'agence.",
    ]),
    section("Abonnement, durée et fin du contrat", [
      "L'accès est facturé selon les conditions contractuelles conclues avec LC Digitale (abonnement, matériel et options éventuelles).",
      "À la fin du contrat, l'accès à l'application est coupé. Les données nécessaires aux obligations légales sont conservées pour leur durée de conservation, et un export des données de l'établissement peut être demandé à l'agence.",
    ]),
    section("Responsabilité", [
      "LC Digitale répond des dommages directs et prévisibles liés à un manquement à ses obligations, dans la limite des sommes perçues au titre du contrat des douze derniers mois.",
      "Ne sont pas à la charge de LC Digitale les pannes de réseau, les pannes de matériel, les erreurs de saisie du personnel, les pertes de données dues à un appareil non protégé ni les conséquences d'une utilisation non conforme.",
    ]),
    section("Données personnelles", [
      "Le traitement des données est décrit dans la politique de confidentialité publiée à l'adresse https://restaurant.lcdigitale.fr/applications/" + app + "/confidentialite.",
    ]),
    section("Droit applicable", [
      "Les présentes conditions sont soumises au droit français. À défaut de résolution amiable, les tribunaux de Montpellier sont compétents.",
    ]),
  ];
}

export function buildAppLegal(app: AppKey, doc: AppLegalKey): AppLegalSection[] {
  return doc === "confidentialite" ? privacy(app) : terms(app);
}
