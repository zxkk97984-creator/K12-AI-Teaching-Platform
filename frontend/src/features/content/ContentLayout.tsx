import type { ReactNode } from "react";
import { PageHeading } from "../../app/layout/pageChrome";
import { BackLink } from "../../shared/ui/BackLink";
import "./content.css";

export function ContentLayout({
  title,
  subtitle,
  toolbar,
  rail,
  aside,
  children,
  variant = "default",
  className = "",
  eyebrow = "霜铃 · 课程",
  returnTo = "/resources",
}: {
  title: string;
  subtitle?: string;
  toolbar?: ReactNode;
  rail?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  variant?: "default" | "reading" | "catalog";
  className?: string;
  eyebrow?: string;
  returnTo?: string;
}) {
  return (
    <main className={`content-page content-page--${variant} ${className}`}>
      {variant === "catalog" ? <PageHeading title={title}>{toolbar}</PageHeading> : <header className="content-page__header">
        <div className="content-page__heading">
          {variant === "reading" ? <BackLink className="reader-library-back" href={returnTo} label={returnTo.startsWith("/experiences-3d/knowledge-galaxy") ? "返回知识星系" : returnTo.startsWith("/experiences-3d/") ? "返回 3D 体验" : "返回教学资料"} /> : eyebrow !== "霜铃 · 课程" ? <p className="eyebrow">{eyebrow}</p> : null}
          {variant === "reading" ? <p className="reader-course-name">{title}</p> : <h1 className="content-page__title">{title}</h1>}
          {subtitle ? <p className="content-page__subtitle">{subtitle}</p> : null}
        </div>
        <div className="content-page__actions">
          {toolbar}
          {variant !== "reading" ? <BackLink className="content-link" href="/workbench" label="返回工作台" /> : null}
        </div>
      </header>}
      <div
        className="content-page__body"
        data-has-rail={rail ? "true" : "false"}
        data-has-aside={aside ? "true" : "false"}
      >
        {rail ? (
          <nav className="content-page__rail" aria-label="章节导航">
            {rail}
          </nav>
        ) : null}
        <section className="content-page__main">{children}</section>
        {aside ? (
          <aside className="content-page__aside" aria-label="页面信息">
            {aside}
          </aside>
        ) : null}
      </div>
    </main>
  );
}
