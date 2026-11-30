import type { ZoneId, TierLevel } from '../content/types';
import { ZONE_BY_ID, ZONES } from '../world/layout';
import { KNOWLEDGE_IDS } from '../content/exhibits';

export interface QuizResult {
  bestCorrect: number;
  total: number;
  passed: boolean;
  attempts: number;
}

export interface ProgressData {
  version: number;
  startedAt: number;
  updatedAt: number;
  visitedZones: ZoneId[];
  /** knowledgeId -> 已看过的学段 */
  learned: Record<string, TierLevel[]>;
  /** 跨展品共享的任务步骤（例如个人计算机展区的 CLI + GUI） */
  steps: Partial<Record<ZoneId, string[]>>;
  completedZones: ZoneId[];
  badges: string[];
  quizzes: Partial<Record<ZoneId, QuizResult>>;
  finalQuiz: QuizResult | null;
  titleEarned: boolean;
  /** 已看完的知识动画（knowledgeId） */
  storiesSeen: string[];
  storiesSkipped: string[];
  /** 是否看过中央 AI 简史（或已跳过） */
  aiHistoryDone: boolean;
  /** 小智导览当前步骤与开关 */
  guideStepId: string | null;
  guideEnabled: boolean;
}

export type ProgressEvent =
  | { type: 'change' }
  | { type: 'zone-visited'; zoneId: ZoneId }
  | { type: 'task-step'; zoneId: ZoneId; stepId: string; count: number; total: number }
  | { type: 'zone-completed'; zoneId: ZoneId; badgeId: string; badgeName: string }
  | { type: 'knowledge'; knowledgeId: string }
  | { type: 'story'; storyId: string }
  | { type: 'ai-history' }
  | { type: 'guide-step'; stepId: string }
  | { type: 'quiz'; zoneId: ZoneId | 'final'; passed: boolean; correct: number; total: number }
  | { type: 'title-earned' };

const VERSION = 1;

function emptyData(): ProgressData {
  return {
    version: VERSION,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    visitedZones: [],
    learned: {},
    steps: {},
    completedZones: [],
    badges: [],
    quizzes: {},
    finalQuiz: null,
    titleEarned: false,
    storiesSeen: [],
    storiesSkipped: [],
    aiHistoryDone: false,
    guideStepId: null,
    guideEnabled: true,
  };
}

/**
 * 探索进度 / 徽章 / 知识学习 / 挑战成绩的持久化管理。
 * 所有修改都即时写 localStorage（防抖），并派发事件给 UI。
 */
export class ProgressManager {
  data: ProgressData = emptyData();
  readonly totalKnowledge = KNOWLEDGE_IDS.length;
  private listeners = new Set<(e: ProgressEvent) => void>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private storageAvailable = true;
  private savedBeforePreview: ProgressData | null = null;

  constructor(private readonly storageKey: string) {
    this.load();
  }

