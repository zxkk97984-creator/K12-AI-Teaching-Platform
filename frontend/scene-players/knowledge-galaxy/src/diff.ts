import type { GalaxyData, GalaxyLevel } from "../../../src/features/experiences3d/protocol";

export type ChapterSnapshot = {
  read: boolean;
  level: GalaxyLevel;
  openMistakes: number;
  answered: number;
};

export type GalaxySnapshot = {
  version: 1;
  savedAt: string;
  chapters: Record<string, ChapterSnapshot>;
};

export type IgniteKind =
  | "MISTAKE_RESOLVED"
  | "UPGRADED_CONSISTENT"
  | "UPGRADED_EMERGING"
  | "NEWLY_READ";

export type IgniteEvent = {
  chapterId: string;
  chapterTitle: string;
  kind: IgniteKind;
  headline: string;
  detail: string;
};

const LEVEL_ORDER: Record<GalaxyLevel, number> = {
  INSUFFICIENT_EVIDENCE: 0,
  EMERGING: 1,
  CONSISTENT: 2,
};

const IGNITE_PRIORITY: Record<IgniteKind, number> = {
  MISTAKE_RESOLVED: 0,
  UPGRADED_CONSISTENT: 1,
  UPGRADED_EMERGING: 2,
  NEWLY_READ: 3,
};

export function createSnapshot(data: GalaxyData): GalaxySnapshot {
  const chapters: Record<string, ChapterSnapshot> = {};
  for (const course of data.courses) {
    for (const ch of course.chapters) {
      chapters[ch.chapter_id] = {
        read: ch.read.events > 0,
        level: ch.level,
        openMistakes: ch.open_mistakes,
        answered: ch.answered,
      };
    }
  }
  return { version: 1, savedAt: data.generated_at, chapters };
}

export function diffGalaxySnapshots(
  previous: GalaxySnapshot | null,
  current: GalaxyData,
): IgniteEvent[] {
  if (!previous) return [];
  const events: IgniteEvent[] = [];

  for (const course of current.courses) {
    for (const ch of course.chapters) {
      const prev = previous.chapters[ch.chapter_id];
      if (!prev) continue;

      if (prev.openMistakes > 0 && ch.open_mistakes < prev.openMistakes) {
        const cleared = prev.openMistakes - ch.open_mistakes;
        events.push({
          chapterId: ch.chapter_id,
          chapterTitle: ch.title,
          kind: "MISTAKE_RESOLVED",
          headline: `星震平息 · 「${ch.title}」已点亮`,
          detail:
            ch.open_mistakes === 0
              ? `成功纠正了 ${cleared} 道错题，这颗星重新恢复稳定光芒！`
              : `已纠正 ${cleared} 道错题，还剩 ${ch.open_mistakes} 道待巩固。`,
        });
        continue;
      }

      if (LEVEL_ORDER[ch.level] > LEVEL_ORDER[prev.level]) {
        if (ch.level === "CONSISTENT") {
          events.push({
            chapterId: ch.chapter_id,
            chapterTitle: ch.title,
            kind: "UPGRADED_CONSISTENT",
            headline: `恒星跃升 · 「${ch.title}」达到较一致`,
            detail: `累计真实作答 ${ch.answered} 次、答对 ${ch.correct} 次，恒星光环已点亮！`,
          });
        } else if (ch.level === "EMERGING") {
          events.push({
            chapterId: ch.chapter_id,
            chapterTitle: ch.title,
            kind: "UPGRADED_EMERGING",
            headline: `新星点燃 · 「${ch.title}」进入形成中`,
            detail: `完成了新的真实练习（累计 ${ch.answered} 次作答），蓝光正在汇聚。`,
          });
        }
        continue;
      }

      if (!prev.read && ch.read.events > 0) {
        events.push({
          chapterId: ch.chapter_id,
          chapterTitle: ch.title,
          kind: "NEWLY_READ",
          headline: `星火初亮 · 「${ch.title}」已阅读`,
          detail: "你打开了这一章，恒星已经点亮了温暖的金色微光。",
        });
      }
    }
  }

  events.sort((a, b) => IGNITE_PRIORITY[a.kind] - IGNITE_PRIORITY[b.kind]);
  return events;
}

export function loadSavedSnapshot(storageKey: string): GalaxySnapshot | null {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GalaxySnapshot>;
    if (parsed && parsed.version === 1 && parsed.chapters && typeof parsed.chapters === "object") {
      return parsed as GalaxySnapshot;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSnapshot(storageKey: string, snapshot: GalaxySnapshot): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(snapshot));
  } catch {
    // Storage quota or private mode: ignore silently.
  }
}
