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
  test("七站讲解能暂停续播和返回目录，并保留原探索存档", async ({ page }, testInfo) => {
    test.setTimeout(420_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await fixture(page, { stage: "JUNIOR" });
    await page.setViewportSize({ width: 960, height: 680 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const storageKey = "k12.3d:computing-museum:ui-student-a:progress.v1";
    const original = JSON.stringify({ version: 1, visitedZones: ["internet"], badges: [], guideEnabled: true });
    await page.addInitScript(({ storageKey, original }) => {
      localStorage.setItem("ccm.museum.quality", "performance");
      localStorage.setItem(storageKey, original);
    }, { storageKey, original });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /\[cinema\]|\[engine\] update|\[app\] 展品/.test(message.text())) {
        errors.push(message.text());
        console.error(message.text());
      }
    });

    await page.goto(player);
    const frame = page.frameLocator(`iframe[title="${museum}"]`);
    const intro = frame.locator("#intro");
    const start = intro.getByRole("button", { name: "讲解模式" });
    await expect(start).toBeVisible({ timeout: 45_000 });
    await page.screenshot({ path: testInfo.outputPath("museum-entry.png") });
    const firstVoice = page.waitForResponse((response) => /\/audio\/voice\/[^/]+\.mp3/.test(response.url()));
    await start.click();
    expect((await firstVoice).ok()).toBe(true);
    const controls = frame.locator("#cinema-controls");
    const theater = frame.locator(".story-player.expanded");
    await expect(theater).toHaveAttribute("data-story", "abacus", { timeout: 45_000 });
    const pause = controls.getByRole("button", { name: "暂停", exact: true });
    await pause.click();
    const time = await theater.locator(".story-time").textContent();
    await expect(theater).not.toHaveClass(/\bplaying\b/);
    await expect(theater.locator(".story-time")).toHaveText(time!);
    await page.screenshot({ path: testInfo.outputPath("museum-abacus-paused.png") });
    const resume = controls.getByRole("button", { name: "继续播放", exact: true });
    await resume.click();
    await expect(theater).toHaveClass(/\bplaying\b/);
    await expect.poll(async () => Number(await theater.getAttribute("data-beat")), { timeout: 20_000 }).toBeGreaterThan(0);

    const museumFrame = page.frame({ url: /\/scene-players\/computing-museum\/index.html$/ })!;
    const stops = ["abacus", "eniac", "logic-lab", "ibm-pc", "network-topology", "neural-network", "ai-history"];
    for (const [index, stop] of stops.entries()) {
      await expect(theater).toHaveAttribute("data-story", stop, { timeout: 60_000 });
      await expect(controls.locator("#cinema-chapter")).toContainText(`第 ${index + 1} / 7 站`);
      if (stop === "ai-history") await page.screenshot({ path: testInfo.outputPath("museum-ai-history.png") });
      // Waiting through each narration is covered above. Advance through the
      // rest of the theater timers while keeping the real scene and experiments.
      await museumFrame.evaluate(() => {
        const app = (window as unknown as { __museumApp: { ui: { storyPlayer: { finishStory(): void } } } }).__museumApp;
        app.ui.storyPlayer.finishStory();
      });
    }
    await expect(controls).toBeHidden({ timeout: 20_000 });
    await expect(frame.locator("#hud")).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(original);
    await frame.locator("#hud").getByRole("button", { name: "返回 3D 体验" }).click({ timeout: 10_000 });
    await expect(page.getByRole("heading", { name: museum })).toBeVisible();
    expect(errors).toEqual([]);
  });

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

    await page.bringToFront();
    await intro.getByRole("button", { name: "自由探索" }).click();
    await expect(frame.locator("#hud")).toBeVisible({ timeout: 25_000 });
    const museumFrame = page.frame({ url: /\/scene-players\/computing-museum\/index.html$/ })!;
    const position = () => museumFrame.evaluate(() =>
      (window as unknown as { __museum: { getState: () => { player: { x: number; z: number } } } }).__museum.getState().player);
    await expect.poll(() => museumFrame.evaluate(() => document.pointerLockElement?.id), { timeout: 12_000 }).toBe("scene");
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
    expect(currentFrame).not.toBeNull();
    await currentFrame!.waitForFunction(() => Boolean((window as typeof window & { __museumApp?: unknown }).__museumApp));
    const otherAccount = await currentFrame!.evaluate(() => {
      const app = (window as unknown as { __museumApp: { defaultTier: string; progress: { visitedZones: string[] } } }).__museumApp;
      return { tier: app.defaultTier, visits: app.progress.visitedZones };
    });
    expect(otherAccount).toEqual({ tier: "high", visits: [] });
    await intro.getByRole("button", { name: "返回 3D 体验" }).click();
    await expect(card).toBeVisible();
    expect(errors).toEqual([]);
  });
});
