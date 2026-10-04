import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fixture, session } from "./ui-reuse-fixtures";

const evidence = "test-results/student-ui-composition-20261004";
const themes = { PRIMARY_LOWER: "primary-lower", PRIMARY_UPPER: "primary-upper", JUNIOR: "junior", SENIOR: "senior" } as const;

for (const stage of Object.keys(themes) as (keyof typeof themes)[]) {
  test(`${stage} mobile chat keeps the pet in the header and restores normal page chrome`, async ({ page }) => {
    const data = await fixture(page, { stage, rich: true });
    data.messages = [{ id: "composition-reply", role: "ASSISTANT", content_markdown: "先观察样例，再说说你找到的规律。你可以继续提问。", card: null, created_at: session.created_at }];
    await mkdir(evidence, { recursive: true });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/conversations?session=session-ui");
      await expect(page.locator(".conv-composer textarea")).toBeVisible();
      await expect(page.getByText("先观察样例，再说说你找到的规律。你可以继续提问。", { exact: true })).toBeVisible();
      await expect.poll(async () => {
        const header = await page.locator(".app-topbar").boundingBox();
        const dock = await page.getByTestId("companion-dock").boundingBox();
        return Boolean(header && dock && dock.y >= header.y && dock.y + dock.height <= header.y + header.height && dock.x + dock.width <= width);
      }).toBe(true);
      const controls = await page.locator(".app-topbar button,.app-topbar h1").evaluateAll(nodes => nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return { x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom };
      }));
      const dock = (await page.getByTestId("companion-dock").boundingBox())!;
      expect(controls.every(rect => !(dock.x < rect.right && dock.x + dock.width > rect.x && dock.y < rect.bottom && dock.y + dock.height > rect.y))).toBe(true);
      await page.locator(".conv-compose-add").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(".conv-compose-menu:popover-open")).toHaveAttribute("data-student-visual", themes[stage]);
      await page.keyboard.press("Escape");
      await page.screenshot({ path: `${evidence}/chat-header-${stage}-${width}.png` });
      await page.goto("/resources");
      await expect(page.locator(".od-library")).toBeVisible();
      expect((await page.locator(".app-topbar").boundingBox())!.height).toBe(64);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}
