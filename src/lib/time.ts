/**
 * Date/time helpers. The whole app works in Bay Area wall-clock time.
 * Dates are "YYYY-MM-DD" strings; times are minutes after midnight or "HH:mm".
 * Slot keys look like "2026-12-05T14:30".
 */

export const TZ = "America/Los_Angeles";
export const SLOT_MIN = 30;

const pad = (n: number) => String(n).padStart(2, "0");

/** Parts of an instant, expressed in LA wall-clock time. */
export function laParts(d: Date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}`,
  };
}

export function todayLA(): string {
  return laParts().date;
}

function toUTCDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(date: string, n: number): string {
  const d = toUTCDate(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday */
export function dayOfWeek(date: string): number {
  return toUTCDate(date).getUTCDay();
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toUTCDate(b).getTime() - toUTCDate(a).getTime()) / 86_400_000);
}

export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  const n = daysBetween(start, end);
  for (let i = 0; i <= n && i < 62; i++) out.push(addDays(start, i));
  return out;
}

/** Upcoming (or current) Fri–Sun. On Sat/Sun returns today..Sun. */
export function thisWeekend(today = todayLA()): { start: string; end: string } {
  const dow = dayOfWeek(today);
  if (dow === 6) return { start: today, end: addDays(today, 1) };
  if (dow === 0) return { start: today, end: today };
  const toFri = (5 - dow + 7) % 7;
  const fri = addDays(today, toFri);
  return { start: fri, end: addDays(fri, 2) };
}

export function nextWeekend(today = todayLA()): { start: string; end: string } {
  const dow = dayOfWeek(today);
  const toFri = dow === 5 ? 7 : dow === 6 ? 6 : dow === 0 ? 5 : 5 - dow;
  const fri = addDays(today, toFri);
  return { start: fri, end: addDays(fri, 2) };
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function weekdayShort(date: string) {
  return WEEKDAYS[dayOfWeek(date)];
}

/** "Sat, Dec 5" */
export function formatDate(date: string, opts: { long?: boolean } = {}): string {
  const [, m, d] = date.split("-").map(Number);
  const wd = opts.long ? WEEKDAYS_LONG[dayOfWeek(date)] : WEEKDAYS[dayOfWeek(date)];
  return `${wd}, ${MONTHS[m - 1]} ${d}`;
}

/** "Dec 5" */
export function formatMonthDay(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

export function formatDateRange(start: string, end: string): string {
  if (start === end) return formatDate(start);
  return `${formatDate(start)} – ${formatDate(end)}`;
}

export function timeToMin(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}

export function minToTime(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** 540 -> "9 AM", 570 -> "9:30 AM", 1440 -> "12 AM" */
export function formatMin(min: number, opts: { compact?: boolean } = {}): string {
  const m = ((min % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 < 12 ? "AM" : "PM";
  const suffix = opts.compact ? ampm[0].toLowerCase() : ` ${ampm}`;
  return mm === 0 ? `${h12}${suffix}` : `${h12}:${pad(mm)}${suffix}`;
}

export function formatTime(t: string | null | undefined): string {
  if (!t) return "";
  return formatMin(timeToMin(t));
}

export function formatMinRange(start: number, end: number): string {
  return `${formatMin(start)} – ${formatMin(end)}`;
}

export function slotKey(date: string, min: number): string {
  return `${date}T${minToTime(min)}`;
}

export function parseSlotKey(key: string): { date: string; min: number } {
  const [date, t] = key.split("T");
  return { date, min: timeToMin(t) };
}

export function slotMinutes(dayStartMin: number, dayEndMin: number): number[] {
  const out: number[] = [];
  for (let m = dayStartMin; m < dayEndMin; m += SLOT_MIN) out.push(m);
  return out;
}

/**
 * Converts an ISO-ish timestamp to LA wall-clock date/time.
 * Accepts "2026-12-05T09:30:00-08:00", "2026-11-14T16:00-0800", "2026-12-05T17:00:00Z",
 * and bare dates "2026-12-05" (returned as-is with no time).
 * Timestamps without an offset are assumed to already be local.
 */
export function isoToLocal(s: string | null | undefined): { date: string; time: string | null } | null {
  if (!s) return null;
  const str = s.trim();
  const bare = /^(\d{4}-\d{2}-\d{2})$/.exec(str);
  if (bare) return { date: bare[1], time: null };
  const noOffset = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(:\d{2}(\.\d+)?)?$/.exec(str);
  if (noOffset) return { date: noOffset[1], time: `${noOffset[2]}:${noOffset[3]}` };
  // Normalize "-0800" to "-08:00" for Date parsing.
  const normalized = str.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) {
    const dateOnly = /^(\d{4}-\d{2}-\d{2})/.exec(str);
    return dateOnly ? { date: dateOnly[1], time: null } : null;
  }
  const p = laParts(d);
  return { date: p.date, time: p.time };
}

/** UTC offset in minutes for LA at a given instant (e.g. -480 in winter). */
function laOffsetMinutes(at: Date): number {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "shortOffset" });
  const name = fmt.formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT-8";
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name);
  if (!m) return -480;
  const sign = m[1] === "-" ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] || 0));
}

/** LA wall-clock date + minutes -> real Date (UTC instant). */
export function localToDate(date: string, min: number): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, mo - 1, d, 0, min);
  let offset = laOffsetMinutes(new Date(guess));
  let instant = guess - offset * 60_000;
  // Re-check across DST boundaries.
  const offset2 = laOffsetMinutes(new Date(instant));
  if (offset2 !== offset) {
    offset = offset2;
    instant = guess - offset * 60_000;
  }
  return new Date(instant);
}

/** "20261205T190000Z" */
export function toICSStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
