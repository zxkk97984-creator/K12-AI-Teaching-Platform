import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ApiError, getMe } from "../../features/identity/api";
import { AccountAvatar } from "../../features/identity/AccountAvatar";
import { AccountProvider } from "../../features/identity/AccountContext";
import { navigate } from "../../features/identity/session";
import { gradeLabel, type MeResponse, type Stage } from "../../features/identity/types";
import { ConversationProvider, useConversation } from "../../features/conversation/ConversationProvider";
import { listSessions } from "../../features/conversation/api";
import { SessionActions } from "../../features/conversation/SessionActions";
import { SearchField } from "../../shared/SearchField";
import { BackLink } from "../../shared/ui/BackLink";
import { Companion } from "../../features/companion/components/Companion";
import { LearningTeacherProvider } from "../../features/companion/LearningTeacherContext";
import { CompanionAvatarProvider } from "../../features/companion/CompanionAvatar";
import { practiceReturn } from "../../pages/practice/navigation";
import { PageChromeContext, routeChrome } from "./pageChrome";
import "./pageChrome.css";
import { EditingGuardProvider } from "../editing/EditingGuard";
import { StudentVisualThemeContext, studentVisualTheme } from "./studentVisualTheme";
import "./student-visual-theme.css";
import { preloadPage } from "../routing/pages";
import { peekCached } from "../../shared/cache/readCache";

type NavigationItem = { path: string; label: string; mobileLabel: string; icon: string; end?: boolean };

function studentNavigation(stage: Stage | null | undefined, mobile = false): NavigationItem[] {
  const lower = stage === "PRIMARY_LOWER";
  const upper = stage === "PRIMARY_UPPER";
  const junior = stage === "JUNIOR";
  const book = "教学资料";
  const practice = "趣味练习";
  const teacher = lower || upper ? "AI 老师" : "AI 教师";
  if (mobile) return [
    { path: "/workbench", label: "学习首页", mobileLabel: "首页", icon: "home", end: true },
    { path: "/resources", label: book, mobileLabel: "学习", icon: "book" },
    { path: "/practice", label: practice, mobileLabel: "小游戏", icon: "game" },
    { path: "/conversations", label: teacher, mobileLabel: "老师", icon: "chat" },
    { path: "/more", label: "更多", mobileLabel: "更多", icon: "resource" },
  ];
  return [
    { path: "/workbench", label: "学习首页", mobileLabel: "首页", icon: "home", end: true },
    { path: "/resources", label: book, mobileLabel: "学习", icon: "book" },
    { path: "/activities", label: "动画与实验", mobileLabel: "互动", icon: "resource" },
    { path: "/experiences-3d", label: "3D 体验", mobileLabel: "3D", icon: "interactive" },
    { path: "/practice", label: practice, mobileLabel: "小游戏", icon: "game" },
    { path: "/history", label: "历史记录", mobileLabel: "记录", icon: "history" },
    ...(!lower && !upper ? [{ path: "/code", label: junior ? "编程入门" : "编程实践", mobileLabel: "编程", icon: "code" }] : []),
    { path: "/conversations", label: teacher, mobileLabel: "老师", icon: "chat" },
    { path: "/growth", label: "个人记忆", mobileLabel: "记忆", icon: "memory" },
  ];
}

const STUDENT_SIDEBAR_EXTRA: Pick<NavigationItem, "path" | "label" | "icon">[] = [
  { path: "/settings", label: "学习设置", icon: "settings" },
];

const ADMIN_NAV: NavigationItem[] = [
  { path: "/admin/ai", label: "AI 教师与能力", mobileLabel: "教师", icon: "chat" },
  { path: "/admin/authoring", label: "教学包", mobileLabel: "教学包", icon: "book" },
  { path: "/admin/resources", label: "资源管理", mobileLabel: "资源", icon: "resource", end: true },
  { path: "/admin/resources/interactive", label: "互动内容", mobileLabel: "互动", icon: "interactive" },
];

