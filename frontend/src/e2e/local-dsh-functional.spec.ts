import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

/**
 * Live functional journey against the local-only agent stack.
 *
 * No API route is mocked. Each synthetic demo student signs in through the real
 * form and exercises the AI features a real user opens:
 *   - real conversation turn (TEACH_TURN) with persistence,
 *   - quiz generation from the conversation (QUIZ_DRAFT) and answering it,
 *   - resource-scoped Q&A from the chapter reader ("问问老师", real page context),
 *   - personal memory page and the backfill dialog (MEMORY_EXTRACT),
 *   - CodeLab: real runner example/grade runs plus local AI feedback (CODE_FEEDBACK),
 *   - practice hub + one interactive activity, settings save, history, logout,
 *     and a 390px mobile-width overflow check.
 * Admin: /admin/ai shows the local execution configuration.
 *
 * Page errors, console errors and 5xx responses fail the test.
 */

const accounts = [
  {
    key: "PRIMARY",
    username: process.env.K12_E2E_STUDENT_A_USERNAME ?? "",
    password: process.env.K12_E2E_STUDENT_A_PASSWORD ?? "",
  },
  {
    key: "JUNIOR",
    username: process.env.K12_E2E_STUDENT_B_USERNAME ?? "",
    password: process.env.K12_E2E_STUDENT_B_PASSWORD ?? "",
  },
];
const evidence = process.env.K12_E2E_EVIDENCE_DIR ?? "test-results/local-dsh-live";

async function signIn(page: Page, account: (typeof accounts)[number]) {
  await page.goto("/login");
  await page.getByLabel("用户名", { exact: true }).fill(account.username);
  await page.getByLabel("密码", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: /登录/ }).click();
  await expect(page).toHaveURL(/\/(workbench|settings|onboarding)/, { timeout: 20_000 });
}

type Issues = {
  pageErrors: string[];
  consoleErrors: string[];
  serverErrors: string[];
  uiErrors: string[];
};

function watch(page: Page): Issues {
  const issues: Issues = { pageErrors: [], consoleErrors: [], serverErrors: [], uiErrors: [] };
  page.on("pageerror", error => issues.pageErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") issues.consoleErrors.push(message.text());
  });
  page.on("response", response => {
    if (response.status() >= 500) issues.serverErrors.push(`${response.status()} ${response.url()}`);
  });
  return issues;
}

async function collectAlerts(page: Page, issues: Issues, where: string) {
  const alerts = page.locator('[role="alert"]');
  if ((await alerts.count()) > 0) {
    issues.uiErrors.push(`${where}: ${(await alerts.allInnerTexts()).join(" | ").slice(0, 400)}`);
  }
}

async function submitTurn(page: Page, question: string) {
  const composer = page.getByRole("textbox", { name: "想对老师说什么" });
  await expect(composer).toBeVisible({ timeout: 30_000 });
  await composer.click();
  await page.waitForTimeout(250);
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  await composer.pressSequentially(question, { delay: 45 });
  await expect(composer).toHaveValue(question);
  await expect(page.getByTestId("send-turn")).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId("send-turn").click();
}

async function sendTurn(page: Page, question: string): Promise<string> {
  const before = await page.getByTestId("assistant-card").count();
  await submitTurn(page, question);
  await expect
    .poll(async () => page.getByTestId("assistant-card").count(), { timeout: 180_000 })
    .toBeGreaterThan(before);
  await expect(page.getByTestId("assistant-card").last()).toBeVisible({ timeout: 30_000 });
  return (await page.getByTestId("assistant-card").last().innerText()).trim();
}

function expectNoIssues(issues: Issues) {
  expect(issues.pageErrors, JSON.stringify(issues.pageErrors)).toEqual([]);
  expect(issues.serverErrors, JSON.stringify(issues.serverErrors)).toEqual([]);
  expect(issues.uiErrors, JSON.stringify(issues.uiErrors)).toEqual([]);
  expect(issues.consoleErrors, JSON.stringify(issues.consoleErrors)).toEqual([]);
}

