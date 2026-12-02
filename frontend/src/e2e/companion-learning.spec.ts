import { visualColor } from "./visual-assertions";
import { expect,test,type Locator,type Page } from "@playwright/test";
import { fixture,session } from "./ui-reuse-fixtures";

async function expectMenuTextReadable(item: Locator) {
  await expect.poll(() => item.evaluate(element => {
    const luminance = (color: string) => {
      const rgb = color.match(/[\d.]+/g)!.slice(0,3).map(Number).map(value => {
        const channel = value / 255;
        return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      });
      return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
    };
    const background = luminance(getComputedStyle(element).backgroundColor);
    return Math.min(...[element.querySelector('span:last-child')!,element.querySelector('small')!].map(text => {
      const foreground = luminance(getComputedStyle(text).color);
      return (Math.max(foreground,background) + .05) / (Math.min(foreground,background) + .05);
    }));
  })).toBeGreaterThanOrEqual(4.5);
}

for (const stage of ["PRIMARY_LOWER","PRIMARY_UPPER","JUNIOR","SENIOR"]) {
  test(`${stage} full-body companion choice survives shrinking, navigation and refresh`,async({page})=>{
    test.setTimeout(90_000);
    const state=await fixture(page,{stage,rich:true,interactive:true,interactivePurpose:"GAME",codeRunnerAvailable:true});
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.setViewportSize({width:1440,height:900});
    await page.goto("/workbench");
    await expect(page.getByTestId("workbench-shell")).toBeVisible();
    const dock=page.getByTestId("companion-dock");
    const toggle=dock.locator(".companion-toggle");
    const sprite=dock.locator(".companion-sprite");
    const panel=page.locator("#companion-panel");
    await expect(dock).toHaveAttribute("data-minimized","false");
    await toggle.click();
    await panel.getByRole("textbox").fill("我想再了解一下这部分内容");
    await panel.getByRole("button",{name:"更多选项",exact:true}).click();
    const display=panel.getByLabel("桌宠显示方式");
    await display.selectOption("full");
    await expect(dock).toHaveAttribute("data-minimized","false");
    await expect(dock).toHaveAttribute("data-compact","false");
    await expect(sprite).toHaveCSS("width","104px");
    await expect(sprite).toHaveCSS("background-image",/spritesheet-extended\.webp/);
    await expect(panel.getByRole("textbox")).toHaveValue("我想再了解一下这部分内容");
    await panel.getByRole("button",{name:"收起对话",exact:true}).click();
    await expect(sprite).toBeVisible();
    await page.getByRole("navigation",{name:"学生导航"}).locator('a[href="/resources"]').click();
    await expect(page).toHaveURL(/\/resources$/);
    await expect(dock).toHaveAttribute("data-minimized","false");
    await toggle.click();
    await expect(panel.getByRole("textbox")).toHaveValue("我想再了解一下这部分内容");
    await panel.getByRole("button",{name:"收起对话",exact:true}).click();
    await page.reload();
    await expect(sprite).toBeVisible();
    await toggle.click();
    await panel.getByRole("textbox").fill("我想再了解一下这部分内容");
    // Shrinking is an appearance change; it must leave the current chat intact.
    await dock.getByRole("button",{name:"缩小桌宠",exact:true}).click();
    await expect(dock).toHaveAttribute("data-minimized","true");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("textbox")).toHaveValue("我想再了解一下这部分内容");
    await panel.getByRole("button",{name:"更多选项",exact:true}).click();
    await display.selectOption("full");
    await expect(sprite).toBeVisible();
    await panel.getByRole("button",{name:"收起对话",exact:true}).click();
    await page.getByRole("navigation",{name:"学生导航"}).locator('a[href="/workbench"]').click();
    await expect(page.getByTestId("workbench-shell")).toBeVisible();
    for (const width of [320,390,768,1440]) {
      await page.setViewportSize({width,height:900});
      await expect(sprite).toBeInViewport();
      await expect.poll(async()=>{
        const bounds=(await dock.boundingBox())!;
        return bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= width && bounds.y + bounds.height <= 900 - (width <= 820 ? 76 : 0);
      }).toBe(true);
      await page.screenshot({path:`test-results/reoptimize-20261129/companion-full-${stage}-${width}.png`});
      await toggle.click();
      await expect(panel).toBeInViewport();
      await expect(panel.getByRole("textbox")).toHaveValue("我想再了解一下这部分内容");
      await panel.getByRole("button",{name:"收起对话",exact:true}).click();
      await expect(dock).toHaveAttribute("data-minimized","false");
    }
    const beforeMove=(await dock.boundingBox())!;
    await toggle.press("ArrowLeft");
    await expect.poll(async()=>(await dock.boundingBox())!.x).toBe(Math.max(12,beforeMove.x - 24));
    await expect(panel).toHaveCount(0);
    for (const route of ["/chapters/chapter-ui","/practice","/history","/growth","/settings","/onboarding","/more","/conversations","/books/python3","/picturebooks",...(stage === "PRIMARY_LOWER" ? ["/picturebooks/crow"] : []),"/animations","/interactive/interactive-ui","/code?task=double&revision=1"]) {
      await page.goto(route);
      await expect(page.locator("#page-content .route-load-state")).toHaveCount(0);
      await expect(dock).toHaveAttribute("data-minimized","false");
      await expect(sprite).toBeInViewport();
    }
    await page.getByRole("button",{name:"专注模式",exact:true}).click();
    await expect(page.getByTestId("codelab-workspace")).toHaveAttribute("data-focus-mode","true");
    await expect(sprite).toBeInViewport();
    await toggle.click();
    await expect(panel.getByRole("textbox")).toBeVisible();
    await page.screenshot({path:`test-results/reoptimize-20261129/companion-full-focus-${stage}-1440.png`});
    await panel.getByRole("button",{name:"收起对话",exact:true}).click();
    await page.getByRole("button",{name:"退出专注 Esc",exact:true}).click();
    await toggle.click();
    await panel.getByRole("button",{name:"更多选项",exact:true}).click();
    await display.selectOption("compact");
    await panel.getByRole("button",{name:"收起对话",exact:true}).click();
    for (const route of ["/study","/resources","/settings","/books/python3"]) {
      await page.goto(route);
      await expect(page.locator("#page-content .route-load-state")).toHaveCount(0);
      await expect(dock).toHaveAttribute("data-minimized","true");
      await expect(toggle).toBeInViewport();
    }
    expect(state.starts).toBe(0);
    expect(errors).toEqual([]);
  });
}