  on(listener: (e: ProgressEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(e: ProgressEvent): void {
    for (const l of this.listeners) {
      try {
        l(e);
      } catch (err) {
        console.error('[progress] listener error', err);
      }
    }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<ProgressData>;
      if (!parsed || parsed.version !== VERSION) return;
      const base = emptyData();
      this.data = {
        ...base,
        ...parsed,
        visitedZones: Array.isArray(parsed.visitedZones) ? parsed.visitedZones : [],
        learned: parsed.learned && typeof parsed.learned === 'object' ? parsed.learned : {},
        steps: parsed.steps && typeof parsed.steps === 'object' ? parsed.steps : {},
        completedZones: Array.isArray(parsed.completedZones) ? parsed.completedZones : [],
        badges: Array.isArray(parsed.badges) ? parsed.badges : [],
        quizzes: parsed.quizzes && typeof parsed.quizzes === 'object' ? parsed.quizzes : {},
        finalQuiz: parsed.finalQuiz ?? null,
        storiesSeen: Array.isArray(parsed.storiesSeen) ? parsed.storiesSeen.filter((s) => typeof s === 'string') : [],
        storiesSkipped: Array.isArray(parsed.storiesSkipped) ? parsed.storiesSkipped.filter((s) => typeof s === 'string') : [],
        aiHistoryDone: !!parsed.aiHistoryDone,
        guideStepId: typeof parsed.guideStepId === 'string' ? parsed.guideStepId : null,
        guideEnabled: parsed.guideEnabled !== false,
      };
      // 清理不再存在的内容 id
      for (const id of Object.keys(this.data.learned)) {
        if (!KNOWLEDGE_IDS.includes(id)) delete this.data.learned[id];
      }
      this.data.visitedZones = this.data.visitedZones.filter((z) => !!ZONE_BY_ID[z]);
      this.data.completedZones = this.data.completedZones.filter((z) => !!ZONE_BY_ID[z]);
    } catch (err) {
      console.warn('[progress] 读取存档失败，将以新存档开始', err);
      this.storageAvailable = false;
    }
  }

  private scheduleSave(): void {
    if (!this.storageAvailable || this.savedBeforePreview) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), 250);
  }

  flush(): void {
    if (this.saveTimer !== null) this.saveNow();
  }

  beginPreview(): void {
    if (this.savedBeforePreview) return;
    this.flush();
    this.savedBeforePreview = this.data;
    this.data = emptyData();
  }

  endPreview(): void {
    if (!this.savedBeforePreview) return;
    this.data = this.savedBeforePreview;
    this.savedBeforePreview = null;
  }

  saveNow(): void {
    if (this.savedBeforePreview) return;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      this.data.updatedAt = Date.now();
      localStorage.setItem(this.storageKey, JSON.stringify(this.data));
    } catch (err) {
      console.warn('[progress] 写入存档失败', err);
      this.storageAvailable = false;
    }
  }

  // ---------- 读取 ----------

  get visitedZones(): ZoneId[] {
    return this.data.visitedZones;
  }

  get completedZones(): ZoneId[] {
    return this.data.completedZones;
  }

  get badges(): string[] {
    return this.data.badges;
  }

  get titleEarned(): boolean {
    return this.data.titleEarned;
  }

  get learnedCount(): number {
    return Object.keys(this.data.learned).length;
  }

  get zoneQuizPassedCount(): number {
    return ZONES.filter((z) => this.data.quizzes[z.id]?.passed).length;
  }

  get finalQuizPassed(): boolean {
    return !!this.data.finalQuiz?.passed;
  }

  get allZoneExperimentsDone(): boolean {
    return this.data.completedZones.length >= ZONES.length;
  }

  get storiesSeen(): string[] {
    return this.data.storiesSeen;
  }

  get aiHistoryDone(): boolean {
    return this.data.aiHistoryDone;
  }

  get guideEnabled(): boolean {
    return this.data.guideEnabled;
  }

  get guideStepId(): string | null {
    return this.data.guideStepId;
  }

  hasStorySeen(storyId: string): boolean {
    return this.data.storiesSeen.includes(storyId);
  }

  markStorySeen(storyId: string): void {
    if (!this.data.storiesSeen.includes(storyId)) {
      this.data.storiesSeen.push(storyId);
      this.data.storiesSkipped = this.data.storiesSkipped.filter((id) => id !== storyId);
      this.scheduleSave();
      this.emit({ type: 'story', storyId });
    }
  }

  hasStorySkipped(storyId: string): boolean {
    return this.data.storiesSkipped.includes(storyId);
  }

  markStorySkipped(storyId: string): void {
    if (this.hasStorySeen(storyId) || this.hasStorySkipped(storyId)) return;
    this.data.storiesSkipped.push(storyId);
    this.scheduleSave();
    this.emit({ type: 'story', storyId });
  }

  markAIHistoryDone(skipped = false): void {
    const alreadyDone = this.data.aiHistoryDone;
    this.data.aiHistoryDone = true;
    if (skipped) this.markStorySkipped('ai-history');
    else this.markStorySeen('ai-history');
    if (alreadyDone) return;
    this.scheduleSave();
    this.emit({ type: 'ai-history' });
  }

  setGuideEnabled(enabled: boolean): void {
    this.data.guideEnabled = enabled;
    this.scheduleSave();
    this.emit({ type: 'change' });
  }

  setGuideStep(stepId: string | null): void {
    this.data.guideStepId = stepId;
    this.scheduleSave();
    if (stepId) this.emit({ type: 'guide-step', stepId });
  }

  /** 六枚徽章 + AI 简史完成/跳过，才进入结业终章 */
  get readyForFinale(): boolean {
    return this.data.badges.length >= ZONES.length && this.data.aiHistoryDone;
  }

  /** 场馆探索完成度（0~100） */
  get percent(): number {
    const visited = this.data.visitedZones.length / ZONES.length;
    const experiments = this.data.completedZones.length / ZONES.length;
    const knowledge = this.totalKnowledge > 0 ? this.learnedCount / this.totalKnowledge : 0;
    const quizzes = this.zoneQuizPassedCount / ZONES.length;
    const final = this.finalQuizPassed ? 1 : 0;
    const value = visited * 20 + experiments * 40 + knowledge * 25 + quizzes * 5 + final * 10;
    return Math.round(Math.min(100, Math.max(0, value)));
  }

  isZoneVisited(zoneId: ZoneId): boolean {
    return this.data.visitedZones.includes(zoneId);
  }

  isZoneCompleted(zoneId: ZoneId): boolean {
    return this.data.completedZones.includes(zoneId);
  }

  isKnowledgeLearned(knowledgeId: string): boolean {
    return !!this.data.learned[knowledgeId];
  }

  learnedTiers(knowledgeId: string): TierLevel[] {
    return this.data.learned[knowledgeId] ?? [];
  }

  getTaskSteps(zoneId: ZoneId): string[] {
    return this.data.steps[zoneId] ?? [];
  }

  hasTaskStep(zoneId: ZoneId, stepId: string): boolean {
    return this.getTaskSteps(zoneId).includes(stepId);
  }

  getQuizResult(zoneId: ZoneId): QuizResult | undefined {
    return this.data.quizzes[zoneId];
  }

  // ---------- 写入 ----------

  /** 首次进入展区；返回是否是新发现 */
  visitZone(zoneId: ZoneId): boolean {
    if (!ZONE_BY_ID[zoneId]) return false;
    if (this.data.visitedZones.includes(zoneId)) return false;
    this.data.visitedZones.push(zoneId);
    this.saveNow();
    this.emit({ type: 'zone-visited', zoneId });
    this.emit({ type: 'change' });
    return true;
  }

  /** 阅读知识点（记录具体学段） */
  markKnowledge(knowledgeId: string, tier: TierLevel): boolean {
    const prev = this.data.learned[knowledgeId];
    const isNew = !prev;
    if (prev) {
      if (!prev.includes(tier)) {
        prev.push(tier);
        this.saveNow();
        this.emit({ type: 'knowledge', knowledgeId });
        this.emit({ type: 'change' });
      }
      return false;
    }
    this.data.learned[knowledgeId] = [tier];
    this.saveNow();
    this.emit({ type: 'knowledge', knowledgeId });
    this.emit({ type: 'change' });
    return isNew;
  }

  /** 完成某展区的互动实验：授予徽章 */
  completeZoneExperiment(zoneId: ZoneId): boolean {
    if (!ZONE_BY_ID[zoneId]) return false;
    if (this.data.completedZones.includes(zoneId)) return false;
    this.data.completedZones.push(zoneId);
    const zone = ZONE_BY_ID[zoneId];
    if (!this.data.badges.includes(zone.badgeId)) this.data.badges.push(zone.badgeId);
    this.saveNow();
    this.emit({ type: 'zone-completed', zoneId, badgeId: zone.badgeId, badgeName: zone.badgeName });

    if (this.data.completedZones.length >= ZONES.length && !this.data.titleEarned) {
      this.data.titleEarned = true;
      this.saveNow();
      this.emit({ type: 'title-earned' });
    }
    this.emit({ type: 'change' });
    return true;
  }

  /** 记录跨展品的任务步骤；当步骤数达到 total 时自动完成展区实验并授予徽章 */
  completeTaskStep(
    zoneId: ZoneId,
    stepId: string,
    totalSteps: number,
  ): { newStep: boolean; zoneCompleted: boolean } {
    if (!ZONE_BY_ID[zoneId]) return { newStep: false, zoneCompleted: false };
    if (this.data.completedZones.includes(zoneId)) {
      return { newStep: false, zoneCompleted: true };
    }
    const list = this.data.steps[zoneId] ?? [];
    if (list.includes(stepId)) return { newStep: false, zoneCompleted: false };
    list.push(stepId);
    this.data.steps[zoneId] = list;
    this.saveNow();
    this.emit({
      type: 'task-step',
      zoneId,
      stepId,
      count: list.length,
      total: totalSteps,
    });
    this.emit({ type: 'change' });
    if (list.length >= totalSteps) {
      this.completeZoneExperiment(zoneId);
      return { newStep: true, zoneCompleted: true };
    }
    return { newStep: true, zoneCompleted: false };
  }

  recordZoneQuiz(zoneId: ZoneId, correct: number, total: number, passRatio = 2 / 3): boolean {
    const prev = this.data.quizzes[zoneId];
    const passed = correct / total >= passRatio;
    const result: QuizResult = {
      bestCorrect: Math.max(prev?.bestCorrect ?? 0, correct),
      total,
      passed: (prev?.passed ?? false) || passed,
      attempts: (prev?.attempts ?? 0) + 1,
    };
    this.data.quizzes[zoneId] = result;
    this.saveNow();
    this.emit({ type: 'quiz', zoneId, passed, correct, total });
    this.emit({ type: 'change' });
    return passed;
  }

  recordFinalQuiz(correct: number, total: number, passRatio = 0.75): boolean {
    const prev = this.data.finalQuiz;
    const passed = correct / total >= passRatio;
    this.data.finalQuiz = {
      bestCorrect: Math.max(prev?.bestCorrect ?? 0, correct),
      total,
      passed: (prev?.passed ?? false) || passed,
      attempts: (prev?.attempts ?? 0) + 1,
    };
    this.saveNow();
    this.emit({ type: 'quiz', zoneId: 'final', passed, correct, total });
    this.emit({ type: 'change' });
    return passed;
  }

  reset(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.data = emptyData();
    try {
      localStorage.removeItem(this.storageKey);
    } catch {
      /* ignore */
    }
    this.emit({ type: 'change' });
  }
}
