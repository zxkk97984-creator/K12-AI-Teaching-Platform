export const SCENE_CATALOG_PATH = "/experiences-3d";
export const SCENE_ROUTE = `${SCENE_CATALOG_PATH}/:sceneId`;

export type Scene = {
  id: string;
  title: string;
  description: string;
  cover: string;
};

export const scenes: readonly Scene[] = [
  {
    id: "computing-museum",
    title: "计算机文明探索馆",
    description: "从算盘到人工智能，参观六个展厅，动手体验计算机的发展。",
    cover: "/scene-players/computing-museum/images/computing-gallery.webp",
  },
];
