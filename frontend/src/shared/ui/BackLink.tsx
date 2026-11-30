import type { MouseEventHandler, ReactNode } from "react";
import { Link } from "react-router-dom";
import "./back-link.css";

type Props = {
  label: ReactNode;
  /** Client-side route. Takes precedence over href. */
  to?: string;
  /** Ordinary link target for pages that still use full navigation. */
  href?: string;
  onClick?: MouseEventHandler<HTMLElement>;
  className?: string;
  title?: string;
};

/**
 * One back affordance for detail pages: a compact pill on desktop and an
 * icon button on phones. The visual label is hidden on narrow screens, so the
 * arrow keeps an explicit accessible name that starts with "←".
 */
export function BackLink({ label, to, href, onClick, className = "", title }: Props) {
  const accessibleName = `← ${typeof label === "string" ? label : "返回"}`;
  const classes = `k12-back-link${className ? ` ${className}` : ""}`;
  const content = (
    <>
      <svg className="k12-back-link-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="m15 18-6-6 6-6" />
      </svg>
      <span className="k12-back-link-label">{label}</span>
    </>
  );
  const common = {
    className: classes,
    "aria-label": accessibleName,
    title: title ?? accessibleName,
  };

  if (to) {
    return <Link to={to} {...common} onClick={onClick as MouseEventHandler<HTMLAnchorElement>}>{content}</Link>;
  }
  if (href) {
    return <a href={href} {...common} onClick={onClick as MouseEventHandler<HTMLAnchorElement>}>{content}</a>;
  }
  return <button type="button" {...common} onClick={onClick as MouseEventHandler<HTMLButtonElement>}>{content}</button>;
}
