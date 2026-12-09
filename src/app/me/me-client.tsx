"use client";

import { ArrowLeftRight, Camera, Check, Link2, LogOut, Pencil, Plus, Shield, Trash2, Upload, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import type { KeyedMutator } from "swr";
import { EmojiPicker } from "@/components/emoji-picker";
import { GoogleButton } from "@/components/google-button";
import { NameForm } from "@/components/name-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { Avatar, Badge, Button, Card, Chip, Field, Input, Modal, useToast } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";
import { QUICK_ACTIVITIES } from "@/lib/categories";
import { api, useMe } from "@/lib/client";
import type { BoardGameDTO, LibraryItemDTO, MeDTO, MeUserDTO, UserRestaurantDTO } from "@/lib/types";
import { BoardGamesSection } from "./board-games-section";
import { MyHangoutsSection } from "./hangouts-section";
import { RestaurantsSection } from "./restaurants-section";

export function MeClient() {
  const { me, user, library, boardGames, restaurants, googleEnabled, bggApiEnabled, isAdmin, error, isLoading, mutate } = useMe();
  const params = useSearchParams();
  const toast = useToast();

  if (isLoading && !me) return <PageSkeleton />;

  if (error && !me) {
    return (
      <div className="mx-auto w-full max-w-lg px-4 py-12 sm:px-6">
        <Card className="p-6 text-center sm:p-8">
          <div className="text-4xl">📡</div>
          <h1 className="mt-3 text-xl font-semibold tracking-tight">Couldn&apos;t load your profile</h1>
          <p className="mt-1 text-sm text-ink-500">
            {error instanceof Error ? error.message : "Temporary connection hiccup — your data is safe."}
          </p>
          <div className="mt-5">
            <Button onClick={() => mutate()}>Try again</Button>
          </div>
        </Card>
      </div>
    );
  }

  const oauthStatus = params.get("oauth");

  if (!user) {
    return (
      <div className="mx-auto w-full max-w-lg px-4 py-12 sm:px-6">
        {params.get("claim") === "invalid" && (
          <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">That login link isn&apos;t valid anymore.</p>
        )}
        {oauthStatus === "failed" && (
          <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">Google sign-in didn&apos;t complete. Try again or continue as a guest.</p>
        )}
        <Card className="p-6 sm:p-8">
          <div className="text-4xl">👋</div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">Sign in or jump right in</h1>
          <p className="mt-1 text-sm text-ink-500">
            Save your favorite activities, gear, and board games once so they&apos;re ready for every hangout.
          </p>

          {googleEnabled && (
            <>
              <div className="mt-5">
                <GoogleButton next="/me" className="w-full" />
              </div>
              <div className="my-5 flex items-center gap-3 text-xs text-ink-400">
                <span className="h-px flex-1 bg-ink-200" />
                <span>or continue as guest</span>
                <span className="h-px flex-1 bg-ink-200" />
              </div>
            </>
          )}

          <div className={googleEnabled ? "" : "mt-5"}>
            <NameForm cta="Continue" onDone={() => mutate()} autoFocus={!googleEnabled} />
          </div>
        </Card>
      </div>
    );
  }

  return (
    <Profile
      user={user}
      library={library}
      boardGames={boardGames}
      restaurants={restaurants}
      googleEnabled={googleEnabled}
      bggApiEnabled={bggApiEnabled}
      isAdmin={isAdmin}
      mutate={mutate}
      toast={toast}
      welcomeBack={params.get("welcome") === "back"}
      oauthStatus={oauthStatus}
    />
  );
}

function Profile({
  user,
  library,
  boardGames,
  restaurants,
  googleEnabled,
  bggApiEnabled,
  isAdmin,
  mutate,
  toast,
  welcomeBack,
  oauthStatus,
}: {
  user: MeUserDTO;
  library: LibraryItemDTO[];
  boardGames: BoardGameDTO[];
  restaurants: UserRestaurantDTO[];
  googleEnabled: boolean;
  bggApiEnabled: boolean;
  isAdmin: boolean;
  mutate: KeyedMutator<MeDTO>;
  toast: ReturnType<typeof useToast>;
  welcomeBack: boolean;
  oauthStatus: string | null;
}) {
  const [editingName, setEditingName] = useState(false);
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [name, setName] = useState(user.name);
  const [gamesExpanded, setGamesExpanded] = useState(boardGames.length > 0);
  const [restaurantsExpanded, setRestaurantsExpanded] = useState(restaurants.length > 0);
  const shelfRef = useRef<HTMLDivElement>(null);

  // Next.js Cache Components keeps pages mounted via <Activity> when navigating away;
  // reset transient edit states on hide so returning to /me starts clean.
  useLayoutEffect(() => {
    return () => {
      setEditingName(false);
      setEditingAvatar(false);
    };
  }, []);

  // Maps temporary optimistic IDs -> promises resolving to real DB IDs (so rapid add-then-remove never races).
  const pendingActivityIds = useRef(new Map<string, Promise<string | null>>());
  const pendingGameIds = useRef(new Map<string, Promise<string | null>>());
  const pendingRestaurantIds = useRef(new Map<string, Promise<string | null>>());
  const tmpSeq = useRef(0);

  const byTitle = new Map(library.map((l) => [l.title.toLowerCase(), l]));
  const own = library.filter((l) => l.kind === "own");
  const love = library.filter((l) => l.kind === "love");

  // --- Optimistic, fire-and-forget profile mutations (0ms UI latency) ---

  const add = (item: { title: string; emoji?: string | null; category?: string | null; kind: "own" | "love" }) => {
    const tempId = `tmp_${++tmpSeq.current}`;
    const optimistic: LibraryItemDTO = {
      id: tempId,
      title: item.title,
      emoji: item.emoji ?? null,
      category: item.category ?? null,
      kind: item.kind,
      notes: null,
    };
    // Update UI immediately without waiting on network.
    mutate((cur) => (cur ? { ...cur, library: [...cur.library, optimistic] } : cur), { revalidate: false });

    const req = api<{ item: LibraryItemDTO }>("POST", "/api/me/activities", item)
      .then(({ item: saved }) => {
        // Swap tempId for real id (unless the user already deleted it optimistically).
        mutate(
          (cur) =>
            cur
              ? { ...cur, library: cur.library.map((x) => (x.id === tempId ? saved : x)) }
              : cur,
          { revalidate: false },
        );
        return saved.id;
      })
      .catch((err: Error) => {
        mutate((cur) => (cur ? { ...cur, library: cur.library.filter((x) => x.id !== tempId) } : cur), { revalidate: false });
        toast(err.message || "Couldn't save activity", "error");
        return null;
      })
      .finally(() => {
        pendingActivityIds.current.delete(tempId);
      });
    pendingActivityIds.current.set(tempId, req);
  };

  const remove = (id: string) => {
    const prev = library.find((x) => x.id === id);
    mutate((cur) => (cur ? { ...cur, library: cur.library.filter((x) => x.id !== id) } : cur), { revalidate: false });

    const run = async () => {
      const pending = pendingActivityIds.current.get(id);
      const realId = pending ? await pending : id;
      if (!realId) return;
      try {
        await api("DELETE", `/api/me/activities/${realId}`);
      } catch (err) {
        if (prev) {
          mutate((cur) => (cur ? { ...cur, library: [...cur.library, prev] } : cur), { revalidate: false });
        }
        toast((err as Error).message || "Couldn't remove activity", "error");
      }
    };
    void run();
  };

  const swap = (item: LibraryItemDTO) => {
    const nextKind: "own" | "love" = item.kind === "own" ? "love" : "own";
    mutate(
      (cur) =>
        cur
          ? { ...cur, library: cur.library.map((x) => (x.id === item.id ? { ...x, kind: nextKind } : x)) }
          : cur,
      { revalidate: false },
    );

    const run = async () => {
      const pending = pendingActivityIds.current.get(item.id);
      const realId = pending ? await pending : item.id;
      if (!realId) return;
      try {
        await api("PATCH", `/api/me/activities/${realId}`, { kind: nextKind });
      } catch (err) {
        mutate(
          (cur) =>
            cur
              ? { ...cur, library: cur.library.map((x) => (x.id === realId || x.id === item.id ? { ...x, kind: item.kind } : x)) }
              : cur,
          { revalidate: false },
        );
        toast((err as Error).message || "Couldn't update activity", "error");
      }
    };
    void run();
  };

  const addBoardGame = (game: { title: string; minPlayers?: number | null; maxPlayers?: number | null; playingTime?: number | null }) => {
    const tempId = `tmpg_${++tmpSeq.current}`;
    const optimistic: BoardGameDTO = {
      id: tempId,
      bggId: null,
      title: game.title,
      year: null,
      minPlayers: game.minPlayers ?? null,
      maxPlayers: game.maxPlayers ?? null,
      playingTime: game.playingTime ?? null,
      rating: null,
      thumbnailUrl: null,
      url: null,
      source: "manual",
    };
    const needsParent = !library.some((a) => /board\s*game/i.test(a.title));
    mutate(
      (cur) =>
        cur
          ? {
              ...cur,
              boardGames: [...cur.boardGames, optimistic].sort((a, b) => a.title.localeCompare(b.title)),
            }
          : cur,
      { revalidate: false },
    );
    const req = api<{ game: BoardGameDTO }>("POST", "/api/me/board-games", game)
      .then(({ game: saved }) => {
        mutate(
          (cur) =>
            cur
              ? {
                  ...cur,
                  boardGames: cur.boardGames.map((x) => (x.id === tempId ? saved : x)),
                }
              : cur,
          { revalidate: needsParent },
        );
        return saved.id;
      })
      .catch((err: Error) => {
        mutate((cur) => (cur ? { ...cur, boardGames: cur.boardGames.filter((x) => x.id !== tempId) } : cur), { revalidate: false });
        toast(err.message || "Couldn't add game", "error");
        return null;
      })
      .finally(() => {
        pendingGameIds.current.delete(tempId);
      });
    pendingGameIds.current.set(tempId, req);
  };

  const removeBoardGame = (id: string) => {
    const prev = boardGames.find((g) => g.id === id);
    mutate((cur) => (cur ? { ...cur, boardGames: cur.boardGames.filter((g) => g.id !== id) } : cur), { revalidate: false });
    const run = async () => {
      const pending = pendingGameIds.current.get(id);
      const realId = pending ? await pending : id;
      if (!realId) return;
      try {
        await api("DELETE", `/api/me/board-games/${realId}`);
      } catch (err) {
        if (prev) {
          mutate(
            (cur) => (cur ? { ...cur, boardGames: [...cur.boardGames, prev].sort((a, b) => a.title.localeCompare(b.title)) } : cur),
            { revalidate: false },
          );
        }
        toast((err as Error).message || "Couldn't remove game", "error");
      }
    };
    void run();
  };

  const addRestaurant = (r: {
    name: string;
    cuisine?: string | null;
    neighborhood?: string | null;
    priceTier?: "$" | "$$" | "$$$" | "$$$$" | null;
    rating?: number | null;
    listType: "been" | "want_to_try";
  }) => {
    const tempId = `tmpr_${++tmpSeq.current}`;
    const optimistic: UserRestaurantDTO = {
      id: tempId,
      name: r.name,
      cuisine: r.cuisine ?? null,
      neighborhood: r.neighborhood ?? null,
      city: null,
      address: null,
      priceTier: r.priceTier ?? null,
      rating: r.rating ?? null,
      listType: r.listType,
      notes: null,
      url: null,
      placeId: null,
      lat: null,
      lng: null,
      source: "manual",
    };
    mutate((cur) => (cur ? { ...cur, restaurants: [optimistic, ...cur.restaurants] } : cur), { revalidate: false });
    const req = api<{ restaurant: UserRestaurantDTO }>("POST", "/api/me/restaurants", r)
      .then(({ restaurant: saved }) => {
        mutate(
          (cur) =>
            cur ? { ...cur, restaurants: cur.restaurants.map((x) => (x.id === tempId ? saved : x)) } : cur,
          { revalidate: false },
        );
        return saved.id;
      })
      .catch((err: Error) => {
        mutate((cur) => (cur ? { ...cur, restaurants: cur.restaurants.filter((x) => x.id !== tempId) } : cur), {
          revalidate: false,
        });
        toast(err.message || "Couldn't save restaurant", "error");
        return null;
      })
      .finally(() => {
        pendingRestaurantIds.current.delete(tempId);
      });
    pendingRestaurantIds.current.set(tempId, req);
  };

  const removeRestaurant = (id: string) => {
    const prev = restaurants.find((r) => r.id === id);
    mutate((cur) => (cur ? { ...cur, restaurants: cur.restaurants.filter((r) => r.id !== id) } : cur), {
      revalidate: false,
    });
    const run = async () => {
      const pending = pendingRestaurantIds.current.get(id);
      const realId = pending ? await pending : id;
      if (!realId) return;
      try {
        await api("DELETE", `/api/me/restaurants/${realId}`);
      } catch (err) {
        if (prev) {
          mutate((cur) => (cur ? { ...cur, restaurants: [prev, ...cur.restaurants] } : cur), { revalidate: false });
        }
        toast((err as Error).message || "Couldn't remove restaurant", "error");
      }
    };
    void run();
  };

  const saveAvatar = (nextUrl: string | null) => {
    const prevUrl = user.avatarUrl;
    setEditingAvatar(false);
    mutate((cur) => (cur?.user ? { ...cur, user: { ...cur.user, avatarUrl: nextUrl } } : cur), { revalidate: false });
    void api("PATCH", "/api/me", { avatarUrl: nextUrl })
      .then(() => toast(nextUrl ? "Profile photo updated" : "Profile photo removed"))
      .catch((err: Error) => {
        mutate((cur) => (cur?.user ? { ...cur, user: { ...cur.user, avatarUrl: prevUrl } } : cur), { revalidate: false });
        toast(err.message || "Couldn't update photo", "error");
      });
  };

  const openShelf = () => {
    setGamesExpanded(true);
    setTimeout(() => shelfRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      {welcomeBack && (
        <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Welcome back, {user.name}! You&apos;re signed in on this device.
        </p>
      )}
      {oauthStatus === "linked" && (
        <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Google account linked! All your existing hangouts and activities are synced.
        </p>
      )}
      {oauthStatus === "signed_in" && (
        <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Signed in with Google as {user.name}.
        </p>
      )}
      {oauthStatus === "failed" && (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          Couldn&apos;t finish Google sign-in. Try again in a moment.
        </p>
      )}

      {/* Identity */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => setEditingAvatar(true)}
          className="group relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2"
          title="Change profile photo"
          aria-label="Change profile photo"
        >
          <Avatar name={user.name} seed={user.id} src={user.avatarUrl} size="lg" />
          <span className="absolute -bottom-0.5 -right-0.5 flex size-6 items-center justify-center rounded-full bg-white text-ink-700 shadow-sm ring-1 ring-ink-200 transition group-hover:bg-ink-900 group-hover:text-white">
            <Camera className="size-3.5" />
          </span>
        </button>
        {editingName ? (
          <form
            className="flex flex-1 flex-wrap items-center gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const nextName = name.trim();
              if (!nextName) return;
              const prevName = user.name;
              setEditingName(false);
              mutate((cur) => (cur?.user ? { ...cur, user: { ...cur.user, name: nextName } } : cur), { revalidate: false });
              try {
                await api("POST", "/api/me", { name: nextName });
              } catch (err) {
                mutate((cur) => (cur?.user ? { ...cur, user: { ...cur.user, name: prevName } } : cur), { revalidate: false });
                toast((err as Error).message, "error");
              }
            }}
          >
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setEditingName(false)}
              autoFocus
              maxLength={40}
              className="max-w-xs"
            />
            <Button type="submit" size="md" className="h-11">
              <Check className="size-4" /> Save
            </Button>
            <Button type="button" variant="ghost" size="md" className="h-11 px-3" onClick={() => setEditingName(false)} aria-label="Cancel">
              <X className="size-4" />
            </Button>
          </form>
        ) : (
          <div className="flex-1">
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
              {user.name}
              <button
                onClick={() => {
                  setName(user.name);
                  setEditingName(true);
                }}
                className="rounded-full p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                aria-label="Edit name"
              >
                <Pencil className="size-4" />
              </button>
              {user.hasGoogle && <Badge tone="green">Google</Badge>}
              {isAdmin && (
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700 transition hover:bg-brand-100"
                >
                  <Shield className="size-3" />
                  Admin
                </Link>
              )}
            </h1>
            <p className="text-sm text-ink-500">
              {user.email ? `${user.email} · ` : ""}
              Your activities show up as options whenever you join a hangout.
            </p>
          </div>
        )}
      </div>

      {/* Upcoming & Past Hangouts */}
      <MyHangoutsSection />

      {/* Your lists — front and center, each with its own inline emoji + add bar */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <LibraryList
          title="🎒 Gear I own"
          subtitle="Stuff you can bring along"
          kind="own"
          placeholder="Add gear (e.g. Mahjong set)"
          defaultEmoji="🏓"
          items={own}
          onAdd={add}
          onRemove={remove}
          onSwap={swap}
          boardGameCount={boardGames.length}
          onOpenShelf={openShelf}
          empty="Paddles, games, a projector? Add what you can bring."
        />
        <LibraryList
          title="❤️ Things I love"
          subtitle="What you're always down for"
          kind="love"
          placeholder="Add favorite (e.g. Dim sum)"
          defaultEmoji="✨"
          items={love}
          onAdd={add}
          onRemove={remove}
          onSwap={swap}
          empty="Hikes, karaoke, brunch… add what you love doing."
        />
      </div>

      {/* Board games sub-table */}
      <div ref={shelfRef}>
        <BoardGamesSection
          games={boardGames}
          bggApiEnabled={bggApiEnabled}
          onAddManual={addBoardGame}
          onRemove={removeBoardGame}
          onImported={(list) => {
            mutate((cur) => (cur ? { ...cur, boardGames: list } : cur), { revalidate: true });
          }}
          expanded={gamesExpanded}
          onToggleExpand={() => setGamesExpanded((e) => !e)}
        />
      </div>

      {/* Dining & Beli sub-table */}
      <RestaurantsSection
        restaurants={restaurants}
        onAddManual={addRestaurant}
        onRemove={removeRestaurant}
        onImported={(list) => {
          mutate((cur) => (cur ? { ...cur, restaurants: list } : cur), { revalidate: false });
        }}
        expanded={restaurantsExpanded}
        onToggleExpand={() => setRestaurantsExpanded((e) => !e)}
      />

      {/* Quick picks */}
      <Card className="mt-6 p-5">
        <h2 className="font-semibold">✨ Quick add ideas</h2>
        <p className="text-sm text-ink-500">Tap to toggle into your lists above. 🎒 goes to Gear I own, ❤️ goes to Things I love.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {QUICK_ACTIVITIES.map((q) => {
            const existing = byTitle.get(q.title.toLowerCase());
            return (
              <Chip key={q.title} active={!!existing} onClick={() => (existing ? remove(existing.id) : add(q))}>
                <span>{q.emoji}</span>
                {q.title}
                <span className="text-xs opacity-60">{q.kind === "own" ? "🎒" : "❤️"}</span>
              </Chip>
            );
          })}
        </div>
      </Card>

      {/* Account & Devices */}
      <Card className="mt-6 p-5">
        <h2 className="font-semibold">Use {APP_NAME} on another device</h2>
        {user.hasGoogle ? (
          <p className="mt-1 text-sm text-ink-500">
            Your profile is linked to Google (<b>{user.email}</b>). Just click <b>Continue with Google</b> on any phone or laptop.
          </p>
        ) : (
          <p className="mt-1 text-sm text-ink-500">
            {googleEnabled
              ? "Link your Google account so you can sign in anywhere, or copy your personal guest link."
              : "Open your personal login link on your phone or laptop to sign in there too. Keep it private: anyone with the link can act as you."}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!user.hasGoogle && googleEnabled && <GoogleButton next="/me" label="Link Google account" />}
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                const { url } = await api<{ url: string }>("GET", "/api/me/login-link");
                await navigator.clipboard.writeText(url);
                toast("Login link copied");
              } catch (err) {
                toast((err as Error).message, "error");
              }
            }}
          >
            <Link2 className="size-4" /> Copy guest login link
          </Button>
          <Button
            variant="ghost"
            onClick={async () => {
              const msg = user.hasGoogle
                ? "Sign out on this device? You can sign back in with Google anytime."
                : "Sign out on this device? You'll need your login link to get back in.";
              if (!confirm(msg)) return;
              await api("DELETE", "/api/me");
              mutate();
            }}
          >
            <LogOut className="size-4" /> Sign out
          </Button>
        </div>
      </Card>
      <AvatarModal
        open={editingAvatar}
        onClose={() => setEditingAvatar(false)}
        user={user}
        onSave={saveAvatar}
      />
    </div>
  );
}

