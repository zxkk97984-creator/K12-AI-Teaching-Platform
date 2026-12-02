import type {
  GalaxyChapter,
  GalaxyCourse,
  GalaxyData,
  GalaxyInterest,
  GalaxyKnowledgePoint,
  GalaxyLevel,
  GalaxyNextStep,
} from "../../../../src/features/experiences3d/protocol";
import type { GalaxyTheme } from "../themes";

export type StarVisualKind = "UNEXPLORED" | "READ" | "EMERGING" | "CONSISTENT" | "MISTAKE";

export type Vec3Tuple = readonly [number, number, number];

export type PlacedKnowledgePoint = {
  id: string;
  chapterId: string;
  courseId: string;
  point: GalaxyKnowledgePoint;
  orbitRadius: number;
  orbitSpeed: number;
  orbitTilt: number;
  initialPhase: number;
  moonRadius: number;
};

export type PlacedChapter = {
  chapter: GalaxyChapter;
  course: GalaxyCourse;
  armIndex: number;
  armColor: number;
  orderInCourse: number;
  position: Vec3Tuple;
  starRadius: number;
  recommended: boolean;
  moons: PlacedKnowledgePoint[];
};

export type PlacedCourse = {
  course: GalaxyCourse;
  armIndex: number;
  armAngle: number;
  color: number;
  chapters: PlacedChapter[];
};

export type PlacedNebula = {
  interest: GalaxyInterest;
  position: Vec3Tuple;
  color: number;
  radius: number;
  relatedChapterIds: string[];
  highlighted: boolean;
};

export type TimelineMilestone = {
  atMs: number;
  iso: string;
  chapterId: string;
  chapterTitle: string;
  kind: "READ" | "ANSWER";
};

export type GalaxyScope =
  | { mode: "focus" }
  | { mode: "all" }
  | { mode: "course"; courseId: string };

export type GuideStop = {
  chapterId: string;
  courseId: string;
  title: string;
  reason: string;
  kind: string;
};

export type SelectedGalaxyView = {
  data: GalaxyData;
  allCourses: GalaxyCourse[];
  focusedCourseIds: string[];
  hasOverflow: boolean;
  totalTeachingChapters: number;
  visibleChapters: number;
};

export type GalaxyLayout = {
  courses: PlacedCourse[];
  chapters: PlacedChapter[];
  chapterById: Map<string, PlacedChapter>;
  moonsById: Map<string, PlacedKnowledgePoint>;
  nebulae: PlacedNebula[];
  recommendedChapterId: string | null;
  recommendedStops: GuideStop[];
  interestMatchChapterIds: Set<string>;
  milestones: TimelineMilestone[];
  minTimeMs: number | null;
  maxTimeMs: number | null;
  outerRadius: number;
};

/** Deterministic FNV-1a 32-bit hash in [0, 1). */
export function hashUnit(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0) / 4294967296;
}

function parseMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

export function chapterVisualKind(
  chapter: GalaxyChapter,
  cutoffMs: number | null = null,
): StarVisualKind {
  const readMs = parseMs(chapter.read.first_at);
  const firstAnsMs = parseMs(chapter.first_at);
  const lastAnsMs = parseMs(chapter.last_at);

  const hasRead = chapter.read.events > 0 && (cutoffMs === null || (readMs !== null && readMs <= cutoffMs));
  const hasAnswer =
    chapter.answered > 0 && (cutoffMs === null || (firstAnsMs !== null && firstAnsMs <= cutoffMs));

  if (!hasRead && !hasAnswer) return "UNEXPLORED";
  if (!hasAnswer) return "READ";

  // During time-machine scrubbing before the final answer timestamp, show emerging progress.
  const reachedFinal = cutoffMs === null || lastAnsMs === null || lastAnsMs <= cutoffMs;
  if (reachedFinal) {
    if (chapter.open_mistakes > 0) return "MISTAKE";
    if (chapter.level === "CONSISTENT") return "CONSISTENT";
  }
  return "EMERGING";
}

