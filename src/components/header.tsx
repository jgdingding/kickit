"use client";

import clsx from "clsx";
import { Compass, HelpCircle, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";
import { useMe } from "@/lib/client";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight text-ink-900">
      <span className="flex size-8 items-center justify-center rounded-xl bg-brand-500 text-lg shadow-sm">🤙</span>
      <span className="text-lg">{APP_NAME}</span>
    </Link>
  );
}

export function HeaderFallback() {
  return (
    <header className="sticky top-0 z-40 border-b border-ink-200/70 bg-ink-50/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center px-4 sm:px-6">
        <Logo />
      </div>
    </header>
  );
}

export function Header() {
  const pathname = usePathname();
  const { user } = useMe();

  const navLink = (href: string, label: string, icon: React.ReactNode) => (
    <Link
      href={href}
      className={clsx(
        "flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition",
        pathname.startsWith(href) ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
      )}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </Link>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-ink-200/70 bg-ink-50/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-1">
          {navLink("/discover", "Discover", <Compass className="size-4" />)}
          {navLink("/how-it-works", "How it works", <HelpCircle className="size-4" />)}
          <Link
            href="/new"
            className="flex h-9 items-center gap-1.5 rounded-full bg-brand-500 px-3 text-sm font-medium text-white shadow-sm transition hover:bg-brand-600"
          >
            <Plus className="size-4" />
            <span className="hidden sm:inline">New hangout</span>
          </Link>
          <Link
            href="/me"
            className={clsx(
              "ml-1 flex h-9 items-center gap-2 rounded-full pl-1 pr-1 text-sm font-medium transition sm:pr-3",
              pathname.startsWith("/me") ? "bg-ink-200" : "hover:bg-ink-100",
            )}
            aria-label="My stuff"
          >
            {user ? (
              <Avatar name={user.name} seed={user.id} src={user.avatarUrl} size="sm" />
            ) : (
              <span className="flex size-7 items-center justify-center rounded-full bg-ink-200 text-xs">🙂</span>
            )}
            <span className="hidden max-w-28 truncate sm:inline">{user ? user.name : "My stuff"}</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
