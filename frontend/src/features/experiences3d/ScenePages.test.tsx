import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { AccountProvider } from "../identity/AccountContext";
import type { MeResponse } from "../identity/types";
import { SCENE_CHANNEL } from "./protocol";
import { ScenePlayerPage } from "./ScenePages";

const STUDENT_ME: MeResponse = {
  user: {
    id: "student-1",
    username: "student-1",
    role: "student",
    is_active: true,
  },
  profile: {
    stage: "JUNIOR",
    grade: 8,
    revision: 1,
    onboarding_completed: true,
  },
  preferences: {
    preferred_style: "AUTO",
    teacher_style: "AUTO",
    companion_pet_id: "shuangling",
    interests: [],
    proactive_guidance_enabled: true,
    voice_preference: "DISABLED",
    auto_read_replies: false,
    profile_revision: 1,
  },
};

function renderMuseumPlayer() {
  return render(
    <AccountProvider me={STUDENT_ME}>
      <MemoryRouter initialEntries={["/experiences-3d/computing-museum"]}>
        <Routes>
          <Route path="/experiences-3d/:sceneId" element={<ScenePlayerPage />} />
        </Routes>
      </MemoryRouter>
    </AccountProvider>,
  );
}

describe("ScenePlayerPage loading UI", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders a normal loading screen without a back button and updates with progress messages", () => {
    const { container } = renderMuseumPlayer();

    const loading = container.querySelector(".scene-player-loading");
    expect(loading).not.toBeNull();
    expect(screen.getByRole("status")).toBe(loading);
    expect(screen.getByRole("progressbar", { name: "正在加载计算机文明探索馆" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "计算机文明探索馆" })).toBeTruthy();
    expect(screen.getByText("正在加载 3D 场景，请稍候…")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /返回 3D 体验/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /返回 3D 体验/ })).toBeNull();

    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    expect(iframe.getAttribute("allow")).toContain("pointer-lock");
    const fakeWindow = {} as Window;
    Object.defineProperty(iframe, "contentWindow", { value: fakeWindow, configurable: true });

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: window.location.origin,
          source: fakeWindow,
          data: { channel: SCENE_CHANNEL, type: "progress", label: "正在布置六大历史展区…", progress: 0.52 },
        }),
      );
    });
    expect(screen.getByText("正在布置六大历史展区…")).toBeTruthy();
    const fill = container.querySelector(".scene-loading-bar-fill") as HTMLElement;
    expect(fill.style.transform).toBe("scaleX(0.52)");

    // Non-monotonic lower progress should not move the bar backward.
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: window.location.origin,
          source: fakeWindow,
          data: { channel: SCENE_CHANNEL, type: "progress", label: "最后的检查：互动装置与灯光…", progress: 0.3 },
        }),
      );
    });
    expect(screen.getByText("最后的检查：互动装置与灯光…")).toBeTruthy();
    expect(fill.style.transform).toBe("scaleX(0.52)");

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: window.location.origin,
          source: fakeWindow,
          data: { channel: SCENE_CHANNEL, type: "ready" },
        }),
      );
    });
    expect(container.querySelector(".scene-player-loading")).toBeNull();
  });

  it("still shows reload and return actions when the scene reports an error", () => {
    const { container } = renderMuseumPlayer();
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const fakeWindow = {} as Window;
    Object.defineProperty(iframe, "contentWindow", { value: fakeWindow, configurable: true });

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: window.location.origin,
          source: fakeWindow,
          data: { channel: SCENE_CHANNEL, type: "error", message: "WebGL 初始化失败" },
        }),
      );
    });

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "重新加载" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /返回 3D 体验/ })).toBeTruthy();
  });
});
