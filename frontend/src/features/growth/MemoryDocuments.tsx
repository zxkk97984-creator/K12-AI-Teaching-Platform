import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { ApiError, ensureCsrfToken } from "../identity/api";
import { useEditingRegistration } from "../../app/editing/EditingGuard";
import { ModalDialog } from "../../shared/ui/ModalDialog";

type DocumentSummary = {
  id: string;
  title: string;
  is_primary: boolean;
  category: string;
  revision: number;
  ai_enabled: boolean;
  updated_at: string;
};
type DocumentVersion = {
  revision: number;
  action: string;
  created_at: string;
  content_markdown?: string;
  title?: string;
};
type DocumentDetail = DocumentSummary & {
  content_markdown: string;
  versions: DocumentVersion[];
};
type EditorView = "edit" | "preview";

const PRIMARY_TITLE = "个人记忆.md";

async function request<T>(path: string, init: RequestInit = {}, mutation = false): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");
  if (mutation) headers.set("X-CSRF-Token", await ensureCsrfToken());
  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      body?.error?.code ?? "HTTP_" + response.status,
      body?.error?.message ?? body?.detail ?? "请求失败",
      body?.error?.request_id ?? null,
    );
  }
  return body as T;
}

export function MarkdownContent({ content }: { content: string }) {
  return (
    <div className="growth-markdown-content">
      {content.trim() ? (
        <ReactMarkdown
          skipHtml
          components={{
            h1: ({ children }) => <h2>{children}</h2>,
            h2: ({ children }) => <h3>{children}</h3>,
            a: ({ href, children }) => (
              <a href={href && /^(https?:|mailto:)/i.test(href) ? href : undefined} rel="noreferrer">
                {children}
              </a>
            ),
            img: ({ alt }) => <span className="growth-markdown-image-placeholder">{alt || "图片已省略"}</span>,
          }}
        >
          {content}
        </ReactMarkdown>
      ) : (
        <p className="growth-muted">文档目前是空的。点击“编辑 Markdown”写下希望记录的内容。</p>
      )}
    </div>
  );
}

