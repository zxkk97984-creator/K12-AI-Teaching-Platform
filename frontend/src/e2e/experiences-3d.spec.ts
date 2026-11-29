import { expect, test } from "@playwright/test";
import { fixture } from "./ui-reuse-fixtures";

test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] } });

const catalog = "/experiences-3d";
const museum = "计算机文明探索馆";
const player = `${catalog}/computing-museum`;

for (const stage of ["PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR", "SENIOR"]) {
  test(`${stage} 从左侧打开目录，只加载场景封面`, async ({ page }) => {
    await fixture(page, { stage });
    const playerRequests: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.includes("/scene-players/")) playerRequests.push(path);
    });
    await page.goto("/workbench");
    const sidebar = page.getByRole("navigation", { name: "学生导航" });
    const entry = sidebar.getByRole("link", { name: "3D 体验", exact: true });
    await expect(entry).toBeVisible();
    await expect(sidebar.locator(`a:has(+ a[href="${catalog}"])`)).toHaveText(stage.startsWith("PRIMARY") ? "动画讲解" : "动画与实验");
    await entry.click();
    await expect(page).toHaveURL(new RegExp(`${catalog}$`));
    await expect(page).toHaveTitle(/3D 体验/);
    await expect(entry).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: museum })).toBeVisible();
    await expect(page.locator(".scene-card img")).toHaveJSProperty("complete", true);
    expect(await page.locator(".scene-card img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(playerRequests).toEqual(["/scene-players/computing-museum/images/computing-gallery.webp"]);
    if (stage === "JUNIOR") await page.screenshot({ path: "test-results/reoptimize-20261129/3d-catalog-desktop.png" });
  });
}

test("手机从更多打开目录，未知场景可返回", async ({ page }) => {
  await fixture(page, { stage: "PRIMARY_LOWER" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/workbench");
  const more = page.getByRole("navigation", { name: "主要导航" }).getByRole("link", { name: "更多" });
  await more.click();
  await page.getByRole("link", { name: /3D 体验/ }).click();
  await expect(page.getByRole("heading", { name: museum })).toBeVisible();
  await expect(more).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: "test-results/reoptimize-20261129/3d-catalog-mobile.png" });

  await page.goto(`${catalog}/unknown`);
  await expect(page.getByRole("heading", { name: "这个 3D 场景不存在" })).toBeVisible();
  await page.getByRole("link", { name: "返回 3D 体验" }).click();
  await expect(page.getByRole("heading", { name: museum })).toBeVisible();
});

