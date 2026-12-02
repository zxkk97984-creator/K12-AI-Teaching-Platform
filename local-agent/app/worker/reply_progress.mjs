import { appendFileSync, renameSync, writeFileSync } from "node:fs";

export const name = "k12-reply-progress";
export const inject = ["agents"];

/**
 * Incremental JSON scanner that counts completed objects inside the top-level
 * `"questions": [...]` array without storing or exposing any question content.
 */
export function createQuizProgressTracker(maxQuestions = null) {
  const limit = Number.isInteger(maxQuestions) && maxQuestions > 0 ? maxQuestions : null;
  let started = false;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let expectKey = false;
  let capturingKey = false;
  let keyBuf = "";
  let keyOverflow = false;
  let pendingQuestions = 0; // 0=none, 1=saw "questions" key, 2=saw colon
  let inQuestionsArray = false;
  let inQuestionObject = false;
  let completed = 0;

  function reset() {
    started = false;
    depth = 0;
    inString = false;
    escaped = false;
    expectKey = false;
    capturingKey = false;
    keyBuf = "";
    keyOverflow = false;
    pendingQuestions = 0;
    inQuestionsArray = false;
    inQuestionObject = false;
    completed = 0;
  }

  function feed(chunk) {
    if (typeof chunk !== "string" || !chunk) return completed;
    for (let i = 0; i < chunk.length; i += 1) {
      const ch = chunk[i];
      if (!started) {
        if (ch === "{") {
          started = true;
          depth = 1;
          expectKey = true;
        }
        continue;
      }

      if (inString) {
        if (escaped) {
          if (capturingKey && !keyOverflow) {
            if (keyBuf.length < 48) keyBuf += ch;
            else keyOverflow = true;
          }
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          if (capturingKey && !keyOverflow) {
            if (keyBuf.length < 48) keyBuf += ch;
            else keyOverflow = true;
          }
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inString = false;
          if (capturingKey) {
            capturingKey = false;
            if (!keyOverflow) {
              try {
                if (JSON.parse(`"${keyBuf}"`) === "questions") {
                  pendingQuestions = 1;
                }
              } catch {
                // Ignore malformed partial keys.
              }
            }
            keyBuf = "";
            keyOverflow = false;
          }
          continue;
        }
        if (capturingKey && !keyOverflow) {
          if (keyBuf.length < 48) keyBuf += ch;
          else keyOverflow = true;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
        if (depth === 1 && expectKey) {
          capturingKey = true;
          keyBuf = "";
          keyOverflow = false;
          expectKey = false;
        } else if (pendingQuestions === 2) {
          pendingQuestions = 0;
        }
        continue;
      }

      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
        continue;
      }

      if (pendingQuestions === 1) {
        pendingQuestions = ch === ":" ? 2 : 0;
        if (pendingQuestions === 2) continue;
      } else if (pendingQuestions === 2) {
        if (ch === "[") {
          depth += 1;
          inQuestionsArray = true;
          pendingQuestions = 0;
          continue;
        }
        pendingQuestions = 0;
      }

      if (ch === "{") {
        if (inQuestionsArray && depth === 2) {
          inQuestionObject = true;
        }
        depth += 1;
      } else if (ch === "[") {
        depth += 1;
      } else if (ch === "}") {
        if (inQuestionsArray && inQuestionObject && depth === 3) {
          completed += 1;
          if (limit !== null && completed > limit) completed = limit;
          inQuestionObject = false;
        }
        depth = Math.max(0, depth - 1);
      } else if (ch === "]") {
        if (inQuestionsArray && depth === 2) {
          inQuestionsArray = false;
          inQuestionObject = false;
        }
        depth = Math.max(0, depth - 1);
      } else if (ch === "," && depth === 1) {
        expectKey = true;
      }
    }
    return completed;
  }

  return {
    reset,
    feed,
    get completed() {
      return completed;
    },
  };
}

function classifyChunkPhase(chunk) {
  const type = typeof chunk?.type === "string" ? chunk.type : "";
  if (type === "text-delta") return "writing";
  if (type.includes("reason") || type.includes("think")) return "thinking";
  if (type === "block-start") {
    const blockType = typeof chunk?.block?.type === "string"
      ? chunk.block.type
      : typeof chunk?.blockType === "string"
        ? chunk.blockType
        : "";
    if (blockType === "text") return "writing";
    if (blockType.includes("reason") || blockType.includes("think")) return "thinking";
  }
  return null;
}

