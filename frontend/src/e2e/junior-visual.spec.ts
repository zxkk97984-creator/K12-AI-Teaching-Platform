import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fixture } from "./ui-reuse-fixtures";

const evidence = "test-results/student-visual-20261004";
const recommendation = {
  primary: { kind: "START_COURSE", subject_key: "chapter:chapter-ui", title: "从《让机器学会分类》开始",
    reason: "这是按学段和课程目录给出的起点，学过之后建议会随学习记录变化。",
    source: {}, evidence_ids: [], action: { type: "OPEN_CHAPTER", chapter_id: "chapter-ui" } },
  alternatives: [], needs_projection: false, needs_refresh: false, snapshot_state: "CURRENT",
  basis: { evidence_ids: [], active_memory_ids: [], ignored_subjects: [] },
  honest_notes: [], feedback: [], ignored_subjects: [],
};

async function pilot(page: Page, empty = false) {
  const state = await fixture(page, { stage: "JUNIOR", rich: true, empty, interactive: true, interactivePurpose: "LESSON" });
  await page.route("**/api/v1/recommendation/next-step", route => route.fulfill({ json: recommendation }));
  return state;
}

async function ready(page: Page) {
  await expect(page.locator('.app-shell[data-student-visual="junior"]')).toBeVisible();
  await expect(page.locator(".home-recommendation-action")).toBeVisible();
  await expect(page.getByText("正在读取学习首页…", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("student theme follows the authenticated stage and exact route without styling body", async ({ page }) => {
  const state = await pilot(page);
  await page.goto("/workbench");
  await ready(page);
  await expect(page.locator(".od-home > section")).toHaveCount(5);
  await expect(page.locator(".od-stage-path-grid article")).toHaveCount(3);
  await expect(page.locator(".od-home-resources article")).toHaveCount(3);
  await expect(page.locator('.app-sidebar-nav a[href="/experiences-3d"]')).toHaveCount(1);
  expect(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--student-page").trim())).toBe("");
  for (const stage of ["PRIMARY_LOWER", "PRIMARY_UPPER", "SENIOR"] as const) {
    state.account.profile.stage = stage;
    state.account.profile.grade = { PRIMARY_LOWER: 2, PRIMARY_UPPER: 5, SENIOR: 11 }[stage];
    await page.reload();
    await expect(page.locator(".app-shell")).toHaveAttribute("data-stage", stage);
    await expect(page.locator(".od-home")).toBeVisible();
    await expect(page.locator(".app-shell")).toHaveAttribute("data-student-visual", { PRIMARY_LOWER: "primary-lower", PRIMARY_UPPER: "primary-upper", SENIOR: "senior" }[stage]);
  }
  state.account.profile.stage = "JUNIOR"; state.account.profile.grade = 8;
  for (const path of ["/onboarding", "/missing-page", "/settings-not-a-route"]) {
    await page.goto(path);
    await expect(page.locator(".app-shell")).toHaveAttribute("data-stage", "JUNIOR");
    await expect(page.locator("[data-student-visual]")).toHaveCount(0);
  }
  state.account.user.role = "admin";
  await page.goto("/workbench");
  await expect(page.getByTestId("admin-notice")).toBeVisible();
  await expect(page.locator("[data-student-visual]")).toHaveCount(0);
  await page.goto("/admin/resources");
  await expect(page.getByTestId("admin-resources")).toBeVisible();
  await expect(page.locator("[data-student-visual]")).toHaveCount(0);
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "登录并继续" })).toBeVisible();
  await expect(page.locator("[data-student-visual]")).toHaveCount(0);
});

for (const width of [1672, 390]) test(`portal theme and draft survive navigation at ${width}px`, async ({ page }) => {
  const state = await pilot(page);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width, height: width === 390 ? 844 : 941 });
  await page.goto("/workbench");
  await ready(page);
  await page.getByRole("button", { name: "打开霜铃学习助手" }).click();
  const panel = page.locator("#companion-panel");
  await expect(panel).toHaveAttribute("data-student-visual", "junior");
  await expect(panel.getByLabel("想对老师说什么")).toBeVisible();
  await expect(panel.getByTestId("send-turn")).toBeDisabled();
  const operations = panel.getByRole("button", { name: "更多学习操作" });
  await operations.press("ArrowDown");
  const menu = page.getByRole("menu", { name: "学习操作" });
  await expect(menu).toHaveAttribute("data-student-visual", "junior");
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/portal-${width}.png`, animations: "disabled" });
  await menu.getByRole("menuitem", { name: /生成练习/ }).press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(operations).toBeFocused();
  const draft = "请用一个生活中的例子说明怎样分类。";
  await panel.getByLabel("想对老师说什么").fill(draft);
  await panel.getByRole("button", { name: "收起对话" }).click();
  const navigation = width === 390 ? ".k12-mobile-nav" : ".app-sidebar-nav";
  await page.locator(`${navigation} a[href='/resources']`).click();
  await expect(page).toHaveURL(/\/resources$/);
  await expect(page.locator(".app-shell")).toHaveAttribute("data-student-visual", "junior");
  await page.getByRole("button", { name: "打开霜铃学习助手" }).click();
  await expect(panel).toHaveAttribute("data-student-visual", "junior");
  await expect(panel.getByLabel("想对老师说什么")).toHaveValue(draft);
  await panel.getByRole("button", { name: "收起对话" }).click();
  await page.locator(`${navigation} a[href='/workbench']`).click();
  await ready(page);
  await page.getByRole("button", { name: "打开霜铃学习助手" }).click();
  await expect(panel).toHaveAttribute("data-student-visual", "junior");
  await expect(panel.getByLabel("想对老师说什么")).toHaveValue(draft);
  await panel.getByRole("button", { name: "更多选项" }).click();
  await panel.getByRole("button", { name: /更多操作：/ }).first().click();
  const sessionMenu = page.getByRole("menu", { name: /对话操作：/ });
  await expect(sessionMenu).toHaveAttribute("data-student-visual", "junior");
  await sessionMenu.getByRole("menuitem", { name: "删除", exact: true }).click();
  const confirmation = page.getByRole("dialog", { name: "删除这段对话？" });
  await expect(confirmation).toHaveAttribute("data-student-visual", "junior");
  await confirmation.getByRole("button", { name: "取消", exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  expect(state.turns).toBe(0);
  expect(errors).toEqual([]);
});

test("loading, disabled refresh, error retry and empty history remain usable", async ({ page }) => {
  await pilot(page, true);
  let releaseInitial!: () => void;
  const initial = new Promise<void>(resolve => { releaseInitial = resolve; });
  let fail = false;
  await page.route("**/api/v1/recommendation/next-step", async route => {
    await initial;
    await route.fulfill(fail ? { status: 503, json: { error: { code: "TEST_UNAVAILABLE", message: "隔离测试错误" } } } : { json: recommendation });
  });
  let releaseRefresh!: () => void;
  const refreshing = new Promise<void>(resolve => { releaseRefresh = resolve; });
  await page.route("**/api/v1/recommendation/refresh", async route => {
    expect(route.request().headers()["x-csrf-token"]).toBe("synthetic-ui-csrf");
    await refreshing;
    await route.fulfill({ json: recommendation });
  });
  await page.goto("/workbench");
  await expect(page.getByRole("button", { name: "正在读取…", exact: true })).toBeDisabled();
  await expect(page.getByText("正在根据你的学习记录整理建议…")).toBeVisible();
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/loading-state.png`, animations: "disabled" });
  releaseInitial();
  await ready(page);
  await expect(page.getByText("从一次小尝试开始，练习和阅读记录会保存在这里。")).toBeVisible();
  await page.getByRole("button", { name: "更新建议", exact: true }).click();
  await expect(page.getByRole("button", { name: "正在读取…", exact: true })).toBeDisabled();
  releaseRefresh();
  await expect(page.getByRole("button", { name: "更新建议", exact: true })).toBeEnabled();
  fail = true;
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("学习建议暂时无法读取");
  await page.screenshot({ path: `${evidence}/error-empty-state.png`, animations: "disabled" });
  await page.getByRole("button", { name: "重试建议", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "更新建议", exact: true })).toBeEnabled();
});

