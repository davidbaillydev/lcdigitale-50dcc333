const PARIS = "Europe/Paris";

function parts(date: Date, options: Intl.DateTimeFormatOptions) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: PARIS, ...options })
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  );
}

export function promoInputDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const p = parts(date, { year: "numeric", month: "2-digit", day: "2-digit" });
  return `${p["year"]}-${p["month"]}-${p["day"]}`;
}

export function promoDateIso(date: string, endOfDay = false): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new RangeError("Date de promotion invalide");
  const [, year, month, day] = match;
  const hour = endOfDay ? 23 : 0;
  const minute = endOfDay ? 59 : 0;
  const second = endOfDay ? 59 : 0;
  const target = Date.UTC(Number(year), Number(month) - 1, Number(day), hour, minute, second);
  const checkDate = new Date(target);
  if (
    checkDate.getUTCFullYear() !== Number(year) ||
    checkDate.getUTCMonth() !== Number(month) - 1 ||
    checkDate.getUTCDate() !== Number(day)
  ) {
    throw new RangeError("Date de promotion invalide");
  }

  let timestamp = target;
  for (let attempt = 0; attempt < 2; attempt++) {
    const p = parts(new Date(timestamp), {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const represented = Date.UTC(
      Number(p["year"]),
      Number(p["month"]) - 1,
      Number(p["day"]),
      Number(p["hour"]),
      Number(p["minute"]),
      Number(p["second"]),
    );
    timestamp += target - represented;
  }
  return new Date(timestamp).toISOString();
}
