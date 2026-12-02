import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { PageHeading } from "../../app/layout/pageChrome";
import { BackLink } from "../../shared/ui/BackLink";
import { useAccount } from "../identity/AccountContext";
import type { Stage } from "../identity/types";
import { SCENE_CATALOG_PATH, scenes, type Scene } from "./catalog";
import { SCENE_CHANNEL, type SceneAudience, type SceneEvent, type SceneInit } from "./protocol";
import { useSceneBridge } from "./sceneBridge";
import "./experiences3d.css";

const audiences: Record<Stage, SceneAudience> = {
  PRIMARY_LOWER: "primary", PRIMARY_UPPER: "primary", JUNIOR: "middle", SENIOR: "high",
};

export function SceneCatalogPage() {
  const account = useAccount();
  if (account?.user.role !== "student") return <Navigate to="/workbench" replace />;
  if (!account.profile?.stage) return <Navigate to="/onboarding" replace />;

  return <main className="scene-catalog">
    <PageHeading title="3D 体验" />
    <div className="scene-grid">
      {scenes.map((scene, index) => <article key={scene.id} className="scene-card">
        <div className="scene-card-media">
          <img src={scene.cover} alt="" width="640" height="360" decoding="async" />
          <span className="scene-card-badge" aria-hidden="true">{scene.badge ?? "3D 沉浸场馆"}</span>
        </div>
        <div className="scene-card-content">
          <div className="scene-card-copy">
            <span className="scene-card-index" aria-hidden="true">SCENE {String(index + 1).padStart(2, "0")}</span>
            <h2>{scene.title}</h2>
            <p>{scene.description}</p>
          </div>
          <div className="scene-card-footer">
            <Link className="scene-entry" data-pet-avoid to={`${SCENE_CATALOG_PATH}/${scene.id}`} state={{ fromSceneCatalog: true }}
              aria-label={`进入体验：${scene.title}`}>进入体验 <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </article>)}
    </div>
  </main>;
}

export function ScenePlayerPage() {
  const account = useAccount();
  const { sceneId } = useParams();
  const scene = scenes.find((item) => item.id === sceneId);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    document.title = `${scene?.title ?? "3D 体验"} · K12学习平台`;
  }, [scene]);
  if (account?.user.role !== "student") return <Navigate to="/workbench" replace />;
  if (!account.profile?.stage) return <Navigate to="/onboarding" replace />;
  if (!scene) return <main className="scene-player scene-player-message">
    <h1>这个 3D 场景不存在</h1>
    <ReturnToScenes />
  </main>;

  const audience = audiences[account.profile.stage];
  return <SceneFrame key={`${scene.id}:${account.user.id}:${audience}:${attempt}`} scene={scene} audience={audience}
    accountId={account.user.id} onRetry={() => setAttempt((value) => value + 1)} />;
}

function ReturnToScenes() {
  const { state } = useLocation();
  const navigate = useNavigate();
  return <BackLink to={SCENE_CATALOG_PATH} label="返回 3D 体验" onClick={(event) => {
    if (state?.fromSceneCatalog && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      void navigate(-1);
    }
  }} />;
}

function SceneFrame({ scene, audience, accountId, onRetry }: {
  scene: Scene; audience: SceneAudience; accountId: string; onRetry: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const fromCatalog = Boolean(useLocation().state?.fromSceneCatalog);
  const navigate = useNavigate();
  const [state, setState] = useState<
    | { type: "loading"; label: string; progress: number | null }
    | { type: "ready" }
    | { type: "error"; message: string }
  >({ type: "loading", label: "正在加载 3D 场景，请稍候…", progress: null });
  useSceneBridge(frame, scene);

  useEffect(() => {
    const onMessage = (event: MessageEvent<Partial<SceneEvent> | null>) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow ||
        event.data?.channel !== SCENE_CHANNEL) return;
      switch (event.data.type) {
        case "progress": {
          const payload = event.data;
          setState((current) => {
            if (current.type !== "loading") return current;
            const nextLabel = typeof payload.label === "string" && payload.label.trim()
              ? payload.label.trim()
              : current.label;
            const rawProgress = payload.progress;
            const nextProgress = typeof rawProgress === "number" && Number.isFinite(rawProgress)
              ? Math.max(current.progress ?? 0, Math.min(1, Math.max(0, rawProgress)))
              : current.progress;
            return { type: "loading", label: nextLabel, progress: nextProgress };
          });
          break;
        }
        case "ready": setState({ type: "ready" }); break;
        case "exit":
          if (fromCatalog) void navigate(-1);
          else void navigate(SCENE_CATALOG_PATH, { replace: true });
          break;
        case "error": setState({
          type: "error",
          message: typeof event.data.message === "string" ? event.data.message : "请重新加载场景。",
        }); break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [fromCatalog, navigate]);

  useEffect(() => {
    if (state.type !== "loading") return;
    const timeout = window.setTimeout(() => {
      setState({ type: "error", message: "场景加载超时，请重新加载。" });
    }, 45_000);
    return () => window.clearTimeout(timeout);
  }, [state.type]);

  const initialize = () => {
    const message: SceneInit = {
      channel: SCENE_CHANNEL, type: "init", audience,
      storageKey: `k12.3d:${scene.id}:${encodeURIComponent(accountId)}:progress.v1`,
    };
    frame.current?.contentWindow?.postMessage(message, window.location.origin);
  };

  return <main className="scene-player" aria-label={scene.title}>
    {state.type === "error" ? <div className="scene-player-message" role="alert">
      <h1>暂时无法打开{scene.title}</h1>
      <p>{state.message}</p>
      <div className="scene-player-actions"><button type="button" onClick={onRetry}>重新加载</button><ReturnToScenes /></div>
    </div> : <>
      <iframe
        ref={frame}
        src={`/scene-players/${scene.id}/index.html`}
        title={scene.title}
        onLoad={initialize}
        allow="autoplay; pointer-lock; fullscreen"
        allowFullScreen
      />
      {state.type === "loading" ? <div className="scene-player-loading" role="status" aria-live="polite" aria-busy="true">
        <div className="scene-player-loading-inner">
          <progress className="scene-loading-spinner" aria-label={`正在加载${scene.title}`} />
          <h1 className="scene-player-loading-title">{scene.title}</h1>
          <div className={`scene-loading-bar${state.progress === null ? " is-indeterminate" : ""}`} aria-hidden="true">
            <span
              className="scene-loading-bar-fill"
              style={state.progress === null ? undefined : { transform: `scaleX(${Math.max(0.04, state.progress)})` }}
            />
          </div>
          <p className="scene-player-loading-phase">{state.label}</p>
        </div>
      </div> : null}
    </>}
  </main>;
}
