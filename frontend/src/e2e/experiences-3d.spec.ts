import { expect, test } from "@playwright/test";
import { fixture } from "./ui-reuse-fixtures";

test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] } });

const catalog = "/experiences-3d";
const museum = "计算机文明探索馆";
const galaxy = "我的知识星系";
const player = `${catalog}/computing-museum`;
const galaxyPlayer = `${catalog}/knowledge-galaxy`;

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
    await expect(sidebar.locator(`a:has(+ a[href="${catalog}"])`)).toHaveText("动画与实验");
    await entry.click();
    await expect(page).toHaveURL(new RegExp(`${catalog}$`));
    await expect(page).toHaveTitle(/3D 体验/);
    await expect(entry).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: museum })).toBeVisible();
    await expect(page.getByRole("heading", { name: galaxy })).toBeVisible();
    const covers = page.locator(".scene-card img");
    await expect(covers).toHaveCount(2);
    for (let i = 0; i < 2; i++) {
      await expect(covers.nth(i)).toHaveJSProperty("complete", true);
      expect(await covers.nth(i).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    }
    await expect(page.locator("iframe")).toHaveCount(0);
    expect([...playerRequests].sort()).toEqual([
      "/scene-players/computing-museum/images/computing-gallery.webp",
      "/scene-players/knowledge-galaxy/images/cover.webp",
    ]);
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
  await expect(page.locator(".scene-card")).toHaveCount(3);
  await page.getByRole("link", { name: `进入体验：${scene.title}` }).click();
  const frame = page.frameLocator(`iframe[title="${scene.title}"]`);
  await expect(frame.locator("#audience")).toHaveText("middle second-scene");
  await expect(page.locator(".scene-player-loading")).toHaveCount(0);
  await frame.getByRole("button", { name: "返回 3D 体验" }).click();
  await expect(page.locator(".scene-card")).toHaveCount(3);
});

