import type { TierLevel } from '../content/types';
import { KNOWLEDGE, getKnowledge } from '../content/exhibits';
import { ZONE_BY_ID } from '../world/layout';
import { getAIHistoryDiagram, getExhibitDiagram } from './diagrams';

export interface StoryBeat {
  text: string;
  duration: number;
  sfx?: 'listen' | 'page' | 'whoosh' | 'electric' | 'gear' | 'packet' | 'neuron' | 'unlock';
}

export interface LoadedStory {
  id: string;
  title: string;
  subtitle: string;
  svg: string;
  accent: string;
  beats: StoryBeat[];
  tier: TierLevel | 'history';
}

/** 每个展厅知识点结尾的“AI 线索”——把计算史串成一条通向 AI 的线。 */
export const AI_LINKS: Record<string, string> = {
  abacus: '算盘把计算拆成可重复的口诀和步骤，这就是算法的雏形；今天的 AI 也在执行一层层算法。',
  pascaline: '帕斯卡用齿轮自动完成进位，第一次把“规则”交给机器执行。',
  'difference-engine': '差分机证明复杂计算可以拆成简单重复的步骤，这正是计算机程序的思想。',
  'mechanical-tools': '计算尺和对数把乘除变成加减，这种“换个方式算”的思路后来也启发了计算模型。',
  eniac: 'ENIAC 用电信号执行指令，机器从此可以每秒完成成千上万次运算，为智能计算提供了速度。',
  'vacuum-tube': '真空管是一个电控开关；无数个开关组合起来，就能表达 0 和 1，也能表达逻辑。',
  'punch-card': '打孔卡片把信息变成机器能读的 0/1，数据与程序从此可以大规模输入机器。',
  'machine-room': '存储程序让计算机自动执行指令，这为后来运行复杂的 AI 程序打下了基础。',
  transistor: '晶体管更小、更省电，让一台机器里能塞进越来越多的计算单元。',
  'integrated-circuit': '集成电路把成千上万个晶体管装进芯片，算力开始指数级增长；训练 AI 正需要这股算力。',
  'scale-compare': '器件不断缩小，才让今天的 GPU 能在指甲盖大小的芯片上同时进行海量计算。',
  'logic-lab': '与、或、非这些逻辑门是计算机的“思考积木”，神经网络的基本单元也建立在类似的计算之上。',
  'ibm-pc': '个人电脑把计算机带到每个人的桌面，普通人开始用软件创造数据、文档和图像。',
  macintosh: '图形界面让操作变得直观，更多人愿意使用电脑，人类生产的数据也越来越多。',
  'gui-gallery': '从窗口、图标到触屏，交互方式越来越自然，AI 也沿着“更好用”的方向走进生活。',
  peripherals: '键盘、鼠标、屏幕让人和机器对话；今天与 AI 对话的方式正在变成语音、图像和自然语言。',
  'network-topology': '互联网把分散的计算机连成一张大网，数据可以共享，算力可以协同，AI 才能处理海量信息。',
  packet: '数据包让信息可以拆开、传输、再拼起来；大规模数据的流动是机器学习的重要燃料。',
  'server-fiber': '数据中心和光纤把存储与算力集中起来，为大模型训练提供了基础设施。',
  mobile: '手机让每个人都成为数据的生产者和使用者，移动互联网为 AI 提供了前所未有的数据规模。',
  'neural-network': '人工神经元从数据中调整权重，这正是现代 AI 的核心学习方式。',
  gpu: 'GPU 的并行计算让训练神经网络从“算不动”变成“算得起”，是深度学习爆发的关键推手。',
  'ml-pipeline': '数据、训练、模型、预测——这条流水线就是今天大多数 AI 应用背后的工作方式。',
  'generative-ai': '生成式 AI 通过预测下一个词来创作内容，它把几十年 AI 研究的成果带到了每个人面前。',
};

const beatDuration = (text: string): number => Math.max(2600, Math.min(7200, text.length * 185));

function toBeat(text: string, sfx?: StoryBeat['sfx']): StoryBeat {
  return { text, duration: beatDuration(text), sfx };
}

/** 从现有三层知识卡自动生成“动画讲解节拍”，保证内容与知识卡一致。 */
export function loadKnowledgeStory(knowledgeId: string, tier: TierLevel): LoadedStory | null {
  const knowledge = getKnowledge(knowledgeId);
  if (!knowledge) return null;
  const tierData = knowledge.tiers[tier];
  const zone = ZONE_BY_ID[knowledge.zoneId];
  const beats: StoryBeat[] = [toBeat(tierData.lead, 'listen')];
  beats.push(toBeat(tierData.points[0] ?? tierData.points[1] ?? tierData.lead, 'page'));
  if (tier === 'primary') {
    if (tierData.analogy) beats.push(toBeat(`打个比方：${tierData.analogy}`, 'neuron'));
  } else {
    beats.push(toBeat(tierData.points[1] ?? tierData.points[0] ?? tierData.lead, 'page'));
  }
  if (AI_LINKS[knowledgeId]) beats.push(toBeat(AI_LINKS[knowledgeId], 'listen'));
  return {
    id: knowledgeId,
    title: knowledge.name,
    subtitle: tier === 'primary' ? '小学 · 简单理解' : tier === 'middle' ? '初中 · 工作原理' : '高中 · 技术细节',
    svg: getExhibitDiagram(knowledgeId, zone.accentCss),
    accent: zone.accentCss,
    beats,
    tier,
  };
}

export const AI_HISTORY_BEATS: StoryBeat[] = [
  toBeat('1956 年，一群年轻学者在达特茅斯会议上第一次提出“人工智能”这个词。他们相信，机器可以模拟人的学习与推理。', 'unlock'),
  toBeat('此后几十年，AI 走过两次寒冬：专家系统曾走进企业，却因为知识太难整理、成本太高而退潮。', 'page'),
  toBeat('1997 年，深蓝击败国际象棋世界冠军卡斯帕罗夫。机器第一次在人类引以为傲的智力游戏中获胜。', 'listen'),
  toBeat('2012 年，AlexNet 在图像识别比赛中大幅领先，深度学习正式爆发；GPU 让神经网络的训练成为可能。', 'neuron'),
  toBeat('2022 年以后，生成式 AI 走进普通人的生活：写文章、画图、编程、对话。AI 从实验室来到了每个人身边。', 'whoosh'),
  toBeat('AI 并不是突然出现的魔法，它是算法、芯片、数据、互联网和无数研究者几十年积累的结果。', 'listen'),
];

export function loadAIHistoryStory(): LoadedStory {
  return {
    id: 'ai-history',
    title: 'AI 简史',
    subtitle: '从达特茅斯到生成式 AI',
    svg: getAIHistoryDiagram('#5566c9'),
    accent: '#5566c9',
    beats: AI_HISTORY_BEATS,
    tier: 'history',
  };
}

export function getAIHistoryTitle(index: number): string {
  return (
    [
      '1956 · 达特茅斯会议',
      '1980s · 专家系统与寒冬',
      '1997 · 深蓝战胜棋王',
      '2012 · 深度学习爆发',
      '2022 · 生成式 AI',
    ][index] ?? ''
  );
}

export const STORY_KNOWLEDGE_IDS = Object.keys(KNOWLEDGE);