export function pointVisualKind(
  point: GalaxyKnowledgePoint,
  cutoffMs: number | null = null,
): StarVisualKind {
  const firstMs = parseMs(point.first_at);
  const lastMs = parseMs(point.last_at);
  const hasAnswer =
    point.answered > 0 && (cutoffMs === null || (firstMs !== null && firstMs <= cutoffMs));
  if (!hasAnswer) return "UNEXPLORED";
  const reachedFinal = cutoffMs === null || lastMs === null || lastMs <= cutoffMs;
  if (reachedFinal) {
    if (point.open_mistakes > 0) return "MISTAKE";
    if (point.level === "CONSISTENT") return "CONSISTENT";
  }
  return "EMERGING";
}

export function visualKindLabel(kind: StarVisualKind): string {
  switch (kind) {
    case "UNEXPLORED":
      return "未探索";
    case "READ":
      return "已阅读";
    case "EMERGING":
      return "形成中";
    case "CONSISTENT":
      return "较一致";
    case "MISTAKE":
      return "待复习";
  }
}

export function levelLabel(level: GalaxyLevel): string {
  switch (level) {
    case "CONSISTENT":
      return "较一致";
    case "EMERGING":
      return "形成中";
    default:
      return "仍需观察";
  }
}

function matchNextStepItem(
  chapters: GalaxyChapter[],
  item: GalaxyNextStep["primary"] | undefined,
): string | null {
  if (!item) return null;
  const byId = new Set(chapters.map((c) => c.chapter_id));
  const actionChapter = item.action?.chapter_id;
  if (actionChapter && byId.has(actionChapter)) return actionChapter;
  const sourceChapter = item.source?.chapter_id;
  if (sourceChapter && byId.has(sourceChapter)) return sourceChapter;
  const quizId = item.action?.quiz_session_id;
  if (quizId) {
    const byQuiz = chapters.find((c) => c.latest_mistake_quiz_id === quizId);
    if (byQuiz) return byQuiz.chapter_id;
  }
  const key = (item.subject_key || "").toLowerCase();
  const title = (item.title || "").toLowerCase();
  for (const c of chapters) {
    if (key && (c.slug.toLowerCase() === key || c.chapter_id.toLowerCase() === key)) {
      return c.chapter_id;
    }
    if (
      c.knowledge_points.some(
        (kp) => kp.slug.toLowerCase() === key || (title && title.includes(kp.name.toLowerCase())),
      )
    ) {
      return c.chapter_id;
    }
    if (title && title.includes(c.title.toLowerCase())) {
      return c.chapter_id;
    }
  }
  return null;
}