function studentSection(pathname: string, search = "", stage?: Stage | null): string | null {
  if (pathname.startsWith("/workbench") || pathname === "/study" || pathname === "/learn") return "/workbench";
  if (pathname.startsWith("/animations")) return "/activities";
  if (pathname.startsWith("/activities")) return "/activities";
  if (pathname.startsWith("/experiences-3d")) return "/experiences-3d";
  if (pathname === "/history") return "/history";
  const returnTo = practiceReturn(new URLSearchParams(search).get("returnTo"));
  if ((pathname.startsWith("/practice/sessions/") || pathname.startsWith("/interactive/")) && returnTo?.startsWith("/history")) return "/history";
  const query = new URLSearchParams(search);
  if (pathname.startsWith("/resources/") && ["animations", "activities"].includes(query.get("from") ?? "")) {
    return "/activities";
  }
  if (pathname.startsWith("/practice/sessions/") || pathname === "/practice" && (query.has("chapter") || query.has("job"))) {
    if (returnTo === "/practice") return "/practice";
    if (returnTo?.startsWith("/workbench")) return "/workbench";
    if (returnTo?.startsWith("/conversations")) return "/conversations";
    if (returnTo && ["/study", "/chapters/", "/lessons"].some(path => returnTo.startsWith(path))) return "/resources";
    return "/history";
  }
  if (pathname.startsWith("/interactive")) {
    const from = new URLSearchParams(search).get("from");
    if (returnTo?.startsWith("/resources") || from === "resources") return "/resources";
    return from === "practice" ? "/practice" : "/activities";
  }
  if (pathname.startsWith("/code")) return "/code";
  if (pathname.startsWith("/more")) return "/more";
  if (["/courses", "/chapters", "/books", "/picturebooks", "/resources", "/lessons", "/study/lesson", "/learn/"].some((path) => pathname.startsWith(path))) return "/resources";
  if (pathname.startsWith("/practice")) return "/practice";
  if (pathname.startsWith("/conversations")) return "/conversations";
  if (pathname.startsWith("/growth")) return "/growth";
  return null;
}

function Icon({ name }: { name: string }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (name === "interactive") return <svg {...common}><rect x="3" y="4" width="18" height="13" rx="2" /><path d="m10 8 5 3-5 3zM8 21h8M12 17v4" /></svg>;
  if (name === "home") return <svg {...common}><path d="m3 10 9-7 9 7v10H3z" /><path d="M9 20v-7h6v7" /></svg>;
  if (name === "code") return <svg {...common}><path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 5l-4 14" /></svg>;
  if (name === "book") return <svg {...common}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" /><path d="M4 5.5v16A2.5 2.5 0 0 1 6.5 19H20" /><path d="M8 7h8M8 11h7" /></svg>;
  if (name === "history") return <svg {...common}><path d="M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2" /></svg>;
  if (name === "game") return <svg {...common}><path d="M7 8h10a4 4 0 0 1 4 4l1 6a2 2 0 0 1-3.4 1.8L16 17H8l-2.6 2.8A2 2 0 0 1 2 18l1-6a4 4 0 0 1 4-4Z" /><path d="M7 11v5m-2.5-2.5h5"/><circle cx="16" cy="12" r=".6"/><circle cx="18" cy="14" r=".6"/></svg>;
  if (name === "practice") return <svg {...common}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /><path d="m16.5 15.5 1.5 1.5-3 3-1.5.2.2-1.5z" /></svg>;
  if (name === "resource") return <svg {...common}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 5.5v15M8 7h8M8 11h8M8 15h5" /></svg>;
  if (name === "memory") return <svg {...common}><path d="M12 3.5 14 5l2.5-.1.9 2.3 2.1 1.3-.8 2.4.8 2.4-2.1 1.3-.9 2.3L14 17l-2 1.5L10 17l-2.5.1-.9-2.3-2.1-1.3.8-2.4-.8-2.4 2.1-1.3.9-2.3L10 5z" /><path d="m8.5 11.5 2.2 2.2 4.8-5" /></svg>;
  if (name === "settings") return <svg {...common}><path d="M10.25 4.97L10.75 3.09L13.25 3.09L13.75 4.97L15.73 5.79L17.42 4.81L19.19 6.58L18.21 8.27L19.03 10.25L20.91 10.75L20.91 13.25L19.03 13.75L18.21 15.73L19.19 17.42L17.42 19.19L15.73 18.21L13.75 19.03L13.25 20.91L10.75 20.91L10.25 19.03L8.27 18.21L6.58 19.19L4.81 17.42L5.79 15.73L4.97 13.75L3.09 13.25L3.09 10.75L4.97 10.25L5.79 8.27L4.81 6.58L6.58 4.81L8.27 5.79Z" /><circle cx="12" cy="12" r="3" /></svg>;
  return <svg {...common}><path d="M4 5h16v12H7l-3 3z" /><path d="M8 9h8M8 13h5" /></svg>;
}

