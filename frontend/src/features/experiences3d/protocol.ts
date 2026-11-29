export const SCENE_CHANNEL = "k12-3d-scene";

export type SceneAudience = "primary" | "middle" | "high";

export type SceneInit = {
  channel: typeof SCENE_CHANNEL;
  type: "init";
  audience: SceneAudience;
  storageKey: string;
};

export type SceneEvent =
  | { channel: typeof SCENE_CHANNEL; type: "ready" | "exit" }
  | { channel: typeof SCENE_CHANNEL; type: "error"; message: string };

export function isSceneInit(data: unknown): data is SceneInit {
  if (!data || typeof data !== "object") return false;
  const message = data as Partial<SceneInit>;
  return message.channel === SCENE_CHANNEL && message.type === "init" &&
    (message.audience === "primary" || message.audience === "middle" || message.audience === "high") &&
    typeof message.storageKey === "string" && message.storageKey.startsWith("k12.3d:");
}
