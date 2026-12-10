"use client";

import {
  Calendar,
  Check,
  Copy,
  Database,
  ExternalLink,
  Link2,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { PageSkeleton } from "@/components/page-skeleton";
import { Avatar, Badge, Button, Card, Chip, Input, Modal, useToast } from "@/components/ui";
import type { AdminOverviewDTO } from "@/lib/admin-shared";
import { api, fetcher } from "@/lib/client";
import { MODULE_META } from "@/lib/modules";
import { formatDateRange, laParts } from "@/lib/time";

type Tab = "users" | "hangouts" | "api";
type UserFilter = "all" | "guests" | "zero" | "inactive30" | "inactive90";
type HangoutFilter = "all" | "open" | "locked" | "past";

const DAY_MS = 24 * 60 * 60 * 1000;

function formatAge(iso: string, nowMs: number): string {
  const ms = nowMs - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return "just now";
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function AdminClient() {
  const { data, error, isLoading, mutate } = useSWR<AdminOverviewDTO>("/api/admin/overview", fetcher, {
    revalidateOnFocus: false,
    keepPreviousData: true,
  });
  const toast = useToast();

  const [tab, setTab] = useState<Tab>("users");
  const [userFilter, setUserFilter] = useState<UserFilter>("all");
  const [userSearch, setUserSearch] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(() => new Set());

  const [hangoutFilter, setHangoutFilter] = useState<HangoutFilter>("all");
  const [hangoutSearch, setHangoutSearch] = useState("");
  const [selectedHangoutIds, setSelectedHangoutIds] = useState<Set<string>>(() => new Set());

  const [confirmUsers, setConfirmUsers] = useState<string[] | null>(null);
  const [confirmHangouts, setConfirmHangouts] = useState<string[] | null>(null);
  const [loginLinkModal, setLoginLinkModal] = useState<{ name: string; url: string; copied: boolean } | null>(null);
  const [generatingLinkFor, setGeneratingLinkFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const nowMs = useMemo(() => (data ? new Date(data.generatedAt).getTime() : 0), [data]);
  const today = useMemo(() => (data ? laParts(new Date(data.generatedAt)).date : ""), [data]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userSearch.trim().toLowerCase();
    return data.users.filter((u) => {
      if (userFilter === "guests" && !u.isGuest) return false;
      if (userFilter === "zero" && u.totalActivity > 0) return false;
      if (userFilter === "inactive30" && nowMs - new Date(u.lastActiveAt).getTime() < 30 * DAY_MS) return false;
      if (userFilter === "inactive90" && nowMs - new Date(u.lastActiveAt).getTime() < 90 * DAY_MS) return false;
      if (q) {
        const hay = `${u.name} ${u.email ?? ""} ${u.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, userFilter, userSearch, nowMs]);

  const filteredHangouts = useMemo(() => {
    if (!data) return [];
    const q = hangoutSearch.trim().toLowerCase();
    return data.hangouts.filter((h) => {
      const relevantEnd = h.lockedDate ?? h.endDate;
      const isPast = Boolean(today && relevantEnd < today);
      if (hangoutFilter === "open" && h.status !== "open") return false;
      if (hangoutFilter === "locked" && h.status !== "locked") return false;
      if (hangoutFilter === "past" && !isPast) return false;
      if (q) {
        const hay = `${h.title} ${h.hostName} ${h.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, hangoutFilter, hangoutSearch, today]);

  if (isLoading && !data) return <PageSkeleton />;

  if (error && !data) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-12 sm:px-6">
        <Card className="p-6 text-center sm:p-8">
          <div className="text-4xl">🛡️</div>
          <h1 className="mt-3 text-xl font-semibold tracking-tight">Couldn&apos;t load admin dashboard</h1>
          <p className="mt-1 text-sm text-ink-500">
            {error instanceof Error ? error.message : "Something went wrong."}
          </p>
          <div className="mt-5">
            <Button onClick={() => mutate()}>Try again</Button>
          </div>
        </Card>
      </div>
    );
  }

  if (!data) return null;

  const toggleUser = (id: string) => {
    if (id === data.meId) return;
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectFilteredGuests = () => {
    const ids = filteredUsers.filter((u) => u.isGuest && u.id !== data.meId).map((u) => u.id);
    setSelectedUserIds(new Set(ids));
  };

  const selectAllFilteredUsers = () => {
    const ids = filteredUsers.filter((u) => u.id !== data.meId).map((u) => u.id);
    setSelectedUserIds(new Set(ids));
  };

  const toggleHangout = (id: string) => {
    setSelectedHangoutIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const deleteUsers = async (ids: string[]) => {
    if (!ids.length) return;
    setBusy(true);
    try {
      const res = await api<{ deleted: number }>("DELETE", "/api/admin/users", { userIds: ids });
      setConfirmUsers(null);
      setSelectedUserIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
      await mutate();
      toast(`Deleted ${res.deleted} ${res.deleted === 1 ? "user" : "users"}`);
    } catch (err) {
      toast((err as Error).message || "Couldn't delete users", "error");
    } finally {
      setBusy(false);
    }
  };

  const deleteHangouts = async (ids: string[]) => {
    if (!ids.length) return;
    setBusy(true);
    try {
      const res = await api<{ deleted: number }>("DELETE", "/api/admin/hangouts", { hangoutIds: ids });
      setConfirmHangouts(null);
      setSelectedHangoutIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
      await mutate();
      toast(`Deleted ${res.deleted} ${res.deleted === 1 ? "hangout" : "hangouts"}`);
    } catch (err) {
      toast((err as Error).message || "Couldn't delete hangouts", "error");
    } finally {
      setBusy(false);
    }
  };

  const clearCache = async (expiredOnly: boolean) => {
    setBusy(true);
    try {
      const res = await api<{ deleted: number }>("DELETE", expiredOnly ? "/api/admin/cache?expiredOnly=1" : "/api/admin/cache");
      await mutate();
      toast(
        expiredOnly
          ? `Cleared ${res.deleted} expired cache ${res.deleted === 1 ? "entry" : "entries"}`
          : `Cleared all ${res.deleted} cache ${res.deleted === 1 ? "entry" : "entries"}`,
      );
    } catch (err) {
      toast((err as Error).message || "Couldn't clear cache", "error");
    } finally {
      setBusy(false);
    }
  };

  const generateLoginLink = async (userId: string, name: string) => {
    setGeneratingLinkFor(userId);
    try {
      const res = await api<{ url: string; userName: string }>("POST", `/api/admin/users/${userId}/login-link`);
      let copied = false;
      try {
        await navigator.clipboard.writeText(res.url);
        copied = true;
      } catch {
        // Fallback: user can copy directly from the modal.
      }
      setLoginLinkModal({ name: res.userName || name, url: res.url, copied });
      if (copied) toast(`Login link copied for ${res.userName || name}`);
    } catch (err) {
      toast((err as Error).message || "Couldn't generate login link", "error");
    } finally {
      setGeneratingLinkFor(null);
    }
  };

  const confirmUserRows = confirmUsers ? data.users.filter((u) => confirmUsers.includes(u.id)) : [];
  const confirmUsersHostedTotal = confirmUserRows.reduce((sum, u) => sum + u.hostedCount, 0);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-brand-100 text-brand-700">
            <Shield className="size-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Admin Dashboard</h1>
            <p className="text-sm text-ink-500">Clean up inactive guests, stale hangouts, and API cache.</p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => mutate()} disabled={busy}>
          <RefreshCw className="size-3.5" /> Refresh
        </Button>
      </div>

      {/* Stats */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">Total users</p>
          <p className="mt-1 text-2xl font-semibold">{data.stats.totalUsers}</p>
          <p className="mt-0.5 text-xs text-ink-400">
            {data.stats.googleUsers} Google · {data.stats.guestUsers} guests
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">Cleanup candidates</p>
          <p className="mt-1 text-2xl font-semibold">{data.stats.zeroActivityUsers}</p>
          <p className="mt-0.5 text-xs text-ink-400">
            zero activity · {data.stats.inactive30dUsers} inactive 30d+
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">Hangouts</p>
          <p className="mt-1 text-2xl font-semibold">{data.stats.totalHangouts}</p>
          <p className="mt-0.5 text-xs text-ink-400">
            {data.stats.openHangouts} open · {data.stats.lockedHangouts} locked
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-ink-500">API cache</p>
          <p className="mt-1 text-2xl font-semibold">{data.stats.cacheEntries}</p>
          <p className="mt-0.5 text-xs text-ink-400">{data.stats.activeCacheEntries} active entries</p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-ink-200/80 pb-3">
        <Chip active={tab === "users"} onClick={() => setTab("users")}>
          <Users className="size-3.5" /> Users ({data.users.length})
        </Chip>
        <Chip active={tab === "hangouts"} onClick={() => setTab("hangouts")}>
          <Calendar className="size-3.5" /> Hangouts ({data.hangouts.length})
        </Chip>
        <Chip active={tab === "api"} onClick={() => setTab("api")}>
          <Database className="size-3.5" /> API &amp; Cache
        </Chip>
      </div>

      {/* Users tab */}
      {tab === "users" && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "All"],
                  ["guests", "Guests only"],
                  ["zero", "Zero activity"],
                  ["inactive30", "Inactive 30d+"],
                  ["inactive90", "Inactive 90d+"],
                ] as const
              ).map(([key, label]) => (
                <Chip key={key} active={userFilter === key} onClick={() => setUserFilter(key)}>
                  {label}
                </Chip>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
              <Input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, ID…"
                className="h-9 pl-9 text-sm"
              />
            </div>
          </div>

          {/* Bulk action bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink-200/80 bg-ink-50/70 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink-700">
                Showing {filteredUsers.length} of {data.users.length}
              </span>
              <button
                type="button"
                onClick={selectFilteredGuests}
                className="rounded-lg bg-white px-2.5 py-1 font-medium text-ink-700 ring-1 ring-ink-200 hover:bg-ink-100"
              >
                Select filtered guests
              </button>
              <button
                type="button"
                onClick={selectAllFilteredUsers}
                className="rounded-lg bg-white px-2.5 py-1 font-medium text-ink-700 ring-1 ring-ink-200 hover:bg-ink-100"
              >
                Select all filtered
              </button>
              {selectedUserIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedUserIds(new Set())}
                  className="text-ink-500 underline-offset-2 hover:text-ink-900 hover:underline"
                >
                  Clear ({selectedUserIds.size})
                </button>
              )}
            </div>
            {selectedUserIds.size > 0 && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setConfirmUsers(Array.from(selectedUserIds))}
                disabled={busy}
              >
                <Trash2 className="size-3.5" /> Delete selected ({selectedUserIds.size})
              </Button>
            )}
          </div>

          {/* User rows */}
          <Card className="divide-y divide-ink-100 overflow-hidden">
            {filteredUsers.length === 0 ? (
              <p className="p-8 text-center text-sm text-ink-500">No users match this filter.</p>
            ) : (
              filteredUsers.map((u) => {
                const isSelf = u.id === data.meId;
                const checked = selectedUserIds.has(u.id);
                return (
                  <div
                    key={u.id}
                    className={`flex flex-wrap items-center gap-3 px-4 py-3 text-sm transition ${
                      checked ? "bg-brand-50/40" : "hover:bg-ink-50/50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isSelf}
                      onChange={() => toggleUser(u.id)}
                      aria-label={`Select ${u.name}`}
                      className="size-4 rounded border-ink-300 accent-brand-500 disabled:opacity-40"
                    />
                    <Avatar name={u.name} seed={u.id} src={u.avatarUrl} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-medium text-ink-900">{u.name}</span>
                        {u.isGuest ? <Badge>Guest</Badge> : <Badge tone="green">Google</Badge>}
                        {isSelf && <Badge tone="brand">You · Admin</Badge>}
                        {u.totalActivity === 0 && <Badge tone="amber">No activity</Badge>}
                      </div>
                      <p className="truncate text-xs text-ink-500">
                        {u.email ? `${u.email} · ` : ""}
                        <span className="font-mono text-[11px] text-ink-400">{u.id}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-ink-500">
                      <div className="text-right">
                        <p className="font-medium text-ink-700">
                          {u.hostedCount} hosted · {u.joinedCount} joined
                        </p>
                        <p className="text-ink-400">
                          {u.votesCount} votes · {u.libraryCount} saved
                        </p>
                      </div>
                      <div className="w-28 text-right">
                        <p className="font-medium text-ink-700">Active {formatAge(u.lastActiveAt, nowMs)}</p>
                        <p className="text-ink-400">Joined {shortDate(u.createdAt)}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy || generatingLinkFor === u.id}
                          loading={generatingLinkFor === u.id}
                          onClick={() => void generateLoginLink(u.id, u.name)}
                          title={`Generate one-click login link for ${u.name}`}
                          className="h-8 px-2.5 text-xs"
                        >
                          <Link2 className="size-3.5" />
                          <span className="hidden sm:inline">Login link</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isSelf || busy}
                          onClick={() => setConfirmUsers([u.id])}
                          title={isSelf ? "You can't delete your own admin account" : `Delete ${u.name}`}
                          aria-label={`Delete ${u.name}`}
                          className="text-ink-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </Card>
        </div>
      )}

      {/* Hangouts tab */}
      {tab === "hangouts" && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "All"],
                  ["open", "Open"],
                  ["locked", "Locked"],
                  ["past", "Past"],
                ] as const
              ).map(([key, label]) => (
                <Chip key={key} active={hangoutFilter === key} onClick={() => setHangoutFilter(key)}>
                  {label}
                </Chip>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" />
              <Input
                value={hangoutSearch}
                onChange={(e) => setHangoutSearch(e.target.value)}
                placeholder="Search title or host…"
                className="h-9 pl-9 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink-200/80 bg-ink-50/70 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink-700">
                Showing {filteredHangouts.length} of {data.hangouts.length}
              </span>
              <button
                type="button"
                onClick={() => setSelectedHangoutIds(new Set(filteredHangouts.map((h) => h.id)))}
                className="rounded-lg bg-white px-2.5 py-1 font-medium text-ink-700 ring-1 ring-ink-200 hover:bg-ink-100"
              >
                Select all filtered
              </button>
              {selectedHangoutIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedHangoutIds(new Set())}
                  className="text-ink-500 underline-offset-2 hover:text-ink-900 hover:underline"
                >
                  Clear ({selectedHangoutIds.size})
                </button>
              )}
            </div>
            {selectedHangoutIds.size > 0 && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setConfirmHangouts(Array.from(selectedHangoutIds))}
                disabled={busy}
              >
                <Trash2 className="size-3.5" /> Delete selected ({selectedHangoutIds.size})
              </Button>
            )}
          </div>

          <Card className="divide-y divide-ink-100 overflow-hidden">
            {filteredHangouts.length === 0 ? (
              <p className="p-8 text-center text-sm text-ink-500">No hangouts match this filter.</p>
            ) : (
              filteredHangouts.map((h) => {
                const checked = selectedHangoutIds.has(h.id);
                const relevantEnd = h.lockedDate ?? h.endDate;
                const isPast = Boolean(today && relevantEnd < today);
                return (
                  <div
                    key={h.id}
                    className={`flex flex-wrap items-center gap-3 px-4 py-3 text-sm transition ${
                      checked ? "bg-brand-50/40" : "hover:bg-ink-50/50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleHangout(h.id)}
                      aria-label={`Select ${h.title}`}
                      className="size-4 rounded border-ink-300 accent-brand-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/h/${h.id}`}
                          className="inline-flex items-center gap-1 font-medium text-ink-900 hover:text-brand-600"
                        >
                          <span className="truncate">{h.title}</span>
                          <ExternalLink className="size-3 shrink-0 text-ink-400" />
                        </Link>
                        <Badge tone={h.status === "locked" ? "green" : "brand"}>
                          {h.status === "locked" ? "Locked" : "Open"}
                        </Badge>
                        {isPast && <Badge>Past</Badge>}
                        {h.modules.map((m) => (
                          <span key={m} className="text-xs" title={MODULE_META[m].label}>
                            {MODULE_META[m].emoji}
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-ink-500">
                        Host: {h.hostName} · {formatDateRange(h.startDate, h.endDate)} · Created {shortDate(h.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-ink-500">
                      <div className="text-right">
                        <p className="font-medium text-ink-700">{h.participantCount} people</p>
                        <p className="text-ink-400">{h.optionCount} options</p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => setConfirmHangouts([h.id])}
                        aria-label={`Delete ${h.title}`}
                        className="text-ink-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </Card>
        </div>
      )}

      {/* API & Cache tab */}
      {tab === "api" && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Card className="p-5">
            <h2 className="font-semibold">Monthly API usage</h2>
            <p className="mt-0.5 text-xs text-ink-500">
              Google Places cap: {data.googlePlacesLimit.toLocaleString()} calls/month
            </p>
            {data.apiUsage.length === 0 ? (
              <p className="mt-4 text-sm text-ink-500">No metered API calls recorded yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {data.apiUsage.map((row) => {
                  const limit = row.provider === "google_places" ? data.googlePlacesLimit : null;
                  const pct = limit ? Math.min(100, Math.round((row.calls / limit) * 100)) : null;
                  return (
                    <div key={`${row.provider}-${row.month}`} className="rounded-xl border border-ink-100 p-3">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-ink-800">{row.provider}</span>
                        <span className="font-mono text-xs text-ink-500">{row.month}</span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between text-xs text-ink-500">
                        <span>
                          <strong className="text-ink-900">{row.calls.toLocaleString()}</strong>
                          {limit ? ` / ${limit.toLocaleString()} calls` : " calls"}
                        </span>
                        {pct != null && <span>{pct}%</span>}
                      </div>
                      {pct != null && (
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
                          <div
                            className={`h-full rounded-full ${pct >= 85 ? "bg-red-500" : "bg-brand-500"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="font-semibold">Response cache</h2>
            <p className="mt-0.5 text-xs text-ink-500">
              Cached TMDB movie listings and Google Places search results stored in Postgres.
            </p>
            <div className="mt-4 rounded-xl bg-ink-50 p-4">
              <p className="text-2xl font-semibold text-ink-900">{data.stats.cacheEntries}</p>
              <p className="text-xs text-ink-500">
                {data.stats.activeCacheEntries} active · {data.stats.cacheEntries - data.stats.activeCacheEntries} expired
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || data.stats.cacheEntries === data.stats.activeCacheEntries}
                onClick={() => clearCache(true)}
              >
                Clear expired
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={busy || data.stats.cacheEntries === 0}
                onClick={() => clearCache(false)}
              >
                <Trash2 className="size-3.5" /> Clear all cache
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Confirm delete users modal */}
      <Modal
        open={Boolean(confirmUsers)}
        onClose={() => !busy && setConfirmUsers(null)}
        title={`Delete ${confirmUserRows.length} ${confirmUserRows.length === 1 ? "user" : "users"}?`}
      >
        <div className="space-y-3 text-sm text-ink-600">
          <p>
            This permanently removes {confirmUserRows.length === 1 ? "this account" : "these accounts"} along with their
            sessions, saved libraries, availability, and votes.
          </p>
          {confirmUsersHostedTotal > 0 && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Warning: {confirmUsersHostedTotal} hosted {confirmUsersHostedTotal === 1 ? "hangout" : "hangouts"} owned
              by {confirmUserRows.length === 1 ? "this user" : "these users"} will also be deleted.
            </p>
          )}
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-ink-100 bg-ink-50/60 p-2.5 text-xs">
            {confirmUserRows.map((u) => (
              <div key={u.id} className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-ink-800">
                  {u.name} {u.isGuest ? "(guest)" : `(${u.email ?? "Google"})`}
                </span>
                <span className="shrink-0 text-ink-400">active {formatAge(u.lastActiveAt, nowMs)}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setConfirmUsers(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => confirmUsers && deleteUsers(confirmUsers)} disabled={busy}>
              {busy ? "Deleting…" : "Delete permanently"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* One-click login link modal */}
      <Modal
        open={Boolean(loginLinkModal)}
        onClose={() => setLoginLinkModal(null)}
        title={`One-click login link for ${loginLinkModal?.name ?? ""}`}
      >
        {loginLinkModal && (
          <div className="space-y-3 text-sm text-ink-600">
            <p>
              Send this private link to <b>{loginLinkModal.name}</b> — opening it signs their browser directly into their
              existing Kickit profile without affecting any other devices.
            </p>
            <div className="flex gap-2">
              <Input
                readOnly
                value={loginLinkModal.url}
                onFocus={(e) => e.target.select()}
                className="font-mono text-xs"
              />
              <Button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(loginLinkModal.url);
                    setLoginLinkModal((cur) => (cur ? { ...cur, copied: true } : cur));
                    toast(`Copied login link for ${loginLinkModal.name}`);
                  } catch {
                    toast("Select the link and copy manually", "error");
                  }
                }}
              >
                {loginLinkModal.copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {loginLinkModal.copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="text-xs text-amber-700">
              Treat this like a password — anyone with this link can sign into {loginLinkModal.name}&apos;s account.
            </p>
          </div>
        )}
      </Modal>

      {/* Confirm delete hangouts modal */}
      <Modal
        open={Boolean(confirmHangouts)}
        onClose={() => !busy && setConfirmHangouts(null)}
        title={`Delete ${confirmHangouts?.length ?? 0} ${confirmHangouts?.length === 1 ? "hangout" : "hangouts"}?`}
      >
        <div className="space-y-3 text-sm text-ink-600">
          <p>This permanently removes the selected hangouts along with their options, availability, and votes.</p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setConfirmHangouts(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => confirmHangouts && deleteHangouts(confirmHangouts)} disabled={busy}>
              {busy ? "Deleting…" : "Delete permanently"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
