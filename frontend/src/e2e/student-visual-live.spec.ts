import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import type { CourseListDTO } from "../features/content/types";
import type { QuizSessionDTO } from "../features/quiz/types";

// Run only through test-learning-browser.sh: guarded isolated PostgreSQL,
// synthetic accounts/teacher drafts, real HTTP and server grading. No routes
// are mocked, and no answer, score or completion is written directly.
test.skip(process.env.FINAL_LEARNING_E2E !== "1", "Requires the isolated learning-browser workflow");
const evidence = process.env.STUDENT_VISUAL_EVIDENCE_DIR ?? "test-results/student-visual-20261004";
for (const stage of ["PRIMARY_LOWER", "PRIMARY_UPPER", "JUNIOR", "SENIOR"] as const) {
  test(`student visual live: ${stage} submits answers and returns through current entries`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: stage.startsWith("PRIMARY") ? 390 : 1280, height: 900 });
    await page.goto("/login");
    await page.getByLabel("用户名", { exact: true }).fill(`html.${stage.toLowerCase()}`);
    await page.getByLabel("密码", { exact: true }).fill("synthetic-html-pass-2026");
    await page.getByRole("button", { name: "登录并继续", exact: true }).click();
    await expect(page).toHaveURL(/\/workbench$/);
    const catalogue = await (await page.request.get("/api/v1/courses")).json() as CourseListDTO;
    const chapter = catalogue.items.find(item => item.slug === "final-learning-fixture")!.chapters[0];
    expect(chapter.stage).toBe(stage);
    await page.goto(`/chapters/${chapter.chapter_id}`);
    await expect(page.getByTestId("chapter-reader")).toBeVisible();
    // Prepare an owned test round via the existing protected API, then submit
    // exclusively through the actual student answer controls.
    const csrf = (await (await page.request.get("/api/v1/auth/csrf")).json()).csrf_token;
    const created = await page.request.post("/api/v1/quiz-sessions", {
      data: { chapter_id: chapter.chapter_id },
      headers: { Origin: new URL(page.url()).origin, "X-CSRF-Token": csrf },
    });
    expect(created.status()).toBe(201);
    const quiz = await created.json() as QuizSessionDTO;
    await page.goto(`/practice/sessions/${quiz.id}?returnTo=%2Fworkbench`);
    await expect(page.getByTestId("practice-session")).toHaveAttribute("data-quiz-id", quiz.id);
    for (const [position, question] of quiz.questions.entries()) {
      expect(question).not.toHaveProperty("correct_answer");
      if (quiz.questions.length > 1) await page.getByTestId(`goto-question-${position}`).click();
      if (question.type === "ORDERING") {
        const keys = () => page.getByTestId("order-item").evaluateAll(rows => rows.map(row => (row as HTMLElement).dataset.key));
        for (const [index, key] of ["A", "B", "C"].entries()) {
          while ((await keys()).indexOf(key) > index) {
            const old = await keys();
            await page.getByTestId(`order-up-${key}`).click();
            await expect.poll(keys).not.toEqual(old);
          }
        }
      } else await page.getByTestId(question.type === "TRUE_FALSE" ? "choice-TRUE" : "choice-A").click();
      const received = page.waitForResponse(response => response.request().method() === "POST" && response.url().endsWith(`/questions/${question.id}/answers`));
      await page.getByTestId("quiz-submit").click();
      const response = await received;
      expect(response.status()).toBe(200);
      expect((await response.json()).outcome).toBe("CORRECT");
      await expect(page.getByTestId("quiz-feedback")).toHaveAttribute("data-outcome", "CORRECT");
    }
    await page.getByTestId("quiz-show-result").click();
    await mkdir(evidence, { recursive: true });
    // Record the current result-view behavior, then verify persisted results
    // and return navigation without changing business state in a visual task.
    await expect.soft(page.getByTestId("quiz-result"), "Result button must switch view without requiring refresh").toBeVisible();
    if (!await page.getByTestId("quiz-result").isVisible()) {
      await page.screenshot({ path: `${evidence}/live-${stage}-result-button-failure.png` });
      await page.reload();
    }
    await expect(page.getByTestId("quiz-result")).toBeVisible();
    await expect(page.getByTestId("quiz-result-summary")).toContainText(`答对 ${quiz.questions.length} 题`);
    await page.screenshot({ path: `${evidence}/live-${stage}-result.png` });
    await page.getByRole("link", { name: "← 返回学习首页", exact: true }).click();
    await expect(page).toHaveURL(/\/workbench$/);
    await expect(page.getByTestId("workbench-shell")).toBeVisible();
    await page.goto("/history");
    await expect(page.locator(`[data-record-id="${quiz.id}"]`)).toContainText("已完成");
    await page.reload();
    await expect(page.locator(`[data-record-id="${quiz.id}"]`)).toContainText("已完成");
  });
}