for (const account of accounts) {
  test(`student journey works on the local-only agent stack (${account.key})`, async ({ page }) => {
    test.setTimeout(360_000);
    expect(account.username, `synthetic ${account.key} username is required`).not.toBe("");
    const issues = watch(page);
    const dir = `${evidence}/${account.key.toLowerCase()}`;
    await mkdir(dir, { recursive: true });

    // 1. Sign in through the real form.
    await signIn(page, account);

    // 2. Learning workbench renders without a load loop.
    await page.goto("/workbench");
    await expect(page.getByTestId("workbench-shell")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("正在读取学习首页…", { exact: true })).toHaveCount(0);
    await page.screenshot({ path: `${dir}/01-workbench.png`, fullPage: true });

    // 3. Real AI conversation turn: 202 accepted, SSE progress, final card.
    await page.goto("/conversations");
    await expect(page.getByTestId("conversation-page")).toBeVisible({ timeout: 20_000 });
    const start = page.getByTestId("start-session").first();
    await expect(start).toBeVisible({ timeout: 20_000 });
    await start.click();
    const conversationQuestion = "请用两句话解释：为什么比较两个数以后还要继续比较？";
    const reply = await sendTurn(page, conversationQuestion);
    expect(reply.length).toBeGreaterThan(15);
    expect(reply).not.toContain("合成夹具");
    const persistedBefore = await page.getByTestId("assistant-card").count();
    await page.reload();
    await expect(page.getByTestId("assistant-card").last()).toBeVisible({ timeout: 120_000 });
    expect(await page.getByTestId("assistant-card").count()).toBe(persistedBefore);
    await page.screenshot({ path: `${dir}/02-conversation.png`, fullPage: true });

    // 3a. Trusted lookup round: the tutor queries the platform before answering.
    if (account.key === "JUNIOR") {
      await page.goto("/conversations");
      await expect(page.getByTestId("conversation-page")).toBeVisible({ timeout: 20_000 });
      const newChat = page.getByRole("button", { name: "新对话" }).first();
      if (await newChat.isVisible().catch(() => false)) await newChat.click();
      const composerBeforeLookup = page.getByRole("textbox", { name: "想对老师说什么" });
      const startAnother = page.getByTestId("start-session").first();
      if (await startAnother.isVisible().catch(() => false)) await startAnother.click();
      await expect(composerBeforeLookup).toBeVisible({ timeout: 20_000 });
      await submitTurn(page, "帮我看看我最近的学习进度和错题，告诉我接下来最该复习什么。");
      await expect(page.getByLabel("平台查询结果").first()).toBeVisible({ timeout: 180_000 });
      await expect(page.getByTestId("lookup-card").first()).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(/本人错题|学习进度/).first()).toBeVisible({ timeout: 30_000 });
      await page.screenshot({ path: `${dir}/02a-lookup-round.png`, fullPage: true });
    }

    // 3b. Generate practice from the conversation (local Designer QUIZ_DRAFT).
    await page.getByRole("button", { name: "更多学习操作" }).click();
    const practiceMenuItem = page.getByRole("menuitem", { name: /生成练习/ });
    await expect(practiceMenuItem).toBeVisible({ timeout: 10_000 });
    await practiceMenuItem.click();
    const practiceRequest = page.locator('section[aria-label="选择练习数量"]');
    await expect(practiceRequest).toBeVisible({ timeout: 20_000 });
    await practiceRequest.getByRole("button", { name: "5 题", exact: true }).click();
    await practiceRequest.getByRole("button", { name: "开始生成" }).click();
    const practiceJob = page.locator('section[aria-label="生成的练习"]');
    await expect(practiceJob).toBeVisible({ timeout: 30_000 });
    await expect(practiceJob.locator('[data-testid="inline-quiz"], [role="alert"]').first()).toBeVisible({
      timeout: 240_000,
    });
    if ((await practiceJob.locator('[role="alert"]').count()) > 0) {
      issues.uiErrors.push(
        `quiz: ${(await practiceJob.locator('[role="alert"]').first().innerText()).slice(0, 300)}`,
      );
    }
    // Answer the first question when it is a normal choice question.
    const inlineQuiz = practiceJob.locator('[data-testid="inline-quiz"]');
    if ((await inlineQuiz.count()) > 0) {
      const choice = inlineQuiz.locator('[data-testid^="choice-"]').first();
      if ((await choice.count()) > 0) {
        await choice.click();
        const submit = inlineQuiz.getByTestId("quiz-submit");
        if (await submit.isEnabled()) {
          await submit.click();
          await expect(inlineQuiz.getByTestId("quiz-feedback")).toBeVisible({ timeout: 30_000 });
        }
      }
    }
    await page.screenshot({ path: `${dir}/02b-practice-from-chat.png`, fullPage: true });

    // 4. Read a real chapter, then ask the teacher about the current page content.
    await page.goto("/courses");
    const course = page.locator('a[href^="/courses/"]').first();
    await expect(course).toBeVisible({ timeout: 20_000 });
    await course.click();
    const chapter = page.locator('a[href^="/chapters/"]').first();
    await expect(chapter).toBeVisible({ timeout: 20_000 });
    await chapter.click();
    await expect(page.getByTestId("chapter-reader")).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: `${dir}/03-chapter.png`, fullPage: true });
    const askTeacher = page.getByRole("button", { name: "问问老师" });
    await expect(askTeacher).toBeVisible({ timeout: 20_000 });
    await askTeacher.click();
    const companion = page.getByRole("dialog", { name: "霜铃对话面板" });
    await expect(companion).toBeVisible({ timeout: 20_000 });
    const contextReply = await sendTurn(
      page,
      "请结合我当前打开的章节内容，用两句话说明这一节最关键的规则。",
    );
    expect(contextReply.length).toBeGreaterThan(15);
    expect(contextReply).not.toContain("合成夹具");
    await page.screenshot({ path: `${dir}/03b-page-context-qa.png`, fullPage: true });
    await companion.getByRole("link", { name: "打开完整对话" }).click();
    await expect(page).toHaveURL(/\/conversations/, { timeout: 20_000 });
    await expect(page.getByTestId("assistant-card").last()).toContainText(contextReply.slice(0, 10));

    // 5. Personal memory shows entries, and the backfill dialog submits.
    await page.goto("/growth");
    await expect(page.getByRole("heading", { name: "个人记忆", exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("tabpanel", { name: "自动记忆" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "记忆条目" })).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: `${dir}/04-memory.png`, fullPage: true });
    const backfill = page.getByRole("button", { name: "整理历史聊天" });
    if (await backfill.isVisible()) {
      await backfill.click();
      const dialog = page.getByRole("dialog", { name: "整理历史聊天" });
      await expect(dialog).toBeVisible({ timeout: 15_000 });
      const selectAll = dialog.getByRole("button", { name: "全选" });
      if (await selectAll.isVisible()) await selectAll.click();
      const submit = dialog.getByRole("button", { name: "开始整理所选聊天" });
      if (await submit.isEnabled()) {
        await submit.click();
        await expect(dialog).toHaveCount(0, { timeout: 30_000 });
      } else {
        await dialog.getByRole("button", { name: "关闭" }).click().catch(() => page.keyboard.press("Escape"));
      }
    }

    // 6. Practice hub renders, and one interactive activity opens.
    await page.goto("/practice");
    await expect(page.getByTestId("practice-hub")).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: `${dir}/05-practice.png`, fullPage: true });
    const activity = page.locator('a[href^="/interactive/"]').first();
    if ((await activity.count()) > 0) {
      await activity.click();
      await expect(page.locator("main.interactive-player, main.interactive-catalog")).toBeVisible({
        timeout: 30_000,
      });
      await page.screenshot({ path: `${dir}/06-activity.png`, fullPage: true });
    }

    // 7. Settings writes a preference through the real form.
    await page.goto("/settings");
    await expect(page.getByTestId("settings-page")).toBeVisible({ timeout: 30_000 });
    const style = page.getByLabel("偏好讲解方式");
    const current = await style.inputValue();
    await style.selectOption(current === "VISUAL" ? "CODE" : "VISUAL");
    await page.getByRole("button", { name: "保存设置" }).click();
    await expect(page.locator(".settings-inline-success")).toContainText(/已保存到当前账号|没有需要保存的修改/, {
      timeout: 20_000,
    });
    await page.screenshot({ path: `${dir}/07-settings.png`, fullPage: true });

    // 8. Code entry and history load; logout round-trip.
    await page.goto("/code");
    await expect(page.getByTestId("codelab-page")).toBeVisible({ timeout: 30_000 });
    await page.goto("/history");
    await expect(page.locator("main").first()).toBeVisible({ timeout: 30_000 });
    await page.goto("/settings");
    await page.getByRole("button", { name: "退出登录" }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });

    // 9. Mobile width does not produce horizontal overflow.
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, account);
    await page.goto("/workbench");
    await expect(page.getByTestId("workbench-shell")).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await collectAlerts(page, issues, "final");
    expectNoIssues(issues);
  });
}

