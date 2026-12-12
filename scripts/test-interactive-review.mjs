import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const base = new URL(process.env.FLOWGRITHM_REVIEW_ORIGIN ?? "http://localhost:3043");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw new Error("Use an isolated loopback Flowgrithm review.");
const browser = await chromium.launch({ executablePath: process.env.FLOWGRITHM_TEST_CHROMIUM, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["clipboard-read", "clipboard-write"] });
const external = new Set();
context.on("request", request => {
  if (request.url().startsWith("http") && new URL(request.url()).origin !== base.origin) external.add(new URL(request.url()).origin);
});
const page = await context.newPage();
const examplePath = (role, view) => new URL("/review?role=" + role + "&view=" + view, base).href;
const lastMessage = () => page.getByRole("log", { name: "Conversation" }).locator("article").last();

async function ask(text) {
  const input = page.getByLabel("Ask a question or start an action", { exact: true });
  await input.fill(text);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

async function confirm() {
  await page.getByLabel("I confirm this simulated action.").check();
  await page.getByRole("button", { name: "Confirm action", exact: true }).click();
}

try {
  await page.goto(examplePath("company", "ask"));
  await expect(page.getByRole("heading", { name: "Ask Flowgrithm", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Confirm action", exact: true })).toHaveCount(0);

  await ask("Generate a marshal invitation");
  await expect(lastMessage()).toContainText("Which project");
  await ask("Capstone");
  await expect(page.getByRole("combobox", { name: "Project", exact: true })).toHaveValue("capstone");
  await expect(page.getByRole("button", { name: "Confirm action", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(lastMessage()).toContainText("Proposal cancelled");

  await ask("Generate three traffic marshal invitation codes for Capstone");
  await expect(page.getByLabel("Number of invitations")).toHaveValue("3");
  await expect(page.getByRole("combobox", { name: "Assigned role", exact: true })).toHaveValue("traffic_marshal");
  await expect(page.getByRole("combobox", { name: "Project", exact: true })).toHaveValue("capstone");
  await confirm();
  await expect(page.getByRole("heading", { name: "Fictional invitation codes" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: /^Fictional invitation/ })).toHaveCount(3);
  const code = await page.getByRole("textbox", { name: "Fictional invitation 1" }).inputValue();
  assert.match(code, /^DEMO-/);
  await page.getByRole("button", { name: "Copy code", exact: true }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "Copied." })).toBeVisible();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), code);

  await page.goto(examplePath("company", "work"));
  await expect(page.getByRole("table", { name: "Company invitations" }).getByRole("row")).toHaveCount(7);
  assert.ok(!(await page.getByRole("table", { name: "Company invitations" }).innerText()).includes(code), "Past plaintext remains unavailable");
  await page.goto(examplePath("company", "ask"));
  await expect(page.getByRole("heading", { name: "Fictional invitation codes" })).toHaveCount(0);
  await ask("Create a project called Eastgate");
  await expect(lastMessage()).toContainText("Where is the project located?");
  await ask("Gillingham");
  await expect(page.getByLabel("Location", { exact: true })).toHaveValue("Gillingham");
  await confirm();
  await expect(lastMessage()).toContainText("Eastgate created");

  await ask("Revoke an unused invitation");
  await page.getByRole("combobox", { name: "Unused invitation", exact: true }).selectOption("INV-DEMO-001");
  await confirm();
  await expect(lastMessage()).toContainText("INV-DEMO-001 revoked");
  await ask("Revoke an employee’s project access");
  await page.getByRole("combobox", { name: "Employee assignment", exact: true }).selectOption("ME-102");
  await confirm();
  await expect(lastMessage()).toContainText("Access revoked");
  await page.goto(examplePath("company", "work"));
  await expect(page.getByRole("table", { name: "Company projects" }).getByRole("row").filter({ hasText: "Eastgate" })).toContainText("Gillingham");
  await expect(page.getByRole("table", { name: "Company employees" }).getByRole("row").filter({ hasText: "Morgan Ellis" })).toContainText("Revoked");
  await expect(page.getByRole("table", { name: "Company invitations" }).getByRole("row").filter({ hasText: "INV-DEMO-001" })).toContainText("Revoked");

  await page.goto(examplePath("owner", "ask"));
  await ask("What is our monthly recurring revenue?");
  await expect(lastMessage()).toContainText("£150.00");
  await expect(lastMessage()).toContainText("£1,800.00");
  await ask("Show the company’s traffic and material delivery records");
  await expect(lastMessage()).toContainText("Customer operational and financial records are restricted");
  await ask("Prepare approval for Fenbrook Infrastructure Ltd");
  await confirm();
  await expect(page.getByRole("alert").filter({ hasText: "email must be verified" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await ask("Prepare approval for verified company registration");
  await page.getByRole("combobox", { name: "Company registration", exact: true }).selectOption("CO-203");
  await confirm();
  await expect(lastMessage()).toContainText("Registration approved");
  await page.goto(examplePath("owner", "work"));
  await expect(page.getByRole("table", { name: "Platform companies" }).getByRole("row").filter({ hasText: "Thornwell" })).toContainText("Approved");

  for (const role of ["gate", "site", "procurement", "finance", "company", "owner"]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(examplePath(role, "ask"));
    await expect(page.getByRole("heading", { name: "Ask Flowgrithm", exact: true })).toHaveCount(1);
    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(widths[0] <= widths[1], role + " layout should not overflow on mobile");
    const menu = page.getByRole("button", { name: "Open review navigation" });
    await menu.click();
    await expect(page.getByRole("dialog", { name: "Review navigation" }).getByRole("link", { name: "Ask Flowgrithm" })).toBeVisible();
    await page.getByRole("button", { name: "Close review navigation" }).click();
  }
  assert.deepEqual([...external], [], "The demonstration must make no external requests");
  console.log("PASS company and owner conversational actions, temporary codes, shared records, role isolation, six mobile workspaces and no external requests.");
} finally {
  await browser.close();
}
