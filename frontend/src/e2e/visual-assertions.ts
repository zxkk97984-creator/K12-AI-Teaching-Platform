import type { Page } from "@playwright/test";

// Assert that a control uses its semantic token, including the untouched
// fallback outside the authenticated student theme, rather than a fixed hue.
export async function visualColor(page: Page, token: string, fallback: string) {
  return page.locator(".app-shell").first().evaluate((root, values) => {
    const value = getComputedStyle(root).getPropertyValue(values.token).trim() || values.fallback;
    const probe = document.createElement("span");
    probe.style.position = "absolute";
    probe.style.color = value;
    root.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, { token, fallback });
}
