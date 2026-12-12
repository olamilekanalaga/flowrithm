import assert from "node:assert/strict";
import { chromium, expect as playwrightExpect } from "@playwright/test";

const base = new URL(process.env.FLOWGRITHM_REVIEW_ORIGIN ?? "http://localhost:3043");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw new Error("Use an isolated loopback Flowgrithm review.");
const browser = await chromium.launch({ executablePath: process.env.FLOWGRITHM_TEST_CHROMIUM, args: ["--no-sandbox"] });
const expect = playwrightExpect.configure({ timeout: 15000 });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const external = new Set();
context.on("request", request => {
  const url = new URL(request.url());
  if (url.protocol.startsWith("http") && url.origin !== base.origin) external.add(url.origin);
});
const page = await context.newPage();
page.setDefaultTimeout(12000);
const go = (role, view = "daily-intelligence") => page.goto(new URL(`/review?role=${role}&view=${view}`, base).href, { timeout: 45000 });
const reportMetrics = () => page.getByRole("table", { name: "Report metrics", exact: true });
const valueOf = label => reportMetrics().getByRole("row").filter({
  has: page.getByRole("cell", { name: label, exact: true }),
}).getByRole("cell").nth(1);

try {
  for (const role of ["gate", "site", "procurement", "finance", "company", "owner"]) {
    await go(role);
    await expect(page.getByRole("heading", { name: "Daily Intelligence", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Outstanding actions", exact: true })).toBeVisible();
    assert.ok(await reportMetrics().locator("tbody tr").count(), `${role} must show a numerical report`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${role} viewport`);
    if (role === "gate" || role === "site") {
      assert.doesNotMatch(await page.locator("main").innerText(), /invoiced value|£[\d,]+|supplier spend/i);
    }
    if (role === "procurement" || role === "finance") {
      assert.doesNotMatch(await page.locator("main").innerText(), /visitor names|visitors registered|visitors currently on site/i);
    }
    if (role === "owner") {
      assert.doesNotMatch(await page.locator("main").innerText(), /PO-1042|vehicle arrivals|unloading|Alderbank Works/i);
    }
  }

  await go("gate");
  await expect(valueOf("Vehicle arrivals")).toHaveText("3");
  await go("gate", "my-activity");
  await expect(page.getByRole("heading", { name: "My Activity", exact: true })).toBeVisible();
  await expect(valueOf("Vehicle arrivals")).toHaveText("2");
  await page.getByRole("button", { name: "Older", exact: true }).click();
  await expect(page.getByText("Historical report", { exact: true })).toBeVisible();
  await page.getByLabel("Report date", { exact: true }).fill("2020-01-01");
  await expect(page.getByText("No recorded activity for this date", { exact: true })).toBeVisible();

  await go("gate", "work");
  await page.getByLabel("Vehicle registration", { exact: true }).fill("DA14 ILY");
  await page.getByLabel("Flag incomplete evidence").check();
  await page.getByLabel("Evidence exception reason").fill("Fictional review check");
  await page.getByRole("button", { name: "Record incomplete arrival", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /recorded/i })).toBeVisible();
  await go("gate");
  await expect(valueOf("Vehicle arrivals")).toHaveText("4");
  const finding = page.getByRole("table", { name: "Diagnostic findings", exact: true }).getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "Incomplete gate evidence", exact: true }) });
  await expect(finding).toBeVisible();
  const openEvidence = finding.getByRole("button", { name: /Evidence for Incomplete gate evidence/ });
  await expect.poll(async () => {
    if (await openEvidence.getAttribute("aria-expanded") === "false") await openEvidence.click();
    return openEvidence.getAttribute("aria-expanded");
  }).toBe("true");
  await expect(page.getByRole("table", { name: "Evidence for Incomplete gate evidence", exact: true })).toBeVisible();
  const evidence = page.getByRole("table", { name: "Supporting records", exact: true });
  const gateRecord = evidence.locator('a[href*="#G-"]').filter({ hasText: /delivery|collection|service/i }).first();
  await expect(gateRecord).toBeVisible();
  assert.doesNotMatch(await gateRecord.innerText(), /^G-/);

  const preferences = page.locator('button[aria-controls="daily-report-settings"]');
  await expect.poll(async () => {
    if (await preferences.getAttribute("aria-expanded") === "false") await preferences.click();
    return preferences.getAttribute("aria-expanded");
  }).toBe("true");
  await page.locator('#daily-report-settings select[name="cadence"]').selectOption("weekly");
  await page.getByLabel("Personal summary time (UK)", { exact: true }).fill("16:45");
  await page.getByLabel("In-app action reminders", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Save preferences", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /preferences saved/i })).toBeVisible();
  await page.getByRole("link", { name: "Notifications", exact: true }).last().click();
  await expect(page.getByText("Action reminders are off", { exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Report delivery", exact: true }).getByRole("cell", { name: "weekly", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Open reports", exact: true }).click();
  await expect(valueOf("Vehicle arrivals")).toHaveText("4");

  const suggestion = page.getByRole("region", { name: "Contextual suggestions" }).getByRole("link", { name: "Open in Ask", exact: true }).first();
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  const composer = page.getByLabel("Ask a question or start an action", { exact: true });
  await expect(composer).not.toHaveValue("");
  await expect(page.getByRole("log", { name: "Conversation" }).locator("tbody tr")).toHaveCount(0);

  await go("gate");
  await page.getByRole("button", { name: "Generate interpretation", exact: true }).click();
  await expect(page.getByText("Saved for this report version · Simulated", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Saved for this report version · Simulated", { exact: true })).toBeVisible();

  await go("company", "ai-usage");
  const editAccess = page.getByRole("table", { name: "AI entitlements", exact: true })
    .getByRole("button", { name: "Edit access for Alderbank Works", exact: true });
  await editAccess.click();
  const editorId = await editAccess.getAttribute("aria-controls");
  const entitlement = page.locator(`[id="${editorId}"]`);
  await entitlement.getByLabel("Enable AI access").uncheck();
  await entitlement.getByRole("button", { name: "Save access settings" }).click();
  await expect(entitlement.getByRole("status")).toBeVisible();
  await go("gate");
  await expect(valueOf("Vehicle arrivals")).toHaveText("4");
  await expect(page.getByText("The selected project uses Core reporting.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open in Ask", exact: true })).toHaveCount(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await go("finance");
  await expect(page.locator("main")).toContainText("£500.00");
  await expect(page.locator("main")).toContainText("Unavailable");
  assert.deepEqual([...external], [], "The Daily Intelligence review must make no external requests");
  console.log("PASS all six role reports, personal scope, dates, live Gate totals, evidence, independent notification preferences, contextual Ask prefill, scoped interpretation and Core fallback.");
} finally {
  await browser.close();
}
