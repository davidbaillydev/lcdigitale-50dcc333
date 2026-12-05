type ConfigRecord = Record<string, unknown>;

function isRecord(value: unknown): value is ConfigRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function mergeRestaurantConfig(
  current: ConfigRecord,
  submitted: ConfigRecord,
): ConfigRecord {
  const merged: ConfigRecord = { ...current };
  for (const [key, value] of Object.entries(submitted)) {
    merged[key] =
      isRecord(value) && isRecord(current[key])
        ? mergeRestaurantConfig(current[key] as ConfigRecord, value)
        : value;
  }
  return merged;
}
