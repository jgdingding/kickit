import type { HangoutModule } from "@/lib/modules";

export function parseAdminEmails(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(
  user: { hasGoogle: boolean; email: string | null } | null | undefined,
  adminEmails: string[],
): boolean {
  if (!user || !user.hasGoogle || !user.email || adminEmails.length === 0) return false;
  return adminEmails.includes(user.email.trim().toLowerCase());
}

export type AdminUserRow = {
  id: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  isGuest: boolean;
  createdAt: string;
  lastActiveAt: string;
  hostedCount: number;
  joinedCount: number;
  votesCount: number;
  libraryCount: number;
  totalActivity: number;
};

export type AdminHangoutRow = {
  id: string;
  title: string;
  hostId: string;
  hostName: string;
  startDate: string;
  endDate: string;
  lockedDate: string | null;
  status: "open" | "locked";
  modules: HangoutModule[];
  participantCount: number;
  optionCount: number;
  createdAt: string;
};

export type AdminApiUsageRow = {
  provider: string;
  month: string;
  calls: number;
};

export type AdminOverviewDTO = {
  meId: string;
  generatedAt: string;
  stats: {
    totalUsers: number;
    guestUsers: number;
    googleUsers: number;
    zeroActivityUsers: number;
    inactive30dUsers: number;
    totalHangouts: number;
    openHangouts: number;
    lockedHangouts: number;
    cacheEntries: number;
    activeCacheEntries: number;
  };
  users: AdminUserRow[];
  hangouts: AdminHangoutRow[];
  apiUsage: AdminApiUsageRow[];
  googlePlacesLimit: number;
};
