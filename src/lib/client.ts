"use client";

import useSWR from "swr";
import type { MeDTO } from "@/lib/types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

export const fetcher = <T,>(url: string) => api<T>("GET", url);

export function useMe() {
  const { data, error, isLoading, mutate } = useSWR<MeDTO>("/api/me", fetcher, { revalidateOnFocus: false });
  return {
    me: data,
    user: data?.user ?? null,
    library: data?.library ?? [],
    boardGames: data?.boardGames ?? [],
    restaurants: data?.restaurants ?? [],
    googleEnabled: data?.googleEnabled ?? false,
    bggApiEnabled: data?.bggApiEnabled ?? false,
    error,
    isLoading,
    mutate,
  };
}