const historyDockQuery = "(min-width: 1180px)";
function historyDockSnapshot() {
  return window.matchMedia?.(historyDockQuery).matches ?? false;
}
function subscribeHistoryDock(notify: () => void) {
  const media = window.matchMedia?.(historyDockQuery);
  media?.addEventListener("change", notify);
  return () => media?.removeEventListener("change", notify);
}

function ConversationHistory({ docked, onClose }: { docked: boolean; onClose: () => void }) {
  const { controller, sessions, detail, selecting, loading } = useConversation();
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [archiveVersion, setArchiveVersion] = useState(0);
  const [archivedSessions, setArchivedSessions] = useState<typeof sessions>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (docked) {
      title.current?.focus();
      return;
    }
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [docked]);

  useEffect(() => {
    if (!showArchived) return;
    let active = true;
    setArchiveLoading(true);
    setArchiveError("");
    void listSessions(true).then((items) => {
      if (active) setArchivedSessions(items.filter((item) => item.archived_at));
    }).catch(() => {
      if (active) setArchiveError("无法读取归档对话，请重试。");
    }).finally(() => {
      if (active) setArchiveLoading(false);
    });
    return () => { active = false; };
  }, [showArchived, archiveVersion]);

  const displayedSessions = showArchived ? archivedSessions : sessions;
  const term = query.trim().toLowerCase();
  const filtered = displayedSessions.filter((session) => {
    const title = session.title ?? session.chapter_title ?? "新对话";
    return title.toLowerCase().includes(term);
  });
  const pending = showArchived ? archiveLoading : loading && !sessions.length;
  const refreshArchive = () => setArchiveVersion((version) => version + 1);

  useEffect(() => { void controller.initialize(); }, [controller]);

  const close = () => {
    dialog.current?.close();
    onClose();
  };
  const content = <>
    <div className="k12-dialog-heading"><h2 id="app-history-title" tabIndex={-1} ref={title}>对话记录</h2>
      <button type="button" className="secondary" aria-label="关闭对话记录" onClick={close}>关闭</button></div>
    <div className="app-history-toolbar">
      <SearchField label="搜索历史对话" placeholder="搜索对话" value={query} onChange={setQuery} />
      <div className="app-history-heading"><span>{showArchived ? "已归档" : "最近对话"} · {displayedSessions.length}</span>
        <button type="button" className="secondary app-history-toggle" onClick={() => { setShowArchived(!showArchived); setQuery(""); }}>{showArchived ? "返回最近" : "查看归档"}</button></div>
    </div>
    <div className="app-history-list" aria-busy={pending}>
      {pending ? <p role="status">正在读取…</p> :
      showArchived && archiveError ? <p role="alert">{archiveError}<button type="button" className="secondary" onClick={refreshArchive}>重试</button></p> :
      filtered.length === 0 ? <p className="app-history-empty">{term ? "没有搜索结果。" : showArchived ? "暂无归档对话。" : "尚无对话，先问一个问题吧。"}</p> : <ul>{filtered.map((session) => {
        const title = session.title ?? session.chapter_title ?? "新对话";
        return <li key={session.id}>
          <Link to={`/conversations?session=${session.id}`} aria-current={detail?.id === session.id ? "true" : undefined} aria-disabled={selecting || undefined} onClick={(event) => {
            if (selecting) event.preventDefault();
            else if (!docked) close();
          }} title={title}>
            <span className="app-history-icon" aria-hidden="true"><Icon name="chat" /></span><span className="app-history-copy"><span className="app-history-title">{title}</span><span className="app-history-meta">{session.message_count} 条消息</span></span>
          </Link>
          <SessionActions sessionId={session.id} title={title} controller={controller} archived={showArchived} onChanged={showArchived ? refreshArchive : undefined} />
        </li>;
      })}</ul>}
    </div>
  </>;
  return docked ? <aside id="conversation-history" className="app-history app-history--dock" aria-labelledby="app-history-title" data-pet-avoid onKeyDown={(event) => {
    if (event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) close();
  }}>{content}</aside> :
    <dialog ref={dialog} id="conversation-history" className="app-history k12-history-dialog" aria-labelledby="app-history-title" onCancel={(event) => { event.preventDefault(); close(); }} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>{content}</dialog>;
}