function resolveRecommendations(
  courses: GalaxyCourse[],
  nextStep: GalaxyNextStep | null,
): {
  recommendedId: string | null;
  stops: GuideStop[];
  interestMatches: Set<string>;
} {
  const chapters = courses.flatMap((c) => c.chapters);
  const courseOfChapter = new Map<string, string>();
  const chapterMap = new Map<string, GalaxyChapter>();
  for (const course of courses) {
    for (const ch of course.chapters) {
      courseOfChapter.set(ch.chapter_id, course.course_id);
      chapterMap.set(ch.chapter_id, ch);
    }
  }

  const interestMatches = new Set<string>();
  const stops: GuideStop[] = [];
  const seen = new Set<string>();

  const pushStop = (chapterId: string | null, title: string, reason: string, kind: string) => {
    if (!chapterId || seen.has(chapterId)) return;
    const courseId = courseOfChapter.get(chapterId);
    if (!courseId) return;
    seen.add(chapterId);
    stops.push({ chapterId, courseId, title, reason, kind });
  };

  if (nextStep) {
    for (const item of [nextStep.primary, ...nextStep.alternatives]) {
      const hit = matchNextStepItem(chapters, item);
      if (item.kind === "INTEREST_MATCH" && hit) {
        interestMatches.add(hit);
      }
      if (hit) {
        pushStop(hit, item.title, item.reason, item.kind);
      }
    }
  }

  // Enrich guide queue with open-mistake stars, read-without-answers stars, and next unexplored stars
  // so clicking "下一站" repeatedly smoothly guides the student through meaningful stops.
  for (const ch of chapters) {
    if (ch.open_mistakes > 0) {
      pushStop(
        ch.chapter_id,
        `复习「${ch.title}」错题`,
        `本章有 ${ch.open_mistakes} 道错题尚未纠正，平息星震后即可升级点亮！`,
        "REVIEW_MISTAKE",
      );
    }
  }
  for (const ch of chapters) {
    if (ch.read.events > 0 && ch.answered === 0) {
      pushStop(
        ch.chapter_id,
        `巩固「${ch.title}」`,
        "你已读过这一章，做一组 AI 练习即可点亮它的蓝白光芒。",
        "PRACTICE_WEAK",
      );
    }
  }
  for (const course of courses) {
    const nextUnread = course.chapters.find((c) => c.read.events === 0 && c.answered === 0);
    if (nextUnread) {
      pushStop(
        nextUnread.chapter_id,
        `探索《${course.title}》· ${nextUnread.title}`,
        `这是《${course.title}》尚未探索的新章节星，点开即可向霜铃提问或开始阅读。`,
        "START_COURSE",
      );
    }
    if (stops.length >= 10) break;
  }

  if (stops.length === 0 && chapters[0]) {
    pushStop(chapters[0].chapter_id, chapters[0].title, "从这颗章节星开始你的探索吧！", "START_COURSE");
  }

  return {
    recommendedId: stops[0]?.chapterId ?? null,
    stops,
    interestMatches,
  };
}

/**
 * Filter non-teaching technical fixture courses (e.g. `T06 合成夹具课程（非教学）`)
 * whenever real teaching courses exist, then curate a focused 3-4 course sector
 * by default so real accounts with 80+ chapters look spacious, luminous, and uncluttered.
 */
