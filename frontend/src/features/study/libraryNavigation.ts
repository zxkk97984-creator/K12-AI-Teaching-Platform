/** Shared library access is explicit and never changes the account's school stage. */
export type AccessScope = "library" | undefined;
export const LIBRARY_STAGES = [
  ["PRIMARY_LOWER", "小学低段"], ["PRIMARY_UPPER", "小学高段"], ["JUNIOR", "初中"], ["SENIOR", "高中"],
] as const;

export function libraryScope(search = window.location.search): AccessScope {
  return new URLSearchParams(search).get("scope") === "library" ? "library" : undefined;
}

export function scopedUrl(path: string, scope?: AccessScope): string {
  if (!scope) return path;
  const [base, hash] = path.split("#", 2);
  return `${base}${base.endsWith("?") || base.endsWith("&") ? "" : base.includes("?") ? "&" : "?"}scope=library${hash ? `#${hash}` : ""}`;
}

export function libraryReturn(search = window.location.search): string {
  const value = new URLSearchParams(search).get("returnTo");
  if (!value) return "/resources";
  if (/^\/experiences-3d\/[a-z0-9-]+$/.test(value)) return value;
  if (value !== "/resources" && !value.startsWith("/resources?")) return "/resources";
  try {
    const url = new URL(value, "http://localhost");
    return url.pathname === "/resources" ? `${url.pathname}${url.search}` : "/resources";
  } catch { return "/resources"; }
}

/** Preserve a safe library return and selected reading variant across sibling pages. */
export function libraryDetailHref(path: string, search = window.location.search): string {
  if (!libraryScope(search)) return path;
  const url = new URL(path, "http://localhost");
  url.searchParams.set("scope", "library");
  const stage = new URLSearchParams(search).get("stage");
  if (LIBRARY_STAGES.some(([value]) => value === stage)) url.searchParams.set("stage", stage!);
  url.searchParams.set("returnTo", libraryReturn(search));
  return `${url.pathname}${url.search}${url.hash}`;
}
