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

async function fetchOnce<T>(method: string, url: string, body?: unknown, timeoutMs = 15_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`);
    return data as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(504, "Request timed out — please try again.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function isTransient(err: unknown): boolean {
  if (err instanceof ApiError) return err.status >= 502 && err.status <= 504;
  return err instanceof TypeError; // network error
}

export async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  const isRead = method.toUpperCase() === "GET";
  try {
    return await fetchOnce<T>(method, url, body, isRead ? 15_000 : 20_000);
  } catch (err) {
    // Automatically retry idempotent GET reads once on transient gateway/network blips.
    if (isRead && isTransient(err)) {
      await new Promise((r) => setTimeout(r, 400));
      return await fetchOnce<T>(method, url, body, 15_000);
    }
    throw err;
  }
}

export const fetcher = <T,>(url: string) => api<T>("GET", url);

export function useMe() {
  const { data, error, isLoading, mutate } = useSWR<MeDTO>("/api/me", fetcher, {
    revalidateOnFocus: false,
    keepPreviousData: true,
    errorRetryCount: 2,
    errorRetryInterval: 1500,
  });
  return {
    me: data,
    user: data?.user ?? null,
    library: data?.library ?? [],
    boardGames: data?.boardGames ?? [],
    restaurants: data?.restaurants ?? [],
    googleEnabled: data?.googleEnabled ?? false,
    bggApiEnabled: data?.bggApiEnabled ?? false,
    isAdmin: data?.isAdmin ?? false,
    error,
    isLoading,
    mutate,
  };
}
