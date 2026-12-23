// Calendar days as "2026-12-31", in the time zone the player chose or else the device's own.
let zone: string | undefined;

export function setTimeZone(name: string | null | undefined) {
  zone = name ?? undefined;
}

export const timeZone = () => zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

export function today(now = new Date()): string {
  // Swedish writes dates the ISO way.
  return new Intl.DateTimeFormat("sv-SE", { timeZone: timeZone() }).format(now);
}

/** A day some days later, or earlier with a negative number. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const SHORT = { month: "short", day: "numeric", year: "numeric" } as const;

/** "Dec 31, 2026" in the visitor's language. */
export function showDay(day: string): string {
  return new Intl.DateTimeFormat(undefined, { ...SHORT, timeZone: "UTC" }).format(
    new Date(`${day}T12:00:00Z`),
  );
}

/** A moment from the server as a day in the player's time zone. */
export function showDate(instant: string): string {
  return new Intl.DateTimeFormat(undefined, { ...SHORT, timeZone: timeZone() }).format(
    new Date(instant),
  );
}

/** "3 hours ago" for the last week, then the date. */
export function showAgo(instant: string, now = Date.now()): string {
  const minutes = Math.round((now - new Date(instant).getTime()) / 60_000);
  if (minutes > 7 * 24 * 60) return showDate(instant);
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (minutes < 1) return "just now";
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 24 * 60) return format.format(-Math.round(minutes / 60), "hour");
  return format.format(-Math.round(minutes / 60 / 24), "day");
}

/** 90 as "1h 30m", 45 as "45m", 120 as "2h". */
export function showMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}
