"use client";

import clsx from "clsx";
import { ArrowLeftRight, Check, Link2, LogOut, Pencil, Plus, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { NameForm } from "@/components/name-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { Avatar, Button, Card, Chip, Input, useToast } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";
import { QUICK_ACTIVITIES } from "@/lib/categories";
import { api, useMe } from "@/lib/client";
import type { LibraryItemDTO } from "@/lib/types";

export function MeClient() {
  const { user, library, isLoading, mutate } = useMe();
  const params = useSearchParams();
  const toast = useToast();

  if (isLoading) return <PageSkeleton />;

  if (!user) {
    return (
      <div className="mx-auto w-full max-w-lg px-4 py-12 sm:px-6">
        {params.get("claim") === "invalid" && (
          <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">That login link isn&apos;t valid anymore.</p>
        )}
        <Card className="p-6 sm:p-8">
          <div className="text-4xl">👋</div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">What should we call you?</h1>
          <p className="mt-1 text-sm text-ink-500">
            No password needed. We&apos;ll remember you on this device, and you can add your favorite activities next.
          </p>
          <div className="mt-5">
            <NameForm cta="Let's go" onDone={() => mutate()} />
          </div>
        </Card>
      </div>
    );
  }

  return <Profile user={user} library={library} reload={() => mutate()} toast={toast} welcomeBack={params.get("welcome") === "back"} />;
}

function Profile({
  user,
  library,
  reload,
  toast,
  welcomeBack,
}: {
  user: { id: string; name: string };
  library: LibraryItemDTO[];
  reload: () => void;
  toast: ReturnType<typeof useToast>;
  welcomeBack: boolean;
}) {
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(user.name);
  const [title, setTitle] = useState("");
  const [emoji, setEmoji] = useState("");
  const [kind, setKind] = useState<"own" | "love">("own");
  const [busy, setBusy] = useState(false);

  const byTitle = new Map(library.map((l) => [l.title.toLowerCase(), l]));
  const own = library.filter((l) => l.kind === "own");
  const love = library.filter((l) => l.kind === "love");

  const add = async (item: { title: string; emoji?: string | null; category?: string | null; kind: "own" | "love" }) => {
    await api("POST", "/api/me/activities", item);
    reload();
  };
  const remove = async (id: string) => {
    await api("DELETE", `/api/me/activities/${id}`);
    reload();
  };
  const swap = async (item: LibraryItemDTO) => {
    await api("PATCH", `/api/me/activities/${item.id}`, { kind: item.kind === "own" ? "love" : "own" });
    reload();
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      {welcomeBack && (
        <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Welcome back, {user.name}! You&apos;re signed in on this device.</p>
      )}

      {/* Identity */}
      <div className="flex items-center gap-4">
        <Avatar name={user.name} seed={user.id} size="lg" />
        {editingName ? (
          <form
            className="flex flex-1 gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!name.trim()) return;
              await api("POST", "/api/me", { name: name.trim() });
              setEditingName(false);
              reload();
            }}
          >
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={40} className="max-w-xs" />
            <Button type="submit" size="md" className="h-11">
              <Check className="size-4" /> Save
            </Button>
          </form>
        ) : (
          <div className="flex-1">
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              {user.name}
              <button onClick={() => setEditingName(true)} className="rounded-full p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label="Edit name">
                <Pencil className="size-4" />
              </button>
            </h1>
            <p className="text-sm text-ink-500">Your activities show up as options whenever you join a hangout.</p>
          </div>
        )}
      </div>

      {/* Quick picks */}
      <Card className="mt-8 p-5">
        <h2 className="font-semibold">Quick add</h2>
        <p className="text-sm text-ink-500">Tap to add or remove. 🎒 means gear you own, ❤️ means things you love doing.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {QUICK_ACTIVITIES.map((q) => {
            const existing = byTitle.get(q.title.toLowerCase());
            return (
              <Chip
                key={q.title}
                active={!!existing}
                onClick={() => (existing ? remove(existing.id) : add(q))}
              >
                <span>{q.emoji}</span>
                {q.title}
                <span className="text-xs opacity-60">{q.kind === "own" ? "🎒" : "❤️"}</span>
              </Chip>
            );
          })}
        </div>

        <form
          className="mt-5 flex flex-col gap-2 border-t border-ink-100 pt-5 sm:flex-row sm:items-center"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!title.trim()) return;
            setBusy(true);
            try {
              await add({ title: title.trim(), emoji: emoji.trim() || null, kind });
              setTitle("");
              setEmoji("");
            } catch (err) {
              toast((err as Error).message, "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="flex gap-2 sm:flex-1">
            <Input value={emoji} onChange={(e) => setEmoji(e.target.value)} placeholder="🎯" maxLength={4} className="w-14! shrink-0 px-0! text-center" aria-label="Emoji" />
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add your own (e.g. Mahjong set)" maxLength={80} className="min-w-0 flex-1" />
          </div>
          <div className="flex gap-2">
            <div className="flex rounded-full bg-ink-100 p-1">
              {(["own", "love"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={clsx(
                    "h-9 rounded-full px-3 text-sm font-medium transition",
                    kind === k ? "bg-white text-ink-900 shadow-sm" : "text-ink-500",
                  )}
                >
                  {k === "own" ? "🎒 I own it" : "❤️ I love it"}
                </button>
              ))}
            </div>
            <Button type="submit" loading={busy} disabled={!title.trim()} className="h-11">
              <Plus className="size-4" /> Add
            </Button>
          </div>
        </form>
      </Card>

      {/* Lists */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <LibraryList title="🎒 Gear I own" items={own} onRemove={remove} onSwap={swap} empty="Paddles, games, a projector? Add what you can bring." />
        <LibraryList title="❤️ Things I love" items={love} onRemove={remove} onSwap={swap} empty="Hikes, karaoke, brunch… what are you always down for?" />
      </div>

      {/* Devices */}
      <Card className="mt-6 p-5">
        <h2 className="font-semibold">Use {APP_NAME} on another device</h2>
        <p className="mt-1 text-sm text-ink-500">
          Open your personal login link on your phone or laptop to sign in there too. Keep it private: anyone with the link can act as you.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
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
            <Link2 className="size-4" /> Copy my login link
          </Button>
          <Button
            variant="ghost"
            onClick={async () => {
              if (!confirm("Sign out on this device? You'll need your login link to get back in.")) return;
              await api("DELETE", "/api/me");
              reload();
            }}
          >
            <LogOut className="size-4" /> Sign out
          </Button>
        </div>
      </Card>
    </div>
  );
}

function LibraryList({
  title,
  items,
  onRemove,
  onSwap,
  empty,
}: {
  title: string;
  items: LibraryItemDTO[];
  onRemove: (id: string) => void;
  onSwap: (item: LibraryItemDTO) => void;
  empty: string;
}) {
  return (
    <Card className="p-5">
      <h2 className="font-semibold">{title}</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-ink-500">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-ink-100">
          {items.map((i) => (
            <li key={i.id} className="group flex items-center gap-3 py-2">
              <span className="flex size-9 items-center justify-center rounded-xl bg-ink-50 text-lg">{i.emoji || "✨"}</span>
              <span className="flex-1 text-sm font-medium">{i.title}</span>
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
          ))}
        </ul>
      )}
    </Card>
  );
}