test("CodeLab runs code and gets local AI feedback (CODE_FEEDBACK)", async ({ page }) => {
  test.setTimeout(300_000);
  const account = accounts[1];
  expect(account.username, "synthetic JUNIOR username is required").not.toBe("");
  const issues = watch(page);
  await mkdir(`${evidence}/codelab`, { recursive: true });
  await signIn(page, account);

  await page.goto("/code");
  await expect(page.getByTestId("codelab-page")).toBeVisible({ timeout: 30_000 });
  const row = page.getByTestId("codelab-task-row").first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.getByRole("button", { name: /练习/ }).click();
  await expect(page.getByTestId("codelab-workspace")).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: "运行示例", exact: true }).click();
  await expect(page.getByTestId("codelab-result-example")).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "提交判题", exact: true }).click();
  await expect(page.getByTestId("codelab-result-grade")).toBeVisible({ timeout: 120_000 });

  const feedbackButton = page.getByRole("button", {
    name: /请求 AI 建议|重试 AI 建议|建议已返回/,
  });
  await expect(feedbackButton).toBeVisible({ timeout: 30_000 });
  if (!(await feedbackButton.innerText()).includes("建议已返回")) {
    await feedbackButton.click();
  }
  await expect(page.getByText("来源：本地 DSH")).toBeVisible({ timeout: 240_000 });
  await expect(page.getByText("来源：Knodo")).toHaveCount(0);
  await page.screenshot({ path: `${evidence}/codelab/01-feedback.png`, fullPage: true });

  await collectAlerts(page, issues, "codelab");
  expectNoIssues(issues);
});