test("JUNIOR companion size changes from settings and stays with the student", async ({ page }) => {
  const state = await fixture(page, { stage: "JUNIOR", codeRunnerAvailable: true });
  await page.setViewportSize({ width: 1632, height: 759 });
  await page.goto("/workbench");
  await expect(page.getByTestId("workbench-shell")).toBeVisible();
  const dock = page.getByTestId("companion-dock");
  const sprite = dock.locator(".companion-sprite");
  await expect(dock).toHaveAttribute("data-minimized", "false");
  await expect(sprite).toHaveCSS("width", "104px");

  await page.getByRole("link", { name: "学习设置", exact: true }).click();
  const size = page.getByRole("combobox", { name: "桌宠大小", exact: true });
  await expect(size).toHaveValue("auto");
  await size.selectOption("small");
  await expect(sprite).toHaveCSS("width", "64px");
  await size.selectOption("medium");
  await expect(sprite).toHaveCSS("width", "104px");
  await size.selectOption("large");
  await expect(sprite).toHaveCSS("width", "168px");

  await page.reload();
  await expect(size).toHaveValue("large");
  await page.getByRole("link", { name: "学习首页", exact: true }).click();
  await expect(page.getByTestId("workbench-shell")).toBeVisible();
  await expect(sprite).toHaveCSS("width", "168px");

  await page.goto("/code?task=double&revision=1");
  await expect(sprite).toHaveCSS("width", "168px");
  await page.getByRole("button", { name: "专注模式", exact: true }).click();
  await expect(page.getByTestId("codelab-workspace")).toHaveAttribute("data-focus-mode", "true");
  await expect(sprite).toBeInViewport();

  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/conversations?session=session-ui");
  await expect(page.locator(".conv-composer textarea")).toBeVisible();
  const head = dock.getByRole("img", { name: "霜铃头像" });
  await expect(head).toHaveCSS("width", "50px");
  await dock.getByRole("button", { name: "打开霜铃学习助手" }).click();
  const panel = page.getByRole("dialog", { name: "霜铃对话面板" });
  await panel.getByRole("button", { name: "更多选项", exact: true }).click();
  await panel.getByLabel("桌宠显示方式").selectOption("compact");
  await expect(head).toHaveCSS("width", "50px");

  await page.goto("/settings");
  await expect(size).toHaveValue("large");
  await size.selectOption("auto");
  await expect(head).toHaveCSS("width", "42px");
  state.account.user.id = "another-student";
  await page.reload();
  await expect(size).toHaveValue("auto");
});

