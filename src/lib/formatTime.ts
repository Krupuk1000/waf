const WIB_TIME_ZONE = "Asia/Jakarta";

function validDate(input: string): Date | null {
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Format HH:mm:ss WIB with colons (never dots). */
export function formatWibClock(input: string): string {
  const d = validDate(input);
  if (!d) return "--:--:--";
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: WIB_TIME_ZONE,
  }).format(d);
}

/** Format "27 Des 2026, 00:26:43" in WIB using colon separators for time. */
export function formatWibDateTime(input: string, withYear = true): string {
  const d = validDate(input);
  if (!d) return "-";
  const datePart = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: WIB_TIME_ZONE,
  }).format(d);
  return `${datePart}, ${formatWibClock(input)}`;
}