export function AppLayout({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeResponse | null>(() => peekCached<MeResponse>("identity:me")?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const force = attempt > 0;
    getMe({ force }).then((user) => { if (active) { setMe(user); setError(null); } }).catch((reason) => {
      if (!active) return;
      if (reason instanceof ApiError && reason.status === 401) navigate("/login");
      else setError(reason instanceof ApiError ? `${reason.message}${reason.requestId ? ` · ${reason.requestId}` : ""}` : "无法读取账号，请重试");
    });
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    const reset = () => { setMe(null); navigate("/login"); };
    const onUpdate = (event: Event) => {
      const updated = (event as CustomEvent<MeResponse>).detail;
      if (updated?.user?.id) setMe(updated);
    };
    window.addEventListener("identity:signed-out", reset);
    window.addEventListener("identity:unauthorized", reset);
    window.addEventListener("identity:updated", onUpdate);
    return () => { window.removeEventListener("identity:signed-out", reset); window.removeEventListener("identity:unauthorized", reset); window.removeEventListener("identity:updated", onUpdate); };
  }, []);
  if (error && !me) return <main className="auth-shell"><section className="auth-card" role="alert"><h1>暂时无法打开学习平台</h1><p>{error}</p><button onClick={() => setAttempt((v) => v + 1)}>重新加载</button></section></main>;
  if (!me) return <main className="auth-shell" role="status">正在读取学习档案…</main>;
  return <AccountLayout key={me.user.id} me={me}>{error ? <p role="alert">{error} <button className="secondary" onClick={() => setAttempt((v) => v + 1)}>重新读取账号</button></p> : null}{children}</AccountLayout>;
}

function AccountLayout({ me, children }: { me: MeResponse; children: ReactNode }) {
  return <AccountProvider me={me}><CompanionAvatarProvider userId={me.user.id}><ConversationProvider key={`${me.user.id}:${me.profile?.stage ?? "unset"}`}><LearningTeacherProvider><EditingGuardProvider><AccountFrame me={me}>{children}</AccountFrame></EditingGuardProvider></LearningTeacherProvider></ConversationProvider></CompanionAvatarProvider></AccountProvider>;
}

const SIDEBAR_COLLAPSE_KEY = "k12:sidebar:collapsed:v1";

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "true";
  } catch {
    return false;
  }
}

