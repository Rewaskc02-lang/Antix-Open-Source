import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("completes the phone-to-fake-agent control flow", async ({
  page,
}, testInfo) => {
  const consoleProblems: string[] = [];
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) {
      consoleProblems.push(message.text());
    }
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByLabel("Email address").fill("dev@example.com");
  await page.getByRole("button", { name: "Continue securely" }).click();
  await page.getByRole("button", { name: "Use pairing code" }).click();
  await page.getByLabel("One-time pairing code").fill("483921");
  await page.getByRole("button", { name: "Verify device" }).click();
  await page.getByRole("button", { name: "Codes match" }).click();
  await page.getByRole("button", { name: "Continue to dashboard" }).click();
  await page.getByRole("button", { name: "New session" }).click();
  await page.getByLabel("What should the agent do?").fill("Add a health check");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page.getByText("Approval needed")).toBeVisible();
  await page.getByRole("button", { name: "Allow once" }).click();
  await expect(
    page.getByText("Added a health check and its tests."),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Changes" }).click();
  await expect(page.getByText("+ return { status: 'ok' }")).toBeVisible();
  await page.getByRole("tab", { name: "Terminal" }).click();
  await expect(page.getByText(/Tests 4 passed/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel session" }).click();
  await expect(page.getByText("Session cancelled")).toBeVisible();
  await expect(page.getByText("Cancelled · Fake Agent")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Cancel session" }),
  ).toHaveCount(0);
  await page.screenshot({
    path: testInfo.outputPath("session.png"),
    fullPage: true,
  });
  expect(consoleProblems).toEqual([]);
});

test("has no serious accessibility findings or horizontal overflow", async ({
  page,
}) => {
  for (const width of [320, 375, 414, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const widths = await page.evaluate(() => ({
      body: document.body.scrollWidth,
      viewport: innerWidth,
    }));
    expect(widths.body).toBeLessThanOrEqual(widths.viewport);
  }
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});

test("builds a continuation handoff and project automation prompt", async ({
  page,
}) => {
  const consoleProblems: string[] = [];
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) {
      consoleProblems.push(message.text());
    }
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByLabel("Email address").fill("dev@example.com");
  await page.getByRole("button", { name: "Continue securely" }).click();
  await page.getByRole("button", { name: "Use pairing code" }).click();
  await page.getByLabel("One-time pairing code").fill("483921");
  await page.getByRole("button", { name: "Verify device" }).click();
  await page.getByRole("button", { name: "Codes match" }).click();
  await page.getByRole("button", { name: "Continue to dashboard" }).click();

  await page.getByRole("button", { name: /Create agent handoff/ }).click();
  await page.getByLabel("Original objective").fill("Finish continuity safely");
  await page.getByLabel("Last known state").fill("The worker stopped mid-task");
  await page
    .getByLabel("Remaining work")
    .fill("Run browser tests\nOpen a pull request");
  await page.getByLabel("Commands not yet run").fill("pnpm check");
  await page.getByRole("button", { name: "Generate handoff" }).click();
  await expect(page.getByLabel("Generated handoff")).toHaveValue(
    /Commands not yet verified as run/u,
  );
  await page.getByRole("button", { name: "Back" }).click();
  await expect(
    page.getByRole("alertdialog", { name: "Discard unsaved handoff?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Discard" }).click();

  await page.getByRole("button", { name: /Build automation prompt/ }).click();
  await page.getByLabel("Automation objective").fill("Keep Antix healthy");
  await page
    .getByLabel("Trigger or schedule")
    .fill("Every Monday at 09:00 Asia/Kolkata");
  await page.getByLabel("Workflow steps").fill("Inspect CI\nFix safe failures");
  await page.getByLabel("Verification checks").fill("Run pnpm check");
  await page
    .getByRole("button", { name: "Generate automation prompt" })
    .click();
  await expect(page.getByLabel("Generated automation prompt")).toHaveValue(
    /Completion contract/u,
  );
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(results.violations).toEqual([]);
  expect(consoleProblems).toEqual([]);
});
