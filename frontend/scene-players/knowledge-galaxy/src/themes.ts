import type { SceneAudience } from "../../../src/features/experiences3d/protocol";

export type GalaxyTheme = {
  audience: SceneAudience;
  sceneTitle: string;
  stageBadge: string;
  bgColor: number;
  fogColor: number;
  skyZenith: number;
  skyHorizon: number;
  skyNebulaA: number;
  skyNebulaB: number;
  skyDustGold: number;
  coreColor: number;
  coreOuterColor: number;
  astrolabeColor: number;
  astrolabeAccent: number;
  armPalette: readonly number[];
  nebulaPalette: readonly number[];
  astrolabeOpacity: number;
  rimLightColor: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  showTelemetry: boolean;
  companionName: string;
  greetingPrefix: string;
  cssClass: string;
};

/**
 * Unified deep-space celestial palette shared across all learning stages so every
 * student enjoys the same cohesive deep indigo, glacial cyan, and champagne-gold
 * knowledge galaxy aesthetic while preserving stage-appropriate copy and telemetry.
 */
const UNIFIED_COSMIC_PALETTE = {
  bgColor: 0x040814,
  fogColor: 0x050b1a,
  skyZenith: 0x030712,
  skyHorizon: 0x0b1c36,
  skyNebulaA: 0x154970,
  skyNebulaB: 0x331d54,
  skyDustGold: 0x624426,
  coreColor: 0xffe8ad,
  coreOuterColor: 0x4cc4ff,
  astrolabeColor: 0x5cc4f0,
  astrolabeAccent: 0xf4cf78,
  armPalette: [0x4cc9ff, 0xf3ba63, 0xa284ff, 0x4be3b5, 0xff7fa8, 0x73a4ff] as const,
  nebulaPalette: [0xc472ff, 0x3ed8ff, 0xff9a66, 0x56ebb9] as const,
  astrolabeOpacity: 0.22,
  rimLightColor: 0x7fd4ff,
  hemiSkyColor: 0xa4c8f8,
  hemiGroundColor: 0x1a1530,
  bloomStrength: 0.38,
  bloomRadius: 0.42,
  bloomThreshold: 0.72,
} as const;

export const THEMES: Record<SceneAudience, GalaxyTheme> = {
  primary: {
    ...UNIFIED_COSMIC_PALETTE,
    audience: "primary",
    sceneTitle: "我的星星乐园",
    stageBadge: "小学探索版",
    showTelemetry: false,
    companionName: "霜铃伴学",
    greetingPrefix: "欢迎回到你的星星乐园！",
    cssClass: "theme-primary",
  },
  middle: {
    ...UNIFIED_COSMIC_PALETTE,
    audience: "middle",
    sceneTitle: "我的知识星系",
    stageBadge: "初中星图版",
    showTelemetry: false,
    companionName: "霜铃领航员",
    greetingPrefix: "星图已同步完成。",
    cssClass: "theme-middle",
  },
  high: {
    ...UNIFIED_COSMIC_PALETTE,
    audience: "high",
    sceneTitle: "知识星图观测站",
    stageBadge: "高中观测版",
    showTelemetry: true,
    companionName: "霜铃观测员",
    greetingPrefix: "观测站已完成证据聚合。",
    cssClass: "theme-high",
  },
};

export function themeFor(audience: SceneAudience): GalaxyTheme {
  return THEMES[audience] ?? THEMES.middle;
}