export function selectGalaxyView(
  raw: GalaxyData,
  nextStep: GalaxyNextStep | null,
  scope: GalaxyScope,
): SelectedGalaxyView {
  const hasRealTeaching = raw.courses.some((c) =>
    c.chapters.some((ch) => !ch.is_test_fixture),
  );

  const cleanedCourses: GalaxyCourse[] = raw.courses
    .map((course) => ({
      ...course,
      chapters: hasRealTeaching
        ? course.chapters.filter(
            (ch) => !ch.is_test_fixture || ch.read.events > 0 || ch.answered > 0,
          )
        : course.chapters,
    }))
    .filter((course) => course.chapters.length > 0);

  const allCourses = cleanedCourses.length > 0 ? cleanedCourses : raw.courses;
  const totalTeachingChapters = allCourses.reduce((acc, c) => acc + c.chapters.length, 0);
  const { recommendedId, stops } = resolveRecommendations(allCourses, nextStep);
  const recommendedChapterIds = new Set(stops.slice(0, 4).map((s) => s.chapterId));
  const interestCourseIds = new Set<string>();
  const interestChapterIds = new Set(
    raw.memory.interests.flatMap((i) => i.related_chapter_ids),
  );
  for (const c of allCourses) {
    if (c.chapters.some((ch) => interestChapterIds.has(ch.chapter_id))) {
      interestCourseIds.add(c.course_id);
    }
  }

  const courseActivityScore = (course: GalaxyCourse): number => {
    let score = 0;
    if (course.chapters.some((ch) => ch.chapter_id === recommendedId)) score += 1000;
    if (course.chapters.some((ch) => ch.open_mistakes > 0)) score += 500;
    const answered = course.chapters.reduce((s, ch) => s + ch.answered, 0);
    const reads = course.chapters.reduce((s, ch) => s + ch.read.events, 0);
    score += Math.min(300, answered * 25 + reads * 18);
    if (course.chapters.some((ch) => recommendedChapterIds.has(ch.chapter_id))) score += 120;
    if (interestCourseIds.has(course.course_id)) score += 90;
    // Prefer crisp 3-8 chapter core AI courses over 20-chapter reference books in default overview
    if (course.chapters.length >= 2 && course.chapters.length <= 7) score += 45;
    else if (course.chapters.length <= 10) score += 20;
    return score;
  };

  const ranked = [...allCourses].sort((a, b) => courseActivityScore(b) - courseActivityScore(a));
  const hasOverflow = allCourses.length > 4 || totalTeachingChapters > 20;

  // Curated focus sector: 3-4 courses, max 6 chapters per long course so overview stays ~12-16 stars
  const focusedCourses: GalaxyCourse[] = [];
  if (!hasOverflow) {
    focusedCourses.push(...allCourses);
  } else {
    let starBudget = 16;
    for (const course of ranked) {
      if (focusedCourses.length >= 4) break;
      if (focusedCourses.length >= 3 && starBudget <= 2) break;
      const cap = Math.min(course.chapters.length, focusedCourses.length === 0 ? 6 : 5);
      const pickedChapters = selectCourseWindow(
        course.chapters,
        cap,
        recommendedId,
        interestChapterIds,
      );
      focusedCourses.push({ ...course, chapters: pickedChapters });
      starBudget -= pickedChapters.length;
    }
  }

  const focusedCourseIds = focusedCourses.map((c) => c.course_id);
  let visibleCourses: GalaxyCourse[];
  if (scope.mode === "course") {
    const found = allCourses.find((c) => c.course_id === scope.courseId);
    visibleCourses = found ? [found] : focusedCourses;
  } else if (scope.mode === "all") {
    visibleCourses = allCourses;
  } else {
    visibleCourses = focusedCourses;
  }

  const visibleChapters = visibleCourses.reduce((acc, c) => acc + c.chapters.length, 0);

  return {
    data: {
      ...raw,
      courses: visibleCourses,
      totals: {
        ...raw.totals,
        courses: allCourses.length,
        chapters: totalTeachingChapters,
      },
    },
    allCourses,
    focusedCourseIds,
    hasOverflow,
    totalTeachingChapters,
    visibleChapters,
  };
}

function selectCourseWindow(
  chapters: GalaxyChapter[],
  maxCount: number,
  recommendedId: string | null,
  interestChapterIds: Set<string>,
): GalaxyChapter[] {
  if (chapters.length <= maxCount) return chapters;
  const chosen = new Set<number>();

  // Anchor: recommended chapter, mistake chapters, active read/answered chapters, interest chapters
  chapters.forEach((ch, idx) => {
    if (
      ch.chapter_id === recommendedId ||
      ch.open_mistakes > 0 ||
      ch.answered > 0 ||
      ch.read.events > 0 ||
      interestChapterIds.has(ch.chapter_id)
    ) {
      chosen.add(idx);
    }
  });

  // Always include opening chapter and neighbors around the active frontier so spiral flows naturally
  chosen.add(0);
  const sortedAnchors = Array.from(chosen).sort((a, b) => a - b);
  const frontier = sortedAnchors[sortedAnchors.length - 1] ?? 0;
  for (let offset = 1; chosen.size < maxCount && offset < chapters.length; offset++) {
    if (frontier + offset < chapters.length) chosen.add(frontier + offset);
    if (chosen.size < maxCount && frontier - offset >= 0) chosen.add(frontier - offset);
  }

  return Array.from(chosen)
    .sort((a, b) => a - b)
    .slice(0, maxCount)
    .map((idx) => chapters[idx]);
}