export function MemoryDocuments() {
  const [retry, setRetry] = useState(0);
  const historyRef = useRef<HTMLDetailsElement>(null);
  const [current, setCurrent] = useState<DocumentDetail | null>(null);
  const [content, setContent] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorView, setEditorView] = useState<EditorView>("edit");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [versionPreview, setVersionPreview] = useState<DocumentVersion | null>(null);
  const dirty = Boolean(current && content !== current.content_markdown);

  useEditingRegistration("memory-document:" + (current?.id ?? "none"), dirty);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const open = async (id: string) => {
    const detail = await request<DocumentDetail>("/api/v1/growth/documents/" + id);
    setCurrent(detail);
    setContent(detail.content_markdown);
    setEditorOpen(false);
    setEditorView("edit");
    setVersionPreview(null);
    setMessage(null);
    setEditorError(null);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const result = await request<{ items: DocumentSummary[] }>("/api/v1/growth/documents");
        if (!active) return;
        const preferred = result.items.find((item) => item.is_primary);
        if (preferred) await open(preferred.id);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "个人记忆暂时无法读取");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [retry]);

  const discardAllowed = () => !dirty || window.confirm("还有未保存的修改，确认放弃吗？");

  const openEditor = () => {
    if (!current) return;
    setEditorError(null);
    setEditorView("edit");
    setEditorOpen(true);
  };

  const requestCloseEditor = () => {
    if (busy || !current) return;
    if (!discardAllowed()) return;
    setContent(current.content_markdown);
    setEditorError(null);
    setEditorOpen(false);
  };

  const create = async () => {
    if (!discardAllowed()) return;
    setBusy(true);
    setError(null);
    try {
      const detail = await request<DocumentDetail>(
        "/api/v1/growth/documents",
        {
          method: "POST",
          body: JSON.stringify({
            title: PRIMARY_TITLE,
            category: "NOTE",
            content_markdown: "",
            ai_enabled: true,
            is_primary: true,
          }),
        },
        true,
      );
      setCurrent(detail);
      setContent(detail.content_markdown);
      setEditorOpen(false);
      setEditorView("edit");
      setMessage("个人记忆文档已保存到当前账号");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "创建失败");
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!current || busy) return;
    setBusy(true);
    setError(null);
    setEditorError(null);
    try {
      const detail = await request<DocumentDetail>(
        "/api/v1/growth/documents/" + current.id,
        {
          method: "PATCH",
          body: JSON.stringify({
            base_revision: current.revision,
            content_markdown: content,
          }),
        },
        true,
      );
      setCurrent(detail);
      setContent(detail.content_markdown);
      setEditorOpen(false);
      setEditorView("edit");
      setMessage(detail.revision === current.revision ? "内容未变化" : "文档已保存为版本 " + detail.revision);
    } catch (caught) {
      const reason = caught instanceof Error ? caught.message : "保存失败，请刷新后重试";
      setEditorError(reason);
    } finally {
      setBusy(false);
    }
  };

  const restore = async (revision: number) => {
    if (!current || !window.confirm("恢复版本 " + revision + "？当前内容会保留在历史版本中。")) return;
    setBusy(true);
    setError(null);
    try {
      const detail = await request<DocumentDetail>(
        "/api/v1/growth/documents/" + current.id + "/restore",
        {
          method: "POST",
          body: JSON.stringify({ version_revision: revision, base_revision: current.revision }),
        },
        true,
      );
      setCurrent(detail);
      setContent(detail.content_markdown);
      setVersionPreview(null);
      setEditorOpen(false);
      setMessage("已恢复为新版本 " + detail.revision);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "恢复失败，请刷新后重试");
    } finally {
      setBusy(false);
    }
  };

  const viewVersion = async (revision: number) => {
    if (!current) return;
    setError(null);
    try {
      const detail = await request<DocumentVersion>(
        "/api/v1/growth/documents/" + current.id + "/versions/" + revision,
      );
      setVersionPreview(detail);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "历史版本无法读取");
    }
  };

  return (
    <section className="growth-documents" data-testid="growth-documents" aria-label="个人记忆 Markdown 文档">
      <div className="growth-document-toolbar">
        <div>
          <strong>{current?.title ?? PRIMARY_TITLE}</strong>
          <span>{current ? "账号已保存 · 版本 " + current.revision : "当前账号尚无文档"}</span>
        </div>
        {current ? (
          <div className="growth-document-actions">
            <button type="button" onClick={openEditor}>编辑 Markdown</button>
            <button type="button" className="secondary" onClick={() => { if (historyRef.current) historyRef.current.open = true; }}>版本记录</button>
          </div>
        ) : null}
      </div>

      {loading ? <p role="status">正在读取个人记忆…</p> : !current && error ? <button type="button" className="secondary" onClick={() => setRetry((value) => value + 1)}>重新读取文档</button> : current ? (
        <>
          <MarkdownContent content={current.content_markdown} />
          <details ref={historyRef} className="growth-document-history">
            <summary>版本记录（{current.versions.length}）</summary>
            <p className="growth-muted">恢复旧版会创建新版本并保留现有历史；AI 教师只参考当前保存的版本。</p>
            <ol>
              {current.versions.map((version) => (
                <li key={version.revision}>
                  <span>版本 {version.revision} · {version.action === "RESTORE" ? "由旧版恢复" : "已保存"}</span>
                  <button type="button" className="secondary" onClick={() => void viewVersion(version.revision)}>查看</button>
                </li>
              ))}
            </ol>
            {versionPreview && (
              <div className="growth-version-preview" aria-label={"版本 " + versionPreview.revision + " 预览"}>
                <div className="growth-version-preview-head">
                  <strong>版本 {versionPreview.revision}</strong>
                  <button type="button" className="secondary" onClick={() => setVersionPreview(null)}>关闭预览</button>
                </div>
                <MarkdownContent content={versionPreview.content_markdown ?? ""} />
                {versionPreview.revision !== current.revision && (
                  <button type="button" disabled={busy || dirty} onClick={() => void restore(versionPreview.revision)}>
                    恢复此版本
                  </button>
                )}
                {dirty && <p className="growth-muted">请先保存或取消未保存的修改，再恢复历史版本。</p>}
              </div>
            )}
          </details>
          <ModalDialog
            open={editorOpen}
            title={`编辑 ${current.title}`}
            subtitle={`当前已保存版本 ${current.revision} · 支持 Markdown 语法与 Ctrl+S 快捷保存`}
            size="lg"
            dismissible={!dirty && !busy}
            className="memory-md-modal"
            onRequestClose={requestCloseEditor}
            headerExtra={
              <div className="memory-md-mode-switch" role="group" aria-label="编辑与预览切换">
                <button
                  type="button"
                  className="secondary"
                  aria-pressed={editorView === "edit"}
                  disabled={busy}
                  onClick={() => setEditorView("edit")}
                >
                  编辑
                </button>
                <button
                  type="button"
                  className="secondary"
                  aria-pressed={editorView === "preview"}
                  disabled={busy}
                  onClick={() => setEditorView("preview")}
                >
                  预览
                </button>
              </div>
            }
            footer={
              <>
                <div className="memory-md-footer-status">
                  {editorError ? (
                    <p className="growth-error memory-md-footer-alert" role="alert">{editorError}</p>
                  ) : dirty ? (
                    <span className="memory-md-dirty-pill" role="status">有未保存的修改</span>
                  ) : (
                    <span className="growth-muted">内容与当前保存版本一致</span>
                  )}
                </div>
                <div className="memory-md-footer-actions">
                  <button type="button" className="secondary" disabled={busy} onClick={requestCloseEditor}>取消</button>
                  <button type="button" disabled={busy} onClick={() => void save()}>{busy ? "正在保存…" : "保存文档"}</button>
                </div>
              </>
            }
          >
            {editorView === "edit" ? (
              <div className="memory-md-modal-body">
                <label htmlFor="memory-markdown-editor" className="sr-only">Markdown 内容</label>
                <textarea
                  id="memory-markdown-editor"
                  className="memory-md-editor"
                  autoFocus
                  value={content}
                  disabled={busy}
                  maxLength={20000}
                  placeholder="在这里写下你的学习兴趣、目标、偏好的讲解风格或错题反思…"
                  onChange={(event) => setContent(event.target.value)}
                  onKeyDown={(event) => {
                    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
                      event.preventDefault();
                      void save();
                    }
                  }}
                />
                <div className="memory-md-meta">
                  <span>支持标题、列表、引用与代码块；点击保存后写入当前账号。</span>
                  <span className="memory-md-count">{content.length} / 20000</span>
                </div>
              </div>
            ) : (
              <div className="memory-md-preview">
                <MarkdownContent content={content} />
              </div>
            )}
          </ModalDialog>
        </>
      ) : (
        <div className="growth-document-empty">
          <h2>写下你希望被记住的内容</h2><p>记录兴趣、目标或喜欢的讲解方式。创建后可随时编辑和查看版本。</p>
          <button type="button" disabled={busy} onClick={() => void create()}>创建个人记忆文档</button>
        </div>
      )}
      {message && <p className="growth-notice" role="status">{message}</p>}
      {error && <p className="growth-error" role="alert">{error}</p>}
    </section>
  );
}
