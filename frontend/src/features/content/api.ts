import { ApiError, ensureCsrfToken } from "../identity/api";
import type {
  ChapterDetailDTO,
  CourseListDTO,
  CourseSummaryDTO,
  PageContextDTO,
  PageContextRequest,
  ReadingEventReceipt,
  ReadingEventRequest,
  ReadingStateDTO,
  SelfTestAnswerDTO,
  SelfTestQuestionDTO,
} from "./types";

import { scopedUrl, type AccessScope } from "../study/libraryNavigation";

const API_BASE = "/api/v1";

type ErrorEnvelope = { error?: { code?: string; message?: string; request_id?: string } };

/**
 * Content requests keep the T05 semantics (same-origin cookie, standard error
 * envelope, 401 informs the global identity listener) while the identity
 * request helper stays untouched in its own module.
 */
async function request<T>(
  path: string,
  init: RequestInit = {},
  options: { mutation?: boolean } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");
  if (options.mutation) headers.set("X-CSRF-Token", await ensureCsrfToken());
  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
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
    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent("identity:unauthorized", { detail: error }));
    }
    throw error;
  }
  return body as T;
}

export async function listCourses(): Promise<CourseListDTO> {
  return request<CourseListDTO>(`${API_BASE}/courses`);
}

export async function getCourse(courseId: string, scope?: AccessScope, stage?: string): Promise<CourseSummaryDTO> {
  return request<CourseSummaryDTO>(scopedUrl(`${API_BASE}/courses/${encodeURIComponent(courseId)}${stage ? `?stage=${encodeURIComponent(stage)}` : ""}`, scope));
}

export async function getChapter(
  chapterId: string,
  revision?: number,
  scope?: AccessScope,
  stage?: string,
): Promise<ChapterDetailDTO> {
  const params = new URLSearchParams();
  if (revision) params.set("revision", String(revision));
  if (stage) params.set("stage", stage);
  const suffix = params.size ? `?${params}` : "";
  return request<ChapterDetailDTO>(
    scopedUrl(`${API_BASE}/chapters/${encodeURIComponent(chapterId)}${suffix}`, scope),
  );
}

export async function getReadingState(
  chapterId: string,
  revision?: number,
  scope?: AccessScope,
  stage?: string,
): Promise<ReadingStateDTO | null> {
  const params = new URLSearchParams();
  if (revision) params.set("revision", String(revision));
  if (stage) params.set("stage", stage);
  const suffix = params.size ? `?${params}` : "";
  return request<ReadingStateDTO | null>(
    scopedUrl(`${API_BASE}/chapters/${encodeURIComponent(chapterId)}/reading-state${suffix}`, scope),
  );
}

export async function getSelfTestAnswer(
  chapterId: string, revisionId: string, questionId: SelfTestQuestionDTO["question_id"], signal?: AbortSignal, scope?: AccessScope,
): Promise<SelfTestAnswerDTO> {
  return request<SelfTestAnswerDTO>(
    scopedUrl(`${API_BASE}/chapters/${encodeURIComponent(chapterId)}/self-test-answers/${questionId}?revision_id=${encodeURIComponent(revisionId)}`, scope),
    { signal },
  );
}

export async function postPageContext(payload: PageContextRequest, scope?: AccessScope): Promise<PageContextDTO> {
  return request<PageContextDTO>(
    scopedUrl(`${API_BASE}/content/page-context`, scope),
    { method: "POST", body: JSON.stringify(payload) },
    { mutation: true },
  );
}

export async function postReadingEvent(
  payload: ReadingEventRequest,
  scope?: AccessScope,
): Promise<ReadingEventReceipt> {
  return request<ReadingEventReceipt>(
    scopedUrl(`${API_BASE}/reading-events`, scope),
    { method: "POST", body: JSON.stringify(payload) },
    { mutation: true },
  );
}
