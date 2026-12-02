import "./style.css";
import {
  isSceneInit,
  SCENE_CHANNEL,
  type SceneAudience,
  type SceneEvent,
} from "../../../src/features/experiences3d/protocol";
import { GalaxyApp } from "./app";

const origin = window.location.origin;

function send(message: SceneEvent): void {
  if (window.parent !== window) {
    window.parent.postMessage(message, origin);
  }
}

function showFatal(message: string): void {
  document.getElementById("hud")?.classList.add("hidden");
  document.getElementById("loading")?.classList.remove("hidden");
  const title = document.getElementById("loading-title");
  const phase = document.getElementById("loading-phase");
  if (title) title.textContent = "无法进入我的知识星系";
  if (phase) phase.textContent = message;
}

function startApp(audience: SceneAudience, storageKey: string, embedded: boolean): void {
  const boot = async () => {
    const canvas = document.querySelector<HTMLCanvasElement>("#scene");
    if (!canvas) throw new Error("缺少 3D 画布。");

    const app = new GalaxyApp(canvas, audience, storageKey, embedded);
    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      app.dispose();
    };

    window.addEventListener("pagehide", () => dispose());
    document.querySelectorAll("[data-scene-exit]").forEach((button) => {
      button.addEventListener("click", () => {
        if (embedded) {
          disposed = true;
          app.sendExit();
        } else {
          window.history.back();
        }
      });
    });

    try {
      await app.boot();
      if (!disposed) app.sendReady();
    } catch (error) {
      dispose();
      throw error;
    }
  };

  void boot().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    showFatal(message);
    send({ channel: SCENE_CHANNEL, type: "error", message });
  });
}

function onInit(event: MessageEvent<unknown>): void {
  if (event.source !== window.parent || event.origin !== origin || !isSceneInit(event.data)) return;
  window.removeEventListener("message", onInit);
  startApp(event.data.audience, event.data.storageKey, true);
}

if (window.parent === window) {
  // Allow standalone direct preview with clearly badged Sample Galaxy.
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("audience");
  const audience: SceneAudience = raw === "primary" || raw === "high" ? raw : "middle";
  startApp(audience, "k12.3d:knowledge-galaxy:standalone:progress.v1", false);
} else {
  window.addEventListener("message", onInit);
}
