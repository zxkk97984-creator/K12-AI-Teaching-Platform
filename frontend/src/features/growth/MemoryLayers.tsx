import { useCallback, useEffect, useState } from "react";

type Layer = {
  id: string;
  name: string;
  count: number;
  unit: string;
  summary: string;
  items: { id: string; label: string; meta?: string }[];
};

type MapPayload = {
  layers: Layer[];
  totals?: {
    semantic?: {
      confirmed?: number;
      stated?: number;
      inferred?: number;
      unknown?: number;
      documents?: number;
    };
  };
  notice: string;
};

/**
 * Five logical memory layers with real counts. Nothing here is a mastery score:
 * the card only explains where the information lives and how trustworthy it is.
 */
export function MemoryLayers() {
  const [payload, setPayload] = useState<MapPayload | null>(null);
  const load = useCallback(async (active: () => boolean) => {
    try {
      const response = await fetch("/api/v1/growth/personal-memory/map", {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) return;
      const body = (await response.json()) as MapPayload;
      if (active() && body && Array.isArray(body.layers)) setPayload(body);
    } catch {
      // The card is informative only; a failure leaves the page unchanged.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void load(() => !cancelled);
    const refreshed = () => void load(() => !cancelled);
    window.addEventListener("growth:memory-updated", refreshed);
    return () => {
      cancelled = true;
      window.removeEventListener("growth:memory-updated", refreshed);
    };
  }, [load]);

  if (!payload) return null;
  const semantic = payload.totals?.semantic;
  return (
    <section className="memory-layers" data-testid="memory-layers" aria-label="记忆分层">
      <div className="memory-layers-head">
        <h2>记忆分层</h2>
        <p className="growth-muted">{payload.notice}</p>
      </div>
      <ul className="memory-layers-list">
        {payload.layers.map((layer) => (
          <li key={layer.id} data-layer={layer.id}>
            <div className="memory-layers-count">
              <strong>{layer.name}</strong>
              <span>
                {layer.count} {layer.unit}
              </span>
            </div>
            <p>{layer.summary}</p>
          </li>
        ))}
      </ul>
      {semantic ? (
        <p className="growth-muted">
          可信度分布：已确认 {semantic.confirmed ?? 0} · 学生明说 {semantic.stated ?? 0} · 系统推断{" "}
          {semantic.inferred ?? 0} · 来源未确认 {semantic.unknown ?? 0} · 手写文档{" "}
          {semantic.documents ?? 0}
        </p>
      ) : null}
    </section>
  );
}
