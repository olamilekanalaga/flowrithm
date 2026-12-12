import { chromium, expect } from "@playwright/test";
const address = new URL(process.env.FLOWGRITHM_REVIEW_ORIGIN ?? "http://127.0.0.1:3043");
if (address.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(address.hostname)) {
  throw new Error("Use an isolated loopback Flowgrithm review.");
}
const base = address.origin;
const browser = await chromium.launch({ executablePath: process.env.FLOWGRITHM_TEST_CHROMIUM, args: ["--no-sandbox"] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  const page = await context.newPage();
  const open = async (role, view) => page.goto(base + "/review?role=" + role + "&view=" + view, { waitUntil: "networkidle" });
  const ask = async text => {
    await page.getByLabel("Ask a question or start an action", { exact: true }).fill(text);
    await page.getByRole("button", { name: "Send", exact: true }).click();
  };
  const field = label => (label === "I confirm this simulated action." ? page : page.locator("form")).getByLabel(label, { exact: true });
  async function review() {
    await page.getByRole("button", { name: "Review draft", exact: true }).click();
    await expect(page.getByRole("button", { name: "Confirm action", exact: true })).toBeDisabled();
  }
  async function confirm() {
    await field("I confirm this simulated action.").check();
    await page.getByRole("button", { name: "Confirm action", exact: true }).click();
  }
  await open("procurement", "ask");
  await ask("Create a purchase order for 20 tonnes of 6F5 on 15 December 2026");
  await expect(field("Quantity")).toHaveValue("20");
  await expect(field("Expected arrival date")).toHaveValue("2026-12-15");
  await field("Supplier").fill("Example Aggregates");
  await field("Activity").selectOption("Material delivery");
  await field("Unit rate (£)").fill("25");
  await review();
  await expect(page.getByText("£500.00", { exact: true })).toBeVisible();
  await confirm();
  await expect(page.getByText("6F5 recorded in this review.").first()).toBeVisible();
  await ask("Schedule a delivery for PO-R-001 on 16 December 2026");
  await expect(field("Purchase order")).toHaveValue("PO-R-001");
  await expect(field("Purchase order").locator("option:checked")).toHaveText("6F5 · Example Aggregates · 20 tonnes · 2026-12-15");
  await field("Scheduled quantity").fill("10");
  await review();
  await expect(page.getByRole("table", { name: "Proposed delivery schedule" })).not.toContainText("PO-R-001");
  await confirm();
  await expect(page.getByText("Delivery schedule recorded in this review.").first()).toBeVisible();
  await ask("Prepare an off-hire request CP-011 on 16 December 2026");
  await expect(field("Equipment")).toHaveValue("CP-011 · Compacting plate");
  await review();
  await confirm();
  await expect(page.getByText("Off-hire request recorded in this review.").first()).toBeVisible();
  await open("procurement", "work");
  await expect(page.getByText("Compacting plate · Off-hire request")).toBeVisible();
  const savedWork = page.getByRole("table", { name: "Confirmed review records" });
  await expect(savedWork.locator("#PO-R-001")).toBeVisible();
  const scheduleDetails = savedWork.locator('summary[aria-label="View 6F5 · Example Aggregates · Delivery schedule"]');
  await scheduleDetails.click();
  await expect(savedWork).not.toContainText(/\b(?:PO-R|SCHED-R|OFF-R)-\d+\b/);
  await open("site", "ask");
  await ask("Report an operational exception for G-0462");
  await expect(field("Record reference")).toHaveValue("G-0462");
  await field("Exception type").selectOption("Evidence missing");
  await field("Observed issue").fill("A manual check is required");
  await review();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("Draft cancelled. You can start another action when ready.")).toBeVisible();
  await ask("Report an operational exception for G-0462");
  await field("Exception type").selectOption("Evidence missing");
  await field("Observed issue").fill("A manual check is required");
  await review();
  await confirm();
  await open("site","work");
  await expect(page.getByText("Evidence missing · Operational exception")).toBeVisible();
  await open("site", "ask");
  await ask("Report an operational exception for PO-R-001");
  await expect(field("Saved review record")).toHaveValue("PO-R-001");
  await expect(field("Saved review record").locator("option:checked")).toContainText("6F5 · Example Aggregates");
  await expect(field("Saved review record").locator("option:checked")).not.toContainText("PO-R-001");
  await expect(field("Record reference")).toBeDisabled();
  await field("Saved review record").selectOption("");
  await expect(field("Record reference")).toBeEnabled();
  await open("finance","ask");
  await ask("Record a supplier payment of £100 for INV-2118 on 14 December 2026");
  await expect(field("Amount (£)")).toHaveValue("100");
  await field("Payment reference").fill("FIC-REF-01");
  await page.getByRole("button",{name:"Review draft",exact:true}).click();
  await expect(page.getByRole("alert").filter({hasText:"Open or unverified reconciliation"})).toBeVisible();
  await field("Invoice").selectOption("INV-2119");
  await review();
  await expect(page.getByText("£900.00",{exact:true})).toBeVisible();
  await confirm();
  await expect(page.getByText("Supplier payment recorded in this review.").first()).toBeVisible();
  await open("finance","work");
  await expect(page.getByRole("row",{name:/INV-2119/})).toContainText("£100.00");
  await expect(page.getByRole("table",{name:"Supplier payment status"}).getByRole("row",{name:/INV-2118/})).toContainText("Discrepancy open");
  console.log("PASS mobile procurement PO/schedule/off-hire, site cancel/confirm, and finance blocked vs matched payment persisted");
} finally { await browser.close(); }