function AccountFrame({ me, children }: { me: MeResponse; children: ReactNode }) {
  const { pathname, search } = useLocation();
  const navigateTo = useNavigate();
  const { controller, detail: activeConversation } = useConversation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [historyOpen, setHistoryOpen] = useState(false);
  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        /* storage is optional */
      }
      return next;
    });
  };
  const historyDocked = useSyncExternalStore(subscribeHistoryDock, historyDockSnapshot);
  const historyTrigger = useRef<HTMLButtonElement>(null);
  const closeHistory = () => { setHistoryOpen(false); historyTrigger.current?.focus(); };
  useEffect(() => { setHistoryOpen(false); setMobileNavOpen(false); }, [pathname]);
  const admin = me.user.role === "admin";
  const adminPage = pathname.startsWith("/admin");
  const stage = me.profile?.stage;
  const items = adminPage ? ADMIN_NAV : studentNavigation(stage);
  const currentSection = adminPage ? null : studentSection(pathname, search, stage);
  const mobileSection = (
    (currentSection && ["/activities", "/animations", "/experiences-3d", "/code", "/growth", "/history"].includes(currentSection))
    || pathname.startsWith("/settings")
  ) ? "/more" : currentSection;
  const chrome = routeChrome(pathname, search, stage);
  const [titleOverride, setTitleOverride] = useState<{ path: string; title: string | null } | null>(null);
  const setPageTitle = useCallback((title: string | null) => setTitleOverride({ path: pathname, title }), [pathname]);
  const navTitle = titleOverride?.path === pathname && titleOverride.title ? titleOverride.title : chrome.title;
  const ownsTitle = chrome.layout === "catalog" || pathname.startsWith("/conversations");
  const chromeContext = useMemo(() => ({ ownsTitle, setTitle: setPageTitle }), [ownsTitle, setPageTitle]);
  const conversationPage = pathname.startsWith("/conversations");
  const interactiveSurface = pathname.startsWith("/interactive/");
  const [interactiveFocused, setInteractiveFocused] = useState(false);
  useEffect(() => {
    const update = (event: Event) => setInteractiveFocused(Boolean((event as CustomEvent).detail?.focused));
    window.addEventListener("interactive:layout", update);
    return () => window.removeEventListener("interactive:layout", update);
  }, []);
  useEffect(() => { setInteractiveFocused(false); }, [pathname]);
  const codeParams = new URLSearchParams(search);
  const codeSurface = pathname === "/code"
    ? Boolean(codeParams.get("task")) && !(codeParams.get("tab") === "history" && codeParams.get("view") === "record" && Boolean(codeParams.get("run")))
      ? "workspace" : "catalog"
    : undefined;
  // One topbar, not two: when a conversation is open its title replaces the
  // generic nav label rather than sitting in a second header beneath it.
  const activeTitle = conversationPage && activeConversation
    ? activeConversation.title ?? activeConversation.chapter_title ?? "新对话"
    : navTitle;
  useEffect(() => { document.title = `${activeTitle} · K12学习平台`; }, [activeTitle]);
  const activeChapter = conversationPage ? activeConversation?.chapter_title ?? null : null;
  const closeMobile = () => setMobileNavOpen(false);
  const startConversation = () => { void controller.start().then((id) => { if (id) navigateTo(`/conversations?session=${id}`); }); };

  // The scene owns the entire viewport while it is open, just like a focused workspace.
  if (pathname.startsWith("/experiences-3d/")) return <>{children}</>;

  const readingSurface = pathname === "/resources" || pathname.startsWith("/books/");
  const visualTheme = studentVisualTheme(me, pathname);
  const userDisplayName = me.profile?.nickname || me.user.username;
  const userSubtitle = admin ? "管理员" : gradeLabel(me.profile?.grade);
  return <StudentVisualThemeContext.Provider value={visualTheme}><PageChromeContext.Provider value={chromeContext}><div className="app-shell" data-student-visual={visualTheme} data-page-layout={chrome.layout} data-stage={stage ?? ""} data-admin={adminPage} data-interactive-surface={interactiveSurface} data-interactive-focused={interactiveSurface && interactiveFocused} data-reading-surface={readingSurface} data-code-surface={codeSurface} data-sidebar-collapsed={sidebarCollapsed ? "true" : "false"}>
    <a href="#page-content" className="skip-link">跳到主要内容</a>
    {adminPage ? <button type="button" className="app-mobile-toggle" aria-label={mobileNavOpen ? "关闭导航" : "打开导航"} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((value) => !value)}><Icon name="book" /></button> : <NavLink to="/settings" className="k12-mobile-settings" aria-label="打开学习设置"><Icon name="settings" /></NavLink>}
    {mobileNavOpen ? <button type="button" className="app-sidebar-backdrop" aria-label="关闭导航" onClick={closeMobile} /> : null}
    <aside className={`app-sidebar${mobileNavOpen ? " is-open" : ""}${sidebarCollapsed ? " is-collapsed" : ""}`} aria-label="平台导航">
      <div className="app-sidebar-top">
        <Link className="app-brand" to={admin ? "/admin/resources" : "/workbench"} title={sidebarCollapsed ? "霜铃 K12" : undefined} onPointerEnter={() => preloadPage(admin ? "/admin/resources" : "/workbench")} onFocus={() => preloadPage(admin ? "/admin/resources" : "/workbench")} onClick={closeMobile}><span className="app-brand-mark" aria-hidden="true"><img className="brand-symbol" src="/shuangling-brand.svg" width="40" height="40" alt="" /></span><span className="app-brand-copy"><strong>霜铃 K12</strong><small>让每个问题都有回应</small></span></Link>
        <button
          type="button"
          className="secondary app-sidebar-collapse"
          aria-label={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
          aria-expanded={!sidebarCollapsed}
          title={sidebarCollapsed ? "展开导航栏" : "收起导航栏"}
          onClick={toggleSidebar}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2.5" />
            <path d="M9 4v16" />
            {sidebarCollapsed ? <path d="m14 9 3 3-3 3" /> : <path d="m16 9-3 3 3 3" />}
          </svg>
        </button>
      </div>
      <nav className="app-sidebar-nav" aria-label={adminPage ? "管理导航" : "学生导航"}>
        {items.map((item) => adminPage ? <NavLink key={item.path} to={item.path} end={item.end} className={({ isActive }) => isActive ? "active" : ""} title={sidebarCollapsed ? item.label : undefined} onPointerEnter={() => preloadPage(item.path)} onFocus={() => preloadPage(item.path)} onClick={closeMobile}><Icon name={item.icon} /><span>{item.label}</span></NavLink> : <Link key={item.path} to={item.path} className={currentSection === item.path ? "active" : ""} aria-current={currentSection === item.path ? "page" : undefined} title={sidebarCollapsed ? item.label : undefined} onPointerEnter={() => preloadPage(item.path)} onFocus={() => preloadPage(item.path)} onClick={closeMobile}><Icon name={item.icon} /><span>{item.label}</span></Link>)}
      </nav>
      {!adminPage ? <nav className="app-sidebar-secondary" aria-label="学习设置与管理入口">
        {!adminPage ? STUDENT_SIDEBAR_EXTRA.map((item) => <NavLink key={item.path} to={item.path} className={({ isActive }) => isActive ? "active" : ""} title={sidebarCollapsed ? item.label : undefined} onPointerEnter={() => preloadPage(item.path)} onFocus={() => preloadPage(item.path)} onClick={closeMobile}><Icon name={item.icon} /><span>{item.label}</span></NavLink>) : null}
        {admin && !adminPage ? <NavLink to="/admin/resources" title={sidebarCollapsed ? "管理入口" : undefined} onPointerEnter={() => preloadPage("/admin/resources")} onFocus={() => preloadPage("/admin/resources")} onClick={closeMobile}><Icon name="settings" /><span>管理入口</span></NavLink> : null}
      </nav> : null}
      <NavLink to="/settings" className="app-sidebar-user" aria-label="打开个人设置" title={sidebarCollapsed ? `${userDisplayName} · ${userSubtitle}` : undefined} onPointerEnter={() => preloadPage("/settings")} onFocus={() => preloadPage("/settings")} onClick={closeMobile}>
        <AccountAvatar me={me} />
        <span className="app-user-copy"><strong title={userDisplayName}>{userDisplayName}</strong><small>{userSubtitle}</small></span>
      </NavLink>
    </aside>
    <div className={`app-main${conversationPage ? " app-main--conversation" : ""}`}>
      {codeSurface ? <span className="codelab-pet-slot" aria-hidden="true" /> : null}
      <header className={`app-topbar${conversationPage ? " app-topbar--conversation" : ""}`}><div className="app-topbar-title">{ownsTitle ? <h1 id="app-page-title" className="app-topbar-page-title" title={activeTitle}>{activeTitle}</h1> : <p className="app-topbar-page-title" title={activeTitle}>{activeTitle}</p>}</div>{activeChapter && activeChapter !== activeTitle ? <span className="conv-context-chip">当前参考：{activeChapter}</span> : null}{!admin && !interactiveSurface && !codeSurface ? <span className="app-pet-slot" aria-hidden="true" /> : null}<div className="app-topbar-account">{conversationPage ? <><button ref={historyTrigger} type="button" className="secondary" aria-expanded={historyOpen} aria-controls={historyOpen ? "conversation-history" : undefined} aria-haspopup={historyDocked ? undefined : "dialog"} onClick={() => setHistoryOpen((value) => !value)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2" /></svg>对话记录</button><button type="button" onClick={startConversation}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>新对话</button></> : <>{!adminPage ? <NavLink to="/conversations" className="k12-mobile-chat" aria-label="打开完整聊天界面"><Icon name="chat" /><span>聊天</span></NavLink> : null}<span className="app-stage-label">{adminPage ? "管理员" : gradeLabel(me.profile?.grade)}</span></>}</div></header>
      {conversationPage ? <div className="app-conversation-workspace">
        <div id="page-content" className="app-content app-content--conversation" tabIndex={-1}>{children}</div>
        {historyOpen && <ConversationHistory docked={historyDocked} onClose={closeHistory} />}
      </div> : <div id="page-content" className="app-content" tabIndex={-1}>{adminPage && !admin ? <main><h1>仅管理员可访问</h1><BackLink href="/conversations" label="返回学习平台" /></main> : children}</div>}
    </div>
    {!adminPage ? <nav className="k12-mobile-nav" aria-label="主要导航">{studentNavigation(stage, true).map((item) => <Link key={item.path} to={item.path} className={mobileSection === item.path ? "active" : ""} aria-current={mobileSection === item.path ? "page" : undefined} onPointerEnter={() => preloadPage(item.path)} onFocus={() => preloadPage(item.path)}><Icon name={item.icon} /><span>{item.mobileLabel}</span></Link>)}</nav> : null}
    {!admin && !adminPage ? <Companion userId={me.user.id} historyDockOpen={historyOpen && historyDocked} /> : null}
  </div></PageChromeContext.Provider></StudentVisualThemeContext.Provider>;
}
