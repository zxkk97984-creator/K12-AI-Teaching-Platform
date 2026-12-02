import { describe, expect, it } from "vitest";
import { createSnapshot, diffGalaxySnapshots } from "../diff";
import { buildSampleGalaxy } from "../sample/sampleGalaxy";
import { themeFor } from "../themes";
import { chapterVisualKind, computeGalaxyLayout, selectGalaxyView } from "./layout";

describe("knowledge-galaxy layout & diff logic", () => {
  it("computes identical deterministic star coordinates across repeated runs", () => {
    const { galaxy, nextStep } = buildSampleGalaxy("middle");
    const theme = themeFor("middle");
    const a = computeGalaxyLayout(galaxy, nextStep, theme);
    const b = computeGalaxyLayout(galaxy, nextStep, theme);

    expect(a.courses.length).toBe(3);
    expect(a.chapters.length).toBe(11);
    expect(a.recommendedChapterId).toBe("sample-ai-ch3");
    expect(a.nebulae.length).toBe(3);
    expect(a.milestones.length).toBeGreaterThan(8);

    a.chapters.forEach((ch, idx) => {
      expect(ch.position).toEqual(b.chapters[idx].position);
    });
  });

  it("rewinds star visual states accurately along the growth timeline", () => {
    const { galaxy, nextStep } = buildSampleGalaxy("middle");
    const layout = computeGalaxyLayout(galaxy, nextStep, themeFor("middle"));
    const firstCh = layout.chapterById.get("sample-ai-ch1")!.chapter;

    // Before the very first timestamp, every star is unexplored.
    expect(chapterVisualKind(firstCh, layout.minTimeMs! - 60_000)).toBe("UNEXPLORED");
    // Right after read.first_at (before first_at answer), star is READ.
    const readMs = Date.parse(firstCh.read.first_at!);
    expect(chapterVisualKind(firstCh, readMs + 1000)).toBe("READ");
    // At current time (cutoff = null), star reaches CONSISTENT.
    expect(chapterVisualKind(firstCh, null)).toBe("CONSISTENT");
  });

  it("detects mistake resolution, level upgrades, and newly read chapters in priority order", () => {
    const { galaxy } = buildSampleGalaxy("middle");
    const before = createSnapshot(galaxy);

    const next = structuredClone(galaxy);
    // 1. Resolve open mistakes on sample-ai-ch3
    const ch3 = next.courses[0].chapters[2];
    ch3.open_mistakes = 0;
    ch3.level = "CONSISTENT";
    // 2. Newly read sample-py-ch4
    const chPy4 = next.courses[1].chapters[3];
    chPy4.read.events = 1;
    // 3. Upgrade sample-cs-ch2 from EMERGING to CONSISTENT
    const chCs2 = next.courses[2].chapters[1];
    chCs2.level = "CONSISTENT";
    chCs2.answered = 3;
    chCs2.correct = 3;

    const events = diffGalaxySnapshots(before, next);
    expect(events.map((e) => e.kind)).toEqual([
      "MISTAKE_RESOLVED",
      "UPGRADED_CONSISTENT",
      "NEWLY_READ",
    ]);
    expect(events[0].chapterId).toBe("sample-ai-ch3");
  });

  it("filters non-teaching fixture courses and curates a spacious core sector for large real curricula", () => {
    const { galaxy } = buildSampleGalaxy("middle");
    // Synthesize a 10-course / 84-chapter real-scale curriculum including a T06 technical fixture course
    const courses = Array.from({ length: 9 }, (_, cIdx) => ({
      course_id: `real-course-${cIdx}`,
      slug: `real-c-${cIdx}`,
      title: `真实课程 ${cIdx + 1}`,
      topic: "人工智能",
      textbook: true,
      chapters: Array.from({ length: cIdx < 3 ? 5 : 11 }, (_, chIdx) => ({
        chapter_id: `real-ch-${cIdx}-${chIdx}`,
        slug: `ch-${cIdx}-${chIdx}`,
        title: `第 ${chIdx + 1} 章 主题`,
        order_index: chIdx + 1,
        revision: 1,
        is_test_fixture: false,
        read: {
          events: cIdx === 0 && chIdx === 0 ? 4 : 0,
          first_at: cIdx === 0 && chIdx === 0 ? "2026-12-01T10:00:00Z" : null,
          last_at: cIdx === 0 && chIdx === 0 ? "2026-12-01T11:00:00Z" : null,
        },
        level: "INSUFFICIENT_EVIDENCE" as const,
        answered: 0,
        correct: 0,
        hints: 0,
        open_mistakes: 0,
        first_at: null,
        last_at: null,
        latest_mistake_quiz_id: null,
        latest_mistake_position: null,
        knowledge_points: [],
      })),
    }));
    courses.push({
      course_id: "t06-fixture",
      slug: "t06-technical",
      title: "T06 合成夹具课程（非教学）",
      topic: "测试",
      textbook: false,
      chapters: [
        {
          ...courses[0].chapters[0],
          chapter_id: "t06-ch-1",
          title: "合成样例",
          is_test_fixture: true,
          read: { events: 0, first_at: null, last_at: null },
        },
      ],
    });
    const bigGalaxy = { ...galaxy, courses };

    const focusView = selectGalaxyView(bigGalaxy, null, { mode: "focus" });
    expect(focusView.allCourses.some((c) => c.course_id === "t06-fixture")).toBe(false);
    expect(focusView.hasOverflow).toBe(true);
    expect(focusView.data.courses.length).toBeLessThanOrEqual(4);
    expect(focusView.visibleChapters).toBeLessThanOrEqual(18);
    // Active read chapter is guaranteed inside focus sector
    expect(
      focusView.data.courses.some((c) => c.chapters.some((ch) => ch.chapter_id === "real-ch-0-0")),
    ).toBe(true);

    const layout = computeGalaxyLayout(focusView.data, null, themeFor("middle"));
    expect(layout.recommendedStops.length).toBeGreaterThanOrEqual(2);
    expect(layout.recommendedStops[0].chapterId).toBe("real-ch-0-0");

    // Single-course mode reveals all 11 chapters of a long textbook cleanly
    const singleCourseView = selectGalaxyView(bigGalaxy, null, {
      mode: "course",
      courseId: "real-course-5",
    });
    expect(singleCourseView.data.courses).toHaveLength(1);
    expect(singleCourseView.visibleChapters).toBe(11);
  });
});
