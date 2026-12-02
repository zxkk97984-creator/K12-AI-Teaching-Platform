import {
  useEffect,
  useLayoutEffect,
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
  target?: string;
  size?: number | ViewportSize;
  avoidSelectors?: string;
  avoidKey?: string;
  compactFallback?: boolean;
  /** Measure the rendered dock instead of trusting the configured size only. */
  measureElement?: { current: HTMLElement | null };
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
  const avoidKey = typeof parking === "object" ? parking.avoidKey : undefined;
  const compactFallback = typeof parking === "object" && parking.compactFallback;
  const configuredSize = typeof parking === "object" ? parking.size : undefined;
  const measureElement = typeof parking === "object" ? parking.measureElement : undefined;
  const dockSize: ViewportSize =
    typeof configuredSize === "number"
      ? { width: configuredSize, height: configuredSize }
      : configuredSize ?? { width: DOCK_WIDTH, height: DOCK_HEIGHT };
  const [autoPlacement, setAutoPlacement] = useState<{ point: Point; compact: boolean } | null>(null);
  const [measuredSize, setMeasuredSize] = useState<ViewportSize | null>(null);
  const actualDockSize = measuredSize ?? dockSize;
  const compactSize = measureElement ? actualDockSize.width : configuredSize === undefined ? (avoidSelectors ? 48 : 44) : dockSize.width;

  const key = `k12:companion:${userId}:position:v1`;
  const manuallyPlaced = useRef(false);
  const autoCompact = Boolean(autoPlacement?.compact && compactFallback && !manuallyPlaced.current);
  const fullSize = useRef(dockSize);
  const repark = useRef<() => void>(() => {});
  const previousConfiguredSize = useRef<ViewportSize>(dockSize);
  useLayoutEffect(() => {
    if (
      previousConfiguredSize.current.width !== dockSize.width ||
      previousConfiguredSize.current.height !== dockSize.height
    ) {
      previousConfiguredSize.current = dockSize;
      setMeasuredSize(null);
    }

    const element = measureElement?.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (!parkingTarget && !autoCompact) fullSize.current = { width: rect.width, height: rect.height };
      setMeasuredSize((previous) =>
        previous?.width === rect.width && previous.height === rect.height
          ? previous
          : { width: rect.width, height: rect.height },
      );
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measureElement, dockSize.width, dockSize.height, parkingTarget, autoCompact]);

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
        : !manuallyPlaced.current && autoPlacement ? autoPlacement.point : clampDock(position, viewport, actualDockSize);
  const clampPosition = (x: number, y: number): Point =>
    parkingTarget
      ? clampCompact(x, y, compactSize)
      : clampDock({ x, y }, viewport, actualDockSize);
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
  useLayoutEffect(() => {
    if (parkingTarget || !avoidSelectors || manuallyPlaced.current) {
      setAutoPlacement(null);
      return;
    }
    let frame = 0;
    let debounceTimer = 0;
    const dedupeAxis = (values: number[], limit = 24): number[] => {
      const seen = new Set<number>();
      const out: number[] = [];
      for (const value of values) {
        const bucket = Math.round(value / 4);
        if (seen.has(bucket)) continue;
        seen.add(bucket);
        out.push(value);
        if (out.length >= limit) break;
      }
      return out;
    };
    const update = () => {
      frame = 0;
      if (manuallyPlaced.current || document.visibilityState === "hidden") return;
      const nav = document.querySelector(".k12-mobile-nav")?.getBoundingClientRect();
      const viewport = { width: window.innerWidth, height: nav?.height && nav.top > 0 ? Math.min(nav.top, window.innerHeight) : window.innerHeight };
      const blockers = [...document.querySelectorAll<HTMLElement>(avoidSelectors)]
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < viewport.height && rect.left < viewport.width);
      const locate = (size: ViewportSize) => {
        const preferred = defaultDockPosition(viewport, size);
        const collides = (candidate: Point) => blockers.some((rect) =>
          candidate.x < rect.right && candidate.x + size.width > rect.left &&
          candidate.y < rect.bottom && candidate.y + size.height > rect.top,
        );
        if (!collides(preferred)) return preferred;
        const rawXs = [preferred.x, 8, viewport.width - size.width - 8];
        const rawYs = [preferred.y, 8, viewport.height - size.height - 8];
        for (const rect of blockers) {
          rawXs.push(rect.left - size.width - 6, rect.right + 6);
          rawYs.push(rect.top - size.height - 6, rect.bottom + 6);
        }
        const xs = dedupeAxis(rawXs);
        const ys = dedupeAxis(rawYs);
        let best: Point | undefined;
        let distance = Infinity;
        for (const x of xs) for (const y of ys) {
          const point = clampDock({ x, y }, viewport, size);
          const nextDistance = (point.x - preferred.x) ** 2 + (point.y - preferred.y) ** 2;
          if (nextDistance < distance && !collides(point)) {
            best = point;
            distance = nextDistance;
          }
        }
        return best;
      };
      const full = locate(fullSize.current);
      const compact = !full && Boolean(compactFallback);
      const avatarSize = { width: 64, height: 64 };
      const point = full ?? (compact ? locate(avatarSize) : undefined) ?? defaultDockPosition(viewport, compact ? avatarSize : fullSize.current);
      setAutoPlacement(previous => previous?.point.x === point.x && previous.point.y === point.y && previous.compact === compact ? previous : { point, compact });
    };
    const scheduleImmediate = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const scheduleDeferred = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = 0;
        scheduleImmediate();
      }, 60);
    };
    update();
    if (!compactFallback && !/^\/(?:workbench|animations|activities|resources)(?:[/?]|$)/.test(avoidKey ?? "")) return;
    const scope = document.querySelector(".app-shell") ?? document.body;
    const mutations = new MutationObserver(scheduleDeferred);
    mutations.observe(scope, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-focus-mode", "hidden", "open", "class"] });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(scheduleImmediate);
    resize?.observe(scope);
    window.addEventListener("resize", scheduleImmediate);
    window.addEventListener("scroll", scheduleDeferred, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      if (debounceTimer) window.clearTimeout(debounceTimer);
      resize?.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", scheduleImmediate);
      window.removeEventListener("scroll", scheduleDeferred, true);
    };
  }, [avoidKey, avoidSelectors, parkingTarget, compactFallback, actualDockSize.height, actualDockSize.width]);

  useEffect(() => {
    if (!parkingTarget) {
      setParked(false);
      move(clampDock(current.current, { width: window.innerWidth, height: window.innerHeight }, actualDockSize));
      return;
    }
    let frame = 0;
    const update = () => {
      frame = 0;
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
      setParked(!manuallyPlaced.current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    repark.current = update;
    update();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    const slot = document.querySelector(parkingTarget);
    if (slot) observer?.observe(slot);
    const scope = document.querySelector(".app-shell") ?? document.body;
    const mutations = new MutationObserver(schedule);
    mutations.observe(scope, {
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
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      mutations.disconnect();
      repark.current = () => {};
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [parkingTarget, key, avoidSelectors, compactSize, actualDockSize.height, actualDockSize.width]);
  useEffect(() => {
    const resize = () => {
      move(
        parkingTarget
          ? clampCompact(current.current.x, current.current.y, compactSize)
          : remapDockPosition(
              current.current,
              previousViewport.current,
              actualDockSize,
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
  }, [key, parkingTarget, avoidSelectors, compactSize, actualDockSize.height, actualDockSize.width]);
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
    compact: autoCompact,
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
