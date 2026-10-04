import { scopedUrl, type AccessScope } from "../study/libraryNavigation";
import { ApiError, ensureCsrfToken } from "../identity/api";
import type { components as LearningComponents } from "../../shared/types/generated/learning";
import type { components as AdminComponents } from "../../shared/types/generated/admin";

export type InteractivePurpose = LearningComponents["schemas"]["InteractiveCatalogItemDTO"]["purpose"];
export type InteractiveScene = LearningComponents["schemas"]["SceneSpec"];
export type InteractivePrompt = LearningComponents["schemas"]["PromptSpec"];
export type InteractiveManifest = LearningComponents["schemas"]["InteractiveManifestV1"];
export type InteractiveItem = LearningComponents["schemas"]["InteractiveCatalogItemDTO"];
export type InteractiveSession = LearningComponents["schemas"]["InteractiveSessionDTO"];
export type InteractiveDetail = LearningComponents["schemas"]["InteractiveSessionDetailDTO"];

async function request<T>(path: string, init: RequestInit = {}, mutation = false): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (mutation) headers.set("X-CSRF-Token", await ensureCsrfToken());
  const response = await fetch(path, { ...init, credentials: "same-origin", headers });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof body?.detail === "string" ? body.detail : "请求失败";
    throw new ApiError(response.status, body?.error?.code ?? `HTTP_${response.status}`, body?.error?.message ?? detail, body?.error?.request_id ?? null);
  }
  return body as T;
}

// An unknown/lost response remains retryable with the queue's exact event ID.
async function persistRequest<T>(path: string, init: RequestInit, mutation = true): Promise<T> {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), 12000);
  try { return await request<T>(path, {...init, signal: abort.signal}, mutation); }
  catch (error) {
    if (abort.signal.aborted) throw new Error("保存超时，当前操作已保留，请重试保存。");
    throw error;
  } finally { window.clearTimeout(timer); }
}

export function listInteractive(purpose?: InteractivePurpose, q?: string, signal?: AbortSignal, scope?: AccessScope) {
  const params = new URLSearchParams();
  if (purpose) params.set("purpose", purpose);
  if (q?.trim()) params.set("q", q.trim());
  return request<LearningComponents["schemas"]["InteractiveCatalogDTO"]>(scopedUrl(`/api/v1/interactive/resources?${params}`, scope), { signal });
}
export const getInteractive = (id: string, signal?: AbortSignal, scope?: AccessScope) => request<LearningComponents["schemas"]["InteractiveContentDTO"]>(scopedUrl(`/api/v1/interactive/resources/${id}`, scope), { signal });
export const startInteractive = (id: string, restart = false, scope?: AccessScope) => request<InteractiveSession>(scopedUrl("/api/v1/interactive/sessions", scope), { method: "POST", body: JSON.stringify({ resource_id: id, restart }) }, true);
export const getInteractiveSession = (id: string, signal?: AbortSignal, scope?: AccessScope) => request<InteractiveDetail>(scopedUrl(`/api/v1/interactive/sessions/${id}`, scope), { signal });
export const getInteractiveDocument = (id: string, signal?: AbortSignal, scope?: AccessScope) => request<LearningComponents["schemas"]["InteractiveDocumentDTO"]>(scopedUrl(`/api/v1/interactive/sessions/${id}/document`, scope), { signal });
export const interactiveAudioUrl = (sessionId: string, promptId: string, scope?: AccessScope) => scopedUrl(`/api/v1/interactive/sessions/${sessionId}/audio/${encodeURIComponent(promptId)}`, scope);
export const interactiveCoverUrl = (resourceId: string, scope?: AccessScope) => scopedUrl(`/api/v1/interactive/resources/${resourceId}/cover`, scope);
export const listInteractiveHistory = (signal?: AbortSignal, scope?: AccessScope) => request<LearningComponents["schemas"]["InteractiveHistoryDTO"]>(scopedUrl("/api/v1/interactive/sessions", scope), { signal });
export const saveInteractive = (id: string, payload: { base_revision: number; event_id: string; scene_id?: string | null; game_state?: Record<string, unknown> | null; playback_step?: number }, scope?: AccessScope) => persistRequest<InteractiveSession>(scopedUrl(`/api/v1/interactive/sessions/${id}/checkpoint`, scope), { method: "PATCH", body: JSON.stringify(payload) }, true);
export const completeInteractive = (id: string, payload: { base_revision: number; event_id: string; scene_id?: string | null; game_state?: Record<string, unknown> | null; game_result?: Record<string, unknown>; source?: "SDK_REPORTED" | "USER_CONFIRMED" }, scope?: AccessScope) => persistRequest<InteractiveSession>(scopedUrl(`/api/v1/interactive/sessions/${id}/complete`, scope), { method: "POST", body: JSON.stringify(payload) }, true);

export const adminListInteractiveVersions = (id: string) => request<AdminComponents["schemas"]["InteractiveVersionsDTO"]>(`/api/v1/admin/resources/${id}/interactive-revisions`);
export const adminListInteractiveOverview = () => request<AdminComponents["schemas"]["InteractiveAdminListDTO"]>("/api/v1/admin/interactive/resources");
export const adminUploadInteractive = (id: string, file: File) => request<AdminComponents["schemas"]["InteractiveVersionDTO"]>(`/api/v1/admin/resources/${id}/interactive-revisions`, { method: "POST", body: file, headers: { "X-Filename": file.name, "Content-Type": file.type || "application/octet-stream" } }, true);
export const adminSaveInteractiveManifest = (id: string, revision: string, manifest: InteractiveManifest) => request(`/api/v1/admin/resources/${id}/interactive-revisions/${revision}`, { method: "PATCH", body: JSON.stringify(manifest) }, true);
export const adminActivateInteractive = (id: string, revision: string) => request(`/api/v1/admin/resources/${id}/interactive-revisions/${revision}/activate`, { method: "POST", body: "{}" }, true);
export const adminCloneInteractive = (id: string, revision: string) => request<AdminComponents["schemas"]["InteractiveVersionDTO"]>(`/api/v1/admin/resources/${id}/interactive-revisions/${revision}/clone`, { method: "POST", body: "{}" }, true);
export const adminPreviewInteractive = (id: string, revision: string) => request<AdminComponents["schemas"]["InteractivePreviewDTO"]>(`/api/v1/admin/resources/${id}/interactive-revisions/${revision}/preview`);
export const adminUploadPromptAudio = (id: string, revision: string, prompt: string, file: File) => request(`/api/v1/admin/resources/${id}/interactive-revisions/${revision}/audio/${prompt}`, { method: "PUT", body: file, headers: { "X-Filename": file.name, "Content-Type": file.type || "application/octet-stream" } }, true);

export const viewedInteractive = (id: string, payload: {base_revision: number; event_id: string}, scope?: AccessScope) => persistRequest<InteractiveSession>(scopedUrl(`/api/v1/interactive/sessions/${id}/viewed`, scope), {method: "POST", body: JSON.stringify(payload)}, true);
