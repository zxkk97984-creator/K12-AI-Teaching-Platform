// 桌虫 / 面板几何（对齐原型 clampDock / placePanel，0-B §2.1/§2.2）

export const DOCK_WIDTH = 140;
export const DOCK_HEIGHT = 168;
export const COMPANION_POSITION_KEY = "shuangling-companion-position";
const DOCK_EDGE_INSET = 8;
export const PANEL_WIDTH = 480;
export const PANEL_HEIGHT = 660;
export const PANEL_GAP = 16;
export const PANEL_MOBILE_BREAKPOINT = 720;
export const DOCK_DRAG_THRESHOLD = 5;
export const DOCK_KEYBOARD_STEP = 24;

export interface Point {
  x: number;
  y: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface PanelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const DEFAULT_DOCK_SIZE: ViewportSize = { width: DOCK_WIDTH, height: DOCK_HEIGHT };

function currentViewport(): ViewportSize {
  return { width: window.innerWidth, height: window.innerHeight };
}

/** Keep a manually moved/resized chat usable when the viewport changes. */
function panelViewportHeight(): number {
  return Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight);
}

export function clampPanel(rect: PanelRect): PanelRect {
  const viewportHeight = panelViewportHeight();
  const maxWidth = Math.max(1, window.innerWidth - 32);
  const maxHeight = Math.max(
    1,
    viewportHeight - (window.innerWidth <= PANEL_MOBILE_BREAKPOINT ? 92 : 32),
  );
  const width = Math.min(maxWidth, Math.max(Math.min(320, maxWidth), rect.width));
  const height = Math.min(maxHeight, Math.max(Math.min(320, maxHeight), rect.height));
  return {
    left: Math.max(16, Math.min(rect.left, window.innerWidth - width - 16)),
    top: Math.max(16, Math.min(rect.top, maxHeight + 16 - height)),
    width,
    height,
  };
}

/** Preserve the original numeric API while supporting a measured dock size. */
export function clampDock(x: number, y: number): Point;
export function clampDock(position: Point, viewport?: ViewportSize, size?: ViewportSize): Point;
export function clampDock(
  positionOrX: Point | number,
  viewportOrY: ViewportSize | number = currentViewport(),
  size: ViewportSize = DEFAULT_DOCK_SIZE,
): Point {
  if (typeof positionOrX === "number") {
    const x = positionOrX;
    const y = typeof viewportOrY === "number" ? viewportOrY : positionOrX;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return defaultDockPosition();
    const mobile = window.innerWidth <= 820;
    return {
      x: Math.max(12, Math.min(x, window.innerWidth - DOCK_WIDTH - 12)),
      y: Math.max(
        76,
        Math.min(y, window.innerHeight - DOCK_HEIGHT - (mobile ? 76 : 12)),
      ),
    };
  }

  const viewport = typeof viewportOrY === "number" ? currentViewport() : viewportOrY;
  const { x, y } = positionOrX;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return defaultDockPosition(viewport, size);
  }
  const maxX = Math.max(0, viewport.width - size.width);
  const maxY = Math.max(0, viewport.height - size.height);
  const insetX = Math.min(DOCK_EDGE_INSET, maxX / 2);
  const insetY = Math.min(DOCK_EDGE_INSET, maxY / 2);
  return {
    x: Math.max(insetX, Math.min(x, maxX - insetX)),
    y: Math.max(insetY, Math.min(y, maxY - insetY)),
  };
}

/** Leave room for page controls in the initial position. */
export function defaultDockPosition(): Point;
export function defaultDockPosition(
  viewport: ViewportSize,
  size: ViewportSize,
  rightInset?: number,
): Point;
export function defaultDockPosition(
  viewport: ViewportSize = currentViewport(),
  size: ViewportSize = DEFAULT_DOCK_SIZE,
  rightInset = 28,
): Point {
  const bottomGap = viewport.width <= 820 ? 184 : 112;
  return clampDock(
    {
      x: viewport.width - size.width - rightInset,
      y: viewport.height - size.height - bottomGap,
    },
    viewport,
    size,
  );
}

/** Keep an edge-anchored dock visible when switching screen sizes. */
export function remapDockPosition(
  position: Point,
  previous: ViewportSize,
  size: ViewportSize = DEFAULT_DOCK_SIZE,
): Point {
  const viewport = currentViewport();
  if (!Number.isFinite(previous.width) || !Number.isFinite(previous.height)) {
    return clampDock(position, viewport, size);
  }
  const rightGap = previous.width - position.x - size.width;
  const bottomGap = previous.height - position.y - size.height;
  const fallback = defaultDockPosition(viewport, size);
  return clampDock(
    {
      x: rightGap <= 48 ? fallback.x : position.x,
      y: bottomGap <= (previous.width <= 820 ? 220 : 140) ? fallback.y : position.y,
    },
    viewport,
    size,
  );
}

/** 面板定位：右侧优先 → 溢出翻左侧 → 钳位；≤720px 底部抽屉（原型 placePanel） */
export function placePanel(dockRect: DOMRect): PanelRect {
  const width = Math.min(PANEL_WIDTH, window.innerWidth - 32);
  const viewportHeight = panelViewportHeight();
  const height = Math.min(PANEL_HEIGHT, Math.max(1, viewportHeight - 100));
  if (window.innerWidth <= PANEL_MOBILE_BREAKPOINT) {
    return {
      left: 16,
      top: Math.max(16, viewportHeight - height - 76),
      width,
      height,
    };
  }
  let left = dockRect.right + PANEL_GAP;
  let top = dockRect.top + dockRect.height - height;
  if (left + width > window.innerWidth - 16 && dockRect.left >= width + PANEL_GAP) {
    left = dockRect.left - width - PANEL_GAP;
  }
  if (left + width > window.innerWidth - 16) {
    left = Math.max(16, window.innerWidth - width - 16);
  }
  if (top < 76) top = 76;
  if (top + height > viewportHeight - 16) top = viewportHeight - height - 16;
  return { left, top, width, height };
}
