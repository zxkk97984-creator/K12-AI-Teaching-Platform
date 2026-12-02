import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { clampPanel, placePanel, PANEL_GAP, PANEL_MOBILE_BREAKPOINT, type PanelRect, type Point } from "../lib/geometry";

export type PanelGesture = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** Keep the panel beside the pet, keeping its current size and preferred side. */
function placeBesideDock(dockRect: DOMRect, current: PanelRect | null): PanelRect {
  if (!current) return placePanel(dockRect);
  const width = current.width;
  const height = current.height;
  const viewportWidth = window.innerWidth;
  const viewportHeight = Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight);
  const rightLeft = dockRect.right + PANEL_GAP;
  const leftLeft = dockRect.left - width - PANEL_GAP;
  const rightFits = rightLeft + width <= viewportWidth - 16;
  const leftFits = leftLeft >= 16;
  const preferLeft = current.left + current.width / 2 < dockRect.left + dockRect.width / 2;
  let left: number;
  let top = dockRect.top + dockRect.height - height;

  if (leftFits || rightFits) {
    if (preferLeft && leftFits) left = leftLeft;
    else if (rightFits) left = rightLeft;
    else left = leftLeft;
  } else {
    // Very narrow desktop viewports: fall back to the space above or below.
    left = Math.max(16, Math.min(current.left, viewportWidth - width - 16));
    const above = dockRect.top - height - PANEL_GAP;
    top = above >= 16 ? above : dockRect.bottom + PANEL_GAP;
  }

  top = Math.max(16, Math.min(top, viewportHeight - height - 16));
  return clampPanel({ left, top, width, height });
}

function overlapsDock(rect: PanelRect, dockRect: DOMRect): boolean {
  const gap = 8;
  return rect.left < dockRect.right + gap
    && rect.left + rect.width > dockRect.left - gap
    && rect.top < dockRect.bottom + gap
    && rect.top + rect.height > dockRect.top - gap;
}

export function useCompanionPanel(open: boolean, dock: RefObject<HTMLButtonElement | null>, position: Point) {
  const [rect, setRect] = useState<PanelRect | null>(null);
  const [active, setActive] = useState(false);
  const manual = useRef(false);
  const previousDock = useRef<Point | null>(null);
  const gesture = useRef<{ id: number; x: number; y: number; rect: PanelRect; kind: PanelGesture } | null>(null);

  useEffect(() => {
    if (!open) { gesture.current = null; setActive(false); return; }
    const update = () => {
      if (!dock.current) return;
      const dockRect = dock.current.getBoundingClientRect();
      const dockPoint = { x: dockRect.left, y: dockRect.top };
      const previous = previousDock.current;
      const dockMoved = Boolean(previous && (previous.x !== dockPoint.x || previous.y !== dockPoint.y));
      setRect((current) => {
        if (manual.current && current) {
          // Once the pet moves, re-place the panel on the roomier side with
          // its current size. A manual placement is kept when only the
          // viewport resizes.
          return dockMoved ? placeBesideDock(dockRect, current) : clampPanel(current);
        }
        return placeBesideDock(dockRect, current);
      });
      previousDock.current = dockPoint;
    };
    update();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (dock.current) observer?.observe(dock.current);
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, [open, dock, position.x, position.y]);

  const clearOfDock = (rect: PanelRect): PanelRect => {
    if (!dock.current) return rect;
    const dockRect = dock.current.getBoundingClientRect();
    return overlapsDock(rect, dockRect) ? placeBesideDock(dockRect, rect) : rect;
  };

  const pointerDown = (event: PointerEvent<HTMLElement>, kind: PanelGesture) => {
    if (!rect || gesture.current || event.button !== 0 || (kind === "move" && (event.target as HTMLElement).closest("button,a,input,select,textarea"))) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, rect, kind };
    manual.current = true;
    setActive(true);
  };
  const pointerMove = (event: PointerEvent<HTMLElement>) => {
    const start = gesture.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (start.kind === "move") {
      setRect(clearOfDock(clampPanel({ ...start.rect, left: start.rect.left + dx, top: start.rect.top + dy })));
      return;
    }
    const west = start.kind.includes("w"), north = start.kind.includes("n");
    const { left, top, width, height } = start.rect;
    const right = left + width, bottom = top + height;
    const next = clampPanel({ ...start.rect,
      width: width + (west ? -dx : start.kind.includes("e") ? dx : 0),
      height: height + (north ? -dy : start.kind.includes("s") ? dy : 0),
    });
    // Resize against the opposite edge, including when minimum size is reached.
    next.width = Math.min(next.width, west ? right - 16 : window.innerWidth - left - 16);
    next.height = Math.min(next.height, north ? bottom - 16 : window.innerHeight - top - (window.innerWidth <= PANEL_MOBILE_BREAKPOINT ? 76 : 16));
    setRect(clearOfDock(clampPanel({ ...next, left: west ? right - next.width : left, top: north ? bottom - next.height : top })));
  };
  const pointerEnd = (event: PointerEvent<HTMLElement>) => {
    if (gesture.current?.id !== event.pointerId) return;
    gesture.current = null;
    setActive(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const resizeBy = (width: number, height: number) => {
    manual.current = true;
    setRect((current) => current ? clearOfDock(clampPanel({ ...current, width: current.width + width, height: current.height + height })) : current);
  };
  return { rect, active, pointerDown, pointerMove, pointerEnd, resizeBy };
}