test("加载界面显示标准加载状态且不出现返回按钮", async ({ page }) => {
  await fixture(page, { stage: "JUNIOR" });
  await page.route("**/scene-players/computing-museum/index.html", (route) => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><meta charset="utf-8"><script>
      addEventListener("message", ({ data, source, origin }) => {
        if (source !== parent || origin !== location.origin || data.type !== "init") return;
        parent.postMessage({ channel: data.channel, type: "progress", label: "正在布置六大历史展区…", progress: 0.56 }, location.origin);
        window.__finishScene = () => parent.postMessage({ channel: data.channel, type: "ready" }, location.origin);
      });
    </script>`,
  }));
  await page.goto(player);
  const loading = page.locator(".scene-player-loading");
  await expect(loading).toBeVisible();
  await expect(loading.getByRole("progressbar", { name: `正在加载${museum}` })).toBeVisible();
  await expect(loading.getByRole("heading", { name: museum })).toBeVisible();
  await expect(loading).toContainText("正在布置六大历史展区…");
  await expect(loading.getByRole("link", { name: /返回/ })).toHaveCount(0);
  await expect(loading.getByRole("button", { name: /返回/ })).toHaveCount(0);
  await page.screenshot({ path: "test-results/3d-loading-screen.png" });

  const stubFrame = page.frame({ url: /\/scene-players\/computing-museum\/index.html$/ })!;
  await stubFrame.evaluate(() => (window as unknown as { __finishScene: () => void }).__finishScene());
  await expect(loading).toHaveCount(0);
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

test.describe("平板自由探索", () => {
  test.use({
    hasTouch: true, isMobile: true, deviceScaleFactor: 2, viewport: { width: 1024, height: 768 },
  });

  test("双手同时行走转向，取消触摸和旋转平板后仍可操作", async ({ page, context }) => {
    test.setTimeout(120_000);
    await fixture(page, { stage: "JUNIOR" });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => localStorage.setItem("ccm.museum.quality", "performance"));
    await page.goto(player);
    const ui = page.frameLocator(`iframe[title="${museum}"]`);
    await ui.locator("#btn-start").tap({ timeout: 75_000 });
    const stick = ui.getByRole("group", { name: "移动摇杆" });
    await expect(stick).toBeVisible();
    const drawScale = await ui.locator("#scene").evaluate(
      (canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth,
    );
    expect(drawScale).toBeGreaterThanOrEqual(1);
    expect(drawScale).toBeLessThanOrEqual(1.5);
    const scene = page.frame({ url: /\/scene-players\/computing-museum\/index.html$/ })!;
    const pose = () => scene.evaluate(() => (window as unknown as {
      __museum: { getState(): { player: { x: number; z: number; yaw: number; pitch: number; locked: boolean } } };
    }).__museum.getState().player);
    const box = (await stick.boundingBox())!;
    const left = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const right = { id: 2, x: 706, y: 383 };
    const cdp = await context.newCDPSession(page);
    const before = await pose();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [left] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [left, right] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [
      { ...left, y: left.y - 32 }, { ...right, x: right.x + 48, y: right.y - 28 },
    ] });
    await expect.poll(async () => {
      const current = await pose();
      return Math.hypot(current.x - before.x, current.z - before.z);
    }).toBeGreaterThan(0.1);
    const turned = await pose();
    expect(Math.abs(turned.yaw - before.yaw)).toBeGreaterThan(0.05);
    expect(turned.pitch).toBeGreaterThan(before.pitch + 0.035);
    expect(turned.locked).toBe(false);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await expect(stick.locator("span")).toHaveCSS("transform", "none");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...left, x: left.x + 28 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(stick.locator("span")).toHaveCSS("transform", "none");
    await ui.locator("#btn-map").tap();
    await expect(stick).toBeHidden();
    const paused = await pose();
    expect(paused.locked).toBe(false);
    await ui.locator('button[data-close="map"]').tap();
    await expect(stick).toBeVisible();
    const resumed = await pose();
    expect(resumed.x).toBeCloseTo(paused.x, 6);
    expect(resumed.z).toBeCloseTo(paused.z, 6);

    await ui.locator("#btn-guide").tap();
    await ui.locator("#guide-teleport").tap();
    await expect(ui.locator("#mission-title")).toContainText("拨动算珠", { timeout: 30_000 });
    const projection = () => scene.evaluate(() => (window as unknown as {
      __museumApp: { camera: { view: { enabled: boolean; fullWidth: number; fullHeight: number } | null } };
    }).__museumApp.camera.view);
    await expect.poll(projection).toMatchObject({ enabled: true, fullWidth: 1024, fullHeight: 768 });
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect.poll(projection).toMatchObject({ enabled: false });
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect.poll(projection).toMatchObject({ enabled: true, fullWidth: 1024, fullHeight: 768 });
    await page.setViewportSize({ width: 768, height: 1024 });
    await ui.locator("#btn-exit-focus").tap();
    await expect(stick).toBeVisible({ timeout: 15_000 });
    await ui.locator("#btn-help").tap();
    await expect(ui.locator('[data-quality="performance"]')).toBeVisible();
  });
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
    const openingVoice = page.waitForResponse((response) => /\/audio\/voice\/da404c08\.mp3/.test(response.url()));
    await start.click();
    expect((await openingVoice).ok()).toBe(true);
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
    expect(voiceEntries).toHaveLength(342);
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
      (window as unknown as { __museum: { getState: () => { player: { x: number; z: number; yaw: number; pitch: number } } } }).__museum.getState().player);
    await expect.poll(() => museumFrame.evaluate(() => document.pointerLockElement?.id), { timeout: 12_000 }).toBe("scene");
    const lookCheck = await museumFrame.evaluate(async () => {
      const api = (window as unknown as { __museum: { getState: () => { player: { yaw: number; pitch: number } } } }).__museum;
      await new Promise((resolve) => setTimeout(resolve, 140));
      const dispatchMove = (movementX: number, movementY: number) => {
        const event = new MouseEvent("mousemove", { bubbles: true });
        Object.defineProperty(event, "movementX", { value: movementX });
        Object.defineProperty(event, "movementY", { value: movementY });
        document.dispatchEvent(event);
      };
      const start = api.getState().player;
      for (let i = 0; i < 4; i++) {
        dispatchMove(0, -10);
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      const afterLookUp = api.getState().player;
      // Inject a Chromium/Edge cursor-warp spike while looking up.
      dispatchMove(-420, 380);
      await new Promise((resolve) => setTimeout(resolve, 16));
      dispatchMove(0, 88);
      const afterSpikes = api.getState().player;
      for (let i = 0; i < 4; i++) {
        await new Promise((resolve) => setTimeout(resolve, 16));
        dispatchMove(0, 10);
      }
      const afterLookDown = api.getState().player;
      return { start, afterLookUp, afterSpikes, afterLookDown };
    });
    expect(lookCheck.afterLookUp.pitch).toBeGreaterThan(lookCheck.start.pitch + 0.05);
    expect(lookCheck.afterSpikes.pitch).toBeCloseTo(lookCheck.afterLookUp.pitch, 5);
    expect(lookCheck.afterSpikes.yaw).toBeCloseTo(lookCheck.afterLookUp.yaw, 5);
    expect(lookCheck.afterLookDown.pitch).toBeLessThan(lookCheck.afterSpikes.pitch - 0.03);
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

test.describe("我的知识星系", () => {
  test("真实星系闭环：领航、出题跳转、返回超新星点亮、时光机与示例切换", async ({ page }) => {
    test.setTimeout(90_000);
    await fixture(page, { stage: "JUNIOR" });
    await page.setViewportSize({ width: 1280, height: 760 });
    await page.addInitScript(() => localStorage.setItem("k12.galaxy.quality", "performance"));

    let resolvedMistake = false;
    const buildGalaxyPayload = () => ({
      owner_scoped: true,
      stage: "JUNIOR",
      grade: 8,
      generated_at: "2026-12-01T12:00:00Z",
      courses: [
        {
          course_id: "course-ai-1",
          slug: "ai-intro",
          title: "人工智能通识",
          topic: "人工智能",
          textbook: true,
          chapters: [
            {
              chapter_id: "ch-ai-1",
              slug: "what-is-ai",
              title: "认识人工智能",
              order_index: 1,
              revision: 1,
              is_test_fixture: false,
              read: { events: 2, first_at: "2026-11-25T10:00:00Z", last_at: "2026-11-26T10:00:00Z" },
              level: "CONSISTENT",
              answered: 3,
              correct: 3,
              hints: 0,
              open_mistakes: 0,
              first_at: "2026-11-26T11:00:00Z",
              last_at: "2026-11-27T11:00:00Z",
              latest_mistake_quiz_id: null,
              latest_mistake_position: null,
              knowledge_points: [
                {
                  slug: "kp-ai-def",
                  name: "什么是人工智能",
                  topic: "人工智能",
                  level: "CONSISTENT",
                  answered: 3,
                  correct: 3,
                  hints: 0,
                  open_mistakes: 0,
                  first_at: "2026-11-26T11:00:00Z",
                  last_at: "2026-11-27T11:00:00Z",
                },
              ],
            },
            {
              chapter_id: "ch-ai-2",
              slug: "neural-net",
              title: "神经网络与梯度",
              order_index: 2,
              revision: 1,
              is_test_fixture: false,
              read: { events: 1, first_at: "2026-11-28T10:00:00Z", last_at: "2026-11-28T10:00:00Z" },
              level: resolvedMistake ? "CONSISTENT" : "EMERGING",
              answered: resolvedMistake ? 4 : 2,
              correct: resolvedMistake ? 3 : 1,
              hints: 1,
              open_mistakes: resolvedMistake ? 0 : 1,
              first_at: "2026-11-29T10:00:00Z",
              last_at: "2026-12-01T10:00:00Z",
              latest_mistake_quiz_id: resolvedMistake ? null : "quiz-old-1",
              latest_mistake_position: resolvedMistake ? null : 0,
              knowledge_points: [
                {
                  slug: "kp-grad",
                  name: "学习率与梯度下降",
                  topic: "人工智能",
                  level: resolvedMistake ? "CONSISTENT" : "EMERGING",
                  answered: resolvedMistake ? 4 : 2,
                  correct: resolvedMistake ? 3 : 1,
                  hints: 1,
                  open_mistakes: resolvedMistake ? 0 : 1,
                  first_at: "2026-11-29T10:00:00Z",
                  last_at: "2026-12-01T10:00:00Z",
                },
              ],
            },
          ],
        },
      ],
      memory: {
        use_enabled: true,
        categories: { INTEREST: 1 },
        interests: [
          {
            id: "int-1",
            label: "喜欢观察星星和神经网络",
            credibility: "STATED",
            related_chapter_ids: ["ch-ai-2"],
          },
        ],
      },
      totals: {
        courses: 1,
        chapters: 2,
        chapters_read: 2,
        knowledge_points: 2,
        points_consistent: resolvedMistake ? 2 : 1,
        points_emerging: resolvedMistake ? 0 : 1,
        answers: resolvedMistake ? 7 : 5,
        open_mistakes: resolvedMistake ? 0 : 1,
        unplaced_answers: 0,
      },
      rule_version: "k12.galaxy.v1",
      level_rule: "作答 ≥2 次、答对 ≥2 次且没有未纠正的错题记为「较一致」。",
      notice: "星星亮度表示你的学习记录，不是掌握度评分。",
    });

    await page.route("**/api/v1/learning/galaxy", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(buildGalaxyPayload()) }),
    );
    await page.route("**/api/v1/recommendation/next-step", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          primary: {
            kind: "REVIEW_MISTAKE",
            subject_key: "kp-grad",
            title: "复习「神经网络与梯度」错题",
            reason: "有 1 道错题尚未纠正。",
            source: { type: "QUIZ_MISTAKE", chapter_id: "ch-ai-2" },
            evidence_ids: ["ev-1"],
            action: { type: "OPEN_PRACTICE", chapter_id: "ch-ai-2", quiz_session_id: "quiz-old-1", question_position: 0 },
            rule_version: "k12.rec.v1",
            thresholds_version: "v1",
            effect_verified: false,
          },
          alternatives: [
            {
              kind: "CONTINUE_COURSE",
              subject_key: "kp-ai-def",
              title: "回顾「认识人工智能」",
              reason: "巩固前导核心概念。",
              source: { type: "COURSE_CHAPTER", chapter_id: "ch-ai-1" },
              evidence_ids: [],
              action: { type: "OPEN_CHAPTER", chapter_id: "ch-ai-1" },
              rule_version: "k12.rec.v1",
              thresholds_version: "v1",
              effect_verified: false,
            },
          ],
          basis: {
            stage: "JUNIOR",
            grade: 8,
            active_lesson_id: null,
            active_phase: null,
            real_answers: 5,
            hints_or_skips_only: false,
            evidence_ids: [],
            active_memory_ids: [],
            ignored_subjects: [],
            rule_version: "k12.rec.v1",
            thresholds_version: "v1",
            effect_verified: false,
          },
          rule_version: "k12.rec.v1",
          thresholds_version: "v1",
          effect_verified: false,
          honest_notes: [],
          inputs_hash: "h1",
          snapshot_state: "CURRENT",
          needs_projection: false,
          needs_refresh: false,
          snapshot: null,
          ignored_subjects: [],
          cold_start: false,
          feedback: [],
        }),
      }),
    );
    let activeChapter1JobStatus: "RUNNING" | "SUCCEEDED" = "RUNNING";
    let ttsRequests: string[] = [];

    await page.route("**/api/v1/quiz-generation-jobs", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            items: [
              {
                id: "job-inflight-1",
                status: activeChapter1JobStatus,
                chapter_id: "ch-ai-1",
                request_summary: {
                  chapter_id: "ch-ai-1",
                  topic: "认识人工智能",
                  count: 3,
                  generated_count: activeChapter1JobStatus === "SUCCEEDED" ? 3 : 2,
                },
                quiz_session_id: activeChapter1JobStatus === "SUCCEEDED" ? "quiz-ch1-done" : null,
                error_code: null,
                error_detail: null,
                fixture: false,
                created_at: "2026-12-01T11:59:00Z",
              },
            ],
          }),
        });
        return;
      }
      if (route.request().method() === "POST") {
        await route.fulfill({
          status: 202,
          contentType: "application/json",
          body: JSON.stringify({
            job: {
              id: "job-galaxy-1",
              status: "SUCCEEDED",
              chapter_id: "ch-ai-2",
              request_summary: { chapter_id: "ch-ai-2", topic: "神经网络与梯度", count: 3, generated_count: 3 },
              error_code: null,
              quiz_session_id: "quiz-galaxy-99",
              fixture: false,
            },
            quiz: { id: "quiz-galaxy-99" },
          }),
        });
        return;
      }
      await route.continue();
    });
    await page.route("**/api/v1/quiz-generation-jobs/job-inflight-1", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          job: {
            id: "job-inflight-1",
            status: activeChapter1JobStatus,
            chapter_id: "ch-ai-1",
            request_summary: {
              chapter_id: "ch-ai-1",
              topic: "认识人工智能",
              count: 3,
              generated_count: activeChapter1JobStatus === "SUCCEEDED" ? 3 : 2,
            },
            quiz_session_id: activeChapter1JobStatus === "SUCCEEDED" ? "quiz-ch1-done" : null,
            error_code: null,
            error_detail: null,
            fixture: false,
          },
        }),
      }),
    );

    // Mock live Shuangling Tutor conversation + SSE stream + DeepSeek female `stella` TTS
    await page.route("**/api/v1/conversations", async (route) => {
      if (route.request().method() === "POST") {
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({
            id: "sess-galaxy-1",
            title: "知识星系 · 霜铃讲解",
            status: "ACTIVE",
            stage: "JUNIOR",
            created_at: "2026-12-01T12:00:00Z",
            updated_at: "2026-12-01T12:00:00Z",
          }),
        });
        return;
      }
      await route.continue();
    });
    await page.route("**/api/v1/conversations/sess-galaxy-1", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ id: "sess-galaxy-1", title: "知识星系 · 霜铃讲解" }),
      }),
    );
    await page.route("**/api/v1/conversations/sess-galaxy-1/messages", (route) =>
      route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({
          user_message: { id: "um-1", role: "USER", content: "请通俗讲讲梯度下降" },
          run: {
            id: "run-galaxy-1",
            session_id: "sess-galaxy-1",
            status: "RUNNING",
            draft_markdown: "**梯度下降**就像蒙着眼睛下山…",
            fixture: false,
          },
        }),
      }),
    );
    await page.route("**/api/v1/agent-runs/run-galaxy-1/events", (route) => {
      const donePayload = JSON.stringify({
        id: "run-galaxy-1",
        session_id: "sess-galaxy-1",
        status: "SUCCEEDED",
        result_message_id: "msg-galaxy-1",
        fixture: false,
        card: {
          message_markdown: "**梯度下降**就像蒙着眼睛下山，沿着最陡的下坡方向一步步调整参数。",
          followup_question: "如果步子（学习率）迈得太大，会发生什么呢？",
        },
      });
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: `event: done\ndata: ${donePayload}\n\n`,
      });
    });
    await page.route("**/api/v1/voice/replies/msg-galaxy-1/speech*", async (route) => {
      ttsRequests.push(route.request().url());
      // Tiny valid silent WAV header (44 bytes)
      const wav = Buffer.alloc(44);
      wav.write("RIFF", 0);
      wav.writeUInt32LE(36, 4);
      wav.write("WAVEfmt ", 8);
      wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20);
      wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(8000, 24);
      wav.writeUInt32LE(8000, 28);
      wav.writeUInt16LE(1, 32);
      wav.writeUInt16LE(8, 34);
      wav.write("data", 36);
      wav.writeUInt32LE(0, 40);
      await route.fulfill({ status: 200, contentType: "audio/wav", body: wav });
    });

    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    // 1. Open from catalog card
    await page.goto(catalog);
    await page.getByRole("link", { name: `进入体验：${galaxy}` }).click();
    await expect(page).toHaveURL(new RegExp(`${galaxyPlayer}$`));
    await expect(page).toHaveTitle(new RegExp(galaxy));

    const frame = page.frameLocator(`iframe[title="${galaxy}"]`);
    await expect(frame.locator("#hud")).toBeVisible({ timeout: 25_000 });
    await expect(frame.getByTestId("galaxy-mode-badge")).toHaveText("真实星系 · 本账号学习记录");
    await expect(frame.locator("#companion-name")).toContainText("霜铃");
    await expect(frame.locator("#hud")).not.toContainText("小智");

    // 1b. Persisted in-flight quiz generation progress restores automatically across visits
    const activeJobsPill = frame.getByTestId("galaxy-active-jobs");
    await expect(activeJobsPill).toBeVisible({ timeout: 10_000 });
    await expect(activeJobsPill).toContainText("2/3 题");
    await activeJobsPill.click();
    await expect(frame.locator("#card-title")).toHaveText("认识人工智能");
    await expect(frame.getByTestId("galaxy-forge-box")).toBeVisible();
    await expect(frame.locator("#forge-count")).toHaveText("已生成 2 / 3 题");

    // 2. Shuangling guide -> Star Card opens for recommended red starquake star;
    //    clicking guide again cycles cleanly to the next stop instead of doing nothing!
    activeChapter1JobStatus = "SUCCEEDED";
    await frame.getByTestId("galaxy-guide-next").click();
    await expect(frame.locator("#star-card")).toBeVisible();
    await expect(frame.locator("#card-title")).toHaveText("神经网络与梯度");
    await expect(frame.locator("#card-state-pill")).toHaveText("待复习");

    // Clicking guide a second time while already on recommended star cycles to alternative stop,
    // and clicking once more returns to primary stop.
    await frame.getByTestId("galaxy-guide-next").click();
    await expect(frame.locator("#card-title")).toHaveText("认识人工智能");
    await frame.getByTestId("galaxy-guide-next").click();
    await expect(frame.locator("#card-title")).toHaveText("神经网络与梯度");

    // 2b. Live Shuangling Tutor explanation + DeepSeek female (`stella`) TTS
    await frame.getByTestId("galaxy-tutor-input").fill("请通俗讲讲梯度下降");
    await frame.getByTestId("galaxy-tutor-send").click();
    await expect(frame.getByTestId("galaxy-tutor-reply")).toContainText("梯度下降就像蒙着眼睛下山", {
      timeout: 10_000,
    });
    await expect.poll(() => ttsRequests.length, { timeout: 10_000 }).toBeGreaterThan(0);
    expect(ttsRequests[0]).toContain("voice_id=stella");

    // 3. Star Core Forge -> quiz job succeeds -> open existing practice page with returnTo
    await frame.getByTestId("galaxy-forge-quiz").click();
    const openBtn = frame.locator("#btn-forge-open");
    await expect(openBtn).toBeVisible({ timeout: 10_000 });
    await openBtn.click();
    await expect(page).toHaveURL(/\/practice\/sessions\/quiz-galaxy-99\?returnTo=%2Fexperiences-3d%2Fknowledge-galaxy&q=0/);

    // 4. Simulate returning after resolving the mistake -> Ignite supernova celebration banner fires!
    resolvedMistake = true;
    await page.goto(galaxyPlayer);
    await expect(frame.locator("#hud")).toBeVisible({ timeout: 25_000 });
    await expect(frame.locator("#ignite-banner")).toBeVisible({ timeout: 15_000 });
    await expect(frame.locator("#ignite-headline")).toContainText("星震平息 · 「神经网络与梯度」已点亮");

    // 5. Growth Time Machine scrubber & Sample Galaxy honest toggle
    await frame.getByTestId("galaxy-timeline-slider").fill("0");
    await frame.getByTestId("galaxy-timeline-slider").dispatchEvent("input");
    await expect(frame.locator("#timeline-label")).not.toHaveText(/当前状态/);

    await frame.getByTestId("galaxy-toggle-mode").click();
    await expect(frame.getByTestId("galaxy-mode-badge")).toHaveText("示例星系 · 合成演示数据");

    // 5b. Left Shuangling navigator panel collapses and expands cleanly
    await frame.getByTestId("galaxy-companion-collapse").click();
    await expect(frame.locator("#companion-panel")).toBeHidden();
    await expect(frame.getByTestId("galaxy-companion-expand")).toBeVisible();
    await frame.getByTestId("galaxy-companion-expand").click();
    await expect(frame.locator("#companion-panel")).toBeVisible();

    // 6. Exit returns cleanly to catalog
    await frame.locator("#hud").getByRole("button", { name: "返回 3D 体验" }).click();
    await expect(page.getByRole("heading", { name: galaxy })).toBeVisible();
    expect(errors).toEqual([]);
  });
});
