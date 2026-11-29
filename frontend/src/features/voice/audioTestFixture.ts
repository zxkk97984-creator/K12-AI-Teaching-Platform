import { vi } from "vitest";

export const audioBlob = () => new Blob(["audio fixture"], { type: "audio/wav" });

export function installAudioFixture(startImmediately = true) {
  const players: FixtureAudio[] = [];
  const createUrl = vi.fn(() => "blob:test-audio");
  const revokeUrl = vi.fn();
  class FixtureAudio {
    playbackRate = 1;
    paused = true;
    ended = false;
    onplaying: (() => void) | null = null;
    onpause: (() => void) | null = null;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;

    constructor(public src: string) { players.push(this); }
    play = vi.fn(async () => {
      this.paused = false;
      if (startImmediately) this.onplaying?.();
    });
    pause = vi.fn(() => {
      this.paused = true;
      this.onpause?.();
    });
    finish() {
      this.ended = true;
      this.onended?.();
    }
  }

  vi.stubGlobal("Audio", FixtureAudio);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = createUrl;
    static revokeObjectURL = revokeUrl;
  });
  return { players, createUrl, revokeUrl };
}
