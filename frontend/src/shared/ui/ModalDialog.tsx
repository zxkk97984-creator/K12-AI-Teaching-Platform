import {
  useEffect,
  useId,
  useRef,
  type PointerEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import { useStudentVisualTheme } from "../../app/layout/studentVisualTheme";
import "./modal-dialog.css";

export type ModalDialogProps = {
  open: boolean;
  title: string;
  subtitle?: string;
  size?: "sm" | "md" | "lg";
  dismissible?: boolean;
  className?: string;
  headerExtra?: ReactNode;
  footer?: ReactNode;
  onRequestClose: () => void;
  children: ReactNode;
};

function isOutsideRect(clientX: number, clientY: number, rect: DOMRect): boolean {
  return (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  );
}

/**
 * Native <dialog>-based modal with top-layer rendering, Esc/light-dismiss
 * handling (with fallback when `closedBy` is unsupported), scroll containment,
 * and React StrictMode / jsdom safety.
 */
export function ModalDialog({
  open,
  title,
  subtitle,
  size = "md",
  dismissible = true,
  className = "",
  headerExtra,
  footer,
  onRequestClose,
  children,
}: ModalDialogProps) {
  const visualTheme = useStudentVisualTheme();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const closingInternallyRef = useRef(false);
  const pressedOutsideRef = useRef(false);
  const onRequestCloseRef = useRef(onRequestClose);
  onRequestCloseRef.current = onRequestClose;

  useEffect(() => {
    const element = dialogRef.current;
    if (!open || !element) return;

    const previousActive = document.activeElement as HTMLElement | null;
    if (previousActive && !element.contains(previousActive)) {
      triggerRef.current = previousActive;
    }

    closingInternallyRef.current = false;
    if (typeof element.showModal === "function") {
      if (!element.open) {
        element.showModal();
      }
    } else {
      element.setAttribute("open", "");
    }

    return () => {
      closingInternallyRef.current = true;
      if (typeof element.close === "function" && element.open) {
        element.close();
      } else {
        element.removeAttribute("open");
      }
      const trigger = triggerRef.current;
      if (trigger && trigger.isConnected) {
        trigger.focus();
      }
      triggerRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  const supportsClosedBy =
    typeof HTMLDialogElement !== "undefined" &&
    "closedBy" in HTMLDialogElement.prototype;

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    onRequestCloseRef.current();
  };

  const handleClose = () => {
    if (closingInternallyRef.current) return;
    onRequestCloseRef.current();
  };

  const handlePointerDown = (event: PointerEvent<HTMLDialogElement>) => {
    if (supportsClosedBy || !dismissible) {
      pressedOutsideRef.current = false;
      return;
    }
    const element = dialogRef.current;
    if (!element || event.target !== element) {
      pressedOutsideRef.current = false;
      return;
    }
    pressedOutsideRef.current = isOutsideRect(
      event.clientX,
      event.clientY,
      element.getBoundingClientRect(),
    );
  };

  const handlePointerUp = (event: PointerEvent<HTMLDialogElement>) => {
    if (supportsClosedBy || !dismissible || !pressedOutsideRef.current) {
      pressedOutsideRef.current = false;
      return;
    }
    pressedOutsideRef.current = false;
    const element = dialogRef.current;
    if (!element || event.target !== element) return;
    if (
      isOutsideRect(
        event.clientX,
        event.clientY,
        element.getBoundingClientRect(),
      )
    ) {
      onRequestCloseRef.current();
    }
  };

  const dialogAttrs = {
    closedby: dismissible ? "any" : "none",
  } as Record<string, string>;

  return createPortal(
    <dialog
      ref={dialogRef}
      className={`k12-modal k12-modal--${size}${className ? ` ${className}` : ""}`}
      data-student-visual={visualTheme}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...dialogAttrs}
    >
      <header className="k12-modal-header">
        <div className="k12-modal-heading">
          <h2 id={titleId}>{title}</h2>
          {subtitle ? <p className="k12-modal-subtitle">{subtitle}</p> : null}
        </div>
        <div className="k12-modal-header-actions">
          {headerExtra}
          <button
            type="button"
            className="secondary k12-modal-close"
            aria-label={`关闭${title}`}
            title="关闭"
            onClick={() => onRequestCloseRef.current()}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </header>
      <div className="k12-modal-body">{children}</div>
      {footer ? <footer className="k12-modal-footer">{footer}</footer> : null}
    </dialog>,
    document.body,
  );
}
