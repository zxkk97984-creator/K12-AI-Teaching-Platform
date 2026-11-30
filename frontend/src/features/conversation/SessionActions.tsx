import { createPortal } from "react-dom";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useStudentVisualTheme } from "../../app/layout/studentVisualTheme";
import { updateSession } from "./api";
import type { useConversation } from "./ConversationProvider";
import "../growth/automatic-memory.css";

export function SessionActions({ sessionId, title, controller, archived = false, onChanged }: {
  sessionId: string;
  title: string;
  controller: ReturnType<typeof useConversation>["controller"];
  archived?: boolean;
  onChanged?: () => void;
}) {
  const visualTheme = useStudentVisualTheme();
  // R30: renaming and archiving are not idempotent from the UI's point of view,
  // so a second click while one is in flight must be refused rather than
  // firing a duplicate request.
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ left: number; top: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useEffect(() => {
    const element = menu.current;
    if (!menuPosition || !element) return;
    element.showPopover?.();
    element.querySelector<HTMLButtonElement>("button")?.focus();
    const closeOnScroll = () => setMenuPosition(null);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnScroll);
    return () => {
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeOnScroll);
      if (element.hidePopover && element.matches(":popover-open")) element.hidePopover();
      if (trigger.current?.isConnected) trigger.current.focus();
    };
  }, [menuPosition]);
  const menuKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setMenuPosition(null); return; }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };
  const run = async (action: () => Promise<void>) => {
    if (busyAction) return;
    setBusyAction("pending");
    try { await action(); onChanged?.(); }
    catch (error) { window.alert(error instanceof Error ? error.message : "操作失败，请重试"); }
    finally { setBusyAction(null); }
  };
  return <><button ref={trigger} type="button" className="secondary conv-session-more" aria-label={`更多操作：${title}`} title="更多操作" aria-haspopup="menu" aria-expanded={Boolean(menuPosition)} aria-controls={menuPosition ? menuId : undefined} disabled={busyAction !== null} onClick={() => {
    if (menuPosition) { setMenuPosition(null); return; }
    const bounds = trigger.current!.getBoundingClientRect();
    setMenuPosition({ left: Math.max(12, Math.min(bounds.right - 172, window.innerWidth - 184)), top: Math.max(12, Math.min(bounds.bottom + 4, window.innerHeight - 144)) });
  }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg></button>
    {menuPosition ? createPortal(<div ref={menu} id={menuId} popover="auto" className="conv-session-menu" data-student-visual={visualTheme} role="menu" aria-label={`对话操作：${title}`} style={menuPosition} onKeyDown={menuKeys} onToggle={(event) => { if ((event.nativeEvent as ToggleEvent).newState === "closed") setMenuPosition(null); }}>
      <button type="button" role="menuitem" className="secondary" disabled={busyAction !== null} onClick={() => {
        setMenuPosition(null);
        const next = window.prompt("给这段对话取个名字", title);
        if (next?.trim()) void run(() => controller.rename(sessionId, next.trim()));
      }}>重命名</button>
      <button type="button" role="menuitem" className="secondary" disabled={busyAction !== null} onClick={() => {
        setMenuPosition(null);
        void run(async () => {
          if (archived) {
            await updateSession(sessionId, { archived: false });
            await controller.reconnect();
          } else await controller.archive(sessionId);
        });
      }}>{archived ? "取消归档" : "归档"}</button>
      <button type="button" role="menuitem" className="secondary" disabled={busyAction !== null} onClick={() => { setMenuPosition(null); setDeleteOpen(true); }}>删除</button>
    </div>, document.body) : null}
    {deleteOpen && <DeleteConversationDialog busy={busyAction !== null} onClose={() => setDeleteOpen(false)} onDelete={(forget) => void run(async () => { await controller.remove(sessionId, forget); setDeleteOpen(false); })} />}</>;
}

function DeleteConversationDialog({ busy, onClose, onDelete }: { busy: boolean; onClose: () => void; onDelete: (forget: boolean) => void }) {
  const visualTheme = useStudentVisualTheme();
  const ref = useRef<HTMLDialogElement>(null);
  const [forget, setForget] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  return createPortal(<dialog className="memory-native-dialog" data-student-visual={visualTheme} ref={ref} onCancel={onClose} aria-labelledby="delete-conversation-title"><h2 id="delete-conversation-title">删除这段对话？</h2><p>聊天记录删除后不可恢复。默认保留已整理的个人记忆。</p><label><input type="checkbox" checked={forget} onChange={(e) => setForget(e.target.checked)} /> 同时遗忘相关自动记忆（保留手写内容）</label><div className="memory-actions"><button type="button" disabled={busy} onClick={onClose}>取消</button><button type="button" disabled={busy} onClick={() => onDelete(forget)}>确认删除</button></div></dialog>, document.body);
}
