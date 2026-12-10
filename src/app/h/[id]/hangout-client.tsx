"use client";

import clsx from "clsx";
import {
  ArrowRight,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  Download,
  HelpCircle,
  Lock,
  MoreHorizontal,
  Pencil,
  Share2,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { GoogleButton } from "@/components/google-button";
import { NameForm } from "@/components/name-form";
import { hasSeenTour, OnboardingModal } from "@/components/onboarding-modal";
import { PageSkeleton } from "@/components/page-skeleton";
import { Avatar, Badge, Button, Card, Chip, EmptyState, Field, Input, Modal, Select, Textarea, useToast } from "@/components/ui";
import { googleCalendarUrl } from "@/lib/calendar";
import { api, ApiError, fetcher } from "@/lib/client";
import { ALL_MODULES, defaultModuleForOptionType, MEAL_META, MEAL_TYPES, MODULE_META, type HangoutModule, type MealType } from "@/lib/modules";
import { findFreeNamesForLockedSlot, formatLockedPlanText } from "@/lib/plan-share";
import { namesMatchForReclaim, normalizeReclaimName } from "@/lib/reclaim";
import { recommend, type RecOutput, type TimeWindow } from "@/lib/recommend";
import { formatDate, formatDateRange, formatMin, formatMinRange } from "@/lib/time";
import type { HangoutDTO, OptionDTO } from "@/lib/types";
import { PlanTab } from "./plan-tab";
import type { PlanExplorerState } from "./plan-explorer";
import { LockModal } from "./lock-modal";
import { WhatTab, type AddOptionInput, type OptionActions } from "./what-tab";
import { WhenTab } from "./when-tab";

type Tab = "when" | "what" | "plan";

export function HangoutClient() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const toast = useToast();
  const { mutate: globalMutate } = useSWRConfig();
  const [inFlight, setInFlight] = useState(0);
  const pendingOptionIds = useRef(new Map<string, Promise<string | null>>());
  const tmpSeq = useRef(0);

  const { data, error, mutate, isLoading } = useSWR<HangoutDTO>(`/api/hangouts/${id}`, fetcher, {
    refreshInterval: inFlight > 0 ? 0 : 15_000,
    revalidateOnFocus: inFlight === 0,
    keepPreviousData: true,
    shouldRetryOnError: (err) => !(err instanceof ApiError && err.status === 404),
    errorRetryCount: 3,
    errorRetryInterval: 2500,
  });
  const [tab, setTabState] = useState<Tab>((params.get("tab") as Tab) || "when");
  const [highlight, setHighlight] = useState<TimeWindow | null>(null);
  const [customExplorer, setCustomExplorer] = useState<PlanExplorerState | null>(null);
  const [manualTourOpen, setManualTourOpen] = useState(false);
  const [tourDismissed, setTourDismissed] = useState(false);
  const [checklistDismissed, setChecklistDismissed] = useState(false);
  const created = params.get("created") === "1";

  const optionActions: OptionActions = {
    addOption: (input: AddOptionInput) => {
      if (!data?.me) return;
      const me = data.me;
      if (input.eventId && data.options.some((o) => o.eventId === input.eventId)) return;

      const tempId = `tmpopt_${++tmpSeq.current}`;
      const ownerId = input.type === "library" ? (input.ownerId ?? me.id) : null;
      const ownerName = input.type === "library" ? (input.ownerName ?? (ownerId === me.id ? me.name : null)) : null;
      const optimistic: OptionDTO = {
        id: tempId,
        type: input.type,
        module: input.module ?? defaultModuleForOptionType(input.type),
        title: input.title,
        emoji: input.emoji ?? null,
        description: input.description ?? null,
        url: input.url ?? null,
        imageUrl: input.imageUrl ?? null,
        location: input.location ?? null,
        priceText: input.priceText ?? null,
        isFree: input.isFree ?? null,
        date: input.date ?? null,
        startTime: input.startTime ?? null,
        endTime: input.endTime ?? null,
        hasGear: Boolean(input.hasGear),
        ownerId,
        ownerName,
        eventId: input.eventId ?? null,
        metadata: input.metadata ?? null,
        addedBy: me.id,
        addedByName: me.name,
        votes: [{ userId: me.id, value: 2 }],
      };

      mutate((cur) => (cur ? { ...cur, options: [...cur.options, optimistic] } : cur), { revalidate: false });
      setInFlight((n) => n + 1);

      const { ownerName: _omit, ...body } = input;
      void _omit;
      const req = api<{ id: string; duplicate?: boolean }>("POST", `/api/hangouts/${id}/options`, body)
        .then(({ id: realId, duplicate }) => {
          mutate(
            (cur) => {
              if (!cur) return cur;
              if (duplicate && cur.options.some((o) => o.id === realId)) {
                return { ...cur, options: cur.options.filter((o) => o.id !== tempId) };
              }
              return { ...cur, options: cur.options.map((o) => (o.id === tempId ? { ...o, id: realId } : o)) };
            },
            { revalidate: false },
          );
          return realId;
        })
        .catch((err: Error) => {
          mutate((cur) => (cur ? { ...cur, options: cur.options.filter((o) => o.id !== tempId) } : cur), { revalidate: false });
          toast(err.message || "Couldn't add option", "error");
          return null;
        })
        .finally(() => {
          pendingOptionIds.current.delete(tempId);
          setInFlight((n) => Math.max(0, n - 1));
        });
      pendingOptionIds.current.set(tempId, req);
    },

    removeOption: (option: OptionDTO) => {
      mutate((cur) => (cur ? { ...cur, options: cur.options.filter((o) => o.id !== option.id) } : cur), { revalidate: false });
      setInFlight((n) => n + 1);
      const run = async () => {
        try {
          const pending = pendingOptionIds.current.get(option.id);
          const realId = pending ? await pending : option.id;
          if (!realId) return;
          await api("DELETE", `/api/hangouts/${id}/options/${realId}`);
        } catch (err) {
          mutate((cur) => (cur ? { ...cur, options: [...cur.options, option] } : cur), { revalidate: false });
          toast((err as Error).message || "Couldn't remove option", "error");
        } finally {
          setInFlight((n) => Math.max(0, n - 1));
        }
      };
      void run();
    },

    updateOption: (option: OptionDTO, patch) => {
      const merged: OptionDTO = {
        ...option,
        ...patch,
        metadata:
          patch.metadata !== undefined
            ? patch.metadata
              ? { ...(option.metadata ?? {}), ...patch.metadata }
              : null
            : option.metadata,
      };
      mutate(
        (cur) =>
          cur ? { ...cur, options: cur.options.map((o) => (o.id === option.id ? merged : o)) } : cur,
        { revalidate: false },
      );
      setInFlight((n) => n + 1);
      const run = async () => {
        let resolvedId = option.id;
        try {
          const pending = pendingOptionIds.current.get(option.id);
          const realId = pending ? await pending : option.id;
          if (!realId) return;
          resolvedId = realId;
          await api("PATCH", `/api/hangouts/${id}/options/${realId}`, patch);
        } catch (err) {
          mutate(
            (cur) =>
              cur
                ? {
                    ...cur,
                    options: cur.options.map((o) =>
                      o.id === resolvedId || o.id === option.id ? { ...option, id: o.id } : o,
                    ),
                  }
                : cur,
            { revalidate: false },
          );
          toast((err as Error).message || "Couldn't update option", "error");
        } finally {
          setInFlight((n) => Math.max(0, n - 1));
        }
      };
      void run();
    },

    voteOption: (optionId: string, nextValue: number) => {
      if (!data?.me) return;
      const userId = data.me.id;
      const prevVote = data.options.find((o) => o.id === optionId)?.votes.find((v) => v.userId === userId)?.value ?? 0;

      const applyVote = (targetId: string, val: number) => {
        mutate(
          (cur) =>
            cur
              ? {
                  ...cur,
                  options: cur.options.map((o) => {
                    if (o.id !== targetId) return o;
                    const rest = o.votes.filter((v) => v.userId !== userId);
                    return { ...o, votes: val === 0 ? rest : [...rest, { userId, value: val }] };
                  }),
                }
              : cur,
          { revalidate: false },
        );
      };

      applyVote(optionId, nextValue);
      setInFlight((n) => n + 1);
      const run = async () => {
        let resolvedId = optionId;
        try {
          const pending = pendingOptionIds.current.get(optionId);
          const realId = pending ? await pending : optionId;
          if (!realId) return;
          resolvedId = realId;
          await api("PUT", `/api/hangouts/${id}/options/${realId}/vote`, { value: nextValue });
        } catch (err) {
          applyVote(resolvedId, prevVote);
          toast((err as Error).message || "Couldn't save vote", "error");
        } finally {
          setInFlight((n) => Math.max(0, n - 1));
        }
      };
      void run();
    },

    updateTheaters: (theaters: string[]) => {
      const prev = data?.hangout.preferredTheaters ?? [];
      mutate((cur) => (cur ? { ...cur, hangout: { ...cur.hangout, preferredTheaters: theaters } } : cur), {
        revalidate: false,
      });
      setInFlight((n) => n + 1);
      void api("PATCH", `/api/hangouts/${id}`, { preferredTheaters: theaters })
        .then(() => toast("Preferred theaters updated"))
        .catch((err: Error) => {
          mutate((cur) => (cur ? { ...cur, hangout: { ...cur.hangout, preferredTheaters: prev } } : cur), {
            revalidate: false,
          });
          toast(err.message || "Couldn't save theaters", "error");
        })
        .finally(() => setInFlight((n) => Math.max(0, n - 1)));
    },

    updateMealType: (mealType: MealType | null) => {
      const prev = data?.hangout.mealType ?? null;
      if (mealType === prev) return;
      mutate((cur) => (cur ? { ...cur, hangout: { ...cur.hangout, mealType } } : cur), { revalidate: false });
      setInFlight((n) => n + 1);
      void api("PATCH", `/api/hangouts/${id}`, { mealType })
        .then(() => toast(mealType ? `Meal time set to ${MEAL_META[mealType].label}` : "Meal time set to Any"))
        .catch((err: Error) => {
          mutate((cur) => (cur ? { ...cur, hangout: { ...cur.hangout, mealType: prev } } : cur), {
            revalidate: false,
          });
          toast(err.message || "Couldn't update meal time", "error");
        })
        .finally(() => setInFlight((n) => Math.max(0, n - 1)));
    },

    toggleModule: (mod: HangoutModule) => {
      const prev = data?.hangout.modules ?? ["activities"];
      const next = prev.includes(mod)
        ? prev.length > 1
          ? prev.filter((m) => m !== mod)
          : prev
        : ALL_MODULES.filter((m) => m === mod || prev.includes(m));
      if (next.join(",") === prev.join(",")) return;
      mutate((cur) => (cur ? { ...cur, hangout: { ...cur.hangout, modules: next } } : cur), { revalidate: false });
      setInFlight((n) => n + 1);
      void api("PATCH", `/api/hangouts/${id}`, { modules: next })
        .then(() => toast(next.includes(mod) ? `Added ${MODULE_META[mod].label} section` : `Removed ${MODULE_META[mod].label} section`))
        .catch((err: Error) => {
          mutate((cur) => (cur ? { ...cur, hangout: { ...cur.hangout, modules: prev } } : cur), { revalidate: false });
          toast(err.message || "Couldn't update sections", "error");
        })
        .finally(() => setInFlight((n) => Math.max(0, n - 1)));
    },
  };

  const setTab = useCallback((t: Tab) => {
    setTabState(t);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", t);
    url.searchParams.delete("created");
    window.history.replaceState(null, "", url.toString());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Keep the header avatar in sync after a join/create creates a soft account.
  const meId = data?.me?.id;
  useEffect(() => {
    if (meId) globalMutate("/api/me");
  }, [meId, globalMutate]);

  const rec = useMemo(
    () =>
      data
        ? recommend({
            hangout: data.hangout,
            participants: data.participants,
            options: data.options,
          })
        : null,
    [data],
  );

  const removeParticipant = (userId: string, name: string) => {
    const prev = data;
    mutate(
      (cur) =>
        cur
          ? {
              ...cur,
              participants: cur.participants.filter((p) => p.userId !== userId),
              groupLibrary: cur.groupLibrary.filter((g) => g.userId !== userId),
              groupBoardGames: cur.groupBoardGames.filter((g) => g.userId !== userId),
              groupRestaurants: cur.groupRestaurants.filter((g) => g.userId !== userId),
              options: cur.options.map((o) => ({ ...o, votes: o.votes.filter((v) => v.userId !== userId) })),
            }
          : cur,
      { revalidate: false },
    );
    setInFlight((n) => n + 1);
    void api("DELETE", `/api/hangouts/${id}/participants/${userId}`)
      .then(() => toast(`Removed ${name}`))
      .catch((err: Error) => {
        if (prev) mutate(prev, { revalidate: false });
        toast(err.message || "Couldn't remove guest", "error");
      })
      .finally(() => setInFlight((n) => Math.max(0, n - 1)));
  };

  if (isLoading && !data) return <PageSkeleton />;
  // Only show an error screen when we have no hangout data at all; a transient
  // background poll failure must NEVER unmount the page or close an open modal!
  if (!data) {
    const is404 = error instanceof ApiError && error.status === 404;
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        {is404 ? (
          <EmptyState emoji="🫥" title="Hangout not found" action={<Link href="/new" className="font-medium text-brand-600">Start a new one →</Link>}>
            The link might be wrong, or the host deleted it.
          </EmptyState>
        ) : (
          <EmptyState
            emoji="📡"
            title="Couldn't load this hangout"
            action={<Button onClick={() => mutate()}>Try again</Button>}
          >
            {error instanceof Error ? error.message : "Temporary connection hiccup. Give it another try."}
          </EmptyState>
        )}
      </div>
    );
  }

  if (!data.me?.isParticipant) return <JoinGate data={data} onJoined={() => mutate()} />;

  const h = data.hangout;
  const responded = rec?.responded.length ?? 0;
  const hasMyAvailability = Boolean(meId && rec?.responded.includes(meId));
  const hasMyWhatInput = Boolean(
    meId && data.options.some((o) => o.addedBy === meId || o.votes.some((v) => v.userId === meId)),
  );
  const showChecklist = h.status === "open" && !checklistDismissed && !(hasMyAvailability && hasMyWhatInput);
  const tourOpen = manualTourOpen || (!tourDismissed && !created && h.status === "open" && !hasSeenTour());

  const lockedIds = h.lockedOptionIds.length ? h.lockedOptionIds : h.lockedOptionId ? [h.lockedOptionId] : [];
  const lockedOptions = lockedIds
    .map((oid) => data.options.find((o) => o.id === oid))
    .filter((o): o is OptionDTO => Boolean(o));
  const lockedTitle = lockedOptions.length ? lockedOptions.map((o) => o.title).join(" + ") : h.title;
  const lockedEmoji = lockedOptions.length > 1 ? "🎉" : lockedOptions[0]?.emoji ?? "🎉";
  const lockedLocation = lockedOptions.map((o) => o.location).filter(Boolean).join(" · ") || null;
  const lockedUrl = lockedOptions[0]?.url ?? null;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <HangoutHeader
        data={data}
        responded={rec?.responded ?? []}
        reload={() => mutate()}
        onRemoveGuest={removeParticipant}
        onOpenTour={() => setManualTourOpen(true)}
      />

      {created && <InviteCallout id={h.id} />}

      {showChecklist && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white px-4 py-3 text-sm shadow-sm ring-1 ring-ink-200/70">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("when")}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition",
                hasMyAvailability
                  ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                  : tab === "when"
                    ? "bg-brand-500 text-white"
                    : "bg-brand-50 text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100",
              )}
            >
              {hasMyAvailability ? <Check className="size-3.5" /> : <span className="font-bold">1.</span>}
              Mark when you&apos;re free
            </button>
            <ArrowRight className="size-3.5 text-ink-300" />
            <button
              type="button"
              onClick={() => setTab("what")}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition",
                hasMyWhatInput
                  ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                  : hasMyAvailability
                    ? "bg-brand-500 text-white shadow-sm hover:bg-brand-600"
                    : "bg-ink-100 text-ink-700 hover:bg-ink-200",
              )}
            >
              {hasMyWhatInput ? <Check className="size-3.5" /> : <span className="font-bold">2.</span>}
              {hasMyAvailability ? "Next: vote & add ideas / local events →" : "Vote & add ideas on What"}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setManualTourOpen(true)}
              className="text-xs font-medium text-ink-500 hover:text-ink-800"
            >
              Quick tour
            </button>
            <button
              type="button"
              onClick={() => setChecklistDismissed(true)}
              className="rounded-full p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
              aria-label="Dismiss checklist"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      )}

      {h.status === "locked" && h.lockedDate != null && h.lockedStartMin != null && h.lockedEndMin != null && (
        <LockedBanner
          data={data}
          rec={rec}
          lockedOptions={lockedOptions}
          title={lockedTitle}
          emoji={lockedEmoji}
          location={lockedLocation}
          url={lockedUrl}
          activeTab={tab}
          reload={() => mutate()}
        />
      )}

      {/* Tabs */}
      <div className="sticky top-14 z-30 -mx-4 mt-6 border-b border-ink-200 bg-ink-50/90 px-4 backdrop-blur-md sm:-mx-6 sm:px-6">
        <div className="flex gap-1">
          {(
            [
              ["when", "When", <CalendarDays key="i" className="size-4" />, `${responded}/${data.participants.length}`],
              ["what", "What", <Sparkles key="i" className="size-4" />, String(data.options.length)],
              ["plan", "Plan", <CalendarCheck key="i" className="size-4" />, rec?.recommendations.length ? "★" : ""],
            ] as const
          ).map(([key, label, icon, count]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={clsx(
                "relative flex h-12 items-center gap-2 px-3 text-sm font-medium transition sm:px-4",
                tab === key ? "text-ink-900" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {icon}
              {label}
              {count && (
                <span className={clsx("rounded-full px-1.5 text-xs", tab === key ? "bg-ink-900 text-white" : "bg-ink-200 text-ink-600")}>
                  {count}
                </span>
              )}
              {tab === key && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-500" />}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6">
        {tab === "when" && rec && (
          <WhenTab
            data={data}
            rec={rec}
            reload={() => mutate()}
            highlight={highlight}
            clearHighlight={() => setHighlight(null)}
            goNext={() => setTab("what")}
            goPlan={() => setTab("plan")}
          />
        )}
        {tab === "what" && rec && <WhatTab data={data} rec={rec} actions={optionActions} goNext={() => setTab("plan")} />}
        {tab === "plan" && rec && (
          <PlanTab
            data={data}
            rec={rec}
            reload={() => mutate()}
            customExplorer={customExplorer}
            onChangeExplorer={setCustomExplorer}
            showTime={(w) => {
              setHighlight(w);
              setTab("when");
            }}
            goTo={setTab}
          />
        )}
      </div>
      <OnboardingModal
        open={tourOpen}
        onClose={() => {
          setManualTourOpen(false);
          setTourDismissed(true);
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

function shareUrl(id: string) {
  return `${window.location.origin}/h/${id}`;
}

export function useShare() {
  const toast = useToast();
  return async (id: string, title: string) => {
    const url = shareUrl(id);
    if (navigator.share && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
      try {
        await navigator.share({ title, text: `Help pick a time & plan for "${title}"`, url });
        return;
      } catch {
        /* user cancelled; fall through to copy */
      }
    }
    await navigator.clipboard.writeText(url);
    toast("Invite link copied 🔗");
  };
}

function HangoutHeader({
  data,
  responded,
  reload,
  onRemoveGuest,
  onOpenTour,
}: {
  data: HangoutDTO;
  responded: string[];
  reload: () => void;
  onRemoveGuest: (userId: string, name: string) => void;
  onOpenTour: () => void;
}) {
  const h = data.hangout;
  const share = useShare();
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const host = data.participants.find((p) => p.isHost);

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium text-brand-600">
              {formatDateRange(h.startDate, h.endDate)} · {formatMinRange(h.dayStartMin, h.dayEndMin)}
            </p>
            {(h.modules.length > 1 || h.modules[0] !== "activities") &&
              h.modules.map((m) => (
                <Badge key={m} tone="brand">
                  {m === "dining" && h.mealType
                    ? `${MEAL_META[h.mealType].emoji} ${MEAL_META[h.mealType].label}`
                    : `${MODULE_META[m].emoji} ${MODULE_META[m].shortLabel}`}
                </Badge>
              ))}
          </div>
          <h1 className="mt-1 text-balance text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">{h.title}</h1>
          {h.description && <p className="mt-2 max-w-2xl whitespace-pre-line text-ink-600">{h.description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" onClick={onOpenTour} title="How this works" aria-label="How this works" className="px-2.5">
            <HelpCircle className="size-4" />
          </Button>
          <Button onClick={() => share(h.id, h.title)} variant="dark">
            <Share2 className="size-4" /> <span className="hidden sm:inline">Invite</span>
          </Button>
          {data.me?.isHost && (
            <div className="relative">
              <Button variant="ghost" onClick={() => setMenu((m) => !m)} aria-label="More">
                <MoreHorizontal className="size-5" />
              </Button>
              {menu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
                  <div className="absolute right-0 z-50 mt-1 w-48 overflow-hidden rounded-xl bg-white py-1 shadow-pop ring-1 ring-ink-200 animate-pop-in">
                    <button className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-ink-50" onClick={() => { setMenu(false); setEditing(true); }}>
                      Edit details
                    </button>
                    <button
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                      onClick={async () => {
                        setMenu(false);
                        if (!confirm("Delete this hangout for everyone?")) return;
                        await api("DELETE", `/api/hangouts/${h.id}`);
                        router.push("/");
                      }}
                    >
                      <Trash2 className="size-4" /> Delete hangout
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {data.participants.map((p) => {
          const done = responded.includes(p.userId);
          const canKick = Boolean(data.me?.isHost && !p.isHost);
          return (
            <span
              key={p.userId}
              className={clsx(
                "group inline-flex items-center gap-1.5 rounded-full py-1 pl-1 text-sm ring-1",
                canKick ? "pr-1.5" : "pr-2.5",
                done ? "bg-white ring-ink-200" : "bg-ink-100/60 text-ink-500 ring-transparent",
              )}
              title={done ? "Added availability" : "Hasn't added availability yet"}
            >
              <Avatar name={p.name} seed={p.userId} src={p.avatarUrl} size="sm" />
              {p.name}
              {p.userId === data.me?.id && <span className="text-ink-400">(you)</span>}
              {p.isHost && <Badge tone="brand" className="ml-0.5">host</Badge>}
              {done ? <Check className="size-3.5 text-emerald-600" /> : <span className="text-xs">…</span>}
              {canKick && (
                <button
                  type="button"
                  onClick={() => {
                    if (!confirm(`Remove ${p.name} from this hangout?`)) return;
                    onRemoveGuest(p.userId, p.name);
                  }}
                  title={`Remove ${p.name}`}
                  aria-label={`Remove ${p.name}`}
                  className="ml-0.5 flex size-5 items-center justify-center rounded-full text-ink-400 transition hover:bg-red-100 hover:text-red-600"
                >
                  <X className="size-3" />
                </button>
              )}
            </span>
          );
        })}
        {host && data.participants.length === 1 && (
          <span className="text-sm text-ink-500">
            <Users className="mr-1 inline size-4" />
            Invite friends with the link
          </span>
        )}
      </div>

      {editing && <EditModal data={data} onClose={() => setEditing(false)} reload={reload} />}
    </div>
  );
}

function InviteCallout({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  // Rendered only client-side (after data loads), so window is available.
  const url = typeof window === "undefined" ? "" : shareUrl(id);
  return (
    <div className="mt-5 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-600 p-5 text-white shadow-card">
      <h2 className="font-semibold">🎉 Hangout created! Now invite your friends</h2>
      <p className="mt-1 text-sm text-brand-100">
        Send this link to the group chat. Friends just type their name; no sign-up needed. Then add your own availability below.
      </p>
      <div className="mt-3 flex gap-2">
        <input readOnly value={url} className="h-10 min-w-0 flex-1 rounded-full bg-white/15 px-4 text-sm text-white ring-1 ring-white/30 focus:outline-none" onFocus={(e) => e.target.select()} />
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-brand-700 transition hover:bg-brand-50"
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function LockedBanner({
  data,
  rec,
  lockedOptions,
  title,
  emoji,
  location,
  url,
  activeTab,
  reload,
}: {
  data: HangoutDTO;
  rec: RecOutput | null;
  lockedOptions: OptionDTO[];
  title: string;
  emoji: string;
  location: string | null;
  url: string | null;
  activeTab: Tab;
  reload: () => void;
}) {
  const h = data.hangout;
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [calMenu, setCalMenu] = useState(false);
  const [copiedPlan, setCopiedPlan] = useState(false);

  useEffect(() => {
    if (!calMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCalMenu(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [calMenu]);
  const cal = {
    title: `${h.title}: ${title}`,
    date: h.lockedDate!,
    startMin: h.lockedStartMin!,
    endMin: h.lockedEndMin!,
    location,
    url,
    description: h.description,
  };

  const copyPlanText = async () => {
    const freeNames = findFreeNamesForLockedSlot(h, data.participants, rec);
    const text = formatLockedPlanText({
      hangoutTitle: h.title,
      date: h.lockedDate!,
      startMin: h.lockedStartMin!,
      endMin: h.lockedEndMin!,
      lockedOptions,
      freeNames,
      allParticipantNames: data.participants.map((p) => p.name),
      shareUrl: shareUrl(h.id),
    });
    await navigator.clipboard.writeText(text);
    setCopiedPlan(true);
    toast("Plan copied for the group chat! 📋");
    setTimeout(() => setCopiedPlan(false), 2000);
  };

  return (
    <div className="mt-4 rounded-2xl bg-emerald-600 text-white shadow-card sm:mt-5">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-2xl sm:size-14 sm:text-3xl">
            {emoji}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-100">It&apos;s a plan</p>
            <h2 className="truncate text-lg font-semibold leading-snug sm:text-xl">{title}</h2>
            <p className="text-sm text-emerald-50">
              {formatDate(h.lockedDate!, { long: true })} · {formatMin(h.lockedStartMin!)} – {formatMin(h.lockedEndMin!)}
              {location && <> · {location}</>}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyPlanText}
            className="flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 active:scale-95"
          >
            {copiedPlan ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copiedPlan ? "Copied!" : "Copy plan"}
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setCalMenu((v) => !v)}
              className="flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-sm font-semibold text-white ring-1 ring-white/30 transition hover:bg-white/25"
            >
              <CalendarCheck className="size-4" />
              Calendar
              <ChevronDown className="size-3.5 opacity-80" />
            </button>
            {calMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setCalMenu(false)} />
                <div className="absolute left-0 z-50 mt-1.5 w-48 overflow-hidden rounded-xl bg-white py-1 text-ink-800 shadow-pop ring-1 ring-ink-200 sm:left-auto sm:right-0">
                  <a
                    href={googleCalendarUrl(cal)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setCalMenu(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-ink-50"
                  >
                    <CalendarCheck className="size-4 text-emerald-600" /> Google Calendar
                  </a>
                  <a
                    href={`/api/hangouts/${h.id}/ics`}
                    onClick={() => setCalMenu(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-ink-50"
                  >
                    <Download className="size-4 text-ink-500" /> Download .ics
                  </a>
                </div>
              </>
            )}
          </div>
          {data.me?.isHost && (
            <>
              {activeTab !== "plan" && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-emerald-50 hover:bg-white/10"
                >
                  <Pencil className="size-4" /> Change
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  await api("PATCH", `/api/hangouts/${h.id}`, { lock: null });
                  reload();
                }}
                className="flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-emerald-50 hover:bg-white/10"
              >
                <Unlock className="size-4" /> Reopen
              </button>
            </>
          )}
        </div>
      </div>
      {editing && rec && (
        <LockModal
          open
          onClose={() => setEditing(false)}
          data={data}
          rec={rec}
          initial={{
            optionId: h.lockedOptionId,
            optionIds: h.lockedOptionIds,
            date: h.lockedDate!,
            startMin: h.lockedStartMin!,
            endMin: h.lockedEndMin!,
          }}
          onLocked={reload}
        />
      )}
    </div>
  );
}

function JoinGate({ data, onJoined }: { data: HangoutDTO; onJoined: () => void }) {
  const h = data.hangout;
  const host = data.participants.find((p) => p.isHost);
  const guestParticipants = data.participants.filter((p) => p.isGuest);
  const [switching, setSwitching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingClaim, setPendingClaim] = useState<{
    matches: HangoutDTO["participants"];
    typedName: string;
  } | null>(null);
  const [googleNameHint, setGoogleNameHint] = useState<string | null>(null);
  const toast = useToast();
  const { mutate } = useSWRConfig();

  const join = async (payload: { name?: string | null; claimUserId?: string | null; claimName?: string | null }) => {
    await api("POST", `/api/hangouts/${h.id}/join`, payload);
    await mutate("/api/me");
    onJoined();
  };

  const handleGuestNameSubmit = async (rawName: string) => {
    const trimmed = rawName.trim();
    const norm = normalizeReclaimName(trimmed);
    // Name-gated reclaim: only prompt if the typed name closely matches an existing guest in this hangout.
    const matchingGuests = guestParticipants
      .filter((p) => namesMatchForReclaim(trimmed, p.name))
      .sort((a, b) => {
        const aExact = normalizeReclaimName(a.name) === norm ? 0 : 1;
        const bExact = normalizeReclaimName(b.name) === norm ? 0 : 1;
        return aExact - bExact;
      });
    if (matchingGuests.length > 0) {
      setGoogleNameHint(null);
      setPendingClaim({ matches: matchingGuests, typedName: trimmed });
      return;
    }
    // If they typed a name matching a Google-linked participant, nudge Google Sign-In once (or let them join fresh).
    const matchingGoogle = data.participants.find((p) => !p.isGuest && namesMatchForReclaim(trimmed, p.name));
    if (matchingGoogle && googleNameHint !== norm) {
      setGoogleNameHint(norm);
      return;
    }
    await join({ name: trimmed });
  };

  return (
    <div className="mx-auto w-full max-w-lg px-4 py-10 sm:px-6 sm:py-16">
      <Card className="overflow-hidden">
        <div className="bg-ink-900 px-6 py-8 text-white">
          <p className="text-sm text-ink-300">
            {host ? (
              <>
                <span className="font-semibold text-white">{host.name}</span> invited you to
              </>
            ) : (
              "You're invited to"
            )}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{h.title}</h1>
          <p className="mt-2 text-brand-300">{formatDateRange(h.startDate, h.endDate)}</p>
          {h.description && <p className="mt-3 text-sm text-ink-300">{h.description}</p>}
          <div className="mt-5 flex -space-x-2">
            {data.participants.slice(0, 8).map((p) => (
              <Avatar key={p.userId} name={p.name} seed={p.userId} src={p.avatarUrl} ring />
            ))}
          </div>
        </div>
        <div className="p-6">
          {data.me && !switching ? (
            <div className="space-y-3">
              <Button
                size="lg"
                className="w-full"
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await join({ name: null });
                  } catch (err) {
                    toast((err as Error).message, "error");
                    setBusy(false);
                  }
                }}
              >
                Join as {data.me.name}
              </Button>
              <button
                className="w-full text-center text-sm text-ink-500 hover:text-ink-800"
                onClick={async () => {
                  await api("DELETE", "/api/me");
                  await mutate("/api/me");
                  setSwitching(true);
                }}
              >
                Not {data.me.name}?
              </button>
            </div>
          ) : pendingClaim ? (
            <div className="space-y-4">
              {pendingClaim.matches.length === 1 ? (
                <>
                  <div className="flex items-center gap-3 rounded-2xl bg-brand-50/70 p-4 ring-1 ring-brand-200">
                    <Avatar
                      name={pendingClaim.matches[0].name}
                      seed={pendingClaim.matches[0].userId}
                      src={pendingClaim.matches[0].avatarUrl}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <h2 className="font-semibold text-ink-900">
                        Welcome back, {pendingClaim.matches[0].name}?
                      </h2>
                      <p className="text-xs text-ink-600">
                        This restores your saved availability and votes in this hangout on this device.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="lg"
                    className="w-full"
                    loading={busy}
                    onClick={async () => {
                      const target = pendingClaim.matches[0];
                      setBusy(true);
                      try {
                        await join({ claimUserId: target.userId, claimName: pendingClaim.typedName });
                        toast(`Signed back in as ${target.name}`);
                      } catch (err) {
                        toast((err as Error).message, "error");
                        setBusy(false);
                      }
                    }}
                  >
                    Yes, continue as {pendingClaim.matches[0].name}
                  </Button>
                </>
              ) : (
                <>
                  <div className="rounded-2xl bg-brand-50/70 p-4 ring-1 ring-brand-200">
                    <h2 className="font-semibold text-ink-900">Welcome back?</h2>
                    <p className="mt-0.5 text-xs text-ink-600">
                      We found a few matching guests in this hangout. Pick yours to restore your availability and votes:
                    </p>
                  </div>
                  <div className="space-y-2">
                    {pendingClaim.matches.map((match) => (
                      <Button
                        key={match.userId}
                        size="md"
                        variant="secondary"
                        className="w-full justify-start"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await join({ claimUserId: match.userId, claimName: pendingClaim.typedName });
                            toast(`Signed back in as ${match.name}`);
                          } catch (err) {
                            toast((err as Error).message, "error");
                            setBusy(false);
                          }
                        }}
                      >
                        <Avatar name={match.name} seed={match.userId} src={match.avatarUrl} size="xs" />
                        Continue as {match.name}
                      </Button>
                    ))}
                  </div>
                </>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <button
                  type="button"
                  disabled={busy}
                  className="font-medium text-ink-600 hover:text-ink-900"
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await join({ name: pendingClaim.typedName });
                    } catch (err) {
                      toast((err as Error).message, "error");
                      setBusy(false);
                    }
                  }}
                >
                  No, I&apos;m a different {pendingClaim.typedName}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="text-ink-500 hover:text-ink-800"
                  onClick={() => setPendingClaim(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <h2 className="font-semibold">Join this hangout</h2>
              <p className="mb-4 text-sm text-ink-500">
                {data.googleEnabled
                  ? "Sign in with Google so you never lose your session across browsers or phones, or join as a guest."
                  : "Just type your name — no account required."}
              </p>
              {data.googleEnabled && (
                <>
                  <GoogleButton next={`/h/${h.id}`} join={h.id} className="w-full" />
                  <div className="my-4 flex items-center gap-3 text-xs text-ink-400">
                    <span className="h-px flex-1 bg-ink-200" />
                    <span>or join as guest</span>
                    <span className="h-px flex-1 bg-ink-200" />
                  </div>
                </>
              )}
              <NameForm cta="Join" submit={handleGuestNameSubmit} autoFocus={!data.googleEnabled} />
              {guestParticipants.length > 0 && (
                <p className="mt-2.5 text-xs text-ink-400">
                  Already joined in another browser? Enter the same name you used before to pick up where you left off.
                </p>
              )}
              {googleNameHint && (
                <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
                  There&apos;s already a participant with that name using <b>Google Sign-In</b>. If that&apos;s you, click{" "}
                  <b>Continue with Google</b> above. Otherwise click <b>Join</b> again to join as a separate guest.
                </div>
              )}
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

const HOURS = Array.from({ length: 25 }, (_, i) => i * 60);

function EditModal({ data, onClose, reload }: { data: HangoutDTO; onClose: () => void; reload: () => void }) {
  const h = data.hangout;
  const toast = useToast();
  const [form, setForm] = useState({
    title: h.title,
    description: h.description ?? "",
    startDate: h.startDate,
    endDate: h.endDate,
    dayStartMin: h.dayStartMin,
    dayEndMin: h.dayEndMin,
    minDurationMin: h.minDurationMin,
    modules: h.modules,
    mealType: h.mealType,
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit hangout"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api("PATCH", `/api/hangouts/${h.id}`, { ...form, description: form.description || null });
                reload();
                onClose();
              } catch (err) {
                toast((err as Error).message, "error");
              } finally {
                setBusy(false);
              }
            }}
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Title">
          <Input value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={80} />
        </Field>
        <Field label="Note">
          <Textarea value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={500} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From">
            <Input type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
          </Field>
          <Field label="To">
            <Input type="date" value={form.endDate} onChange={(e) => set("endDate", e.target.value)} />
          </Field>
          <Field label="Earliest">
            <Select value={form.dayStartMin} onChange={(e) => set("dayStartMin", Number(e.target.value))}>
              {HOURS.slice(0, 24).map((m) => <option key={m} value={m}>{formatMin(m)}</option>)}
            </Select>
          </Field>
          <Field label="Latest">
            <Select value={form.dayEndMin} onChange={(e) => set("dayEndMin", Number(e.target.value))}>
              {HOURS.slice(1).map((m) => <option key={m} value={m}>{m === 1440 ? "Midnight" : formatMin(m)}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Minimum length" hint="Availability outside new dates/hours is kept but ignored.">
          <Select value={form.minDurationMin} onChange={(e) => set("minDurationMin", Number(e.target.value))}>
            {[60, 90, 120, 150, 180, 240, 360].map((d) => (
              <option key={d} value={d}>
                {d / 60} {d === 60 ? "hour" : "hours"}
              </option>
            ))}
          </Select>
        </Field>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-ink-700">Sections</span>
          <div className="flex flex-wrap gap-2">
            {ALL_MODULES.map((m) => {
              const meta = MODULE_META[m];
              const on = form.modules.includes(m);
              return (
                <Chip
                  key={m}
                  active={on}
                  onClick={() => {
                    const next = on
                      ? form.modules.length > 1
                        ? form.modules.filter((x) => x !== m)
                        : form.modules
                      : ALL_MODULES.filter((x) => x === m || form.modules.includes(x));
                    set("modules", next);
                  }}
                  className="h-8 text-xs"
                >
                  {meta.emoji} {meta.label}
                </Chip>
              );
            })}
          </div>
          <span className="mt-1 block text-xs text-ink-500">Combine activities, movies, and dining out in one hangout.</span>
        </div>
        {form.modules.includes("dining") && (
          <div>
            <span className="mb-1.5 block text-sm font-medium text-ink-700">Meal time</span>
            <div className="flex flex-wrap gap-1.5">
              <Chip active={form.mealType === null} onClick={() => set("mealType", null)} className="h-8 text-xs">
                Any
              </Chip>
              {MEAL_TYPES.map((m) => (
                <Chip
                  key={m.key}
                  active={form.mealType === m.key}
                  onClick={() => set("mealType", m.key)}
                  className="h-8 text-xs"
                >
                  {m.emoji} {m.label}
                </Chip>
              ))}
            </div>
            <span className="mt-1 block text-xs text-ink-500">We&apos;ll prioritize standard times for this meal when scheduling.</span>
          </div>
        )}
        <p className="flex items-center gap-1.5 text-xs text-ink-500"><Lock className="size-3" /> Only you (the host) can edit this.</p>
      </div>
    </Modal>
  );
}
