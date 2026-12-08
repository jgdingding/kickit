import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { APP_NAME } from "@/lib/brand";
import { getHangoutPreview } from "@/lib/hangouts";
import { MODULE_META } from "@/lib/modules";
import { formatDate, formatDateRange, formatMinRange } from "@/lib/time";

export const alt = "Kickit hangout invite";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const h = await getHangoutPreview(id);

  const title = h?.title ?? "Join this hangout";
  const isLocked = Boolean(h && h.status === "locked" && h.lockedDate && h.lockedStartMin != null && h.lockedEndMin != null);
  const whenLine = isLocked
    ? `${formatDate(h!.lockedDate!, { long: true })} · ${formatMinRange(h!.lockedStartMin!, h!.lockedEndMin!)}`
    : h
      ? formatDateRange(h.startDate, h.endDate)
      : "Pick a time & plan together";
  const eyebrow = h?.hostName ? `LET'S HANGOUT · ${h.hostName.toUpperCase()} INVITED YOU` : "LET'S HANGOUT · YOU'RE INVITED";
  const ctaText = isLocked ? "View plan & add to calendar →" : "Mark when you're free & vote →";
  const moduleTags =
    h && (h.modules.length > 1 || h.modules[0] !== "activities")
      ? h.modules.map((m) => MODULE_META[m].shortLabel)
      : [];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #1b1917 0%, #2d2622 60%, #44271e 100%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top brand bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                background: "#f45a38",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 30,
                fontWeight: 700,
                color: "#ffffff",
              }}
            >
              K
            </div>
            <div style={{ display: "flex", fontSize: 32, fontWeight: 700, letterSpacing: "-0.02em" }}>{APP_NAME}</div>
          </div>

          <div style={{ display: "flex", gap: 12 }}>
            {isLocked && (
              <div
                style={{
                  display: "flex",
                  background: "#10b981",
                  color: "#ffffff",
                  padding: "10px 22px",
                  borderRadius: 999,
                  fontSize: 22,
                  fontWeight: 600,
                }}
              >
                {"It's a plan!"}
              </div>
            )}
            {moduleTags.map((tag) => (
              <div
                key={tag}
                style={{
                  display: "flex",
                  background: "rgba(255,255,255,0.14)",
                  color: "#ffd6cc",
                  padding: "10px 22px",
                  borderRadius: 999,
                  fontSize: 22,
                  fontWeight: 600,
                }}
              >
                {tag}
              </div>
            ))}
          </div>
        </div>

        {/* Center title */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              display: "flex",
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.1em",
              color: "#ff9b82",
            }}
          >
            {eyebrow}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: title.length > 34 ? 58 : 72,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#ffffff",
            }}
          >
            {title}
          </div>
          <div style={{ display: "flex", fontSize: 32, color: "#e7e2da", fontWeight: 500 }}>{whenLine}</div>
        </div>

        {/* Bottom CTA pill */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              background: "#f45a38",
              color: "#ffffff",
              padding: "16px 32px",
              borderRadius: 999,
              fontSize: 26,
              fontWeight: 600,
            }}
          >
            {ctaText}
          </div>
          <div style={{ display: "flex", fontSize: 22, color: "#a8a29e" }}>No sign-up needed</div>
        </div>
      </div>
    ),
    { ...size },
  );
}
