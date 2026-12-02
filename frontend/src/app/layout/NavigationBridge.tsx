import { useEffect, useLayoutEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { registerNavigator } from "../../features/identity/session";
import { preloadPage } from "../routing/pages";

const SPA_ROUTE_RE = /^\/(?:$|about$|status$|home$|workbench|study|login|onboarding|settings|courses|chapters|books|picturebooks|conversations|lessons|practice|history|growth|learn|resources|animations|activities|interactive|experiences-3d|more|code|admin)/;

/** Keep existing feature links compatible while preserving the global companion. */
export function NavigationBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  useLayoutEffect(
    () =>
      registerNavigator((path) => {
        void navigate(path);
      }),
    [navigate],
  );
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor = (event.target as Element).closest?.(
        "a[href]",
      ) as HTMLAnchorElement | null;
      if (
        !anchor ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")
      )
        return;
      const url = new URL(anchor.href, window.location.href);
      if (
        url.origin !== window.location.origin ||
        url.pathname.startsWith("/api/") ||
        url.hash
      )
        return;
      if (!SPA_ROUTE_RE.test(url.pathname)) return;
      event.preventDefault();
      void navigate(url.pathname + url.search);
    };
    const onWarmIntent = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
      try {
        const url = new URL(anchor.href, window.location.href);
        if (url.origin !== window.location.origin || url.pathname.startsWith("/api/")) return;
        if (SPA_ROUTE_RE.test(url.pathname)) preloadPage(url.pathname);
      } catch {
        /* ignore malformed href */
      }
    };
    document.addEventListener("click", onClick);
    document.addEventListener("pointerover", onWarmIntent, { passive: true });
    document.addEventListener("focusin", onWarmIntent);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("pointerover", onWarmIntent);
      document.removeEventListener("focusin", onWarmIntent);
    };
  }, [navigate]);
  useEffect(() => {
    window.scrollTo(0, 0);
    document
      .querySelector<HTMLElement>("#page-content")
      ?.focus({ preventScroll: true });
  }, [location.pathname]);
  return null;
}
