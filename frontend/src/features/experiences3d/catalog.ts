export const SCENE_CATALOG_PATH = "/experiences-3d";
export const SCENE_ROUTE = `${SCENE_CATALOG_PATH}/:sceneId`;

export type SceneCapability = "learning-bridge";

export type Scene = {
  id: string;
  title: string;
  description: string;
  cover: string;
  badge?: string;
  capabilities?: readonly SceneCapability[];
};

export const scenes: readonly Scene[] = [
  {
    id: "computing-museum",
    title: "计算机文明探索馆",
    description: "从算盘到人工智能，跟随七站语音讲解，或在六个展厅自由探索。",
    cover: "/scene-players/computing-museum/images/computing-gallery.webp",
    badge: "3D 沉浸场馆",
  },
  {
    id: "knowledge-galaxy",
    title: "我的知识星系",
    description: "你学过的每一章都是一颗星。跟着霜铃找到下一颗该点亮的星，实时语音讲解、当场出题练习，回来亲眼看它亮起来。",
    cover: "/scene-players/knowledge-galaxy/images/cover.webp",
    badge: "真实学习星图",
    capabilities: ["learning-bridge"],
  },
];
