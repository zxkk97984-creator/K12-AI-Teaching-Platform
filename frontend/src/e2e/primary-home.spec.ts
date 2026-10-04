import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fixture } from "./ui-reuse-fixtures";
import type { Stage } from "../features/identity/types";

const evidence = "test-results/primary-home-redesign-20261004";
type Primary = "PRIMARY_LOWER" | "PRIMARY_UPPER";
const title = { PRIMARY_LOWER: "从《身边的 AI：会学习的电脑》开始", PRIMARY_UPPER: "从《认识数据与分类的规则》开始", JUNIOR: "从《让机器学会分类》开始", SENIOR: "从《训练与测试：模型为什么会出错》开始" };
function recommendation(stage: Stage) {
  return {
    primary: { kind: "START_COURSE", subject_key: "chapter:chapter-ui", title: title[stage],
      reason: stage === "PRIMARY_LOWER" ? "一起观察身边的事物，看看电脑怎样学习。" : "比较样例中的特征，试着解释分类的依据。",
      source: {}, evidence_ids: [], action: { type: "OPEN_CHAPTER", chapter_id: "chapter-ui" } },
    alternatives: [], needs_projection: false, needs_refresh: false, snapshot_state: "CURRENT",
    basis: { stage, evidence_ids: [], active_memory_ids: [], ignored_subjects: [] }, honest_notes: [], feedback: [], ignored_subjects: [],
  };
}
async function primary(page: Page, stage: Primary, empty = false) {
  const state = await fixture(page, { stage, rich: true, empty, interactive: !empty, interactivePurpose: "LESSON" });
  await page.route("**/api/v1/recommendation/next-step", route => route.fulfill({ json: recommendation(state.account.profile.stage as Stage) }));
  await page.route("**/api/v1/recommendation/refresh", route => route.fulfill({ json: recommendation(state.account.profile.stage as Stage) }));
  return state;
}
async function ready(page: Page) {
  await expect(page.getByTestId("workbench-shell")).toBeVisible();
  await expect(page.locator(".home-recommendation-action")).toBeVisible();
  await expect(page.getByText("正在读取学习首页…", { exact: true })).toHaveCount(0);
  await expect(page.locator("vite-error-overlay")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const stage of ["PRIMARY_LOWER", "PRIMARY_UPPER"] as const) {
  for (const width of [1672, 1280, 390, 320]) {
    test(`primary home ${stage} composition, keyboard entry and return at ${width}px`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await primary(page, stage);
      await page.setViewportSize({ width, height: width === 1672 ? 941 : width === 390 ? 844 : width === 320 ? 820 : 900 });
      await page.goto("/workbench");
      await ready(page);
      await expect(page.locator(".od-home > section")).toHaveCount(5);
      await expect(page.locator(".od-stage-path-grid article")).toHaveCount(1);
      await expect(page.locator(".od-home-books article")).toHaveCount(1);
      await expect(page.locator(".app-sidebar-nav a")).toHaveCount(7);
      const art = page.locator(".primary-home-art");
      const action = page.locator(".home-recommendation-action");
      const button = (await action.boundingBox())!;
      const reason = (await page.locator(".home-recommendation-main p").last().boundingBox())!;
      expect(button.y + button.height).toBeLessThanOrEqual(reason.y);
      expect(button.height).toBeGreaterThanOrEqual(48);
      expect(button.y + button.height).toBeLessThan(420);
      if (width >= 1024) {
        await expect(art).toBeVisible();
        const figure = (await art.boundingBox())!;
        const heading = (await page.locator(".home-recommendation-main h3").boundingBox())!;
        expect(Math.max(button.x + button.width, heading.x + heading.width)).toBeLessThan(figure.x);
        expect(await art.evaluate(node => getComputedStyle(node).pointerEvents)).toBe("none");
        if (stage === "PRIMARY_LOWER") await expect.poll(() => art.locator("img").evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
        else { await expect(art.locator("img")).toHaveCount(0); await expect(art.locator("svg")).toBeVisible(); }
      } else await expect(art).toBeHidden();
      await page.getByRole("button", { name: "更新建议", exact: true }).focus();
      await page.keyboard.press("Tab");
      await expect(action).toBeFocused();
      expect(await action.evaluate(node => getComputedStyle(node).outlineStyle)).toBe("solid");
      await action.press("Enter");
      await expect(page).toHaveURL(/\/chapters\/chapter-ui/);
      await expect(page.getByTestId("chapter-reader")).toBeVisible();
      await expect(page.locator(".primary-home-art")).toHaveCount(0);
      await page.goBack();
      await ready(page);
      expect(errors).toEqual([]);
    });
  }
}

test("primary home long content keeps the mobile entry early and full text readable", async ({ page }) => {
  await primary(page, "PRIMARY_LOWER");
  const body = recommendation("PRIMARY_LOWER");
  body.primary.title = "从《身边的人工智能：观察、比较与分类，在生活中寻找新的问题和不同的方法》开始";
  body.primary.reason = "比较不同样例，留意颜色和形状，也试着说明你为什么这样分类。".repeat(5);
  await page.route("**/api/v1/recommendation/next-step", route => route.fulfill({ json: body }));
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 820 : 844 });
    await page.goto("/workbench");
    await ready(page);
    await expect(page.locator(".home-recommendation-main h3")).toHaveText(body.primary.title);
    await expect(page.locator(".home-recommendation-main p").last()).toHaveText(body.primary.reason);
    const action = (await page.locator(".home-recommendation-action").boundingBox())!;
    expect(action.y + action.height).toBeLessThan(560);
    expect(await page.locator(".home-recommendation-main p").last().evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(18);
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: `${evidence}/long-content-${width}.png`, animations: "disabled" });
  }
});

