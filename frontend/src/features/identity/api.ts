import {
  clearReadCache,
  readCached,
  setCached,
  syncOwnerScope,
} from "../../shared/cache/readCache";
import type {
  AuthResponse,
  DemoLoginAccount,
  LoginRequest,
  MeResponse,
  PreferencesPatch,
  ProfilePatch,
} from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId: string | null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

type ErrorEnvelope = {
  error?: { code?: string; message?: string; request_id?: string };
};

function cookieValue(name: string): string | null {
  const prefix = `${name}=`;
  const item = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : null;
}

export async function ensureCsrfToken(): Promise<string> {
  const existing = cookieValue("sl_csrf");
  if (existing) return existing;
  const response = await fetch("/api/v1/auth/csrf", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (!response.ok)
    throw new ApiError(
      response.status,
      "CSRF_UNAVAILABLE",
      "无法建立会话保护",
      null,
    );
  const body = (await response.json()) as { csrf_token: string };
  return body.csrf_token;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: { authenticated?: boolean; mutation?: boolean } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (options.mutation) headers.set("X-CSRF-Token", await ensureCsrfToken());
  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
  });
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  if (!response.ok) {
    const envelope = (body ?? {}) as ErrorEnvelope;
    const error = new ApiError(
      response.status,
      envelope.error?.code ?? `HTTP_${response.status}`,
      envelope.error?.message ?? "请求失败",
      envelope.error?.request_id ?? null,
    );
    if (response.status === 401 && options.authenticated !== false) {
      window.dispatchEvent(
        new CustomEvent("identity:unauthorized", { detail: error }),
      );
    }
    throw error;
  }
  return body as T;
}

export async function login(input: LoginRequest): Promise<AuthResponse> {
  clearReadCache();
  return request<AuthResponse>(
    "/api/v1/auth/login",
    { method: "POST", body: JSON.stringify(input) },
    { authenticated: false, mutation: true },
  );
}

export async function getDemoLoginAccounts(signal: AbortSignal): Promise<DemoLoginAccount[]> {
  const accounts = await request<DemoLoginAccount[]>(
    "/api/v1/auth/demo-accounts",
    { signal, cache: "no-store" },
    { authenticated: false },
  );
  return Array.isArray(accounts) ? accounts : [];
}

export async function logout(): Promise<void> {
  await request<void>(
    "/api/v1/auth/logout",
    { method: "POST" },
    { mutation: true },
  );
  clearReadCache();
  window.dispatchEvent(new Event("identity:signed-out"));
}

async function fetchMeFromServer(options: { optional?: boolean } = {}): Promise<MeResponse> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);
  try {
    const me = await request<MeResponse | null>("/api/v1/me", {
      signal: controller.signal,
    }, { authenticated: !options.optional });
    if (!me || typeof me.user?.id !== "string" || me.user.id.length === 0) {
      throw new ApiError(
        502,
        "INVALID_ME_RESPONSE",
        "学习档案接口未返回有效数据，请确认后端 API 已连接。",
        null,
      );
    }
    syncOwnerScope(me);
    return me;
  } catch (reason) {
    if (controller.signal.aborted) {
      throw new ApiError(
        504,
        "ME_REQUEST_TIMEOUT",
        "读取学习档案超时，请检查网络或后端 API 后重试。",
        null,
      );
    }
    throw reason;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function getMe(
  options: { optional?: boolean; force?: boolean } = {},
): Promise<MeResponse> {
  if (options.optional) {
    return fetchMeFromServer(options);
  }
  return readCached("identity:me", () => fetchMeFromServer(options), {
    staleTimeMs: 60_000,
    maxAgeMs: 5 * 60_000,
    force: options.force,
  });
}

function updateCachedMe(updated: MeResponse): MeResponse {
  syncOwnerScope(updated);
  setCached("identity:me", updated, { staleTimeMs: 60_000, maxAgeMs: 5 * 60_000 });
  window.dispatchEvent(new CustomEvent("identity:updated", { detail: updated }));
  return updated;
}

export async function patchProfile(patch: ProfilePatch): Promise<MeResponse> {
  const updated = await request<MeResponse>(
    "/api/v1/me/profile",
    { method: "PATCH", body: JSON.stringify(patch) },
    { mutation: true },
  );
  return updateCachedMe(updated);
}

export async function patchPreferences(
  patch: PreferencesPatch,
): Promise<MeResponse> {
  const updated = await request<MeResponse>(
    "/api/v1/me/preferences",
    { method: "PATCH", body: JSON.stringify(patch) },
    { mutation: true },
  );
  return updateCachedMe(updated);
}

export async function uploadAvatar(file: File): Promise<MeResponse> {
  const updated = await request<MeResponse>(
    "/api/v1/me/avatar",
    { method: "PUT", body: file, headers: { "Content-Type": file.type } },
    { mutation: true },
  );
  return updateCachedMe(updated);
}

export async function deleteAvatar(): Promise<MeResponse> {
  const updated = await request<MeResponse>(
    "/api/v1/me/avatar",
    { method: "DELETE" },
    { mutation: true },
  );
  return updateCachedMe(updated);
}
