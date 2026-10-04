import { beforeEach, describe, expect, it, vi } from "vitest";
import { startInteractive, type InteractiveSession } from "./api";
import { openInteractiveSession } from "./openSession";
vi.mock("./api", () => ({ startInteractive: vi.fn() }));
const previous: InteractiveSession = {id: "original-session", resource_id: "low-stage-html", revision_id: "original-revision", status: "ACTIVE", base_revision: 7, current_scene_id: "scene-two", game_state: {step: 3}, host_state: {playback_step: 2}, stage: "PRIMARY_LOWER", game_result: null, completion_source: null, created_at: null, updated_at: null, completed_at: null};
beforeEach(() => vi.mocked(startInteractive).mockReset());

describe("opening a shared HTML activity", () => {
  it("records library access with start(false) when reusing a legacy active session", async () => {
    const reused = {...previous, host_state: {...previous.host_state, _access_scope: "library"}};
    vi.mocked(startInteractive).mockResolvedValue(reused);
    expect(await openInteractiveSession("low-stage-html", previous, "library")).toEqual(reused);
    expect(startInteractive).toHaveBeenCalledWith("low-stage-html", false, "library");
    expect(reused.id).toBe(previous.id);
    expect(reused.game_state).toEqual(previous.game_state);
    expect(reused.base_revision).toBe(previous.base_revision);
    expect(reused.revision_id).toBe(previous.revision_id);
  });
  it.each(["COMPLETED", "ABANDONED"] as const)("keeps an explicitly requested %s record read-only", async (status) => {
    const record = {...previous, status};
    expect(await openInteractiveSession("low-stage-html", record, "library")).toBe(record);
    expect(startInteractive).not.toHaveBeenCalled();
  });
  it("rejects a different returned ID rather than substituting another activity's progress", async () => {
    vi.mocked(startInteractive).mockResolvedValue({...previous, id:"different-session"});
    await expect(openInteractiveSession("low-stage-html", previous, "library")).rejects.toThrow("活动记录已变化");
  });
  it("rejects an unrelated requested resource before starting any activity", async () => {
    await expect(openInteractiveSession("other-resource", previous, "library")).rejects.toThrow("这条记录不属于当前活动");
    expect(startInteractive).not.toHaveBeenCalled();
  });
  it("leaves ordinary active restores read-only and creates a first shared session only when needed", async () => {
    expect(await openInteractiveSession("low-stage-html", previous)).toBe(previous);
    expect(startInteractive).not.toHaveBeenCalled();
    vi.mocked(startInteractive).mockResolvedValue(previous);
    expect(await openInteractiveSession("low-stage-html", null, "library")).toBe(previous);
    expect(startInteractive).toHaveBeenCalledWith("low-stage-html", false, "library");
  });
});