test("primary home mobile reading and history controls remain reachable above navigation", async ({ page }) => {
  for (const stage of ["PRIMARY_LOWER", "PRIMARY_UPPER"] as const) {
    for (const width of [320, 390]) {
      await primary(page, stage);
      await page.setViewportSize({ width, height: width === 320 ? 820 : 844 });
      await page.goto("/workbench");
      await ready(page);
      await page.locator(".od-home-book div > a").click();
      await expect(page).toHaveURL(/\/picturebooks\/crow$/);
      await page.goBack();
      await ready(page);
      const record = page.locator(".od-home-activity li").last();
      const copy = (await record.locator("div").boundingBox())!;
      expect(copy.width).toBeGreaterThan(160);
      await record.locator("a").scrollIntoViewIfNeeded();
      await record.locator("a").focus();
      const point = (await record.locator("a").boundingBox())!;
      const nav = (await page.locator(".k12-mobile-nav").boundingBox())!;
      expect(point.y + point.height).toBeLessThanOrEqual(nav.y);
      const header = (await page.locator(".app-topbar").boundingBox())!;
      const dock = (await page.getByTestId("companion-dock").boundingBox())!;
      if (header.y + header.height <= 0) expect(dock.y + dock.height).toBeLessThanOrEqual(0);
      await mkdir(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/${stage}-history-scroll-${width}.png`, animations: "disabled" });
      await record.locator("a").click();
      await expect(page).toHaveURL(/\/chapters\/chapter-ui/);
      await expect(page.getByTestId("chapter-reader")).toBeVisible();
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBlockEnd)).not.toBe("84px");
    }
  }
});

test("primary home art failure leaves the copy and all controls readable", async ({ page }) => {
  await primary(page, "PRIMARY_LOWER");
  await page.route("**/student-themes/primary-meadow.webp", route => route.abort());
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.goto("/workbench");
  await ready(page);
  await expect(page.locator(".primary-home-art img")).toHaveCount(0);
  await expect(page.locator(".home-recommendation-main h3")).toHaveText(title.PRIMARY_LOWER);
  await expect(page.getByRole("button", { name: "更新建议", exact: true })).toBeEnabled();
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/art-fallback.png`, animations: "disabled" });
});

test("primary home empty catalogue does not invent a chapter entry", async ({ page }) => {
  await primary(page, "PRIMARY_LOWER", true);
  await page.route("**/api/v1/learning/student-content", route => route.fulfill({ json: { stage: "PRIMARY_LOWER", picturebooks: [], guided_animation: null } }));
  const body = recommendation("PRIMARY_LOWER");
  await page.route("**/api/v1/recommendation/next-step", route => route.fulfill({ json: { ...body, primary: { ...body.primary, kind: "NO_CONTENT", title: "暂无学习建议", reason: "当前学段暂无可用的学习内容。", action: {} } } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/workbench");
  await expect(page.getByTestId("workbench-shell")).toBeVisible();
  await expect(page.getByText("正在读取学习首页…", { exact: true })).toHaveCount(0);
  await expect(page.locator(".home-recommendation-main h3")).toHaveText("暂无学习建议");
  await expect(page.locator(".home-recommendation-action")).toHaveCount(0);
  await expect(page.locator(".od-stage-path-grid article,.od-home-books article,.od-home-resources article")).toHaveCount(0);
  await expect(page.getByText(/从一次小尝试开始/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/empty-catalogue-390.png`, animations: "disabled" });
});

test("primary home loading, empty data, refresh error and retry keep their original states", async ({ page }) => {
  await primary(page, "PRIMARY_LOWER", true);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/v1/recommendation/next-step", async route => { await pending; await route.fulfill({ json: recommendation("PRIMARY_LOWER") }); });
  await page.goto("/workbench");
  const card = page.getByTestId("home-recommendation");
  await expect(card.getByRole("button", { name: "正在读取…", exact: true })).toBeDisabled();
  await expect(card.getByRole("status")).toBeVisible();
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/loading-state.png`, animations: "disabled" });
  release();
  await ready(page);
  await expect(page.getByText(/从一次小尝试开始/)).toBeVisible();
  await page.route("**/api/v1/recommendation/refresh", route => route.fulfill({ status: 503, json: { error: { code: "SERVICE_UNAVAILABLE", message: "隔离错误状态", request_id: "primary-ui" } } }));
  await card.getByRole("button", { name: "更新建议", exact: true }).click();
  await expect(card.getByRole("alert")).toContainText("建议更新失败");
  await page.screenshot({ path: `${evidence}/error-empty-state.png`, animations: "disabled" });
  await page.route("**/api/v1/recommendation/refresh", route => route.fulfill({ json: recommendation("PRIMARY_LOWER") }));
  await card.getByRole("button", { name: "重试建议", exact: true }).click();
  await expect(card.getByRole("alert")).toHaveCount(0);
  await expect(card.getByRole("button", { name: "更新建议", exact: true })).toBeEnabled();
});

test("primary home art and local tokens never leak across stage, route or body portals", async ({ page }) => {
  const state = await primary(page, "PRIMARY_LOWER");
  await page.goto("/workbench");
  await ready(page);
  await page.getByRole("button", { name: "打开霜铃学习助手" }).click();
  const panel = page.locator("#companion-panel");
  await expect(panel).toHaveAttribute("data-student-visual", "primary-lower");
  await panel.getByRole("button", { name: "更多学习操作" }).press("ArrowDown");
  const menu = page.getByRole("menu", { name: "学习操作" });
  await expect(menu).toBeVisible();
  expect(await menu.evaluate(node => getComputedStyle(node).getPropertyValue("--home-entry"))).toBe("");
  await menu.getByRole("menuitem").first().press("Escape");
  await expect(menu).toHaveCount(0);
  await panel.getByRole("button", { name: "收起对话" }).click();
  await page.locator(".home-recommendation header a").click();
  await expect(page).toHaveURL(/\/learn\/next$/);
  await expect(page.locator(".primary-home-art")).toHaveCount(0);
  expect(await page.locator(".app-shell").evaluate(node => getComputedStyle(node).getPropertyValue("--home-entry"))).toBe("");
  await page.goBack();
  await ready(page);
  state.account.profile.stage = "PRIMARY_UPPER"; state.account.profile.grade = 5;
  await page.reload();
  await ready(page);
  await expect(page.locator(".primary-home-art img")).toHaveCount(0);
  await expect(page.locator(".primary-home-book-scene")).toBeVisible();
  await page.goto("/workbench/unknown");
  await expect(page.getByTestId("workbench-shell")).toBeVisible();
  await expect(page.locator("[data-student-visual]")).toHaveCount(0);
  await expect(page.locator(".primary-home-art")).toHaveCount(0);
  await expect(page.locator(".primary-home-content-icon")).toHaveCount(0);
  await page.goto("/workbench");
  await ready(page);
  state.account.profile.stage = "JUNIOR"; state.account.profile.grade = 8;
  await page.reload();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-student-visual", "junior");
  await expect(page.locator(".primary-home-art")).toHaveCount(0);
  expect(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--home-entry"))).toBe("");
});
