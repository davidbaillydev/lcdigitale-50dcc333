import type { Features } from "@/lib/features";

import { managesRestaurant, type RestaurantRole as Role } from "./staff-access";

/**
 * Sections des modules payants : jamais visibles en cuisine, et seulement si
 * l'agence a activé le module pour ce restaurant.
 * Une seule source pour la navigation du restaurant et l'écran cuisine.
 */
const canSeeSection = (role: Role, features: Features, key: "display" | "loyalty") =>
  managesRestaurant(role) && features[key] === true;

/** « Écrans de suivi » (LC Display) */
export const canSeeDisplayScreens = (role: Role, features: Features) => canSeeSection(role, features, "display");

/** « Fidélité » (LC Loyalty) */
export const canSeeLoyalty = (role: Role, features: Features) => canSeeSection(role, features, "loyalty");
