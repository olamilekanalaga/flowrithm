import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const base = new URL(process.env.FLOWGRITHM_REVIEW_ORIGIN ?? "http://localhost:3043");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw new Error("Use an isolated loopback Flowgrithm review.");
const browser = await chromium.launch({ executablePath: process.env.FLOWGRITHM_TEST_CHROMIUM, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const external = new Set();
context.on("request", request => {
  const url = new URL(request.url());
  if (url.protocol.startsWith("http") && url.origin !== base.origin) external.add(url.origin);
});
const page = await context.newPage();
const go = (role, view) => page.goto(new URL(`/review?role=${role}&view=${view}`, base).href);
const composer = page.getByLabel("Ask a question or start an action", { exact: true });
const reply = () => page.getByRole("table", { name: "Conversation transcript" }).locator(":scope > tbody > tr").last();
async function ask(question) {
  await composer.fill(question);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}
async function changeProjectAccess(projectName, enabled) {
  const editAccess = page.getByRole("table", { name: "AI entitlements", exact: true })
    .getByRole("button", { name: "Edit access for " + projectName, exact: true });
  await editAccess.click();
  const editorId = await editAccess.getAttribute("aria-controls");
  const selector = page.locator(`[id="${editorId}"]`);
  await selector.getByLabel("Enable AI access").setChecked(enabled);
  await selector.getByRole("button", { name: "Save access settings" }).click();
  await expect(selector.getByRole("status")).toContainText("Saved for this review");
}

try {
  await page.goto(new URL("/pricing", base).href);
  await expect(page.getByRole("heading", { name: "Flowgrithm Core", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ask Flowgrithm", exact: true })).toBeVisible();
  await go("company", "plans");
  await page.getByLabel("Compare plan").selectOption("ask");
  await expect(page.getByRole("heading", { name: "Core + Ask plan summary" })).toBeVisible();
  await page.getByRole("link", { name: "Manage project AI access" }).click();
  await changeProjectAccess("Alderbank Works", false);

  await go("gate", "ask");
  await expect(page.getByText("Ask Flowgrithm unavailable", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  await page.getByRole("link", { name: "Continue manually" }).click();
  await expect(page.getByRole("heading", { name: "Vehicles", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Record arrival/i }).first()).toBeVisible();

  await go("company", "ai-usage");
  await changeProjectAccess("Alderbank Works", true);
  await go("gate", "ask");
  await ask("Who is the president of Nigeria?");
  await expect(reply()).toContainText("I can only assist with Flowgrithm operations");
  await ask("What is expected at the gate today?");
  await expect(reply()).toContainText(/expected|schedule/i);
  await reply().getByRole("button", { name: "Helpful", exact: true }).click();
  await expect(reply().getByRole("button", { name: "Helpful", exact: true })).toHaveAttribute("aria-pressed", "true");

  await go("finance", "ask");
  await ask("Show visitor names at the site");
  await expect(reply()).toContainText(/outside|restricted/i);

  await go("owner", "ai-infrastructure");
  await page.getByRole("button", { name: "Simulate credit exhaustion" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Credit exhaustion simulated" })).toBeVisible();
  await expect(page.getByText("Draft configuration · automatic recharge is off")).toBeVisible();
  await go("gate", "ask");
  await expect(page.getByText("Ask Flowgrithm unavailable", { exact: true })).toBeVisible();
  await composer.fill("Which vehicles are on site?");
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  await page.getByRole("link", { name: "Continue manually" }).click();
  await expect(page.getByRole("heading", { name: "Vehicles", exact: true })).toBeVisible();
  await go("owner", "ai-infrastructure");
  await page.getByRole("button", { name: "Reset simulation" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Provider simulation reset" })).toBeVisible();

  await go("owner", "question-intelligence");
  await expect(page.getByRole("heading", { name: "Question Intelligence", exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Question interaction metadata", exact: true })).toBeVisible();
  assert.ok(!(await page.locator("main").innerText()).includes("Who is the president of Nigeria?"));
  await go("owner", "ai-usage");
  await expect(page.getByRole("heading", { name: "AI Usage", exact: true })).toBeVisible();
  await expect(page.getByText("Provider API requests", { exact: true })).toBeVisible();

  await go("gate", "ai-usage");
  await expect(page.getByRole("heading", { name: "My AI usage", exact: true })).toBeVisible();
  assert.equal(await page.getByText("Provider API requests", { exact: true }).count(), 0);
  for (const [role, view] of [["company", "plans"], ["company", "ai-usage"], ["owner", "ai-usage"], ["owner", "question-intelligence"], ["owner", "ai-infrastructure"], ["owner", "security"]]) {
    await go(role, view);
    assert.deepEqual(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${role} ${view} viewport`);
  }
  assert.deepEqual([...external], [], "The review must make no external requests");
  console.log("PASS plan choice, scoped entitlement, Core fallback, domain/role guards, feedback, usage, credit exhaustion, question metadata and six mobile layouts.");
} finally {
  await browser.close();
}
