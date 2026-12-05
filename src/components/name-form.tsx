"use client";

import { useState } from "react";
import { Button, Input } from "@/components/ui";
import { api } from "@/lib/client";

/** Minimal "who are you?" form. Creates a soft account (or uses a custom submit). */
export function NameForm({
  cta = "Continue",
  onDone,
  submit,
  autoFocus = true,
}: {
  cta?: string;
  onDone?: () => void;
  submit?: (name: string) => Promise<void>;
  autoFocus?: boolean;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        setError(null);
        try {
          if (submit) await submit(name.trim());
          else await api("POST", "/api/me", { name: name.trim() });
          onDone?.();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Input
        autoFocus={autoFocus}
        placeholder="Your first name"
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        aria-label="Your name"
        className="sm:flex-1"
      />
      <Button type="submit" size="lg" loading={busy} disabled={!name.trim()} className="h-11">
        {cta}
      </Button>
      {error && <p className="text-sm text-red-600 sm:basis-full">{error}</p>}
    </form>
  );
}
