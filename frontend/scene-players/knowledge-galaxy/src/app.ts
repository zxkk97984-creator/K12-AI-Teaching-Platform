import * as THREE from "three";
import {
  SCENE_CHANNEL,
  type GalaxyData,
  type GalaxyNextStep,
  type QuizJobUpdate,
  type SceneAudience,
  type TtsStateUpdate,
  type TutorRunUpdate,
} from "../../../src/features/experiences3d/protocol";
import { ShuanglingShip } from "./actors/Shuangling";
import { GalaxyBridge } from "./bridge";
import { GalaxyAudio } from "./core/Audio";
import { GalaxyEngine } from "./core/Engine";
import {
  createFlareTexture,
  createGlowTexture,
  createNebulaTexture,
  createSparkleTexture,
  createStarDotTexture,
  createStarSurfaceTexture,
  createStarquakeTexture,
} from "./core/textures";
import {
  createSnapshot,
  diffGalaxySnapshots,
  loadSavedSnapshot,
  saveSnapshot,
  type IgniteEvent,
} from "./diff";
import { GalaxyEffects } from "./fx/Effects";
import { GalaxyBackground } from "./galaxy/Background";
import {
  chapterVisualKind,
  computeGalaxyLayout,
  levelLabel,
  pointVisualKind,
  selectGalaxyView,
  visualKindLabel,
  type GalaxyLayout,
  type GalaxyScope,
  type PlacedChapter,
  type PlacedNebula,
  type SelectedGalaxyView,
} from "./galaxy/layout";
import {
  GalaxyStarSystems,
  type HitTarget,
  type ProjectedLabel,
  type StarTextures,
} from "./galaxy/StarSystems";
import { buildSampleGalaxy } from "./sample/sampleGalaxy";
import { themeFor, type GalaxyTheme } from "./themes";

const KIND_LABELS: Record<string, string> = {
  CONTINUE_LESSON: "继续本课",
  REVIEW_MISTAKE: "错题复习",
  PRACTICE_WEAK: "巩固练习",
  CONTINUE_COURSE: "课程续学",
  START_COURSE: "从这里启航",
  INTEREST_MATCH: "兴趣关联",
  NO_CONTENT: "暂无内容",
  ALL_IGNORED: "已忽略建议",
};

const CREDIBILITY_LABELS: Record<string, string> = {
  CONFIRMED: "已确认记忆",
  STATED: "学生明说",
  INFERRED: "AI 推断",
  UNKNOWN: "历史记忆",
};

type CachedTutorReply = {
  text: string;
  followup: string | null;
  messageId: string | null;
};

type CachedLabelNode = {
  node: HTMLButtonElement;
  badge: HTMLSpanElement;
  appearance: string;
  width: number;
  height: number;
  lastTransform: string;
  visible: boolean;
};

function formatShortDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes(),
  ).padStart(2, "0")}`;
}

function isActiveJobStatus(status: string): boolean {
  return status === "QUEUED" || status === "RUNNING";
}

function isFailedJobStatus(status: string): boolean {
  return status === "FAILED" || status === "REJECTED";
}

function formatReadableReply(markdown: string, followup?: string | null): string {
  const cleaned = markdown
    .replace(/\r\n/g, "\n")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const follow = followup?.trim();
  if (follow && !cleaned.includes(follow)) {
    return cleaned ? `${cleaned}\n\n想一想：${follow}` : `想一想：${follow}`;
  }
  return cleaned;
}

export class GalaxyApp {
  private readonly theme: GalaxyTheme;
  private readonly engine: GalaxyEngine;
  private readonly audio: GalaxyAudio;
  private readonly bridge: GalaxyBridge;
  private readonly textures: StarTextures;
  private readonly effects: GalaxyEffects;
  private readonly shuangling: ShuanglingShip;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();

  private background: GalaxyBackground | null = null;
  private starSystems: GalaxyStarSystems | null = null;

  private realGalaxy: GalaxyData | null = null;
  private realNextStep: GalaxyNextStep | null = null;
  private rawActiveGalaxy: GalaxyData | null = null;
  private activeView: SelectedGalaxyView | null = null;
  private activeGalaxy: GalaxyData | null = null;
  private activeNextStep: GalaxyNextStep | null = null;
  private layout: GalaxyLayout | null = null;
  private sampleMode = false;
  private scope: GalaxyScope = { mode: "focus" };
  private coursePickerExpanded = false;

  private selectedChapterId: string | null = null;
  private selectedKpSlug: string | null = null;

  // Persisted quiz generation jobs indexed by chapterId (newest per chapter)
  private readonly jobsByChapter = new Map<string, QuizJobUpdate>();
  private readonly seenActiveJobIds = new Set<string>();
  private readonly sessionReadyJobIds = new Set<string>();
  private readonly dismissedJobIds = new Set<string>();
  private localForgeError: { chapterId: string; message: string } | null = null;
  private sampleForgingChapterId: string | null = null;
  private sampleForgeTimer: number | null = null;

  // Live Shuangling Tutor & female TTS (`stella`) state
  private tutorRunning = false;
  private tutorChapterId: string | null = null;
  private readonly tutorReplyByChapter = new Map<string, CachedTutorReply>();
  private lastTtsMessageId: string | null = null;
  private ttsStatus: TtsStateUpdate["status"] | "idle" = "idle";
  private ttsStatusMessage = "";

  private lastIgnites: IgniteEvent[] = [];
  private timelinePlaying = false;
  private timelineProgress = 1; // 0..1
  private nextLabelUpdate = 0;
  private readonly labelNodes = new Map<string, CachedLabelNode>();
  private readonly toolbarResize: ResizeObserver;
  private disposed = false;

  // DOM references
  private readonly loadingEl = document.getElementById("loading")!;
  private readonly loadingPhaseEl = document.getElementById("loading-phase")!;
  private readonly hudEl = document.getElementById("hud")!;
  private readonly labelsLayerEl = document.getElementById("labels-layer")!;
  private readonly cardActionsEl = document.getElementById("card-actions")!;
  private readonly hudTitleEl = document.getElementById("hud-title")!;
  private readonly hudStageEl = document.getElementById("hud-stage")!;
  private readonly modeBadgeEl = document.getElementById("mode-badge")!;
  private readonly toggleModeBtn = document.getElementById("btn-toggle-mode") as HTMLButtonElement;
  private readonly activeJobsPillBtn = document.getElementById("active-jobs-pill") as HTMLButtonElement;
  private readonly statsEl = document.getElementById("hud-stats")!;
  private readonly audioBtn = document.getElementById("btn-audio") as HTMLButtonElement;
  private readonly igniteBannerEl = document.getElementById("ignite-banner")!;
  private readonly igniteHeadlineEl = document.getElementById("ignite-headline")!;
  private readonly igniteDetailEl = document.getElementById("ignite-detail")!;
  private readonly companionPanelEl = document.getElementById("companion-panel")!;
  private readonly companionDockEl = document.getElementById("companion-dock")!;
  private readonly companionNameEl = document.getElementById("companion-name")!;
  private readonly companionKindEl = document.getElementById("companion-kind")!;
  private readonly companionSpeechEl = document.getElementById("companion-speech")!;
  private readonly courseArmsEl = document.getElementById("course-arms")!;
  private readonly starCardEl = document.getElementById("star-card")!;
  private readonly cardCourseEl = document.getElementById("card-course")!;
  private readonly cardTitleEl = document.getElementById("card-title")!;
  private readonly cardStatePillEl = document.getElementById("card-state-pill")!;
  private readonly cardReadInfoEl = document.getElementById("card-read-info")!;
  private readonly cardSummaryEl = document.getElementById("card-summary")!;
  private readonly cardMistakeAlertEl = document.getElementById("card-mistake-alert")!;
  private readonly cardTelemetryEl = document.getElementById("card-telemetry")!;
  private readonly cardKpSectionEl = document.getElementById("card-kp-section")!;
  private readonly cardKpListEl = document.getElementById("card-kp-list")!;

  // Tutor + TTS DOM
  private readonly cardTutorEl = document.getElementById("card-tutor")!;
  private readonly tutorAutoTtsCheckbox = document.getElementById("tutor-auto-tts") as HTMLInputElement;
  private readonly tutorQuickPromptsEl = document.getElementById("tutor-quick-prompts")!;
  private readonly tutorFormEl = document.getElementById("tutor-form") as HTMLFormElement;
  private readonly tutorInputEl = document.getElementById("tutor-input") as HTMLInputElement;
  private readonly tutorSendBtn = document.getElementById("btn-tutor-send") as HTMLButtonElement;
  private readonly tutorReplyBoxEl = document.getElementById("tutor-reply-box")!;
  private readonly tutorReplyTextEl = document.getElementById("tutor-reply-text")!;
  private readonly tutorTtsStatusEl = document.getElementById("tutor-tts-status")!;
  private readonly tutorSpeakBtn = document.getElementById("btn-tutor-speak") as HTMLButtonElement;
  private readonly tutorStopTtsBtn = document.getElementById("btn-tutor-stop-tts") as HTMLButtonElement;
  private readonly tutorSettingsBtn = document.getElementById("btn-tutor-settings") as HTMLButtonElement;
  private readonly tutorCancelBtn = document.getElementById("btn-tutor-cancel") as HTMLButtonElement;

  // Forge progress DOM
  private readonly cardForgeEl = document.getElementById("card-forge")!;
  private readonly forgeSpinnerEl = document.getElementById("forge-spinner")!;
  private readonly forgeTitleEl = document.getElementById("forge-title")!;
  private readonly forgeCountEl = document.getElementById("forge-count")!;
  private readonly forgeProgressTrackEl = document.getElementById("forge-progress-track")!;
  private readonly forgeProgressFillEl = document.getElementById("forge-progress-fill")!;
  private readonly forgeDetailEl = document.getElementById("forge-detail")!;
  private readonly forgeOpenBtn = document.getElementById("btn-forge-open") as HTMLButtonElement;
  private readonly forgeRetryBtn = document.getElementById("btn-forge-retry") as HTMLButtonElement;
  private readonly forgeCancelBtn = document.getElementById("btn-forge-cancel") as HTMLButtonElement;

  private readonly reviewMistakeBtn = document.getElementById("btn-review-mistake") as HTMLButtonElement;
  private readonly forgeQuizBtn = document.getElementById("btn-forge-quiz") as HTMLButtonElement;
  private readonly openChapterBtn = document.getElementById("btn-open-chapter") as HTMLButtonElement;
  private readonly cardNoticeEl = document.getElementById("card-notice")!;
  private readonly timelinePlayBtn = document.getElementById("btn-timeline-play") as HTMLButtonElement;
  private readonly timelineSlider = document.getElementById("timeline-slider") as HTMLInputElement;
  private readonly timelineLabelEl = document.getElementById("timeline-label")!;
  private readonly legendPanelEl = document.getElementById("legend-panel")!;
  private readonly legendNoticeEl = document.getElementById("legend-notice")!;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly audience: SceneAudience,
    private readonly storageKey: string,
    embedded: boolean,
  ) {
    this.theme = themeFor(audience);
    document.body.classList.add(this.theme.cssClass);
    this.hudTitleEl.textContent = this.theme.sceneTitle;
    const toolbar = this.hudEl.querySelector<HTMLElement>(".hud-top")!;
    this.toolbarResize = new ResizeObserver(() => {
      this.hudEl.style.setProperty("--toolbar-bottom", `${Math.ceil(toolbar.getBoundingClientRect().bottom)}px`);
    });
    this.toolbarResize.observe(toolbar);
    this.hudStageEl.textContent = this.theme.stageBadge;
    this.companionNameEl.textContent = this.theme.companionName;

    this.engine = new GalaxyEngine(canvas, this.theme);
    this.audio = new GalaxyAudio();
    this.bridge = new GalaxyBridge(embedded);

    this.textures = {
      glow: createGlowTexture(128),
      flare: createFlareTexture(256),
      surface: createStarSurfaceTexture(256),
      quake: createStarquakeTexture(256),
      nebula: createNebulaTexture(512),
      starDot: createStarDotTexture(128),
      sparkle: createSparkleTexture(128),
    };

    this.effects = new GalaxyEffects(
      this.textures.glow,
      this.textures.flare,
      this.textures.sparkle,
    );
    this.engine.scene.add(this.effects.group);

    this.shuangling = new ShuanglingShip(this.textures.glow, this.textures.sparkle);
    this.engine.scene.add(this.shuangling.group);
    this.engine.scene.add(this.shuangling.trailGroup);

    this.bridge.onQuizJob((job) => this.handleQuizJobUpdate(job));
    this.bridge.onTtsState((tts) => this.handleTtsState(tts));

    this.bindUI();
    this.bindCanvasEvents();
    this.exposeDebugHandle();
  }

  async boot(): Promise<void> {
    this.updateAudioButton();
    this.loadingPhaseEl.textContent = "霜铃正在读取你的课程、学习记录与未完成出题进度…";

    let loadedReal = false;
    let initialJobs: QuizJobUpdate[] = [];
    try {
      const [galaxy, nextStep, jobs] = await Promise.all([
        this.bridge.loadGalaxy(false),
        this.bridge.loadNextStep(false).catch(() => null),
        this.bridge.loadQuizJobs().catch(() => [] as QuizJobUpdate[]),
      ]);
      this.realGalaxy = galaxy;
      this.realNextStep = nextStep;
      initialJobs = jobs;
      loadedReal = true;
    } catch {
      loadedReal = false;
    }

    if (this.disposed) return;

    this.ingestJobList(initialJobs);

    if (loadedReal && this.realGalaxy) {
      this.sampleMode = false;
      this.applyGalaxy(this.realGalaxy, this.realNextStep, { playWarp: true, checkDiff: true });
    } else {
      // Standalone preview or backend unavailable: show clearly badged Sample Galaxy.
      this.sampleMode = true;
      const sample = buildSampleGalaxy(this.audience);
      this.applyGalaxy(sample.galaxy, sample.nextStep, { playWarp: true, checkDiff: false });
    }

    this.loadingEl.classList.add("hidden");
    this.hudEl.classList.remove("hidden");

    this.engine.start((dt, elapsed) => this.tick(dt, elapsed));

    this.bridge.onRefresh(() => {
      if (!this.sampleMode) void this.refreshRealData(true);
    });
  }

  private ingestJobList(jobs: QuizJobUpdate[]): void {
    // Backend returns newest-first; keep newest job per chapterId.
    const seenChapters = new Set<string>();
    for (const job of jobs) {
      if (!job.chapterId || seenChapters.has(job.chapterId)) continue;
      seenChapters.add(job.chapterId);
      this.jobsByChapter.set(job.chapterId, job);
      if (isActiveJobStatus(job.status)) {
        this.seenActiveJobIds.add(job.id);
      }
    }
  }

  private applyGalaxy(
    galaxy: GalaxyData,
    nextStep: GalaxyNextStep | null,
    options: { playWarp: boolean; checkDiff: boolean; resetScope?: boolean },
  ): void {
    this.rawActiveGalaxy = galaxy;
    this.activeNextStep = nextStep;
    if (options.resetScope) {
      this.scope = { mode: "focus" };
      this.coursePickerExpanded = false;
    }
    this.selectedChapterId = null;
    this.selectedKpSlug = null;
    this.clearSampleForge();
    this.hideStarCard();
    this.clearLabelNodes();

    // Diff against last saved snapshot on full real data so no ignite is ever missed across sectors!
    let ignites: IgniteEvent[] = [];
    if (options.checkDiff && !this.sampleMode) {
      const prev = loadSavedSnapshot(this.storageKey);
      ignites = diffGalaxySnapshots(prev, galaxy);
      saveSnapshot(this.storageKey, createSnapshot(galaxy));
    }
    this.lastIgnites = ignites;

    let view = selectGalaxyView(galaxy, nextStep, this.scope);
    // If an ignite occurred on a chapter outside the focused sector, jump to that chapter's course so user sees it!
    if (
      ignites.length > 0 &&
      !view.data.courses.some((c) => c.chapters.some((ch) => ch.chapter_id === ignites[0].chapterId))
    ) {
      const ownerCourse = view.allCourses.find((c) =>
        c.chapters.some((ch) => ch.chapter_id === ignites[0].chapterId),
      );
      if (ownerCourse) {
        this.scope = { mode: "course", courseId: ownerCourse.course_id };
        view = selectGalaxyView(galaxy, nextStep, this.scope);
      }
    }
    this.activeView = view;
    this.activeGalaxy = view.data;

    const layout = computeGalaxyLayout(view.data, nextStep, this.theme);
    this.layout = layout;

    // Rebuild 3D galaxy background & star systems cleanly
    if (this.background) {
      this.engine.scene.remove(this.background.group);
      this.background.dispose();
    }
    if (this.starSystems) {
      this.engine.scene.remove(this.starSystems.group);
      this.starSystems.dispose();
    }

    this.background = new GalaxyBackground(
      this.theme,
      this.engine.quality,
      Math.max(layout.courses.length, 3),
      layout.outerRadius,
      this.textures,
      this.engine.touch,
    );
    this.engine.scene.add(this.background.group);

    this.starSystems = new GalaxyStarSystems(layout, this.theme, this.textures, this.engine.touch);
    this.engine.scene.add(this.starSystems.group);

    // Position Shuangling near active forging star, recommended star, or first chapter
    const activeJob = this.findPrimaryActiveJob();
    const initialTargetId =
      (!this.sampleMode && activeJob?.chapterId && layout.chapterById.has(activeJob.chapterId)
        ? activeJob.chapterId
        : null) ??
      layout.recommendedChapterId ??
      layout.chapters[0]?.chapter.chapter_id;
    const initialChapter = initialTargetId ? layout.chapterById.get(initialTargetId) : null;
    if (initialChapter) {
      this.shuangling.teleportNear(new THREE.Vector3(...initialChapter.position));
    }

    this.timelinePlaying = false;
    this.timelineProgress = 1;
    this.timelineSlider.value = "1000";
    this.updateTimelineControls();
    this.renderHudChrome(view.data, nextStep, layout);
    this.syncActiveJobsUI();

    const heroRadius = Math.max(28, layout.outerRadius * 0.84);
    if (options.playWarp) {
      this.effects.triggerWarp(1.0);
      this.engine.playWarpIntro(heroRadius, () => {
        if (ignites.length > 0) {
          this.celebrateIgnite(ignites[0]);
        }
      });
    } else if (ignites.length > 0) {
      this.celebrateIgnite(ignites[0]);
    } else {
      this.engine.resetView(heroRadius);
    }
  }

  private setScope(nextScope: GalaxyScope): void {
    this.scope = nextScope;
    if (this.rawActiveGalaxy) {
      this.audio.playWarp();
      this.effects.triggerWarp(0.45);
      this.applyGalaxy(this.rawActiveGalaxy, this.activeNextStep, {
        playWarp: false,
        checkDiff: false,
      });
    }
  }

  private renderHudChrome(
    galaxy: GalaxyData,
    nextStep: GalaxyNextStep | null,
    layout: GalaxyLayout,
  ): void {
    // Honest Real vs Sample badge
    if (this.sampleMode) {
      this.modeBadgeEl.textContent = "示例星系 · 合成演示数据";
      this.modeBadgeEl.className = "mode-badge is-sample";
      this.toggleModeBtn.textContent = this.realGalaxy ? "切回真实星系" : "重新连接真实数据";
    } else {
      this.modeBadgeEl.textContent = "真实星系 · 本账号学习记录";
      this.modeBadgeEl.className = "mode-badge is-real";
      this.toggleModeBtn.textContent = "预览示例星系";
    }

    // Top stats strip
    const t = galaxy.totals;
    this.statsEl.innerHTML = [
      `<span>已读 <b>${t.chapters_read}</b>/${t.chapters} 章</span>`,
      `<span>真实作答 <b>${t.answers}</b> 次</span>`,
      `<span>较一致 <b>${t.points_consistent}</b> 颗</span>`,
      t.open_mistakes > 0
        ? `<span class="stat-warn">待复习 <b>${t.open_mistakes}</b></span>`
        : `<span>待复习 <b>0</b></span>`,
    ].join("");

    this.legendNoticeEl.textContent = galaxy.notice || "星星亮度表示你的学习记录，不是掌握度评分。";

    // Shuangling speech & recommendation
    if (nextStep?.primary) {
      const p = nextStep.primary;
      this.companionKindEl.textContent = KIND_LABELS[p.kind] ?? p.kind;
      this.companionKindEl.classList.remove("hidden");
      this.companionSpeechEl.textContent = `${this.theme.greetingPrefix} 推荐下一站「${p.title}」—— ${p.reason}`;
    } else if (t.chapters_read === 0 && t.answers === 0 && !this.sampleMode) {
      this.companionKindEl.textContent = "新星待启航";
      this.companionKindEl.classList.remove("hidden");
      this.companionSpeechEl.textContent =
        "你的星系刚刚诞生！点击「霜铃带我去下一站」点亮第一颗星，或点顶部「预览示例星系」体验完整星图。";
    } else {
      this.companionKindEl.classList.add("hidden");
      this.companionSpeechEl.textContent = `${this.theme.greetingPrefix} 你已点亮 ${t.chapters_read} 颗章节星、完成 ${t.answers} 次真实作答${
        t.open_mistakes > 0 ? `，还有 ${t.open_mistakes} 道错题星震等你平息！` : "，点击任意星球即可向霜铃实时提问！"
      }`;
    }

    // Course arm quick-jump / sector switcher (stays compact even when student has 9+ courses!)
    this.renderCourseArms(layout);
  }

  private renderCourseArms(layout: GalaxyLayout): void {
    this.courseArmsEl.innerHTML = "";
    const view = this.activeView;

    if (!view || !view.hasOverflow) {
      // Compact 1-4 course galaxy (e.g. Sample Galaxy or small curriculum): direct arm chips
      for (const course of layout.courses) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "arm-chip";
        const hex = `#${course.color.toString(16).padStart(6, "0")}`;
        btn.innerHTML = `<span class="arm-dot" style="background:${hex}"></span><span>${course.course.title}</span>`;
        btn.addEventListener("click", () => {
          this.audio.unlock();
          const first = course.chapters[0];
          if (first) this.focusChapter(first.chapter.chapter_id, true);
        });
        this.courseArmsEl.appendChild(btn);
      }
      return;
    }

    // Large real curriculum (> 4 courses or > 20 chapters): sleek Core Sector + Course Switcher!
    const focusBtn = document.createElement("button");
    focusBtn.type = "button";
    focusBtn.className = `arm-chip${this.scope.mode === "focus" ? " is-active" : ""}`;
    focusBtn.textContent = "✦ 核心星域";
    focusBtn.title = "仅展示当前在学与推荐的 3–4 门主力课程星域，视野更清晰";
    focusBtn.addEventListener("click", () => {
      this.audio.unlock();
      if (this.scope.mode !== "focus") this.setScope({ mode: "focus" });
      else this.engine.resetView(Math.max(28, (this.layout?.outerRadius ?? 42) * 0.84));
    });
    this.courseArmsEl.appendChild(focusBtn);

    const focusedSet = new Set(view.focusedCourseIds);
    const orderedCourses = [
      ...view.allCourses.filter((c) => focusedSet.has(c.course_id)),
      ...view.allCourses.filter((c) => !focusedSet.has(c.course_id)),
    ];
    const visibleChips = this.coursePickerExpanded ? orderedCourses : orderedCourses.slice(0, 3);

    visibleChips.forEach((course, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isSelectedCourse =
        this.scope.mode === "course" && this.scope.courseId === course.course_id;
      btn.className = `arm-chip${isSelectedCourse ? " is-active" : ""}`;
      const color = this.theme.armPalette[idx % this.theme.armPalette.length];
      const hex = `#${color.toString(16).padStart(6, "0")}`;
      const shortName = course.title.length > 10 ? `${course.title.slice(0, 9)}…` : course.title;
      btn.title = `${course.title}（${course.chapters.length} 章）`;
      btn.innerHTML = `<span class="arm-dot" style="background:${hex}"></span><span>${shortName}</span>`;
      btn.addEventListener("click", () => {
        this.audio.unlock();
        if (isSelectedCourse) {
          const first = this.layout?.chapters[0];
          if (first) this.focusChapter(first.chapter.chapter_id, true);
        } else {
          this.setScope({ mode: "course", courseId: course.course_id });
        }
      });
      this.courseArmsEl.appendChild(btn);
    });

    const hiddenCount = Math.max(0, orderedCourses.length - 3);
    if (hiddenCount > 0) {
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "arm-chip arm-chip--more";
      moreBtn.textContent = this.coursePickerExpanded
        ? "收起课程 ▴"
        : `更多课程 (+${hiddenCount}) ▾`;
      moreBtn.addEventListener("click", () => {
        this.audio.unlock();
        this.coursePickerExpanded = !this.coursePickerExpanded;
        if (this.layout) this.renderCourseArms(this.layout);
      });
      this.courseArmsEl.appendChild(moreBtn);
    }

    if (this.coursePickerExpanded || this.scope.mode === "all") {
      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = `arm-chip${this.scope.mode === "all" ? " is-active" : ""}`;
      allBtn.textContent = `全部星系 (${view.totalTeachingChapters}章)`;
      allBtn.addEventListener("click", () => {
        this.audio.unlock();
        if (this.scope.mode !== "all") this.setScope({ mode: "all" });
      });
      this.courseArmsEl.appendChild(allBtn);
    }
  }

  private findPrimaryActiveJob(): QuizJobUpdate | null {
    for (const job of this.jobsByChapter.values()) {
      if (isActiveJobStatus(job.status)) return job;
    }
    return null;
  }

  private findPrimaryReadyJob(): QuizJobUpdate | null {
    for (const job of this.jobsByChapter.values()) {
      if (job.status === "SUCCEEDED" && job.quizSessionId && this.sessionReadyJobIds.has(job.id)) {
        return job;
      }
    }
    return null;
  }

  private syncActiveJobsUI(): void {
    if (this.sampleMode) {
      this.activeJobsPillBtn.classList.add("hidden");
      if (!this.sampleForgingChapterId) {
        this.effects.setForgeTarget(null);
      }
      return;
    }

    const activeJobs = Array.from(this.jobsByChapter.values()).filter((j) =>
      isActiveJobStatus(j.status),
    );
    const primaryActive = activeJobs[0] ?? null;
    const primaryReady = !primaryActive ? this.findPrimaryReadyJob() : null;

    if (primaryActive) {
      const chapter = primaryActive.chapterId
        ? this.layout?.chapterById.get(primaryActive.chapterId)
        : null;
      const label = primaryActive.topic || chapter?.chapter.title || "本章";
      const countText =
        typeof primaryActive.count === "number" && primaryActive.count > 0
          ? `${primaryActive.generatedCount}/${primaryActive.count} 题`
          : primaryActive.status === "QUEUED"
            ? "排队中"
            : "生成中";
      const extra = activeJobs.length > 1 ? ` (+${activeJobs.length - 1})` : "";
      this.activeJobsPillBtn.textContent = `⚡ 出题中 · ${label} (${countText})${extra}`;
      this.activeJobsPillBtn.dataset.chapterId = primaryActive.chapterId ?? "";
      this.activeJobsPillBtn.dataset.quizId = "";
      this.activeJobsPillBtn.classList.remove("hidden");

      const pos = primaryActive.chapterId
        ? this.starSystems?.getChapterPosition(primaryActive.chapterId)
        : null;
      this.effects.setForgeTarget(pos ?? null);
    } else if (primaryReady) {
      const chapter = primaryReady.chapterId
        ? this.layout?.chapterById.get(primaryReady.chapterId)
        : null;
      const label = primaryReady.topic || chapter?.chapter.title || "新题组";
      this.activeJobsPillBtn.textContent = `✦ 题组已就绪 · ${label}（去作答）`;
      this.activeJobsPillBtn.dataset.chapterId = primaryReady.chapterId ?? "";
      this.activeJobsPillBtn.dataset.quizId = primaryReady.quizSessionId ?? "";
      this.activeJobsPillBtn.classList.remove("hidden");
      this.effects.setForgeTarget(null);
    } else {
      this.activeJobsPillBtn.classList.add("hidden");
      this.effects.setForgeTarget(null);
    }
  }

  private celebrateIgnite(event: IgniteEvent): void {
    const pos = this.starSystems?.getChapterPosition(event.chapterId);
    if (pos) {
      this.effects.triggerIgnite(pos, event.kind === "MISTAKE_RESOLVED" ? 0xffe482 : 0x7ef0ff);
      this.focusChapter(event.chapterId, false);
    }
    this.audio.playIgnite();
    this.shuangling.celebrate(4.5);
    this.igniteHeadlineEl.textContent = event.headline;
    this.igniteDetailEl.textContent = event.detail;
    this.igniteBannerEl.classList.remove("hidden");
  }

  focusChapter(chapterId: string, flyCompanion = true): void {
    if (!this.layout || !this.starSystems) return;
    const placed = this.layout.chapterById.get(chapterId);
    if (!placed) return;

    const switchedChapter = this.selectedChapterId !== chapterId;
    this.selectedChapterId = chapterId;
    if (switchedChapter) {
      this.selectedKpSlug = null;
      this.localForgeError = null;
    }
    this.starSystems.setSelectedChapter(chapterId);
    this.audio.playSelect(placed.chapter.open_mistakes === 0);

    const target = new THREE.Vector3(...placed.position);
    const dir = target.clone().setY(0);
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();
    const camPos = target
      .clone()
      .addScaledVector(dir, 7.6)
      .add(new THREE.Vector3(2.8, 4.4, 3.6));

    this.engine.flyTo(target, camPos, 1.05);
    if (flyCompanion) {
      this.shuangling.flyToStar(target, 1.35);
    }
    this.renderStarCard(placed);
  }

  private focusNebula(interestId: string): void {
    if (!this.layout) return;
    const neb = this.layout.nebulae.find((n) => n.interest.id === interestId);
    if (!neb) return;
    this.audio.playSelect(true);
    const target = new THREE.Vector3(...neb.position);
    const dir = target.clone().setY(0).normalize();
    const camPos = target.clone().addScaledVector(dir, 12).add(new THREE.Vector3(0, 4.8, 0));
    this.engine.flyTo(target, camPos, 1.15);
    this.shuangling.flyToStar(target, 1.45);
    this.renderNebulaCard(neb);
  }

  private renderNebulaCard(neb: PlacedNebula): void {
    this.selectedChapterId = null;
    this.selectedKpSlug = null;
    this.starSystems?.setSelectedChapter(null);
    this.starCardEl.dataset.state = "NEBULA";
    this.cardTutorEl.classList.add("hidden");
    this.cardForgeEl.classList.add("hidden");
    this.cardActionsEl.classList.remove("hidden");

    this.cardCourseEl.textContent = `个人记忆 · ${CREDIBILITY_LABELS[neb.interest.credibility] ?? "个人兴趣"}`;
    this.cardTitleEl.textContent = neb.interest.label;
    this.cardStatePillEl.className = "state-pill is-EMERGING";
    this.cardStatePillEl.textContent = neb.highlighted ? "已匹配兴趣推荐" : "兴趣星云";
    this.cardReadInfoEl.textContent = `关联 ${neb.relatedChapterIds.length} 颗章节星`;
    this.cardSummaryEl.textContent =
      neb.relatedChapterIds.length > 0
        ? "这片星云来自你在学习过程中留下的个人兴趣记忆，光丝连向与你兴趣相关的课程章节。"
        : "这片兴趣星云来自你的个人记忆。你随时可以在「个人记忆」页面更正、遗忘或关闭 AI 使用开关。";
    this.cardMistakeAlertEl.classList.add("hidden");
    this.cardTelemetryEl.classList.add("hidden");

    this.cardKpSectionEl.classList.toggle("hidden", neb.relatedChapterIds.length === 0);
    this.cardKpListEl.innerHTML = "";
    for (const chId of neb.relatedChapterIds) {
      const ch = this.layout?.chapterById.get(chId);
      if (!ch) continue;
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "kp-item";
      btn.innerHTML = `<span class="kp-item-left"><span>✦</span><span class="kp-item-name">${ch.chapter.title}</span></span><span class="kp-item-state">前往查看 →</span>`;
      btn.addEventListener("click", () => this.focusChapter(chId, true));
      li.appendChild(btn);
      this.cardKpListEl.appendChild(li);
    }

    this.reviewMistakeBtn.classList.add("hidden");
    this.forgeQuizBtn.classList.add("hidden");
    this.openChapterBtn.classList.add("hidden");
    this.cardNoticeEl.textContent = "记忆条目仅用于个性化辅导，不是评价或测验成绩。";
    this.showStarCard();
  }

  private renderStarCard(placed: PlacedChapter): void {
    const ch = placed.chapter;
    const cutoff = this.starSystems?.getActiveTimelineCutoff() ?? null;
    const visualKind = chapterVisualKind(ch, cutoff);
    this.starCardEl.dataset.state = visualKind;

    this.cardCourseEl.textContent = `${placed.course.title} · 第 ${ch.order_index} 章`;
    this.cardTitleEl.textContent = ch.title;
    this.cardStatePillEl.className = `state-pill is-${visualKind}`;
    this.cardStatePillEl.textContent = visualKindLabel(visualKind);
    this.cardReadInfoEl.textContent =
      ch.read.events > 0 ? `已阅读（${ch.read.events} 次记录）` : "尚未阅读";

    if (ch.answered === 0 && ch.read.events === 0) {
      this.cardSummaryEl.textContent =
        "这颗星还处在未探索星尘状态。你可以让霜铃先讲解概念、打开章节阅读，或直接让 AI 为这一章出题。";
    } else if (ch.answered === 0) {
      this.cardSummaryEl.textContent =
        "你已经阅读过这一章，但还没有真实作答记录；做一组练习就能进一步点亮它的蓝白光芒。";
    } else if (ch.open_mistakes > 0) {
      this.cardSummaryEl.textContent = `本章节累计真实作答 ${ch.answered} 次（答对 ${ch.correct} 次）。仍有错题尚未纠正，让霜铃帮你拆解或平息星震后即可升级点亮！`;
    } else if (ch.level === "CONSISTENT") {
      this.cardSummaryEl.textContent = `本章节累计真实作答 ${ch.answered} 次、答对 ${ch.correct} 次且没有未纠正错题，按规则记为「较一致」。`;
    } else {
      this.cardSummaryEl.textContent = `本章节已记录 ${ch.answered} 次真实作答（答对 ${ch.correct} 次），证据正在累积中，再练一组就能点亮恒星光环！`;
    }

    if (ch.open_mistakes > 0) {
      this.cardMistakeAlertEl.textContent = `⚡ 星震预警：有 ${ch.open_mistakes} 道错题待复习。去纠正原题、请霜铃拆解，或再练一组新题，回到星系即可看见它重新点亮！`;
      this.cardMistakeAlertEl.classList.remove("hidden");
    } else {
      this.cardMistakeAlertEl.classList.add("hidden");
    }

    if (this.theme.showTelemetry && this.activeGalaxy) {
      this.cardTelemetryEl.innerHTML = [
        `<div><b>定性观察</b>：${levelLabel(ch.level)} · 规则 ${this.activeGalaxy.rule_version}</div>`,
        `<div><b>真实计数</b>：作答 ${ch.answered} 次 / 答对 ${ch.correct} 次 / 提示 ${ch.hints} 次 / 未纠错 ${ch.open_mistakes} 题</div>`,
        `<div><b>判定说明</b>：${this.activeGalaxy.level_rule}</div>`,
      ].join("");
      this.cardTelemetryEl.classList.remove("hidden");
    } else {
      this.cardTelemetryEl.classList.add("hidden");
    }

    // Knowledge point moons list
    this.cardKpSectionEl.classList.toggle("hidden", ch.knowledge_points.length === 0);
    this.cardKpListEl.innerHTML = "";
    for (const kp of ch.knowledge_points) {
      const kpKind = pointVisualKind(kp, cutoff);
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `kp-item${this.selectedKpSlug === kp.slug ? " is-selected" : ""}`;
      btn.innerHTML = `<span class="kp-item-left"><span class="dot dot--${kpKind.toLowerCase()}"></span><span class="kp-item-name">${kp.name}</span></span><span class="kp-item-state">${visualKindLabel(kpKind)}${kp.open_mistakes > 0 ? ` · ${kp.open_mistakes}错` : ""}</span>`;
      btn.addEventListener("click", () => {
        this.selectedKpSlug = this.selectedKpSlug === kp.slug ? null : kp.slug;
        this.audio.playSelect(true);
        this.renderStarCard(placed);
      });
      li.appendChild(btn);
      this.cardKpListEl.appendChild(li);
    }

    this.renderTutorSection(placed);
    this.renderForgeSection(placed);

    // Action buttons
    const activeJob = !this.sampleMode ? this.jobsByChapter.get(ch.chapter_id) : null;
    const isForgingThis =
      this.sampleForgingChapterId === ch.chapter_id ||
      Boolean(activeJob && isActiveJobStatus(activeJob.status));
    const hasMistakeLink = Boolean(ch.open_mistakes > 0 && ch.latest_mistake_quiz_id);
    this.reviewMistakeBtn.classList.toggle("hidden", !hasMistakeLink);
    this.forgeQuizBtn.classList.remove("hidden");
    this.openChapterBtn.classList.remove("hidden");
    this.forgeQuizBtn.textContent = isForgingThis
      ? "正在后台出题中…"
      : this.selectedKpSlug
        ? "AI 针对选中知识点出题"
        : ch.open_mistakes > 0
          ? "AI 出题平息星震"
          : "AI 出题点亮它";
    this.forgeQuizBtn.disabled = isForgingThis;

    this.cardNoticeEl.textContent =
      this.activeGalaxy?.notice ?? "星星亮度表示你的学习记录，不是掌握度评分。";
    this.showStarCard();
  }

  private renderTutorSection(placed: PlacedChapter): void {
    const ch = placed.chapter;
    const selectedKp = this.selectedKpSlug
      ? ch.knowledge_points.find((kp) => kp.slug === this.selectedKpSlug) ?? null
      : null;
    const focusLabel = selectedKp ? selectedKp.name : ch.title;

    this.cardTutorEl.classList.remove("hidden");
    this.tutorInputEl.placeholder = selectedKp
      ? `问霜铃关于「${selectedKp.name}」的问题…`
      : `向霜铃提问「${ch.title}」的知识点…`;

    // Quick-prompt chips tailored to selected chapter / KP
    const prompts = [
      {
        label: selectedKp ? `讲讲「${selectedKp.name}」` : "通俗讲讲本章核心",
        text: selectedKp
          ? `请用通俗易懂的方式给我讲讲「${selectedKp.name}」，最好举一个生活里的例子。`
          : `请用通俗易懂的方式帮我梳理「${ch.title}」最核心的知识点，适合边听边理解。`,
      },
      ch.open_mistakes > 0
        ? {
            label: "帮我拆解易错点",
            text: `我在「${focusLabel}」有未纠正的错题，请帮我分析最容易踩的坑和思考步骤。`,
          }
        : {
            label: "举个生活例子",
            text: `能结合生活中的常见现象，给我举一个关于「${focusLabel}」的例子吗？`,
          },
      {
        label: "结合我的兴趣讲",
        text: `请结合我平时感兴趣的话题，帮我记住「${focusLabel}」的关键要点。`,
      },
    ];

    this.tutorQuickPromptsEl.innerHTML = "";
    for (const item of prompts) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tutor-chip";
      btn.textContent = item.label;
      btn.disabled = this.tutorRunning;
      btn.addEventListener("click", () => {
        this.audio.unlock();
        this.askShuangling(item.text);
      });
      this.tutorQuickPromptsEl.appendChild(btn);
    }

    const isStreamingForThis = this.tutorRunning && this.tutorChapterId === ch.chapter_id;
    const cached = this.tutorReplyByChapter.get(ch.chapter_id) ?? null;

    this.tutorSendBtn.disabled = this.tutorRunning;
    this.tutorInputEl.disabled = this.tutorRunning;

    if (isStreamingForThis) {
      this.tutorReplyBoxEl.classList.remove("hidden");
      this.tutorCancelBtn.classList.remove("hidden");
      this.tutorSpeakBtn.classList.add("hidden");
      this.tutorStopTtsBtn.classList.add("hidden");
      this.tutorSettingsBtn.classList.add("hidden");
      this.tutorTtsStatusEl.textContent = "霜铃正在组织讲解…";
    } else if (cached) {
      this.tutorReplyBoxEl.classList.remove("hidden");
      this.tutorReplyTextEl.textContent = formatReadableReply(cached.text, cached.followup);
      this.tutorCancelBtn.classList.add("hidden");
      this.syncTutorTtsButtons(cached.messageId);
    } else {
      this.tutorReplyBoxEl.classList.add("hidden");
    }
  }

  private syncTutorTtsButtons(messageId: string | null): void {
    const canSpeak = Boolean(messageId && !this.sampleMode);
    const activeForThis = Boolean(messageId && this.lastTtsMessageId === messageId);

    this.tutorSpeakBtn.classList.add("hidden");
    this.tutorStopTtsBtn.classList.add("hidden");
    this.tutorSettingsBtn.classList.add("hidden");

    if (!canSpeak) {
      this.tutorTtsStatusEl.textContent = this.sampleMode ? "示例星系预览模式" : "";
      return;
    }

    if (activeForThis && this.ttsStatus === "loading") {
      this.tutorTtsStatusEl.textContent = this.ttsStatusMessage || "正在合成霜铃女声（海星）…";
      this.tutorStopTtsBtn.classList.remove("hidden");
      return;
    }
    if (activeForThis && this.ttsStatus === "playing") {
      this.tutorTtsStatusEl.textContent = "霜铃正在朗读（海星女声）…";
      this.tutorStopTtsBtn.classList.remove("hidden");
      return;
    }
    if (activeForThis && this.ttsStatus === "voice_disabled") {
      this.tutorTtsStatusEl.textContent = this.ttsStatusMessage || "请先在学习设置开启语音输出";
      this.tutorSettingsBtn.classList.remove("hidden");
      return;
    }
    if (activeForThis && this.ttsStatus === "ready") {
      this.tutorTtsStatusEl.textContent = this.ttsStatusMessage || "女声已就绪，点击「霜铃朗读」收听";
      this.tutorSpeakBtn.classList.remove("hidden");
      return;
    }
    if (activeForThis && this.ttsStatus === "error") {
      this.tutorTtsStatusEl.textContent = this.ttsStatusMessage || "语音合成暂时不可用";
      this.tutorSpeakBtn.classList.remove("hidden");
      return;
    }

    this.tutorTtsStatusEl.textContent = "支持 DeepSeek 海星女声朗读";
    this.tutorSpeakBtn.classList.remove("hidden");
  }

  private askShuangling(rawText: string): void {
    const text = rawText.trim();
    if (!text || !this.selectedChapterId || !this.layout) return;
    const placed = this.layout.chapterById.get(this.selectedChapterId);
    if (!placed) return;

    const chapterId = placed.chapter.chapter_id;
    const selectedKp = this.selectedKpSlug
      ? placed.chapter.knowledge_points.find((kp) => kp.slug === this.selectedKpSlug)
      : null;

    if (this.sampleMode) {
      this.tutorReplyByChapter.set(chapterId, {
        text: "当前处于「示例星系」合成演示模式。切回顶部「真实星系」后，向霜铃提问将直接接入本地 AI 导师（DSH）并用海星女声实时朗读讲解！",
        followup: null,
        messageId: null,
      });
      this.renderTutorSection(placed);
      return;
    }

    this.bridge.stopSpeech();
    this.ttsStatus = "idle";
    this.ttsStatusMessage = "";
    this.tutorRunning = true;
    this.tutorChapterId = chapterId;
    this.shuangling.setThinking(true);
    this.shuangling.setSpeaking(false);
    this.audio.playSelect(true);

    this.tutorReplyBoxEl.classList.remove("hidden");
    this.tutorReplyTextEl.textContent = "霜铃正在思考你的问题…";
    this.tutorTtsStatusEl.textContent = "本地 AI 导师正在生成讲解…";
    this.tutorCancelBtn.classList.remove("hidden");
    this.tutorSpeakBtn.classList.add("hidden");
    this.tutorStopTtsBtn.classList.add("hidden");
    this.tutorSettingsBtn.classList.add("hidden");
    this.tutorSendBtn.disabled = true;
    this.tutorInputEl.disabled = true;
    this.tutorInputEl.value = "";
    this.renderTutorSection(placed);

    const kpNames = selectedKp
      ? [selectedKp.name]
      : placed.chapter.knowledge_points.slice(0, 4).map((kp) => kp.name);

    this.bridge.askTutor(
      {
        text,
        chapterId,
        chapterTitle: placed.chapter.title,
        knowledgePoints: kpNames,
      },
      (run: TutorRunUpdate) => this.handleTutorRunUpdate(chapterId, run),
      (message: string) => {
        if (this.disposed) return;
        this.tutorRunning = false;
        this.shuangling.setThinking(false);
        this.shuangling.setSpeaking(false);
        this.tutorReplyByChapter.set(chapterId, {
          text: `霜铃暂时未能回复：${message}`,
          followup: null,
          messageId: null,
        });
        const current = this.selectedChapterId
          ? this.layout?.chapterById.get(this.selectedChapterId)
          : null;
        if (current) this.renderTutorSection(current);
      },
    );
  }

  private handleTutorRunUpdate(chapterId: string, run: TutorRunUpdate): void {
    if (this.disposed) return;
    const isViewing = this.selectedChapterId === chapterId;

    if (run.status === "QUEUED" || run.status === "RUNNING") {
      if (run.draft) {
        this.shuangling.setThinking(false);
        this.shuangling.setSpeaking(true);
      } else {
        this.shuangling.setThinking(true);
      }
      if (isViewing) {
        this.tutorReplyBoxEl.classList.remove("hidden");
        const draft = run.draft ? formatReadableReply(run.draft) : "";
        this.tutorReplyTextEl.textContent = draft || "霜铃正在思考并组织讲解…";
        this.tutorTtsStatusEl.textContent = "本地 AI 导师实时输出中…";
        this.tutorReplyTextEl.scrollTop = this.tutorReplyTextEl.scrollHeight;
      }
      return;
    }

    this.tutorRunning = false;
    this.shuangling.setThinking(false);
    if (run.status === "SUCCEEDED") {
      const replyText = run.replyText || run.draft || "霜铃已完成本次讲解。";
      this.tutorReplyByChapter.set(chapterId, {
        text: replyText,
        followup: run.followupQuestion ?? null,
        messageId: run.messageId ?? null,
      });

      if (run.messageId && this.tutorAutoTtsCheckbox.checked) {
        this.lastTtsMessageId = run.messageId;
        this.ttsStatus = "loading";
        this.ttsStatusMessage = "正在合成霜铃女声（海星）…";
        this.bridge.speakReply(run.messageId);
      } else {
        this.shuangling.setSpeaking(false);
      }
    } else if (run.status === "CANCELLED") {
      this.shuangling.setSpeaking(false);
      this.tutorReplyByChapter.set(chapterId, {
        text: "已停止本次生成。有需要随时再问霜铃。",
        followup: null,
        messageId: null,
      });
    } else {
      this.shuangling.setSpeaking(false);
      this.tutorReplyByChapter.set(chapterId, {
        text: run.errorMessage || "霜铃暂时无法回复，请稍后再试。",
        followup: null,
        messageId: null,
      });
    }

    const current = this.selectedChapterId
      ? this.layout?.chapterById.get(this.selectedChapterId)
      : null;
    if (current) this.renderTutorSection(current);
  }

  private handleTtsState(tts: TtsStateUpdate): void {
    if (this.disposed) return;
    if (tts.messageId) {
      this.lastTtsMessageId = tts.messageId;
    }
    this.ttsStatus = tts.status;
    this.ttsStatusMessage = tts.message ?? "";

    const speakingNow = this.tutorRunning || tts.status === "loading" || tts.status === "playing";
    this.shuangling.setSpeaking(speakingNow);

    if (this.selectedChapterId) {
      const cached = this.tutorReplyByChapter.get(this.selectedChapterId);
      if (cached) {
        this.syncTutorTtsButtons(cached.messageId);
      }
    }
  }

  private renderForgeSection(placed: PlacedChapter): void {
    const ch = placed.chapter;

    // 1. Sample mode offline forge animation
    if (this.sampleMode) {
      if (this.sampleForgingChapterId === ch.chapter_id) {
        this.cardForgeEl.classList.remove("hidden");
        this.cardActionsEl.classList.add("hidden");
        this.forgeSpinnerEl.classList.remove("hidden");
        this.forgeProgressTrackEl.classList.remove("hidden");
        this.forgeTitleEl.textContent = "星核锻造预览（示例模式）";
        this.forgeCountEl.textContent = "演示动画";
        this.forgeProgressFillEl.style.width = "64%";
        this.forgeDetailEl.textContent = `正在演示「${ch.title}」的星核锻造动画（示例模式不写入真实记录）…`;
        this.forgeOpenBtn.classList.add("hidden");
        this.forgeRetryBtn.classList.add("hidden");
        this.forgeCancelBtn.textContent = "取消预览";
      } else {
        this.cardForgeEl.classList.add("hidden");
        this.cardActionsEl.classList.remove("hidden");
      }
      return;
    }

    // 2. Local error (e.g., network failure starting job)
    if (this.localForgeError && this.localForgeError.chapterId === ch.chapter_id) {
      this.cardForgeEl.classList.remove("hidden");
      this.cardActionsEl.classList.remove("hidden");
      this.forgeSpinnerEl.classList.add("hidden");
      this.forgeProgressTrackEl.classList.add("hidden");
      this.forgeCountEl.textContent = "";
      this.forgeTitleEl.textContent = "暂时无法提交出题";
      this.forgeDetailEl.textContent = this.localForgeError.message;
      this.forgeOpenBtn.classList.add("hidden");
      this.forgeRetryBtn.classList.add("hidden");
      this.forgeCancelBtn.textContent = "关闭提示";
      return;
    }

    // 3. Real persisted job for this chapter
    const job = this.jobsByChapter.get(ch.chapter_id);
    if (!job || this.dismissedJobIds.has(job.id)) {
      this.cardForgeEl.classList.add("hidden");
      this.cardActionsEl.classList.remove("hidden");
      return;
    }

    const total = typeof job.count === "number" && job.count > 0 ? job.count : null;
    const done = Math.max(0, job.generatedCount || 0);
    const pct = total ? Math.max(10, Math.min(100, Math.round((done / total) * 100))) : 18;
    const countLabel = total ? `已生成 ${Math.min(done, total)} / ${total} 题` : "";

    if (isActiveJobStatus(job.status)) {
      this.cardForgeEl.classList.remove("hidden");
      this.cardActionsEl.classList.add("hidden");
      this.forgeSpinnerEl.classList.remove("hidden");
      this.forgeProgressTrackEl.classList.remove("hidden");
      this.forgeCountEl.textContent = countLabel || (job.status === "QUEUED" ? "排队中" : "生成中");
      this.forgeProgressFillEl.style.width = `${job.status === "QUEUED" ? 12 : pct}%`;
      this.forgeTitleEl.textContent =
        job.status === "QUEUED"
          ? "星核锻造中 · 已入队"
          : job.progressPhase === "RETRYING"
            ? "星核锻造中 · 正在自动重试出题"
            : job.progressPhase === "VALIDATING"
              ? "星核锻造中 · 正在校验题组"
              : job.progressPhase === "WRITING"
                ? "星核锻造中 · AI 正在编写题目"
                : job.progressPhase === "THINKING"
                  ? "星核锻造中 · AI 正在构思题目"
                  : "星核锻造中 · AI 正在出题";
      this.forgeDetailEl.textContent =
        "已自动保存后台进度：即使离开星系或切换页面也不会重头生成，可随时在顶部进度徽章或「历史记录」查看。";
      this.forgeOpenBtn.classList.add("hidden");
      this.forgeRetryBtn.classList.add("hidden");
      this.forgeCancelBtn.textContent = "后台继续生成";
      return;
    }

    if (job.status === "SUCCEEDED" && job.quizSessionId) {
      // Only surface SUCCEEDED card automatically if it completed during this session or user hasn't dismissed it.
      if (!this.sessionReadyJobIds.has(job.id)) {
        this.cardForgeEl.classList.add("hidden");
        this.cardActionsEl.classList.remove("hidden");
        return;
      }
      this.cardForgeEl.classList.remove("hidden");
      this.cardActionsEl.classList.remove("hidden");
      this.forgeSpinnerEl.classList.add("hidden");
      this.forgeProgressTrackEl.classList.remove("hidden");
      this.forgeCountEl.textContent = countLabel || "全部完成";
      this.forgeProgressFillEl.style.width = "100%";
      this.forgeTitleEl.textContent = job.fixture ? "练习已就绪（fixture 题组）" : "星核锻造完成！";
      this.forgeDetailEl.textContent =
        "新题组已持久化保存。点击立即进入作答，做完返回星系即可看这颗星点亮！";
      this.forgeOpenBtn.classList.remove("hidden");
      this.forgeRetryBtn.classList.add("hidden");
      this.forgeCancelBtn.textContent = "稍后再做";
      return;
    }

    if (isFailedJobStatus(job.status)) {
      this.cardForgeEl.classList.remove("hidden");
      this.cardActionsEl.classList.remove("hidden");
      this.forgeSpinnerEl.classList.add("hidden");
      this.forgeProgressTrackEl.classList.toggle("hidden", !total || done === 0);
      this.forgeCountEl.textContent = countLabel;
      this.forgeProgressFillEl.style.width = `${pct}%`;
      this.forgeTitleEl.textContent = done > 0 ? "部分题目已保存，可继续补齐" : "本次出题未完成";
      this.forgeDetailEl.textContent =
        done > 0 && total
          ? `已保留前 ${done} 道通过校验的题目，点击「继续补齐剩余题目」不会从头重来。`
          : job.errorMessage || job.errorCode || "可点击重试继续生成，或先向霜铃提问。";
      this.forgeOpenBtn.classList.add("hidden");
      this.forgeRetryBtn.classList.remove("hidden");
      this.forgeCancelBtn.textContent = "收起";
      return;
    }

    this.cardForgeEl.classList.add("hidden");
    this.cardActionsEl.classList.remove("hidden");
  }

  private startForgeForSelected(): void {
    if (!this.selectedChapterId || !this.layout) return;
    const placed = this.layout.chapterById.get(this.selectedChapterId);
    if (!placed) return;

    this.audio.unlock();
    this.audio.playForgePulse();
    this.localForgeError = null;

    const pos = this.starSystems?.getChapterPosition(placed.chapter.chapter_id);
    if (pos) {
      this.shuangling.flyToStar(pos, 1.0);
    }

    if (this.sampleMode) {
      this.clearSampleForge();
      this.sampleForgingChapterId = placed.chapter.chapter_id;
      if (pos) this.effects.setForgeTarget(pos);
      this.renderStarCard(placed);
      this.sampleForgeTimer = window.setTimeout(() => {
        if (this.disposed || this.sampleForgingChapterId !== placed.chapter.chapter_id) return;
        this.sampleForgeTimer = null;
        this.sampleForgingChapterId = null;
        this.effects.setForgeTarget(null);

        // Upgrade sample star locally so judges can see the supernova Ignite live!
        const ch = placed.chapter;
        const clearedMistakes = ch.open_mistakes;
        const wasMistake = clearedMistakes > 0;
        const addedConsistentKps = ch.knowledge_points.filter(
          (kp) => kp.level !== "CONSISTENT",
        ).length;
        ch.open_mistakes = 0;
        ch.answered += 2;
        ch.correct += 2;
        ch.level = "CONSISTENT";
        for (const kp of ch.knowledge_points) {
          kp.open_mistakes = 0;
          kp.level = "CONSISTENT";
        }
        if (this.activeGalaxy && this.layout) {
          this.activeGalaxy.totals.answers += 2;
          this.activeGalaxy.totals.open_mistakes = Math.max(
            0,
            this.activeGalaxy.totals.open_mistakes - clearedMistakes,
          );
          this.activeGalaxy.totals.points_consistent += addedConsistentKps;
          this.renderHudChrome(this.activeGalaxy, this.activeNextStep, this.layout);
        }
        this.starSystems?.setTimelineCutoff(null);
        this.renderStarCard(placed);
        this.celebrateIgnite({
          chapterId: ch.chapter_id,
          chapterTitle: ch.title,
          kind: wasMistake ? "MISTAKE_RESOLVED" : "UPGRADED_CONSISTENT",
          headline: `示例预览 · 「${ch.title}」已点亮`,
          detail: "（合成演示效果）真实账号完成练习并返回星系后，也会触发同样的超新星点亮动画！",
        });
      }, 1800);
      return;
    }

    // If this chapter already has an in-flight backend job, just un-dismiss and display it.
    const existing = this.jobsByChapter.get(placed.chapter.chapter_id);
    if (existing && isActiveJobStatus(existing.status)) {
      this.dismissedJobIds.delete(existing.id);
      this.renderStarCard(placed);
      this.syncActiveJobsUI();
      return;
    }

    // Show immediate optimistic QUEUED state while POST /quiz-generation-jobs runs.
    const optimistic: QuizJobUpdate = {
      id: `pending-${placed.chapter.chapter_id}`,
      status: "QUEUED",
      chapterId: placed.chapter.chapter_id,
      topic: placed.chapter.title,
      count: null,
      generatedCount: 0,
      quizSessionId: null,
      errorCode: null,
      errorMessage: null,
      fixture: false,
      createdAt: null,
    };
    this.jobsByChapter.set(placed.chapter.chapter_id, optimistic);
    this.seenActiveJobIds.add(optimistic.id);
    this.renderStarCard(placed);
    this.syncActiveJobsUI();

    const kpIds = this.selectedKpSlug ? [this.selectedKpSlug] : undefined;
    const targetChapterId = placed.chapter.chapter_id;

    this.bridge.startQuizGeneration(targetChapterId, kpIds, (message: string) => {
      if (this.disposed) return;
      if (this.jobsByChapter.get(targetChapterId)?.id === optimistic.id) {
        this.jobsByChapter.delete(targetChapterId);
      }
      this.localForgeError = { chapterId: targetChapterId, message };
      this.syncActiveJobsUI();
      const current = this.selectedChapterId
        ? this.layout?.chapterById.get(this.selectedChapterId)
        : null;
      if (current) this.renderStarCard(current);
    });
  }

  private handleQuizJobUpdate(job: QuizJobUpdate): void {
    if (this.disposed) return;
    if (job.chapterId) {
      this.jobsByChapter.set(job.chapterId, job);
      if (this.localForgeError?.chapterId === job.chapterId) {
        this.localForgeError = null;
      }
    }

    if (isActiveJobStatus(job.status)) {
      this.seenActiveJobIds.add(job.id);
      this.dismissedJobIds.delete(job.id);
      if (job.status === "RUNNING") {
        this.audio.playForgePulse();
      }
    } else if (job.status === "SUCCEEDED" && job.quizSessionId) {
      this.sessionReadyJobIds.add(job.id);
      this.dismissedJobIds.delete(job.id);
      this.audio.playIgnite();
    } else if (isFailedJobStatus(job.status)) {
      this.dismissedJobIds.delete(job.id);
    }

    this.syncActiveJobsUI();
    if (this.selectedChapterId && job.chapterId === this.selectedChapterId) {
      const placed = this.layout?.chapterById.get(this.selectedChapterId);
      if (placed) this.renderStarCard(placed);
    }
  }

  private clearSampleForge(): void {
    if (this.sampleForgeTimer !== null) {
      window.clearTimeout(this.sampleForgeTimer);
      this.sampleForgeTimer = null;
    }
    this.sampleForgingChapterId = null;
  }

  private showStarCard(): void {
    this.starCardEl.classList.remove("hidden");
    this.hudEl.classList.add("has-star-card");
  }

  private hideStarCard(): void {
    this.starCardEl.classList.add("hidden");
    this.hudEl.classList.remove("has-star-card");
  }

  private clearLabelNodes(): void {
    this.labelsLayerEl.innerHTML = "";
    this.labelNodes.clear();
  }

  private syncProjectedLabels(): void {
    if (!this.starSystems || this.hudEl.classList.contains("hidden")) return;
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    const labels = this.starSystems.projectLabels(this.engine.camera, width, height);
    const candidates = labels.map((item) => {
      let cached = this.labelNodes.get(item.id);
      if (!cached) {
        cached = this.createLabelNode(item);
        this.labelNodes.set(item.id, cached);
        this.labelsLayerEl.appendChild(cached.node);
      }
      const appearance = [item.dotColor, item.visualKind, item.badgeTone, item.badgeText, item.dim].join("|");
      if (appearance !== cached.appearance) {
        cached.node.style.setProperty("--tag-dot", item.dotColor);
        cached.node.classList.toggle("is-nebula", item.kind === "nebula");
        cached.node.classList.toggle("is-mistake", item.visualKind === "MISTAKE");
        cached.node.classList.toggle("is-recommended", item.badgeTone === "gold");
        cached.node.classList.toggle("is-distant", item.dim);
        cached.badge.textContent = item.badgeText ?? "";
        cached.badge.className = `star-tag-badge tone-${item.badgeTone ?? "gold"}`;
        cached.badge.hidden = !item.badgeText;
        cached.appearance = appearance;
        cached.width = 0;
      }
      return { item, cached };
    });

    // Measure after all text and badges have been updated. Hidden labels keep
    // their intrinsic dimensions without intercepting clicks on the canvas.
    const occupied = Array.from(this.hudEl.children)
      .filter((el) => el !== this.labelsLayerEl)
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0);
    for (const { cached } of candidates) {
      if (cached.width) continue;
      cached.width = cached.node.offsetWidth;
      cached.height = cached.node.offsetHeight;
    }

    const visible = new Set<string>();
    const maxLabels = this.selectedChapterId ? 10 : (this.layout?.chapters.length ?? 0) > 16 ? 9 : 11;
    const gap = 6;
    for (const { item, cached } of candidates) {
      if (visible.size >= maxLabels) break;
      const left = Math.round(Math.max(gap, Math.min(width - gap - cached.width, item.x - cached.width / 2)));
      const above = Math.round(item.y - cached.height);
      for (const top of [above, above - cached.height - gap]) {
        const rect = new DOMRect(left, top, cached.width, cached.height);
        if (rect.top < gap || rect.bottom > height - gap || rect.right > width - gap) continue;
        if (occupied.some((r) => rect.left < r.right + gap && rect.right > r.left - gap &&
          rect.top < r.bottom + gap && rect.bottom > r.top - gap)) continue;
        const transform = `translate3d(${left}px, ${top}px, 0)`;
        if (cached.lastTransform !== transform) {
          cached.node.style.transform = transform;
          cached.lastTransform = transform;
        }
        occupied.push(rect);
        visible.add(item.id);
        break;
      }
    }
    for (const [id, cached] of this.labelNodes) {
      const show = visible.has(id);
      if (cached.visible === show) continue;
      cached.node.style.visibility = show ? "visible" : "hidden";
      cached.visible = show;
    }
  }

  private createLabelNode(item: ProjectedLabel): CachedLabelNode {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "star-tag";
    btn.title = item.title;
    const dot = document.createElement("span");
    dot.className = "star-tag-dot";
    const title = document.createElement("span");
    title.className = "star-tag-title";
    title.textContent = item.title;
    const badge = document.createElement("span");
    btn.append(dot, title, badge);
    btn.addEventListener("pointerdown", (e) => {
      // Prevent Three.js canvas drag handlers from swallowing clicks on floating pills.
      e.stopPropagation();
    });
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.audio.unlock();
      if (item.kind === "chapter") this.focusChapter(item.targetId, true);
      else this.focusNebula(item.targetId);
    });
    return { node: btn, badge, appearance: "", width: 0, height: 0, lastTransform: "", visible: false };
  }

  private guideToNextStep(): void {
    this.audio.unlock();
    if (!this.layout) return;
    const stops = this.layout.recommendedStops;
    if (stops.length === 0) {
      const fallbackId = this.layout.chapters[0]?.chapter.chapter_id;
      if (fallbackId) this.focusChapter(fallbackId, true);
      return;
    }

    const cardOpen = !this.starCardEl.classList.contains("hidden");
    const currentIdx = this.selectedChapterId
      ? stops.findIndex((s) => s.chapterId === this.selectedChapterId)
      : -1;

    // First click flies to the primary recommendation; clicking again while already viewing it
    // smoothly cycles through alternative recommendations & next unexplored stars so every click responds!
    const nextIdx = !cardOpen || currentIdx === -1 ? 0 : (currentIdx + 1) % stops.length;
    const target = stops[nextIdx];

    this.audio.playWarp();
    this.effects.triggerWarp(0.55);
    this.focusChapter(target.chapterId, true);

    if (nextIdx === 0) {
      this.companionKindEl.textContent = KIND_LABELS[target.kind] ?? "推荐下一站";
      this.companionKindEl.classList.remove("hidden");
      this.companionSpeechEl.textContent = `霜铃已带你抵达推荐下一站「${target.title}」—— ${target.reason}`;
    } else {
      this.companionKindEl.textContent = `下一站 ${nextIdx + 1}/${stops.length}`;
      this.companionKindEl.classList.remove("hidden");
      this.companionSpeechEl.textContent = `为你切换到第 ${nextIdx + 1} 个推荐站点「${target.title}」—— ${target.reason}`;
    }

    // Subtle Star Card focus pulse so the user always gets clear tactile confirmation
    if (typeof this.starCardEl.animate === "function") {
      this.starCardEl.animate(
        [
          { boxShadow: "0 0 0 2px rgba(245, 205, 112, 0.78), 0 12px 36px rgba(2, 6, 16, 0.52)" },
          { boxShadow: "0 12px 36px rgba(2, 6, 16, 0.52)" },
        ],
        { duration: 650, easing: "ease-out" },
      );
    }
  }

  private async refreshRealData(withNextStepRefresh: boolean): Promise<void> {
    try {
      const [galaxy, nextStep, jobs] = await Promise.all([
        this.bridge.loadGalaxy(true),
        this.bridge.loadNextStep(withNextStepRefresh).catch(() => this.realNextStep),
        this.bridge.loadQuizJobs().catch(() => [] as QuizJobUpdate[]),
      ]);
      if (this.disposed) return;
      this.realGalaxy = galaxy;
      this.realNextStep = nextStep;
      this.ingestJobList(jobs);
      this.sampleMode = false;
      this.applyGalaxy(galaxy, nextStep, { playWarp: false, checkDiff: true });
    } catch {
      this.companionSpeechEl.textContent = "刷新真实学习数据失败，你可以稍后重试或切换示例星系查看。";
    }
  }

  private syncTimelineSliderVisual(valueText?: string): void {
    this.timelineSlider.style.setProperty("--attr-min", this.timelineSlider.min || "0");
    this.timelineSlider.style.setProperty("--attr-max", this.timelineSlider.max || "1000");
    this.timelineSlider.style.setProperty("--control-value", this.timelineSlider.value);
    if (valueText) {
      this.timelineSlider.setAttribute("aria-valuetext", valueText);
    }
  }

  private updateTimelineControls(): void {
    const hasTimeline = Boolean(this.layout && this.layout.milestones.length >= 2);
    this.timelineSlider.disabled = !hasTimeline;
    this.timelinePlayBtn.disabled = !hasTimeline;
    this.timelinePlayBtn.textContent = this.timelinePlaying ? "⏸ 暂停" : "▶ 成长回放";

    if (!hasTimeline || !this.layout || this.layout.minTimeMs === null || this.layout.maxTimeMs === null) {
      this.timelineLabelEl.textContent = "暂无时间轨迹";
      this.syncTimelineSliderVisual("暂无时间轨迹");
      return;
    }
    if (this.timelineProgress >= 0.999) {
      const label = `当前状态 · ${this.layout.milestones.length} 条里程碑`;
      this.timelineLabelEl.textContent = label;
      this.syncTimelineSliderVisual(label);
      this.starSystems?.setTimelineCutoff(null);
      return;
    }
    const span = Math.max(this.layout.maxTimeMs - this.layout.minTimeMs, 1000);
    const cutoff = this.layout.minTimeMs + span * this.timelineProgress;
    this.starSystems?.setTimelineCutoff(cutoff);

    let latestTitle = "";
    for (const m of this.layout.milestones) {
      if (m.atMs <= cutoff) latestTitle = m.chapterTitle;
      else break;
    }
    const label = latestTitle
      ? `${formatShortDate(cutoff)} · ${latestTitle}`
      : `${formatShortDate(cutoff)} · 启航前`;
    this.timelineLabelEl.textContent = label;
    this.syncTimelineSliderVisual(label);
  }

  private updateAudioButton(): void {
    const muted = this.audio.isMuted();
    this.audioBtn.textContent = muted ? "🔇" : "🔊";
    this.audioBtn.setAttribute("aria-pressed", String(!muted));
  }

  private bindUI(): void {
    this.toggleModeBtn.addEventListener("click", () => {
      this.audio.unlock();
      if (this.sampleMode) {
        if (this.realGalaxy) {
          this.sampleMode = false;
          this.applyGalaxy(this.realGalaxy, this.realNextStep, {
            playWarp: false,
            checkDiff: false,
            resetScope: true,
          });
        } else {
          void this.refreshRealData(false);
        }
      } else {
        this.sampleMode = true;
        const sample = buildSampleGalaxy(this.audience);
        this.applyGalaxy(sample.galaxy, sample.nextStep, {
          playWarp: false,
          checkDiff: false,
          resetScope: true,
        });
      }
    });

    this.activeJobsPillBtn.addEventListener("click", () => {
      this.audio.unlock();
      const quizId = this.activeJobsPillBtn.dataset.quizId;
      const chapterId = this.activeJobsPillBtn.dataset.chapterId;
      if (chapterId) {
        if (!this.layout?.chapterById.has(chapterId) && this.activeView) {
          const owner = this.activeView.allCourses.find((c) =>
            c.chapters.some((ch) => ch.chapter_id === chapterId),
          );
          if (owner) this.setScope({ mode: "course", courseId: owner.course_id });
        }
        if (this.layout?.chapterById.has(chapterId)) {
          const job = this.jobsByChapter.get(chapterId);
          if (job) this.dismissedJobIds.delete(job.id);
          this.focusChapter(chapterId, true);
          return;
        }
      }
      if (quizId) {
        this.bridge.openPractice(quizId, 0);
      }
    });

    document.getElementById("btn-guide-next")?.addEventListener("click", () => {
      this.guideToNextStep();
    });

    document.getElementById("btn-companion-collapse")?.addEventListener("click", () => {
      this.audio.unlock();
      this.companionPanelEl.classList.add("hidden");
      this.companionDockEl.classList.remove("hidden");
    });

    document.getElementById("btn-companion-expand")?.addEventListener("click", () => {
      this.audio.unlock();
      this.companionDockEl.classList.add("hidden");
      this.companionPanelEl.classList.remove("hidden");
    });

    document.getElementById("btn-dock-next")?.addEventListener("click", () => {
      this.guideToNextStep();
    });

    document.getElementById("btn-refresh")?.addEventListener("click", () => {
      this.audio.unlock();
      if (this.sampleMode) {
        const sample = buildSampleGalaxy(this.audience);
        this.applyGalaxy(sample.galaxy, sample.nextStep, { playWarp: false, checkDiff: false });
      } else {
        void this.refreshRealData(true);
      }
    });

    document.getElementById("btn-reset-view")?.addEventListener("click", () => {
      this.audio.unlock();
      this.selectedChapterId = null;
      this.starSystems?.setSelectedChapter(null);
      this.hideStarCard();
      this.engine.resetView(Math.max(28, (this.layout?.outerRadius ?? 42) * 0.84));
    });

    this.audioBtn.addEventListener("click", () => {
      this.audio.toggleMute();
      this.audio.unlock();
      this.updateAudioButton();
    });

    document.getElementById("btn-legend")?.addEventListener("click", () => {
      this.legendPanelEl.classList.toggle("hidden");
    });
    document.getElementById("btn-legend-close")?.addEventListener("click", () => {
      this.legendPanelEl.classList.add("hidden");
    });

    document.getElementById("btn-ignite-close")?.addEventListener("click", () => {
      this.igniteBannerEl.classList.add("hidden");
    });

    document.getElementById("btn-card-close")?.addEventListener("click", () => {
      this.clearSampleForge();
      this.selectedChapterId = null;
      this.selectedKpSlug = null;
      this.starSystems?.setSelectedChapter(null);
      this.hideStarCard();
      this.syncActiveJobsUI();
    });

    // Live Shuangling Tutor & female TTS controls
    this.tutorFormEl.addEventListener("submit", (event) => {
      event.preventDefault();
      this.audio.unlock();
      this.askShuangling(this.tutorInputEl.value);
    });

    this.tutorSpeakBtn.addEventListener("click", () => {
      this.audio.unlock();
      if (!this.selectedChapterId) return;
      const cached = this.tutorReplyByChapter.get(this.selectedChapterId);
      if (cached?.messageId) {
        this.lastTtsMessageId = cached.messageId;
        this.bridge.speakReply(cached.messageId);
      }
    });

    this.tutorStopTtsBtn.addEventListener("click", () => {
      this.bridge.stopSpeech();
      this.shuangling.setSpeaking(this.tutorRunning);
    });

    this.tutorSettingsBtn.addEventListener("click", () => {
      this.bridge.openSettings();
    });

    this.tutorCancelBtn.addEventListener("click", () => {
      this.bridge.cancelTutor();
      this.tutorRunning = false;
      this.shuangling.setSpeaking(false);
      const current = this.selectedChapterId
        ? this.layout?.chapterById.get(this.selectedChapterId)
        : null;
      if (current) this.renderTutorSection(current);
    });

    // Forge controls
    this.forgeQuizBtn.addEventListener("click", () => this.startForgeForSelected());

    this.forgeCancelBtn.addEventListener("click", () => {
      if (this.sampleMode) {
        this.clearSampleForge();
        this.effects.setForgeTarget(null);
        const current = this.selectedChapterId
          ? this.layout?.chapterById.get(this.selectedChapterId)
          : null;
        if (current) this.renderStarCard(current);
        return;
      }
      if (this.localForgeError && this.localForgeError.chapterId === this.selectedChapterId) {
        this.localForgeError = null;
      } else if (this.selectedChapterId) {
        const job = this.jobsByChapter.get(this.selectedChapterId);
        if (job) this.dismissedJobIds.add(job.id);
      }
      const current = this.selectedChapterId
        ? this.layout?.chapterById.get(this.selectedChapterId)
        : null;
      if (current) this.renderStarCard(current);
    });

    this.forgeOpenBtn.addEventListener("click", () => {
      if (!this.selectedChapterId) return;
      const job = this.jobsByChapter.get(this.selectedChapterId);
      if (job?.quizSessionId) {
        this.sessionReadyJobIds.delete(job.id);
        this.bridge.openPractice(job.quizSessionId, 0);
      }
    });

    this.forgeRetryBtn.addEventListener("click", () => {
      if (!this.selectedChapterId) return;
      const job = this.jobsByChapter.get(this.selectedChapterId);
      if (!job) return;
      this.audio.unlock();
      this.audio.playForgePulse();
      this.dismissedJobIds.delete(job.id);
      this.jobsByChapter.set(this.selectedChapterId, { ...job, status: "QUEUED", errorMessage: null });
      const current = this.layout?.chapterById.get(this.selectedChapterId);
      if (current) this.renderStarCard(current);
      this.syncActiveJobsUI();
      const targetChapterId = this.selectedChapterId;
      this.bridge.retryQuizJob(job.id, (message) => {
        if (this.disposed) return;
        this.localForgeError = { chapterId: targetChapterId, message };
        const placed = this.selectedChapterId
          ? this.layout?.chapterById.get(this.selectedChapterId)
          : null;
        if (placed) this.renderStarCard(placed);
      });
    });

    this.reviewMistakeBtn.addEventListener("click", () => {
      if (!this.selectedChapterId || !this.layout) return;
      const ch = this.layout.chapterById.get(this.selectedChapterId)?.chapter;
      if (!ch?.latest_mistake_quiz_id) return;
      if (this.sampleMode) {
        this.startForgeForSelected();
        return;
      }
      this.bridge.openPractice(ch.latest_mistake_quiz_id, ch.latest_mistake_position ?? 0);
    });

    this.openChapterBtn.addEventListener("click", () => {
      if (!this.selectedChapterId) return;
      if (this.sampleMode) {
        this.companionSpeechEl.textContent =
          "示例星系中的章节为演示数据，切换回「真实星系」即可打开真实课本章节！";
        return;
      }
      this.bridge.openChapter(this.selectedChapterId);
    });

    this.timelinePlayBtn.addEventListener("click", () => {
      this.audio.unlock();
      if (!this.layout || this.layout.milestones.length < 2) return;
      if (!this.timelinePlaying && this.timelineProgress >= 0.99) {
        this.timelineProgress = 0;
        this.timelineSlider.value = "0";
      }
      this.timelinePlaying = !this.timelinePlaying;
      this.updateTimelineControls();
    });

    this.timelineSlider.addEventListener("input", () => {
      this.timelinePlaying = false;
      this.timelineProgress = Number(this.timelineSlider.value) / 1000;
      this.updateTimelineControls();
    });

    window.addEventListener("keydown", this.onKeyDown);
  }

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      this.legendPanelEl.classList.add("hidden");
      this.hideStarCard();
      this.selectedChapterId = null;
      this.starSystems?.setSelectedChapter(null);
    }
  };

  private bindCanvasEvents(): void {
    let tap: { id: number; x: number; y: number } | null = null;
    this.canvas.addEventListener("pointerdown", (e) => {
      this.audio.unlock();
      tap = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (tap?.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 6) tap = null;
      if (e.pointerType === "touch") return;
      const hit = this.pick(e.clientX, e.clientY);
      if (hit?.kind === "chapter" || hit?.kind === "moon") {
        this.starSystems?.setHoveredChapter(hit.chapterId);
        this.canvas.style.cursor = "pointer";
      } else if (hit?.kind === "nebula") {
        this.starSystems?.setHoveredChapter(null);
        this.canvas.style.cursor = "pointer";
      } else {
        this.starSystems?.setHoveredChapter(null);
        this.canvas.style.cursor = "grab";
      }
    });

    this.canvas.addEventListener("pointercancel", () => { tap = null; });
    this.canvas.addEventListener("pointerup", (e) => {
      if (!tap || tap.id !== e.pointerId) return;
      const distance = Math.hypot(e.clientX - tap.x, e.clientY - tap.y);
      tap = null;
      if (distance > 6) return;

      const hit = this.pick(e.clientX, e.clientY);
      if (!hit) return;
      if (hit.kind === "chapter") {
        this.focusChapter(hit.chapterId, true);
      } else if (hit.kind === "moon") {
        this.focusChapter(hit.chapterId, true);
        this.selectedKpSlug = hit.slug;
        const placed = this.layout?.chapterById.get(hit.chapterId);
        if (placed) this.renderStarCard(placed);
      } else if (hit.kind === "nebula") {
        this.focusNebula(hit.interestId);
      }
    });
  }

  private pick(clientX: number, clientY: number): HitTarget | null {
    if (!this.starSystems) return null;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.engine.camera);
    const hits = this.raycaster.intersectObjects(this.starSystems.hitMeshes, false);
    const hit = hits.find(({ object }) => object.parent?.visible);
    return (hit?.object.userData.hitTarget as HitTarget | undefined) ?? null;
  }

  private tick(dt: number, elapsed: number): void {
    this.background?.update(elapsed, this.engine.renderer.getPixelRatio());
    this.starSystems?.update(elapsed);
    this.shuangling.update(dt, elapsed);
    this.effects.update(dt, elapsed);
    if (!this.engine.touch || elapsed >= this.nextLabelUpdate) {
      this.nextLabelUpdate = elapsed + 0.03;
      this.syncProjectedLabels();
    }

    if (this.timelinePlaying && this.layout && this.layout.milestones.length >= 2) {
      this.timelineProgress = Math.min(1, this.timelineProgress + dt * 0.14);
      this.timelineSlider.value = String(Math.round(this.timelineProgress * 1000));
      if (this.timelineProgress >= 1) {
        this.timelinePlaying = false;
      }
      this.updateTimelineControls();
    }
  }

  private exposeDebugHandle(): void {
    const api = {
      getState: () => ({
        audience: this.audience,
        sampleMode: this.sampleMode,
        quality: this.engine.quality,
        touch: this.engine.touch,
        pixelRatio: this.engine.renderer.getPixelRatio(),
        drawCalls: this.engine.renderer.info.render.calls,
        triangles: this.engine.renderer.info.render.triangles,
        companionName: this.theme.companionName,
        courses: this.layout?.courses.length ?? 0,
        chapters: this.layout?.chapters.length ?? 0,
        nebulae: this.layout?.nebulae.length ?? 0,
        selectedChapterId: this.selectedChapterId,
        recommendedChapterId: this.layout?.recommendedChapterId ?? null,
        activeJobs: Array.from(this.jobsByChapter.values()).filter((j) =>
          isActiveJobStatus(j.status),
        ).length,
        ignites: this.lastIgnites,
        timelineProgress: this.timelineProgress,
      }),
      focusChapter: (id: string) => this.focusChapter(id, true),
      setSampleMode: (on: boolean) => {
        if (on === this.sampleMode) return;
        this.toggleModeBtn.click();
      },
      setTimeline: (progress01: number) => {
        this.timelinePlaying = false;
        this.timelineProgress = Math.max(0, Math.min(1, progress01));
        this.timelineSlider.value = String(Math.round(this.timelineProgress * 1000));
        this.updateTimelineControls();
      },
      triggerIgnite: (chapterId: string) => {
        const ch = this.layout?.chapterById.get(chapterId);
        if (!ch) return;
        this.celebrateIgnite({
          chapterId,
          chapterTitle: ch.chapter.title,
          kind: "UPGRADED_CONSISTENT",
          headline: `恒星跃升 · 「${ch.chapter.title}」已点亮`,
          detail: "点亮动画已触发。",
        });
      },
    };
    Object.assign(window, { __galaxy: api });
  }

  sendExit(): void {
    this.dispose();
    this.bridge.sendEvent({ channel: SCENE_CHANNEL, type: "exit" });
  }

  sendReady(): void {
    this.bridge.sendEvent({ channel: SCENE_CHANNEL, type: "ready" });
  }

  sendError(message: string): void {
    this.bridge.sendEvent({ channel: SCENE_CHANNEL, type: "error", message });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.toolbarResize.disconnect();
    this.clearSampleForge();
    this.bridge.cancelTutor();
    this.bridge.stopSpeech();
    window.removeEventListener("keydown", this.onKeyDown);
    this.bridge.dispose();
    this.audio.dispose();
    this.background?.dispose();
    this.starSystems?.dispose();
    this.shuangling.dispose();
    this.effects.dispose();
    Object.values(this.textures).forEach((tex) => tex.dispose());
    this.engine.dispose();
  }
}
