"use client";

import type { ReactNode } from "react";
import { SWRConfig } from "swr";

export async function swrJsonFetcher<T = unknown>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(
      (data && typeof data === "object" && "error" in data && data.error) ||
        `Request failed (${res.status})`
    );
  }
  return data;
}

export function SWRProvider({ children }: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        fetcher: swrJsonFetcher,
        revalidateOnFocus: false,
        revalidateIfStale: true,
        dedupingInterval: 20000,
        keepPreviousData: true,
        errorRetryCount: 2,
      }}
    >
      {children}
    </SWRConfig>
  );
}
