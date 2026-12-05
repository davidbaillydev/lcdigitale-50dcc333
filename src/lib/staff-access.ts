export type RestaurantRole = "agency" | "manager" | "kitchen" | "cashier";
export type RestaurantLevel = "agency" | "manager" | "kitchen" | "cashier";

export const managesRestaurant = (role: RestaurantRole) => role === "manager" || role === "agency";
export const usesPos = (role: RestaurantRole) => managesRestaurant(role) || role === "cashier";
export function allowsRestaurantLevel(role: RestaurantRole, level: RestaurantLevel) {
  if (level === "agency") return role === "agency";
  if (level === "manager") return managesRestaurant(role);
  if (level === "cashier") return usesPos(role);
  return managesRestaurant(role) || role === "kitchen";
}
export function restaurantRole(isAgency: boolean, roles: string[]): RestaurantRole {
  return isAgency ? "agency" : roles.includes("manager") ? "manager" : roles.includes("cashier") ? "cashier" : "kitchen";
}