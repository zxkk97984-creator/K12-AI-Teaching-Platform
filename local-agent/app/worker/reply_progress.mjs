import { renameSync, writeFileSync } from "node:fs";

export const name = "k12-reply-progress";
export const inject = ["agents"];

// Each process observes one K12 invocation. Keep only the latest bounded snapshot.
export function apply(ctx, { sessionId, path, maxBytes }) {
  let attemptId;
  let text = "";
  let bytes = 0;
  let lastWrite = 0;
  let overLimit = false;
  const temp = path + ".tmp";

  function publish(frame, value) {
    try {
      writeFileSync(temp, JSON.stringify({
        attempt_id: frame.attemptId,
        revision: frame.revision,
        text: value,
      }));
      renameSync(temp, path);
      lastWrite = Date.now();
    } catch {
      // Progress is best effort. The SDK still owns the final result.
    }
  }

  ctx.on("agent/assistant-stream", ({ agent, frame }) => {
    if (agent.session.id !== sessionId) return;
    if (frame.type === "start") {
      attemptId = frame.attemptId;
      text = "";
      bytes = 0;
      overLimit = false;
      publish(frame, null);
      lastWrite = 0;
      return;
    }
    if (frame.attemptId !== attemptId || overLimit) return;
    if (frame.type === "end") {
      const committed = frame.outcome.kind === "committed"
        && frame.outcome.eventType === "assistant/message";
      publish(frame, committed ? text : null);
      return;
    }
    if (frame.type !== "chunk" || frame.chunk.type !== "text-delta") return;

    bytes += Buffer.byteLength(frame.chunk.text, "utf8");
    if (bytes > maxBytes) {
      text = "";
      overLimit = true;
      publish(frame, null);
      return;
    }
    text += frame.chunk.text;
    if (Date.now() - lastWrite >= 120) publish(frame, text);
  });
}