test("admin AI page shows the local execution configuration", async ({ page }) => {
  test.setTimeout(180_000);
  const username = process.env.K12_E2E_ADMIN_USERNAME ?? "";
  const password = process.env.K12_E2E_ADMIN_PASSWORD ?? "";
  expect(username, "K12_E2E_ADMIN_USERNAME is required").not.toBe("");
  const issues = watch(page);
  await page.goto("/login");
  await page.getByLabel("用户名", { exact: true }).fill(username);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: /登录/ }).click();
  await expect(page).toHaveURL(/\/(admin|workbench|settings)/, { timeout: 20_000 });
  await page.goto("/admin/ai");
  await expect(page.getByRole("heading", { name: "AI 教师与能力" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("本地角色：tutor-primary").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("本地执行").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Knodo 绑定")).toHaveCount(0);
  await mkdir(`${evidence}/admin`, { recursive: true });
  await page.screenshot({ path: `${evidence}/admin/ai-page.png`, fullPage: true });
  await collectAlerts(page, issues, "admin-ai");
  expect(issues.pageErrors, JSON.stringify(issues.pageErrors)).toEqual([]);
  expect(issues.serverErrors, JSON.stringify(issues.serverErrors)).toEqual([]);
  expect(issues.uiErrors, JSON.stringify(issues.uiErrors)).toEqual([]);
});
