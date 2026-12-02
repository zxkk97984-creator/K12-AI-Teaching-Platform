import type { MeResponse } from "../../features/identity/types";

type CacheEntry<T = unknown> = {
  data: T;
  storedAt: number;
  staleAt: number;
  expiresAt: number;
};

export interface CacheOptions {
  /** Duration while cached value is considered fresh without background revalidation. */
  staleTimeMs?: number;
  /** Maximum duration a stale value may be shown while revalidating. */
  maxAgeMs?: number;
  /** Bypass freshness and force a network fetch. */
  force?: boolean;
}

const DEFAULT_STALE_MS = 20_000;
const DEFAULT_MAX_AGE_MS = 5 * 60_000;
const MAX_ENTRIES = 200;

const entries = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
let currentOwnerScope: string | null = null;
let listenersBound = false;

function ownerScopeOf(me: MeResponse | null | undefined): string | null {
  if (!me?.user?.id) return null;
  return `${me.user.id}:${me.profile?.stage ?? ""}:${me.profile?.grade ?? ""}:${me.user.role}`;
}

export function cacheOwnerKey(
  userId?: string | null,
  stage?: string | null,
  grade?: number | null,
): string {
  return `${userId ?? "anon"}:${stage ?? ""}:${grade ?? ""}`;
}

function pruneOverflow() {
  if (entries.size <= MAX_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of entries) {
    if (entry.expiresAt <= now) entries.delete(key);
  }
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
}

export function clearReadCache(): void {
  entries.clear();
  inflight.clear();
  currentOwnerScope = null;
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    entries.clear();
    inflight.clear();
    return;
  }
  for (const key of entries.keys()) {
    if (key.startsWith(prefix)) entries.delete(key);
  }
  for (const key of inflight.keys()) {
    if (key.startsWith(prefix)) inflight.delete(key);
  }
}

export function invalidatePrefixes(prefixes: readonly string[]): void {
  for (const prefix of prefixes) invalidateCache(prefix);
}

export function syncOwnerScope(me: MeResponse | null | undefined): void {
  const nextScope = ownerScopeOf(me);
  if (currentOwnerScope && nextScope && currentOwnerScope !== nextScope) {
    for (const key of entries.keys()) {
      if (key !== "identity:me") entries.delete(key);
    }
    for (const key of inflight.keys()) {
      if (key !== "identity:me") inflight.delete(key);
    }
  }
  currentOwnerScope = nextScope;
}

export function peekCached<T>(key: string): { data: T; fresh: boolean } | null {
  const entry = entries.get(key);
  if (!entry) return null;
  const now = Date.now();
  if (entry.expiresAt <= now) {
    entries.delete(key);
    return null;
  }
  return { data: entry.data as T, fresh: entry.staleAt > now };
}

export function setCached<T>(
  key: string,
  data: T,
  options: Pick<CacheOptions, "staleTimeMs" | "maxAgeMs"> = {},
): void {
  const now = Date.now();
  const staleTimeMs = options.staleTimeMs ?? DEFAULT_STALE_MS;
  const maxAgeMs = Math.max(staleTimeMs, options.maxAgeMs ?? DEFAULT_MAX_AGE_MS);
  entries.set(key, {
    data,
    storedAt: now,
    staleAt: now + staleTimeMs,
    expiresAt: now + maxAgeMs,
  });
  pruneOverflow();
}

export function readCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: CacheOptions = {},
): Promise<T> {
  const staleTimeMs = options.staleTimeMs ?? DEFAULT_STALE_MS;
  const maxAgeMs = Math.max(staleTimeMs, options.maxAgeMs ?? DEFAULT_MAX_AGE_MS);

  if (!options.force) {
    const cached = peekCached<T>(key);
    if (cached?.fresh) return Promise.resolve(cached.data);
  }

  const running = inflight.get(key);
  if (running && !options.force) return running as Promise<T>;

  let raw: Promise<T>;
  try {
    raw = Promise.resolve(fetcher());
  } catch (error) {
    return Promise.reject(error);
  }

  const promise = raw
    .then((data) => {
      setCached(key, data, { staleTimeMs, maxAgeMs });
      return data;
    })
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key);
    });

  inflight.set(key, promise);
  return promise;
}

export function prefetchCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: CacheOptions = {},
): void {
  const cached = peekCached<T>(key);
  if (cached?.fresh || inflight.has(key)) return;
  void readCached(key, fetcher, options).catch(() => {});
}

function bindGlobalInvalidation(): void {
  if (listenersBound || typeof window === "undefined") return;
  listenersBound = true;
  window.addEventListener("identity:signed-out", () => {
    clearReadCache();
  });
  window.addEventListener("identity:unauthorized", () => {
    clearReadCache();
  });
  window.addEventListener("identity:updated", (event: Event) => {
    const updated = (event as CustomEvent<MeResponse>).detail;
    if (updated?.user?.id) {
      syncOwnerScope(updated);
      setCached("identity:me", updated, { staleTimeMs: 60_000, maxAgeMs: 5 * 60_000 });
    }
  });
  window.addEventListener("learning:updated", () => {
    invalidatePrefixes([
      "workbench:",
      "next-step:",
      "practice:",
      "interactive:",
      "library:",
      "codelab:",
      "courses:",
    ]);
  });
  window.addEventListener("growth:memory-updated", () => {
    invalidateCache("growth:");
  });
}

bindGlobalInvalidation();
