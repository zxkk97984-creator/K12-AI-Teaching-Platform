/**
 * 知识内容与挑战题目的数据契约。
 * 运行时仅消费这些结构；展品 3D 实现通过 knowledgeId 关联。
 */

export type ZoneId =
  | 'origins'
  | 'electronic'
  | 'transistor'
  | 'personal'
  | 'internet'
  | 'ai';

export type TierLevel = 'primary' | 'middle' | 'high';

export const TIER_LEVELS: readonly TierLevel[] = ['primary', 'middle', 'high'];

export const TIER_LABELS: Record<TierLevel, string> = {
  primary: '小学',
  middle: '初中',
  high: '高中',
};

export const TIER_HINTS: Record<TierLevel, string> = {
  primary: '用生活里的例子，讲明白它是做什么的',
  middle: '看懂它大致怎么工作',
  high: '深入技术细节与计算机科学原理',
};

/** 同一展品按学段拆分的讲解。每个学段都必须能独立看懂。 */
export interface TierContent {
  /** 一句话开场，用该学段学生能懂的语言 */
  lead: string;
  /** 3~5 条要点，每条 25~70 字 */
  points: string[];
  /** 生活类比或可以动手试试的小实验（可选） */
  analogy?: string;
}

/** 一件展品的完整知识卡。 */
export interface ExhibitKnowledge {
  /** 与 3D 展品实现中的 knowledgeId 完全一致 */
  id: string;
  zoneId: ZoneId;
  name: string;
  enName: string;
  /** 发明 / 诞生时间，例如 "1946 年" */
  years: string;
  /** 发明地 / 发明人 / 机构 */
  place: string;
  /** 24 字以内的展品短标语 */
  tagline: string;
  /** 一句话概述，30~60 字 */
  summary: string;
  /** 发明背景，80~140 字 */
  background: string;
  tiers: Record<TierLevel, TierContent>;
  /** 核心技术原理，2~4 条，每条 30~90 字 */
  principle: string[];
  /** 历史意义，60~110 字 */
  significance: string;
  /** 有趣的科学知识 / 冷知识，60~130 字 */
  funFact: string;
  /** 3~6 个关键词 */
  keywords: string[];
  /** 可选图示说明；前端会按展品主题自动配示意图，标题与注释用于说明 */
  figure?: {
    title: string;
    note: string;
  };
}

export type KnowledgeBase = Record<string, ExhibitKnowledge>;

export interface QuizQuestion {
  id: string;
  /** 所属展区；最终挑战使用 'final' */
  zoneId: ZoneId | 'final';
  question: string;
  /** 4 个选项 */
  options: string[];
  /** 正确选项下标 0~3 */
  answer: number;
  /** 答案解析，40~100 字，说明为什么对 / 为什么错 */
  explanation: string;
}

export interface ZoneQuiz {
  zoneId: ZoneId;
  title: string;
  intro: string;
  /** 每个展区 3 道题 */
  questions: QuizQuestion[];
}