// Each process observes one K12 invocation. Keep only the latest bounded snapshot.
export function apply(
  ctx,
  { sessionId, path, maxBytes, mode = "reply", maxQuestions = null, streamPath = null },
) {
  let attemptId;
  let text = "";
  let bytes = 0;
  let lastWrite = 0;
  let overLimit = false;
  let quizPhase = "thinking";
  let lastPublishedCount = -1;
  let lastPublishedPhase = null;
  const quizTracker = mode === "quiz" ? createQuizProgressTracker(maxQuestions) : null;
  const temp = path + ".tmp";

  function appendStream(event) {
    if (!streamPath) return;
    try {
      appendFileSync(streamPath, JSON.stringify(event) + "\n");
    } catch {
      // Progress is best effort. The SDK still owns the final result.
    }
  }

  function publishSnapshot(payload) {
    try {
      writeFileSync(temp, JSON.stringify(payload));
      try {
        renameSync(temp, path);
      } catch (err) {
        if (err && (err.code === "EPERM" || err.code === "EBUSY")) {
          // Retry once on transient Windows reader lock.
          try {
            renameSync(temp, path);
          } catch {
            // Best effort; NDJSON stream already carries live deltas.
          }
        }
      }
      lastWrite = Date.now();
    } catch {
      // Progress is best effort. The SDK still owns the final result.
    }
  }

  function publishReply(frame, value) {
    publishSnapshot({
      attempt_id: frame.attemptId,
      revision: frame.revision,
      text: value,
    });
  }

  function publishQuiz(frame, phase, completedQuestions) {
    lastPublishedPhase = phase;
    lastPublishedCount = completedQuestions;
    publishSnapshot({
      attempt_id: frame.attemptId,
      revision: frame.revision,
      phase,
      completed_questions: completedQuestions,
    });
  }

  ctx.on("agent/assistant-stream", ({ agent, frame }) => {
    if (agent.session.id !== sessionId) return;

    if (mode === "quiz") {
      if (frame.type === "start") {
        attemptId = frame.attemptId;
        quizPhase = "thinking";
        quizTracker.reset();
        publishQuiz(frame, quizPhase, 0);
        return;
      }
      if (frame.attemptId !== attemptId) return;
      if (frame.type === "end") {
        const committed = frame.outcome.kind === "committed"
          && frame.outcome.eventType === "assistant/message";
        if (committed) {
          publishQuiz(frame, "validating", quizTracker.completed);
        } else {
          quizPhase = "thinking";
          quizTracker.reset();
          publishQuiz(frame, quizPhase, 0);
        }
        return;
      }
      if (frame.type !== "chunk") return;
      const chunkPhase = classifyChunkPhase(frame.chunk);
      if (chunkPhase === "writing") {
        quizPhase = "writing";
      } else if (chunkPhase === "thinking" && quizPhase !== "writing") {
        quizPhase = "thinking";
      }
      if (frame.chunk?.type === "text-delta" && typeof frame.chunk.text === "string") {
        quizTracker.feed(frame.chunk.text);
      }
      const count = quizTracker.completed;
      if (
        quizPhase !== lastPublishedPhase
        || count !== lastPublishedCount
        || Date.now() - lastWrite >= 250
      ) {
        publishQuiz(frame, quizPhase, count);
      }
      return;
    }

    if (frame.type === "start") {
      attemptId = frame.attemptId;
      text = "";
      bytes = 0;
      overLimit = false;
      appendStream({ t: "start", a: frame.attemptId, r: frame.revision });
      publishReply(frame, null);
      lastWrite = 0;
      return;
    }
    if (frame.attemptId !== attemptId || overLimit) return;
    if (frame.type === "end") {
      const committed = frame.outcome.kind === "committed"
        && frame.outcome.eventType === "assistant/message";
      appendStream({ t: "end", a: frame.attemptId, r: frame.revision, c: committed });
      publishReply(frame, committed ? text : null);
      return;
    }
    if (frame.type !== "chunk" || frame.chunk?.type !== "text-delta" || typeof frame.chunk.text !== "string") return;

    bytes += Buffer.byteLength(frame.chunk.text, "utf8");
    if (bytes > maxBytes) {
      text = "";
      overLimit = true;
      appendStream({ t: "overflow", a: frame.attemptId, r: frame.revision });
      publishReply(frame, null);
      return;
    }
    text += frame.chunk.text;
    appendStream({ t: "delta", a: frame.attemptId, r: frame.revision, d: frame.chunk.text });
    if (Date.now() - lastWrite >= 50) publishReply(frame, text);
  });
}
