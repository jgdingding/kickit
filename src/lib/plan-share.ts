import type { RecOutput } from "@/lib/recommend";
import { formatDate, formatMin, SLOT_MIN, slotKey } from "@/lib/time";
import type { HangoutCore, OptionDTO, ParticipantDTO } from "@/lib/types";

export function findFreeNamesForLockedSlot(
  hangout: Pick<HangoutCore, "dayStartMin" | "dayEndMin" | "lockedDate" | "lockedStartMin" | "lockedEndMin">,
  participants: Pick<ParticipantDTO, "userId" | "name">[],
  rec: Pick<RecOutput, "heat" | "responded"> | null,
): string[] {
  if (!rec || !hangout.lockedDate || hangout.lockedStartMin == null || hangout.lockedEndMin == null) return [];
  const names = new Map(participants.map((p) => [p.userId, p.name]));
  const slots: Set<string>[] = [];
  for (let m = Math.floor(hangout.lockedStartMin / SLOT_MIN) * SLOT_MIN; m < hangout.lockedEndMin; m += SLOT_MIN) {
    if (m < hangout.dayStartMin || m >= hangout.dayEndMin) continue;
    slots.push(new Set(rec.heat.get(slotKey(hangout.lockedDate, m)) ?? []));
  }
  if (!slots.length) return [];
  return rec.responded
    .filter((uid) => slots.every((s) => s.has(uid)))
    .map((uid) => names.get(uid))
    .filter((n): n is string => Boolean(n));
}

export function formatLockedPlanText(input: {
  hangoutTitle: string;
  date: string;
  startMin: number;
  endMin: number;
  lockedOptions: Pick<OptionDTO, "title" | "emoji" | "location" | "url" | "priceText" | "isFree">[];
  freeNames: string[];
  allParticipantNames?: string[];
  shareUrl: string;
}): string {
  const lines: string[] = [];
  lines.push(`🎉 It's a plan! ${input.hangoutTitle}`);
  lines.push("");
  lines.push(`📅 ${formatDate(input.date, { long: true })} · ${formatMin(input.startMin)} – ${formatMin(input.endMin)}`);

  if (input.lockedOptions.length === 1) {
    const o = input.lockedOptions[0];
    const icon = o.emoji || "✨";
    lines.push(`${icon} ${o.title}`);
    if (o.location) lines.push(`📍 ${o.location}`);
    if (o.isFree) lines.push("💸 Free");
    else if (o.priceText) lines.push(`💸 ${o.priceText}`);
    if (o.url) lines.push(`🌐 ${o.url}`);
  } else if (input.lockedOptions.length > 1) {
    lines.push("✨ The lineup:");
    for (const o of input.lockedOptions) {
      const icon = o.emoji || "•";
      const loc = o.location ? ` (${o.location})` : "";
      lines.push(`  • ${icon} ${o.title}${loc}`);
    }
  }

  if (input.freeNames.length > 0) {
    lines.push(`👥 In: ${input.freeNames.join(", ")}`);
  } else if (input.allParticipantNames && input.allParticipantNames.length > 1) {
    lines.push(`👥 Crew: ${input.allParticipantNames.join(", ")}`);
  }

  lines.push(`🔗 Details & calendar: ${input.shareUrl}`);
  return lines.join("\n");
}
