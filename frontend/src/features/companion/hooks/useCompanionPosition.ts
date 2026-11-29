import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import {
  DOCK_HEIGHT,
  DOCK_WIDTH,
  DOCK_DRAG_THRESHOLD,
  DOCK_KEYBOARD_STEP,
  clampDock,
  defaultDockPosition,
  remapDockPosition,
  type Point,
  type ViewportSize,
} from "../lib/geometry";
import type { CompanionAiState } from "../types";

export interface CompanionParkingOptions {
  target: string;
  size?: number | ViewportSize;
  avoidSelectors?: string;
}

type CompanionParkingInput = string | CompanionParkingOptions;

function clampCompact(
  x: number,
  y: number,
  size = 44,
  minimumTop = 8,
): Point {
  return {
    x: Math.max(12, Math.min(x, window.innerWidth - size - 12)),
    y: Math.max(
      minimumTop,
      Math.min(y, window.innerHeight - (window.innerWidth < 768 ? 132 : 56)),
    ),
  };
}

export function useCompanionPosition(
  userId: string,
  parking?: CompanionParkingInput,
  positionalAvoidSelectors?: string,
) {
  const parkingTarget =
    typeof parking === "string" ? parking : parking?.target;
  const avoidSelectors =
    typeof parking === "string" ? positionalAvoidSelectors : parking?.avoidSelectors;
  const configuredSize = typeof parking === "object" ? parking.size : undefined;
  const dockSize: ViewportSize =
    typeof configuredSize === "number"
      ? { width: configuredSize, height: configuredSize }
      : configuredSize ?? { width: DOCK_WIDTH, height: DOCK_HEIGHT };
  const compactSize = configuredSize === undefined ? (avoidSelectors ? 48 : 44) : dockSize.width;

  const key = `k12:companion:${userId}:position:v1`;
  const manuallyPlaced = useRef(false);
  const repark = useRef<() => void>(() => {});
  const [position, setPosition] = useState<Point>(() => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? "null") as
        | (Point & { manual?: boolean; viewport?: ViewportSize })
        | null;
      if (
        stored &&
        Number.isFinite(stored.x) &&
        Number.isFinite(stored.y)
      ) {
        manuallyPlaced.current = stored.manual !== false;
        if (parkingTarget) return clampCompact(stored.x, stored.y, compactSize);
        return stored.viewport &&
          Number.isFinite(stored.viewport.width) &&
          Number.isFinite(stored.viewport.height)
          ? remapDockPosition(stored, stored.viewport, dockSize)
          : clampDock(stored, viewport, dockSize);
      }
    } catch {
      /* storage is optional */
    }
    return defaultDockPosition(viewport, dockSize);
  });
  const [movement, setMovement] = useState<CompanionAiState | null>(null);
  const [dragging, setDragging] = useState(false);
  const current = useRef(position);
  const [parkingPosition, setParkingPosition] = useState<Point | null>(null);
  const [parked, setParked] = useState(false);
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const effectivePosition =
    parkingTarget && parked && parkingPosition
      ? clampCompact(parkingPosition.x, parkingPosition.y, compactSize, 0)
      : parkingTarget
        ? position
        : clampDock(position, viewport, dockSize);
  const clampPosition = (x: number, y: number): Point =>
    parkingTarget
      ? clampCompact(x, y, compactSize)
      : clampDock({ x, y }, viewport, dockSize);
  const previousViewport = useRef(viewport);
  const drag = useRef<{
    x: number;
    y: number;
    origin: Point;
    moved: boolean;
  } | null>(null);
  const move = (next: Point, persist = false) => {
    current.current = next;
    setPosition(next);
    if (persist) {
      try {
        localStorage.setItem(
          key,
          JSON.stringify({
            ...next,
            manual: manuallyPlaced.current,
            viewport: {
              width: window.innerWidth,
              height: window.innerHeight,
            },
          }),
        );
      } catch {
        /* session-only fallback */
      }
    }
  };
  useEffect(() => {
    if (!parkingTarget) {
      setParked(false);
      move(clampDock(current.current, { width: window.innerWidth, height: window.innerHeight }, dockSize));
      return;
    }
    const update = () => {
      const slot = document.querySelector(parkingTarget);
      if (!slot) {
        setParked(false);
        return;
      }
      const bounds = slot.getBoundingClientRect();
      if (!bounds.width) {
        setParked(false);
        return;
      }
      setParkingPosition((previous) =>
        previous?.x === bounds.left && previous.y === bounds.top
          ? previous
          : { x: bounds.left, y: bounds.top },
      );
      const currentPosition = current.current;
      const intersectsControls = [
        ...document.querySelectorAll(
          avoidSelectors ??
            ".codelab-workspace-toolbar, .codelab-editor, .codelab-result-panel, .codelab-workspace-actions, .codelab-filters, .codelab-bank-heading, .codelab-task-list",
        ),
      ].some((element) => {
        const rect = element.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          currentPosition.x < rect.right &&
          currentPosition.x + compactSize > rect.left &&
          currentPosition.y < rect.bottom &&
          currentPosition.y + compactSize > rect.top
        );
      });
      setParked(!manuallyPlaced.current || intersectsControls);
    };
    repark.current = update;
    update();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    const slot = document.querySelector(parkingTarget);
    if (slot) observer?.observe(slot);
    const mutations = new MutationObserver(update);
    mutations.observe(document.body, {
      childList: true,
      subtree: true,
      ...(avoidSelectors
        ? {
            attributes: true,
            attributeFilter: [
              "class",
              "data-panel-open",
              "data-interactive-focused",
            ],
          }
        : {}),
    });
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, { passive: true, capture: true });
    return () => {
      observer?.disconnect();
      mutations.disconnect();
      repark.current = () => {};
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [parkingTarget, key, avoidSelectors, compactSize, dockSize.height, dockSize.width]);
  useEffect(() => {
    const resize = () => {
      move(
        parkingTarget
          ? clampCompact(current.current.x, current.current.y, compactSize)
          : remapDockPosition(
              current.current,
              previousViewport.current,
              dockSize,
            ),
        manuallyPlaced.current,
      );
      previousViewport.current = {
        width: window.innerWidth,
        height: window.innerHeight,
      };
      repark.current();
    };
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [key, parkingTarget, avoidSelectors, compactSize, dockSize.height, dockSize.width]);
  const pointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      origin: effectivePosition,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const pointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const dragState = drag.current;
    if (!dragState) return;
    const dx = event.clientX - dragState.x;
    const dy = event.clientY - dragState.y;
    if (Math.abs(dx) + Math.abs(dy) > DOCK_DRAG_THRESHOLD) {
      dragState.moved = true;
    }
    if (!dragState.moved) return;
    manuallyPlaced.current = true;
    setParked(false);
    setMovement(dx >= 0 ? "running-right" : "running-left");
    move(clampPosition(dragState.origin.x + dx, dragState.origin.y + dy));
  };
  const pointerUp = () => {
    if (drag.current?.moved) {
      move(current.current, true);
      repark.current();
    }
    setMovement(null);
    setDragging(false);
  };
  const pointerCancel = () => {
    drag.current = null;
    setMovement(null);
    setDragging(false);
  };
  const wasDragged = () => {
    const moved = drag.current?.moved;
    drag.current = null;
    return moved;
  };
  const keyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = DOCK_KEYBOARD_STEP;
    const delta: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const movementDelta = delta[event.key];
    if (!movementDelta) return;
    event.preventDefault();
    manuallyPlaced.current = true;
    setParked(false);
    move(
      clampPosition(
        effectivePosition.x + movementDelta.x,
        effectivePosition.y + movementDelta.y,
      ),
      true,
    );
    repark.current();
  };
  return {
    position: effectivePosition,
    movement,
    dragging,
    pointerDown,
    pointerMove,
    pointerUp,
    pointerCancel,
    wasDragged,
    keyDown,
  };
}