test("long titles and a failed illustration keep text, actions and the plain surface readable", async ({ page }) => {
  await pilot(page);
  const title = "训练与测试：为什么学习样例和检查样例要分开，以及如何理解模型的误报与漏报。".repeat(4);
  await page.route("**/api/v1/recommendation/next-step", route => route.fulfill({ json: {
    ...recommendation, primary: { ...recommendation.primary, title },
  } }));
  let imageRequests = 0;
  await page.route("**/student-themes/junior-books.webp", route => { imageRequests++; return route.abort(); });
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.goto("/workbench");
  await ready(page);
  await expect.poll(() => imageRequests).toBeGreaterThan(0);
  const hero = page.getByTestId("home-recommendation");
  await expect(hero.locator("h3")).toHaveText(title);
  await expect(hero).toHaveCSS("background-color", "rgb(255, 251, 241)");
  await expect(hero.locator(".home-art")).toHaveCSS("pointer-events", "none");
  expect(await hero.evaluate(element => getComputedStyle(element, "::before").content)).toBe("none");
  await hero.getByRole("link", { name: "打开这一章 →" }).click();
  await expect(page).toHaveURL(/\/chapters\/chapter-ui$/);
  await expect(page.getByTestId("chapter-reader")).toBeVisible();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-student-visual", "junior");
  await page.goBack();
  await ready(page);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(hero.locator("h3")).toHaveText(title);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await hero.evaluate(element => getComputedStyle(element, "::before").content)).toBe("none");
  }
  await page.screenshot({ path: `${evidence}/long-title-320.png`, animations: "disabled" });
});
