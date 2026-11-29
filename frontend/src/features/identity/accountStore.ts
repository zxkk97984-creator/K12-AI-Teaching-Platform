import { getMe } from "./api";
import type { MeResponse } from "./types";

/**
 * One authenticated profile shared by the app shell, settings and onboarding.
 * The shell keeps the current account while React Router swaps pages; pages
 * read it through AccountContext instead of issuing another `/me` request.
 * The cache is invalidated by sign-out, by a 401 event listener and whenever a
 * mutation returns a newer profile. Business data is never cached here.
 */
const FRESH_FOR_MS = 30_000;

let cached: MeResponse | null = null;
let cachedAt = 0;
let inflight: Promise<MeResponse> | null = null;
let version = 0;

export function accountSnapshot(): MeResponse | null {
  return cached && Date.now() - cachedAt < FRESH_FOR_MS ? cached : null;
}

export function storeAccount(me: MeResponse | null): void {
  cached = me;
  cachedAt = me ? Date.now() : 0;
  version += 1;
  inflight = null;
}

export function invalidateAccount(): void {
  storeAccount(null);
}

export function loadAccount(force = false): Promise<MeResponse> {
  const current = accountSnapshot();
  if (!force && current) return Promise.resolve(current);
  if (inflight) return inflight;
  const startVersion = version;
  const request = getMe().then((me) => {
    // A sign-out or a newer profile that arrived while this request was in
    // flight wins; a late response must not resurrect the previous account.
    if (version === startVersion) {
      cached = me;
      cachedAt = Date.now();
    }
    return me;
  });
  inflight = request;
  void request
    .finally(() => {
      if (inflight === request) inflight = null;
    })
    .catch(() => {});
  return request;
}

/** Test seam: forget the shared profile between cases. */
export function resetAccountStore(): void {
  cached = null;
  cachedAt = 0;
  version += 1;
  inflight = null;
}
