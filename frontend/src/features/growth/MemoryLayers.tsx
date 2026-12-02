import { useCallback, useEffect, useState } from "react";
import { useAccount } from "../identity/AccountContext";
import { peekCached, setCached } from "../../shared/cache/readCache";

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

function LayerIcon({ id }: { id: string }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.85,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (id === "WORKING") return <svg {...common}><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg>;
  if (id === "EPISODIC") return <svg {...common}><path d="M4 6h16v10H8l-4 4z" /><path d="M8 10h8M8 13h5" /></svg>;
  if (id === "SEMANTIC") return <svg {...common}><path d="M12 3.5 14 5l2.5-.1.9 2.3 2.1 1.3-.8 2.4.8 2.4-2.1 1.3-.9 2.3L14 17l-2 1.5L10 17l-2.5.1-.9-2.3-2.1-1.3.8-2.4-.8-2.4 2.1-1.3.9-2.3L10 5z" /><path d="m9 11.5 2 2 4-4.5" /></svg>;
  if (id === "LEARNING") return <svg {...common}><path d="M4 19h16M7 16V9m5 7V5m5 11v-4" /></svg>;
  return <svg {...common}><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H20v16H7.5A2.5 2.5 0 0 0 5 21.5z" /><path d="M5 5.5v16M9 7.5h7M9 11.5h5" /></svg>;
}

/**
 * Five logical memory layers with real counts. Nothing here is a mastery score:
 * the card only explains where the information lives and how trustworthy it is.
 */
export function MemoryLayers() {
  const account = useAccount();
  const cacheKey = `growth:layers:${account?.user.id ?? "anon"}`;
  const [payload, setPayload] = useState<MapPayload | null>(() => peekCached<MapPayload>(cacheKey)?.data ?? null);
  const load = useCallback(async (active: () => boolean) => {
    try {
      const response = await fetch("/api/v1/growth/personal-memory/map", {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) return;
      const body = (await response.json()) as MapPayload;
      if (active() && body && Array.isArray(body.layers)) {
        setCached(cacheKey, body, { staleTimeMs: 25_000, maxAgeMs: 5 * 60_000 });
        setPayload(body);
      }
    } catch {
      // The card is informative only; a failure leaves the page unchanged.
    }
  }, [cacheKey]);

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
            <div className="memory-layer-top">
              <span className="memory-layer-icon" data-layer={layer.id}><LayerIcon id={layer.id} /></span>
              <strong>{layer.name}</strong>
            </div>
            <div className="memory-layers-count">
              <span>
                {layer.count} {layer.unit}
              </span>
            </div>
            <p>{layer.summary}</p>
          </li>
        ))}
      </ul>
      {semantic ? (
        <p className="memory-credibility-bar growth-muted">
          可信度分布：已确认 {semantic.confirmed ?? 0} · 学生明说 {semantic.stated ?? 0} · 系统推断{" "}
          {semantic.inferred ?? 0} · 来源未确认 {semantic.unknown ?? 0} · 手写文档{" "}
          {semantic.documents ?? 0}
        </p>
      ) : null}
    </section>
  );
}
