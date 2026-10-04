import { afterEach, describe, expect, it, vi } from "vitest";
import { getChapter, getCourse, getReadingState, getSelfTestAnswer, postPageContext, postReadingEvent } from "../content/api";
import { contentUrl, createTicket, getResource } from "../resources/api";
import { completeInteractive, getInteractive, getInteractiveDocument, getInteractiveSession, interactiveAudioUrl, interactiveCoverUrl, listInteractive, listInteractiveHistory, saveInteractive, startInteractive, viewedInteractive } from "../interactive/api";
import { getAnimation, requestAnimationSpec } from "../animation/api";
import { addBookmark, getStudentContent, listCatalog, listLibrary, recordOpen, removeBookmark } from "./api";
vi.mock("../identity/api", async (original) => ({ ...await original<object>(), ensureCsrfToken: async () => "synthetic-csrf" }));
afterEach(() => vi.unstubAllGlobals());

function mockFetch() {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}", {status: 200, headers: {"Content-Type": "application/json"}}));
  vi.stubGlobal("fetch", fetch); return fetch;
}

describe("explicit library client access", () => {
  it("uses the same scope for resource metadata, playback, download and ticket issuance", async () => {
    const fetch = mockFetch();
    await getResource("resource", "library"); await createTicket("resource", "SOURCE", "library");
    expect(fetch.mock.calls.map((args) => args[0])).toEqual(["/api/v1/resources/resource?scope=library", "/api/v1/resources/resource/tickets?variant=SOURCE&scope=library"]);
    expect(contentUrl("resource", "SOURCE", "inline", "library")).toBe("/api/v1/resources/resource/content?variant=SOURCE&disposition=inline&scope=library");
    expect(contentUrl("resource", "PREVIEW", "attachment", "library")).toBe("/api/v1/resources/resource/content?variant=PREVIEW&disposition=attachment&scope=library");
  });
  it("scopes course revisions and personal reading events while retaining CSRF protection", async () => {
    const fetch = mockFetch();
    await getCourse("course", "library", "JUNIOR"); await getChapter("chapter", 2, "library", "JUNIOR");
    await getReadingState("chapter", 2, "library", "JUNIOR"); await getSelfTestAnswer("chapter", "revision", "Q01", undefined, "library");
    await postPageContext({chapter_id: "chapter", revision: 2}, "library");
    await postReadingEvent({chapter_id: "chapter", revision: 2, event_kind: "ENTER", client_event_id: "read-event"}, "library");
    expect(fetch.mock.calls.map((args) => args[0])).toEqual([
      "/api/v1/courses/course?stage=JUNIOR&scope=library", "/api/v1/chapters/chapter?revision=2&stage=JUNIOR&scope=library",
      "/api/v1/chapters/chapter/reading-state?revision=2&stage=JUNIOR&scope=library", "/api/v1/chapters/chapter/self-test-answers/Q01?revision_id=revision&scope=library",
      "/api/v1/content/page-context?scope=library", "/api/v1/reading-events?scope=library",
    ]);
    const init = fetch.mock.calls[5][1] as RequestInit;
    expect((init.headers as Headers).get("X-CSRF-Token")).toBe("synthetic-csrf");
    expect(init.credentials).toBe("same-origin");
  });
  it("opens cross-stage HTML and native content without widening the recommendation catalog", async () => {
    const fetch = mockFetch();
    await listLibrary({category:"ANIMATION", stage:"JUNIOR"}); await listCatalog();
    await getInteractive("html", undefined, "library"); await listInteractive(undefined, undefined, undefined, "library"); await startInteractive("html", false, "library");
    await getStudentContent(undefined, "library", "chain"); await getAnimation("anim", "library"); await requestAnimationSpec("anim", {values:[1,2]}, "library");
    const urls = fetch.mock.calls.map((args) => args[0]);
    expect(urls[0]).toBe("/api/v1/learning/library?category=ANIMATION&stage=JUNIOR&limit=100&offset=0");
    expect(urls[1]).toBe("/api/v1/learning/catalog");
    expect(urls.slice(2)).toEqual(["/api/v1/interactive/resources/html?scope=library", "/api/v1/interactive/resources?scope=library", "/api/v1/interactive/sessions?scope=library", "/api/v1/learning/student-content?scope=library&guided=chain", "/api/v1/animations/anim?scope=library", "/api/v1/animations/anim/spec?scope=library"]);
  });
  it("keeps an old learner session in library scope across reads, media and personal writes", async () => {
    const fetch = mockFetch();
    const signal = new AbortController().signal;
    await getInteractiveSession("old-learner-session", signal, "library");
    await getInteractiveDocument("old-learner-session", signal, "library");
    await listInteractiveHistory(signal, "library");
    await saveInteractive("old-learner-session", {base_revision: 2, event_id: "checkpoint", game_state: {step: 1}}, "library");
    await viewedInteractive("old-learner-session", {base_revision: 3, event_id: "viewed"}, "library");
    await completeInteractive("old-learner-session", {base_revision: 4, event_id: "complete", source: "USER_CONFIRMED"}, "library");
    expect(fetch.mock.calls.map((args) => args[0])).toEqual([
      "/api/v1/interactive/sessions/old-learner-session?scope=library",
      "/api/v1/interactive/sessions/old-learner-session/document?scope=library",
      "/api/v1/interactive/sessions?scope=library",
      "/api/v1/interactive/sessions/old-learner-session/checkpoint?scope=library",
      "/api/v1/interactive/sessions/old-learner-session/viewed?scope=library",
      "/api/v1/interactive/sessions/old-learner-session/complete?scope=library",
    ]);
    expect((fetch.mock.calls[0][1] as RequestInit).signal).toBe(signal);
    expect(interactiveAudioUrl("old-learner-session", "prompt one", "library")).toBe("/api/v1/interactive/sessions/old-learner-session/audio/prompt%20one?scope=library");
    expect(interactiveCoverUrl("low-stage-html", "library")).toBe("/api/v1/interactive/resources/low-stage-html/cover?scope=library");
    for (const [, init] of fetch.mock.calls.slice(3)) {
      expect((init?.headers as Headers).get("X-CSRF-Token")).toBe("synthetic-csrf");
      expect(init?.credentials).toBe("same-origin");
    }
  });
  it("keeps aggregate bookmark writes and open events authenticated in library scope", async () => {
    const fetch = mockFetch();
    await addBookmark("RESOURCE", "shared", "library"); await removeBookmark("RESOURCE", "shared", "library"); await recordOpen("RESOURCE", "shared", "stable-open-event", "library");
    expect(fetch.mock.calls.map((args) => args[0])).toEqual(["/api/v1/learning/bookshelf/RESOURCE/shared?scope=library", "/api/v1/learning/bookshelf/RESOURCE/shared?scope=library", "/api/v1/learning/open-events?scope=library"]);
    const init = fetch.mock.calls[2][1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({target_kind:"RESOURCE",target_id:"shared",client_event_id:"stable-open-event"});
    expect((init.headers as Headers).get("X-CSRF-Token")).toBe("synthetic-csrf");
  });
});