/** Center-crops an uploaded image file to a 160x160 JPEG data URL (~8-15 KB). */
async function fileToAvatarDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 160;
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

function AvatarModal({
  open,
  onClose,
  user,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  user: MeUserDTO;
  onSave: (url: string | null) => void;
}) {
  const [urlInput, setUrlInput] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const shownSrc = preview !== null ? preview : urlInput.trim() || user.avatarUrl;
  const hasChange = preview !== null || Boolean(urlInput.trim());

  const close = () => {
    setUrlInput("");
    setPreview(null);
    setError(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Profile photo"
      footer={
        <div className="flex items-center justify-between gap-2">
          {user.avatarUrl ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => {
                onSave(null);
                close();
              }}
            >
              <Trash2 className="size-4" /> Remove photo
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!hasChange}
              onClick={() => {
                const next = preview ?? urlInput.trim();
                if (!next) return;
                if (!/^https?:\/\//i.test(next) && !/^data:image\//i.test(next)) {
                  setError("Paste an https:// image URL or upload a file.");
                  return;
                }
                onSave(next);
                close();
              }}
            >
              Save photo
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <Avatar name={user.name} seed={user.id} src={shownSrc} size="lg" className="size-16 text-lg" />
          <div className="flex-1">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setError(null);
                try {
                  const dataUrl = await fileToAvatarDataUrl(file);
                  setPreview(dataUrl);
                  setUrlInput("");
                } catch {
                  setError("Couldn't read that image file. Try a JPG or PNG.");
                }
              }}
            />
            <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>
              <Upload className="size-4" /> Upload image
            </Button>
            <p className="mt-1 text-xs text-ink-500">Automatically cropped to a square.</p>
          </div>
        </div>

        <Field label="Or paste an image URL">
          <Input
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
              setPreview(null);
              setError(null);
            }}
            placeholder="https://…"
            inputMode="url"
          />
        </Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}

