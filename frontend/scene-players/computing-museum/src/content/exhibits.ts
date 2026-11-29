import type { KnowledgeBase } from './types';
import { ORIGINS_KNOWLEDGE } from './exhibits/origins';
import { ELECTRONIC_KNOWLEDGE } from './exhibits/electronic';
import { TRANSISTOR_KNOWLEDGE } from './exhibits/transistor';
import { PERSONAL_KNOWLEDGE } from './exhibits/personal';
import { INTERNET_KNOWLEDGE } from './exhibits/internet';
import { AI_KNOWLEDGE } from './exhibits/ai';

/** 全部展品知识卡（24 件），key 为 knowledgeId */
export const KNOWLEDGE: KnowledgeBase = {
  ...ORIGINS_KNOWLEDGE,
  ...ELECTRONIC_KNOWLEDGE,
  ...TRANSISTOR_KNOWLEDGE,
  ...PERSONAL_KNOWLEDGE,
  ...INTERNET_KNOWLEDGE,
  ...AI_KNOWLEDGE,
};

export const KNOWLEDGE_IDS: string[] = Object.keys(KNOWLEDGE);

export function getKnowledge(id: string) {
  return KNOWLEDGE[id];
}
