/** Managers may edit existing prices; catalogue structure and discounts remain agency-only. */
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function array(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function sorted(value: unknown, project: (row: Record<string, unknown>) => unknown) {
  return array(value).map(record).sort((a, b) => String(a['id']).localeCompare(String(b['id']))).map(project);
}
export function menuFinancialSignature(menu: unknown, includePrices = true): string {
  const items = array(menu).flatMap((c) => array(record(c)['items']));
  return JSON.stringify(sorted(items, (i) => ({
    id: i['id'], ...(includePrices ? { price: i['price'] } : {}), builder: i['builder'] ?? false, vatRate: i['vatRate'] ?? null,
    options: sorted(i['options'], (g) => ({
      id: g['id'], min: g['min'], max: g['max'], included: g['included'] ?? 0,
      ...(includePrices ? { extraPrice: g['extraPrice'] ?? 0 } : {}), kind: g['kind'] ?? null, forSize: g['forSize'] ?? null,
      choices: sorted(g['choices'], (c) => ({ id: c['id'], ...(includePrices ? { price: c['price'] ?? 0 } : {}) })),
    })),
  })));
}
export function assertMenuFinancialAccess(previous: unknown, next: unknown, agency: boolean) {
  if (!agency && menuFinancialSignature(previous, false) !== menuFinancialSignature(next, false)) {
    throw new Error("La structure, la TVA et la création ou suppression de plats et choix sont réservées à l’agence.");
  }
}
export function assertAgencyFinancialAccess(agency: boolean) {
  if (!agency) throw new Error("Les remises sont réservées à l’agence.");
}