export function computeGalaxyLayout(
  data: GalaxyData,
  nextStep: GalaxyNextStep | null,
  theme: GalaxyTheme,
): GalaxyLayout {
  const { recommendedId, stops, interestMatches } = resolveRecommendations(data.courses, nextStep);

  const courseCount = Math.max(data.courses.length, 1);
  const maxChaptersInCourse = Math.max(1, ...data.courses.map((c) => c.chapters.length));
  const isSingleCourseSpiral = data.courses.length === 1 && maxChaptersInCourse > 4;
  const isCrowded = data.courses.length > 5 || data.courses.reduce((s, c) => s + c.chapters.length, 0) > 24;

  const radialStep = isSingleCourseSpiral
    ? Math.max(1.85, Math.min(2.8, 28 / Math.max(maxChaptersInCourse, 6)))
    : isCrowded
      ? Math.max(4.4, Math.min(5.8, 42 / Math.max(maxChaptersInCourse, 4)))
      : Math.max(5.2, Math.min(7.4, 34 / Math.max(maxChaptersInCourse, 3)));
  const rStart = isSingleCourseSpiral ? 8.8 : isCrowded ? 12.2 : 10.6;
  const spiralTwist = isSingleCourseSpiral
    ? 0.56
    : courseCount <= 2
      ? 0.36
      : courseCount <= 4
        ? 0.29
        : 0.21;

  const placedCourses: PlacedCourse[] = [];
  const placedChapters: PlacedChapter[] = [];
  const chapterById = new Map<string, PlacedChapter>();
  const moonsById = new Map<string, PlacedKnowledgePoint>();
  let maxRadius = 26;

  data.courses.forEach((course, armIndex) => {
    const baseAngle = (armIndex / courseCount) * Math.PI * 2 + 0.35;
    const armColor = theme.armPalette[armIndex % theme.armPalette.length];
    const courseChapters: PlacedChapter[] = [];

    course.chapters.forEach((chapter, idx) => {
      const jitterR = (hashUnit(`${chapter.chapter_id}:r`) - 0.5) * (isCrowded ? 0.7 : 1.05);
      const jitterA = (hashUnit(`${chapter.chapter_id}:a`) - 0.5) * (isCrowded ? 0.08 : 0.14);
      const radius = rStart + idx * radialStep + jitterR;
      const angle = baseAngle + idx * spiralTwist + jitterA;
      const y =
        Math.sin(angle * 2.0 + armIndex * 1.1) * (isCrowded ? 2.1 : 1.6) +
        (hashUnit(`${chapter.chapter_id}:y`) - 0.5) * 1.3;

      const position: Vec3Tuple = [
        Math.cos(angle) * radius,
        y,
        Math.sin(angle) * radius,
      ];
      maxRadius = Math.max(maxRadius, radius + 6);

      const starRadius = chapter.open_mistakes > 0
        ? 0.94
        : chapter.level === "CONSISTENT"
          ? 0.98
          : chapter.level === "EMERGING"
            ? 0.86
            : chapter.read.events > 0
              ? 0.78
              : isCrowded
                ? 0.54
                : 0.62;

      const moons: PlacedKnowledgePoint[] = chapter.knowledge_points.map((point, kpIdx) => {
        const kpId = `${chapter.chapter_id}::${point.slug}`;
        const placed: PlacedKnowledgePoint = {
          id: kpId,
          chapterId: chapter.chapter_id,
          courseId: course.course_id,
          point,
          orbitRadius: 1.75 + kpIdx * 0.62,
          orbitSpeed: (kpIdx % 2 === 0 ? 1 : -1) * (0.28 + 0.08 / (kpIdx + 1)),
          orbitTilt: ((kpIdx % 3) - 1) * 0.24 + (hashUnit(`${kpId}:tilt`) - 0.5) * 0.14,
          initialPhase: hashUnit(`${kpId}:phase`) * Math.PI * 2,
          moonRadius: point.level === "CONSISTENT" ? 0.25 : point.open_mistakes > 0 ? 0.24 : 0.19,
        };
        moonsById.set(kpId, placed);
        return placed;
      });

      const placedChapter: PlacedChapter = {
        chapter,
        course,
        armIndex,
        armColor,
        orderInCourse: idx,
        position,
        starRadius,
        recommended: chapter.chapter_id === recommendedId,
        moons,
      };
      courseChapters.push(placedChapter);
      placedChapters.push(placedChapter);
      chapterById.set(chapter.chapter_id, placedChapter);
    });

    placedCourses.push({
      course,
      armIndex,
      armAngle: baseAngle,
      color: armColor,
      chapters: courseChapters,
    });
  });

  // Position interest nebulae in the outer galactic halo near their related chapters.
  const nebulaRing = maxRadius + 8;
  const interests = data.memory.interests;
  const nebulae: PlacedNebula[] = interests.map((interest, idx) => {
    const validRelated = interest.related_chapter_ids.filter((id) => chapterById.has(id));
    let angle = (idx / Math.max(interests.length, 1)) * Math.PI * 2 + 0.9;
    if (validRelated.length > 0) {
      let sx = 0;
      let sz = 0;
      for (const id of validRelated) {
        const ch = chapterById.get(id)!;
        sx += ch.position[0];
        sz += ch.position[2];
      }
      angle = Math.atan2(sz, sx) + (hashUnit(`${interest.id}:ang`) - 0.5) * 0.32;
    }
    const radius = nebulaRing + (idx % 2) * 4.5;
    const y = (idx % 2 === 0 ? 1 : -1) * (3.2 + hashUnit(`${interest.id}:y`) * 2.2);
    const highlighted = validRelated.some((id) => interestMatches.has(id));
    return {
      interest,
      position: [Math.cos(angle) * radius, y, Math.sin(angle) * radius],
      color: theme.nebulaPalette[idx % theme.nebulaPalette.length],
      radius: 4.8 + hashUnit(`${interest.id}:rad`) * 1.4,
      relatedChapterIds: validRelated,
      highlighted,
    };
  });

  // Collect chronological timeline milestones from real reading & answer timestamps.
  const milestones: TimelineMilestone[] = [];
  for (const placed of placedChapters) {
    const { chapter } = placed;
    const readMs = parseMs(chapter.read.first_at);
    if (readMs !== null && chapter.read.first_at) {
      milestones.push({
        atMs: readMs,
        iso: chapter.read.first_at,
        chapterId: chapter.chapter_id,
        chapterTitle: chapter.title,
        kind: "READ",
      });
    }
    const firstAnsMs = parseMs(chapter.first_at);
    if (firstAnsMs !== null && chapter.first_at) {
      milestones.push({
        atMs: firstAnsMs,
        iso: chapter.first_at,
        chapterId: chapter.chapter_id,
        chapterTitle: chapter.title,
        kind: "ANSWER",
      });
    }
    const lastAnsMs = parseMs(chapter.last_at);
    if (lastAnsMs !== null && chapter.last_at && lastAnsMs !== firstAnsMs) {
      milestones.push({
        atMs: lastAnsMs,
        iso: chapter.last_at,
        chapterId: chapter.chapter_id,
        chapterTitle: chapter.title,
        kind: "ANSWER",
      });
    }
  }
  milestones.sort((a, b) => a.atMs - b.atMs || a.chapterId.localeCompare(b.chapterId));

  return {
    courses: placedCourses,
    chapters: placedChapters,
    chapterById,
    moonsById,
    nebulae,
    recommendedChapterId: recommendedId,
    recommendedStops: stops,
    interestMatchChapterIds: interestMatches,
    milestones,
    minTimeMs: milestones[0]?.atMs ?? null,
    maxTimeMs: milestones[milestones.length - 1]?.atMs ?? null,
    outerRadius: nebulaRing + 10,
  };
}