test("3D 场景复用学生登录检查", async ({ page }) => {
  const state = await fixture(page);
  state.signedOut = true;
  await page.goto(player);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("第二个场景使用同一个目录和播放器", async ({ page }) => {
  await fixture(page, { stage: "JUNIOR" });
  const scene = { id: "second-scene", title: "虚拟实验室", description: "目录扩展测试场景",
    cover: "/scene-players/computing-museum/images/computing-gallery.webp" };
  await page.route("**/src/features/experiences3d/catalog.ts*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: `${await response.text()}\nscenes.push(${JSON.stringify(scene)});` });
  });
  await page.route(`**/scene-players/${scene.id}/index.html`, (route) => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><meta charset="utf-8"><h1>虚拟实验室</h1><p id="audience"></p><button>返回 3D 体验</button>
      <script>
        addEventListener("message", ({data, source, origin}) => {
          if (source !== parent || origin !== location.origin || data.type !== "init") return;
          document.querySelector("#audience").textContent = data.audience + " " + data.storageKey.split(":")[1];
          parent.postMessage({channel: data.channel, type: "ready"}, location.origin);
          document.querySelector("button").onclick = () => parent.postMessage({channel: data.channel, type: "exit"}, location.origin);
        });
      </script>`,
  }));
  await page.goto(catalog);
  await expect(page.locator(".scene-card")).toHaveCount(2);
  await page.getByRole("link", { name: `进入体验：${scene.title}` }).click();
  const frame = page.frameLocator(`iframe[title="${scene.title}"]`);
  await expect(frame.locator("#audience")).toHaveText("middle second-scene");
  await expect(page.locator(".scene-player-loading")).toHaveCount(0);
  await frame.getByRole("button", { name: "返回 3D 体验" }).click();
  await expect(page.locator(".scene-card")).toHaveCount(2);
});

test("WebGL 启动失败时可以重新加载或返回目录", async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = new Proxy(getContext, {
      apply(target, canvas, args) {
        if (args[0] === "webgl2") return null;
        return Reflect.apply(target, canvas, args);
      },
    });
  });
  await page.goto(player);
  const error = page.getByRole("alert");
  await expect(error.getByRole("heading")).toHaveText(`暂时无法打开${museum}`);
  await error.getByRole("button", { name: "重新加载" }).click();
  await expect(error.getByRole("heading")).toBeVisible();
  await error.getByRole("link", { name: "返回 3D 体验" }).click();
  await expect(page.getByRole("heading", { name: museum })).toBeVisible();
});

test.describe("沉浸式场馆", () => {
  test("打开场馆、体验算盘、播放讲解并按账号保留进度", async ({ page }) => {
    test.setTimeout(100_000);
    const state = await fixture(page, { stage: "PRIMARY_UPPER" });
    await page.setViewportSize({ width: 960, height: 680 });
    await page.addInitScript(() => localStorage.setItem("ccm.museum.quality", "performance"));
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(catalog);
    const card = page.getByRole("link", { name: `进入体验：${museum}` });
    const manifestRequest = page.waitForResponse((response) => response.url().includes("/audio/voice/manifest.json"));
    await card.click();
    await expect(page).toHaveURL(new RegExp(`${player}$`));
    await expect(page).toHaveTitle(new RegExp(museum));
    await expect(page.getByRole("navigation", { name: "学生导航" })).toHaveCount(0);
    const frame = page.frameLocator(`iframe[title="${museum}"]`);
    const intro = frame.locator("#intro");
    const voiceManifest = await manifestRequest;
    expect(voiceManifest.ok()).toBe(true);
    const voiceEntries = Object.values(await voiceManifest.json()) as Array<{ file: string; duration: number }>;
    expect(voiceEntries).toHaveLength(281);
    expect(voiceEntries.every(entry => entry.file.endsWith(".mp3") && entry.duration > 0.4)).toBe(true);
    const firstVoice = await page.request.get(`/scene-players/computing-museum/audio/voice/${voiceEntries[0].file}`);
    expect(firstVoice.ok()).toBe(true);
    expect((await firstVoice.body()).byteLength).toBeGreaterThan(10_000);
    await expect(intro).toBeVisible({ timeout: 45_000 });
    await expect(page.locator("vite-error-overlay")).toHaveCount(0);
    await page.screenshot({ path: "test-results/reoptimize-20261129/3d-museum-entry.png" });

    await intro.getByRole("button", { name: "自由探索" }).click();
    await expect(frame.locator("#hud")).toBeVisible({ timeout: 25_000 });
    const museumFrame = page.frame({ url: /\/scene-players\/computing-museum\/index.html$/ })!;
    const position = () => museumFrame.evaluate(() =>
      (window as unknown as { __museum: { getState: () => { player: { x: number; z: number } } } }).__museum.getState().player);
    await expect.poll(() => museumFrame.evaluate(() => document.pointerLockElement?.id)).toBe("scene");
    const beforeWalk = await position();
    await page.keyboard.down("w");
    try {
      await expect.poll(async () => {
        const current = await position();
        return Math.hypot(current.x - beforeWalk.x, current.z - beforeWalk.z);
      }, { timeout: 15_000 }).toBeGreaterThan(0.05);
    } finally {
      await page.keyboard.up("w");
    }
    await page.keyboard.press("j");
    await page.keyboard.press("t");
    await expect(frame.locator("#mission-title")).toContainText("拨动算珠", { timeout: 20_000 });
    await expect.poll(() => museumFrame.evaluate(() => document.pointerLockElement)).toBeNull();
    await frame.getByRole("button", { name: /百位/ }).click();
    await expect(frame.locator("#mission-controls")).toContainText("100");
    const voiceClip = page.waitForResponse((response) => /\/audio\/voice\/[^/]+\.mp3/.test(response.url()));
    await frame.getByRole("button", { name: "看讲解", exact: true }).click();
    await expect(frame.locator('[data-tier="primary"]')).toHaveClass(/active/);
    await expect(frame.locator('[data-tier="high"]')).toBeVisible();
    expect((await voiceClip).ok()).toBe(true);

    await page.goBack();
    await expect(card).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("k12.3d:computing-museum:ui-student-a:progress.v1") ?? "{}"));
    expect(saved.visitedZones).toContain("origins");

    await card.click();
    await expect(intro.getByRole("button", { name: /继续导览/ })).toBeVisible({ timeout: 45_000 });
    await intro.getByRole("button", { name: "返回 3D 体验" }).click();
    await expect(card).toBeVisible();

    state.account.user.id = "ui-student-b";
    state.account.profile.stage = "SENIOR";
    await page.reload();
    await card.click();
    await expect(intro).toBeVisible({ timeout: 45_000 });
    const currentFrame = page.frame({ url: /\/scene-players\/computing-museum\/index.html$/ });
    const otherAccount = await currentFrame?.evaluate(() => {
      const app = (window as unknown as { __museumApp: { defaultTier: string; progress: { visitedZones: string[] } } }).__museumApp;
      return { tier: app.defaultTier, visits: app.progress.visitedZones };
    });
    expect(otherAccount).toEqual({ tier: "high", visits: [] });
    await intro.getByRole("button", { name: "返回 3D 体验" }).click();
    await expect(card).toBeVisible();
    expect(errors).toEqual([]);
  });
});