test("companion panel follows the dock after it has been placed manually", async ({ page }) => {
  await fixture(page, { stage: "JUNIOR" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/workbench");
  const dock = page.getByTestId("companion-dock");
  const toggle = dock.locator(".companion-toggle");
  await toggle.click();
  const panel = page.locator("#companion-panel");
  await expect(panel).toBeVisible();
  const layers = await page.evaluate(() => ({
    dock: Number(getComputedStyle(document.querySelector<HTMLElement>(".companion-dock")!).zIndex),
    panel: Number(getComputedStyle(document.querySelector<HTMLElement>("#companion-panel")!).zIndex),
  }));
  expect(layers.panel).toBeGreaterThan(layers.dock);

  // Give the panel a manual position first; moving the pet must re-place the
  // panel beside it, never underneath it.
  const header = (await panel.locator("header").boundingBox())!;
  await page.mouse.move(header.x + 90, header.y + 20);
  await page.mouse.down();
  await page.mouse.move(header.x + 110, header.y + 30, { steps: 4 });
  await page.mouse.up();

  const beforeDock = (await toggle.boundingBox())!;
  const beforePanel = (await panel.boundingBox())!;
  await page.mouse.move(beforeDock.x + 40, beforeDock.y + 40);
  await page.mouse.down();
  await page.mouse.move(beforeDock.x - 80, beforeDock.y + 100, { steps: 8 });
  await page.mouse.up();

  const afterDock = (await toggle.boundingBox())!;
  const afterPanel = (await panel.boundingBox())!;
  const overlaps = afterPanel.x < afterDock.x + afterDock.width
    && afterPanel.x + afterPanel.width > afterDock.x
    && afterPanel.y < afterDock.y + afterDock.height
    && afterPanel.y + afterPanel.height > afterDock.y;
  expect(overlaps).toBe(false);
  expect(Math.abs(afterPanel.x - beforePanel.x) + Math.abs(afterPanel.y - beforePanel.y)).toBeGreaterThan(20);
});

test("companion dock stays above the student sidebar when moved onto it", async ({ page }) => {
  await fixture(page, { stage: "JUNIOR" });
  await page.addInitScript(() => {
    localStorage.setItem("k12:companion:ui-student-a:position:v1", JSON.stringify({
      x: 80,
      y: 90,
      manual: true,
      viewport: { width: 1440, height: 900 },
    }));
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/workbench");
  await expect(page.getByTestId("companion-dock")).toBeVisible();
  const hit = await page.evaluate(() => {
    const dockRect = document.querySelector<HTMLElement>(".companion-dock")!.getBoundingClientRect();
    const sidebarRect = document.querySelector<HTMLElement>(".app-sidebar")!.getBoundingClientRect();
    const x = Math.min(dockRect.right, sidebarRect.right) - 2;
    const y = dockRect.top + 20;
    const element = document.elementFromPoint(x, y);
    return {
      insideDock: Boolean(element?.closest(".companion-dock")),
      insideSidebar: Boolean(element?.closest(".app-sidebar")),
    };
  });
  expect(hit).toEqual({ insideDock: true, insideSidebar: false });
});