function LibraryList({
  title,
  subtitle,
  kind,
  placeholder,
  defaultEmoji,
  items,
  onAdd,
  onRemove,
  onSwap,
  boardGameCount,
  onOpenShelf,
  empty,
}: {
  title: string;
  subtitle: string;
  kind: "own" | "love";
  placeholder: string;
  defaultEmoji: string;
  items: LibraryItemDTO[];
  onAdd: (item: { title: string; emoji?: string | null; kind: "own" | "love" }) => void;
  onRemove: (id: string) => void;
  onSwap: (item: LibraryItemDTO) => void;
  boardGameCount?: number;
  onOpenShelf?: () => void;
  empty: string;
}) {
  const [newTitle, setNewTitle] = useState("");
  const [newEmoji, setNewEmoji] = useState(defaultEmoji);

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <span className="text-xs text-ink-400">{items.length}</span>
      </div>
      <p className="text-xs text-ink-500">{subtitle}</p>

      {/* Inline add right inside the list so you see your new item appear immediately */}
      <form
        className="mt-3 flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = newTitle.trim();
          if (!trimmed) return;
          onAdd({ title: trimmed, emoji: newEmoji || defaultEmoji, kind });
          setNewTitle("");
          setNewEmoji(defaultEmoji);
        }}
      >
        <EmojiPicker value={newEmoji} onChange={setNewEmoji} fallback={defaultEmoji} />
        <Input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder={placeholder}
          maxLength={80}
          className="min-w-0 flex-1 px-3 text-sm"
        />
        <Button type="submit" disabled={!newTitle.trim()} className="h-11 w-11 shrink-0 px-0" aria-label={`Add to ${title}`}>
          <Plus className="size-4" />
        </Button>
      </form>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-ink-500">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-ink-100">
          {items.map((i) => {
            const isBoardGames = /board\s*game/i.test(i.title) && onOpenShelf;
            return (
              <li key={i.id} className="group flex items-center gap-3 py-2">
                <span className="flex size-9 items-center justify-center rounded-xl bg-ink-50 text-lg">{i.emoji || "✨"}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{i.title}</span>
                {isBoardGames && (
                  <button
                    type="button"
                    onClick={onOpenShelf}
                    className="shrink-0 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700 hover:bg-brand-100"
                  >
                    {boardGameCount ? `${boardGameCount} games` : "Add games"}
                  </button>
                )}
                <button
                  onClick={() => onSwap(i)}
                  className="rounded-full p-1.5 text-ink-400 opacity-100 hover:bg-ink-100 hover:text-ink-700 sm:opacity-0 sm:group-hover:opacity-100"
                  title={i.kind === "own" ? "Move to Things I love" : "Move to Gear I own"}
                >
                  <ArrowLeftRight className="size-4" />
                </button>
                <button
                  onClick={() => onRemove(i.id)}
                  className="rounded-full p-1.5 text-ink-400 opacity-100 hover:bg-red-50 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100"
                  aria-label={`Remove ${i.title}`}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
