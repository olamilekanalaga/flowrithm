import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, expect } from "@playwright/test";
const base = process.env.SITEFLOW_TEST_ORIGIN ?? "http://localhost:3000";
assert(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Use the isolated local Flowgrithm review app.");
const timeout = 15_000;
async function check() {
  const browser = await chromium.launch({ executablePath: process.env.SITEFLOW_TEST_CHROMIUM, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(timeout);
    const result = await page.goto(base + "/review?role=owner&view=ask", { waitUntil: "domcontentloaded" });
    assert.equal(result.status(), 200);
    const log = page.getByRole("log", { name: "Conversation", exact: true });
    async function send(prompt, signal) {
      const composer = page.locator("#admin-question");
      const sendButton = page.getByRole("button", { name: "Send", exact: true });
      await expect(async () => {
        await composer.fill("");
        await composer.fill(prompt);
        await expect(sendButton).toBeEnabled({ timeout: 1500 });
      }).toPass({ timeout });
      await sendButton.click();
      const answer = log.locator("article").last();
      await expect(answer).toContainText(signal, { timeout });
      return answer;
    }

    let answer = await send("Generate a monthly SaaS performance report", "SaaS performance for 1–14 December 2026.");
    const table = answer.getByRole("table", { name: /Monthly SaaS performance/ });
    await expect(table).toContainText("Monthly recurring revenue (MRR)");
    await expect(table).toContainText("£150.00");
    await expect(table).toContainText("Annualised recurring revenue (ARR)");
    await expect(table).toContainText("£1,800.00");
    await expect(table).toContainText("Subscription cash collected");
    await expect(table).toContainText("Unavailable");
    const [download] = await Promise.all([page.waitForEvent("download"), answer.getByRole("button", { name: "Export CSV" }).click()]);
    assert.match(download.suggestedFilename(), /monthly-saas-performance-december-2026/i);
    const csv = readFileSync(await download.path(), "utf8");
    assert(csv.includes("Annualised recurring revenue (ARR)") && csv.includes("Failed subscription payments"));
    assert(!csv.includes("employee") && !csv.includes("supplier invoice"));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    console.log("Monthly owner SaaS report, period, actual CSV download and mobile width are correct.");

    answer = await send("Generate a monthly SaaS performance report for November 2026", "November 2026 has no SaaS snapshot");
    await expect(answer.getByRole("table", { name: "Report records" }).getByRole("link", { name: "Revenue", exact: true })).toBeVisible();
    await expect(answer.getByRole("table", { name: /Monthly SaaS performance/ })).toHaveCount(0);
    answer = await send("Which leads require follow-up?", "leads need follow-up");
    await expect(answer.getByRole("table", { name: "Leads requiring follow-up" })).not.toContainText("Demo scheduled");

    answer = await send("What company is CO-201?", "That reference identifies the company account for Alderbank Civils Ltd.");
    await expect(answer.getByRole("table", { name: "Company registrations" })).toContainText("Alderbank Civils Ltd");
    await expect(answer.getByRole("table", { name: "Company registrations" })).not.toContainText("CO-201");

    await send("Prepare approval for a verified company registration", "Which verified company registration should I prepare?");
    const approval = page.locator("section.card").filter({ has: page.getByRole("heading", { name: "Approve company registration", exact: true }) });
    await expect(approval.getByRole("combobox", { name: "Company registration", exact: true })).toHaveValue("");
    const eligible = await approval.locator("select option").allTextContents();
    assert(eligible.some(value => value.includes("Thornwell Groundworks Ltd")));
    assert(!eligible.some(value => value.includes("Fenbrook")));
    await expect(approval.getByRole("button", { name: "Confirm action", exact: true })).toBeDisabled();

    await send("Approve Fenbrook Infrastructure Ltd company registration", "is awaiting representative email verification");
    await expect(approval).toHaveCount(0);
    await send("Approve CO-999", "No company registration matches that name or reference");
    await expect(approval).toHaveCount(0);
    await send("Approve Thornwell Groundworks Ltd company registration", "confirm with the approval form");
    await expect(approval.getByRole("combobox", { name: "Company registration", exact: true })).toHaveValue("CO-203");
    const confirm = approval.getByRole("button", { name: "Confirm action", exact: true });
    await expect(confirm).toBeDisabled();
    await approval.getByRole("checkbox", { name: "I confirm this simulated action." }).check();
    await confirm.click();
    const approvalReceipt = log.locator("article").last();
    await expect(approvalReceipt).toContainText("Registration approved");
    await expect(approvalReceipt.getByRole("table", { name: "Confirmed action" })).toContainText("Thornwell Groundworks Ltd");
    await expect(approvalReceipt.getByRole("table", { name: "Confirmed action" })).not.toContainText("CO-203");
    await expect(approval).toHaveCount(0);
    await send("Approve Thornwell Groundworks Ltd company registration", "is already approved");
    await expect(approval).toHaveCount(0);
    console.log("Verified-only approval rejects unknown, unverified and repeat requests, and requires explicit confirmation.");

    answer = await send("Show invoices for Alderbank Works", "outside the scope of the Platform Owner workspace");
    await expect(answer.getByRole("table")).toHaveCount(1);
    await expect(answer.getByRole("table", { name: "Report records" }).getByRole("link", { name: "Subscriptions", exact: true })).toBeVisible();
    answer = await send("Show failed subscription payments", "matching SaaS subscription record");
    const subscriptions = answer.getByRole("table", { name: "SaaS subscription records" });
    await expect(subscriptions).toContainText("Foundry Access Road");
    await expect(subscriptions).toContainText("Wrenfield Groundworks Ltd");
    await expect(subscriptions).toContainText("Payment failed");
    await expect(subscriptions).not.toContainText("SUB-304");
    await expect(answer.getByRole("link", { name: "Subscriptions", exact: true })).toHaveAttribute("href", "/review?role=owner&view=subscriptions");
    answer = await send("Open Revenue", "Revenue is available in the private owner workspace");
    await answer.getByRole("link", { name: "Revenue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Revenue", exact: true })).toBeVisible({ timeout });
    console.log("Owner scope refusal, subscription source navigation and revenue link passed.");
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error.message); process.exitCode = 1; });
