import { localToDate, toICSStamp } from "@/lib/time";

export type CalendarEvent = {
  title: string;
  description?: string | null;
  location?: string | null;
  date: string;
  startMin: number;
  endMin: number;
  url?: string | null;
};

function bounds(e: CalendarEvent) {
  const start = localToDate(e.date, e.startMin);
  const end = localToDate(e.date, Math.max(e.endMin, e.startMin + 30));
  return { start, end };
}

export function googleCalendarUrl(e: CalendarEvent): string {
  const { start, end } = bounds(e);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${toICSStamp(start)}/${toICSStamp(end)}`,
    details: [e.description, e.url].filter(Boolean).join("\n\n"),
    location: e.location ?? "",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

export function buildICS(e: CalendarEvent & { uid: string }): string {
  const { start, end } = bounds(e);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kickit//Hangout Planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${toICSStamp(new Date())}`,
    `DTSTART:${toICSStamp(start)}`,
    `DTEND:${toICSStamp(end)}`,
    `SUMMARY:${esc(e.title)}`,
    e.description || e.url ? `DESCRIPTION:${esc([e.description, e.url].filter(Boolean).join("\n\n"))}` : "",
    e.location ? `LOCATION:${esc(e.location)}` : "",
    e.url ? `URL:${e.url}` : "",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.join("\r\n");
}
