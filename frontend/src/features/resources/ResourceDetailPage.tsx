import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ApiError } from "../identity/api";
import { newOpenEventId, recordOpen } from "../study/api";
import { libraryReturn, libraryScope } from "../study/libraryNavigation";
import { getResource } from "./api";
import { ResourceCard } from "./ResourceCard";
import { useLearningPageContext } from "../companion/useLearningPageContext";
import { openCompanion } from "../companion/openCompanion";
import { BackLink } from "../../shared/ui/BackLink";
import type { ResourceSummary } from "./types";
import "./resources.css";

export function ResourceDetailPage() {
  const { resourceId = "" } = useParams();
  const navigate = useNavigate();
  const search = useLocation().search;
  const scope = libraryScope(search);
  const from = new URLSearchParams(search).get("from");
  const returnPath = scope ? libraryReturn(search) : from === "animations" ? "/animations" : from === "activities" ? "/activities?purpose=LESSON" : "/resources";
  const returnLabel = scope ? "教学资料" : from === "animations" ? "动画讲解" : from === "activities" ? "动画与实验" : "教学资料";
  const [resource, setResource] = useState<ResourceSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const openEventId = useRef<string | null>(null);
  const openEventResource = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setResource(null);
    if (openEventResource.current !== resourceId) {
      openEventResource.current = resourceId;
      openEventId.current = null;
    }
    void getResource(resourceId, scope)
      .then(async (item) => {
        if (!active) return;
        setResource(item);
        // A detail view is an explicit open fact. File availability remains
        // authoritative in the card and content endpoint.
        try {
          openEventId.current ??= newOpenEventId("RESOURCE", item.id);
          await recordOpen("RESOURCE", item.id, openEventId.current, scope);
        } catch {
          // History failure must not prevent opening an otherwise visible item.
        }
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(
          reason instanceof ApiError
            ? reason.message.replace(/^[A-Z_]+:\s*/, "")
            : "资源详情加载失败，请稍后重试。",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
  return () => {
      active = false;
    };
  }, [resourceId, scope]);

  useLearningPageContext(resource ? { page_type:"resource", activity_type:"reading", visible_section:resource.title, selected_text:resource.title } : null);

  const displayTitle = resource ? (resource.title.replace(/^[（(]\s*html\s*[）)]\s*/i, "").trim() || resource.title) : "资源详情";

  return (
    <main className="resource-library resource-detail-page" data-testid="resource-detail">
      <header className="resource-library-header">
        <div className="resource-detail-heading">
          <BackLink label={`返回${returnLabel}`} onClick={() => navigate(returnPath)} />
          <h1>{displayTitle}</h1>
        </div>
        {resource ? <button type="button" className="secondary resource-ask-button" onClick={() => openCompanion({
          page_type: "resource", activity_type: "reading", visible_section: displayTitle,
          selected_text: window.getSelection()?.toString().trim().slice(0, 4000) || displayTitle,
          suggestedQuestion: `我正在看「${displayTitle}」，请帮我理解这份资料。`,
        })}>问问老师</button> : null}
      </header>
      {loading ? <p role="status">正在读取资源…</p> : null}
      {error ? <p className="resource-error" role="alert">{error}</p> : null}
      {resource ? <ResourceCard resource={resource} showTitle={false} scope={scope} /> : null}
    </main>
  );
}
