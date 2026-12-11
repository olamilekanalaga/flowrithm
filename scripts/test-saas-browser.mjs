import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium, expect } from "@playwright/test";

const base = process.env.SITEFLOW_TEST_ORIGIN ?? "http://localhost:3000";
const mail = process.env.SITEFLOW_TEST_MAILPIT ?? "http://127.0.0.1:55324";
const capture = process.env.SITEFLOW_TEST_CAPTURE;
const { SITEFLOW_TEST_OWNER_EMAIL: ownerEmail, SITEFLOW_TEST_OWNER_PASSWORD: ownerPassword } = process.env;
for (const address of [base, mail]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(address).hostname)) throw new Error("Use the isolated local review stack.");
}
if (!ownerEmail || !ownerPassword) throw new Error("Set the verified fictional owner credentials through the local test environment.");

const stamp = randomBytes(4).toString("hex");
const adminEmail = "registration-" + stamp + "@siteflow.example";
const employeeEmail = "employee-" + stamp + "@siteflow.example";
const password = randomBytes(20).toString("base64url") + "Aa9!";
const newPassword = randomBytes(20).toString("base64url") + "Ba9!";
const companyName = "Review Groundworks " + stamp;
const browser = await chromium.launch({
  executablePath: process.env.SITEFLOW_TEST_CHROMIUM,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function verifyMail(page, address, subject) {
  await expect.poll(async () => {
    const response = await fetch(mail + "/api/v1/messages?limit=50");
    assert(response.ok, "Local mail is reachable");
    const result = await response.json();
    return result.messages.find(item => item.Subject.includes(subject) && item.To.some(entry => entry.Address === address))?.ID ?? "";
  }, { timeout: 25_000 }).not.toBe("");
  const response = await fetch(mail + "/api/v1/messages?limit=50");
  const list = await response.json();
  const entry = list.messages.find(item => item.Subject.includes(subject) && item.To.some(recipient => recipient.Address === address));
  const contents = await (await fetch(mail + "/api/v1/message/" + entry.ID)).json();
  const match = contents.HTML?.match(/href=["']([^"']+\/auth\/confirm\?[^"']+)["']/);
  assert(match, "Message includes a confirmation link");
  const confirmation = new URL(match[1].replaceAll("&amp;", "&"));
  assert.equal(confirmation.origin, new URL(base).origin, "Mail uses the review origin");
  await page.goto(confirmation.href);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

async function signIn(page, email, secret) {
  await page.goto(base + "/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(secret);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function denied(page, url) {
  const response = await page.goto(base + url);
  assert(response, "Denied route responded");
  await expect(page.getByRole("heading", { name: "Page unavailable", exact: true })).toBeVisible();
}

function panel(page, title) {
  return page.locator("section.card").filter({ has: page.getByRole("heading", { name: title, exact: true }) }).last();
}

async function submit(page, section, button, operation) {
  await section.getByRole("button", { name: button, exact: true }).click();
  await expect(page).toHaveURL(new RegExp("saved=" + operation));
}

try {
  const [admin, owner, employee] = await Promise.all([
    browser.newPage(), browser.newPage(), browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
  ]);
  await employee.goto(base + "/app");
  await expect(employee).toHaveURL(/\/login$/);
  await denied(employee, "/demo/finance/dashboard");

  await admin.goto(base + "/register");
  await admin.getByLabel("Company name", { exact: true }).fill(companyName);
  await admin.getByLabel("Company registration number").fill(stamp.toUpperCase());
  await admin.getByLabel("Full name").fill("Alex Review");
  await admin.getByLabel("Work email").fill(adminEmail);
  await admin.getByLabel(/^Password/).fill(password);
  await admin.getByRole("button", { name: "Submit registration" }).click();
  await expect(admin.getByText("Check your email", { exact: true })).toBeVisible();
  await verifyMail(admin, adminEmail, "Confirm your SiteFlow account");
  await expect(admin.getByRole("heading", { name: "Access status" })).toBeVisible();
  await expect(admin.getByText("Awaiting approval", { exact: true })).toBeVisible();
  await denied(admin, "/owner");
  console.log("PASS verified company signup and pending workspace");

  await signIn(owner, ownerEmail, ownerPassword);
  await expect(owner).toHaveURL(/\/owner$/);
  const companyQueue = owner.getByRole("row").filter({ hasText: companyName }).filter({ has: owner.getByRole("link", { name: "Review registration" }) });
  await companyQueue.getByRole("link", { name: "Review registration" }).click();
  await owner.getByRole("button", { name: "Approve registration" }).click();
  await expect(owner).toHaveURL(/\/owner\/registrations\/[^/?]+\?result=saved$/);

  await admin.goto(base + "/app");
  await expect(admin).toHaveURL(/\/app\/projects$/);
  await admin.getByLabel("Project name").fill("Review Project " + stamp);
  await admin.getByLabel("Location").fill("Chatham");
  await admin.getByRole("button", { name: "Create project", exact: true }).click();
  await expect(admin).toHaveURL(/\/app\/projects\/[a-f0-9-]+\/manage/);
  const projectPath = new URL(admin.url()).pathname.replace(/\/manage$/, "");
  await admin.getByRole("button", { name: "Activate development subscription" }).click();
  await expect(admin.getByRole("button", { name: "Renew development subscription" })).toBeVisible();
  console.log("PASS owner approval, company project creation and development billing");

  await admin.getByLabel("Work email (optional)", { exact: true }).fill(employeeEmail);
  await admin.getByRole("button", { name: "Create invitation", exact: true }).click();
  const link = admin.getByRole("textbox", { name: "Invitation link" });
  await expect(link).toBeVisible();
  const inviteUrl = await link.inputValue();
  assert.equal(new URL(inviteUrl).origin, new URL(base).origin);

  await employee.goto(inviteUrl);
  await employee.getByLabel("Full name").fill("Casey Review");
  await employee.getByLabel("Email", { exact: true }).fill(employeeEmail);
  await employee.getByLabel(/^Password/).fill(password);
  await employee.getByLabel("Requested role").selectOption("supervisor");
  await employee.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(employee.getByText("Check your email", { exact: true })).toBeVisible();
  await verifyMail(employee, employeeEmail, "Confirm your SiteFlow account");
  await expect(employee.getByText("Awaiting approval", { exact: true })).toBeVisible();
  await denied(employee, projectPath + "/gate");
  console.log("PASS verified, project-bound employee application remains pending");

  await admin.goto(base + projectPath + "/manage");
  await admin.getByRole("link", { name: "Review application" }).click();
  await expect(admin.locator("#staff-review")).toBeVisible();
  await admin.locator("#staff-review select[name=role]").selectOption("traffic_marshal");
  await admin.getByRole("button", { name: "Approve application", exact: true }).click();
  await expect(admin).toHaveURL(/result=review-saved/);
  await employee.goto(base + "/app");
  await expect(employee).toHaveURL(new RegExp(projectPath + "/gate$"));
  await expect(employee.getByRole("heading", { name: "Gate and logistics" })).toBeVisible();
  assert.equal(await employee.evaluate(() => document.documentElement.scrollWidth), 390);
  if (capture) await employee.screenshot({ path: capture + "/mobile-gate.png", fullPage: true });
  await employee.getByRole("button", { name: "Open project navigation", exact: true }).click();
  const drawer = employee.getByRole("dialog");
  await expect(drawer.getByRole("link", { name: "Vehicles", exact: true })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Invoices", exact: true })).toHaveCount(0);
  await drawer.getByRole("button", { name: "Close navigation", exact: true }).click();
  await denied(employee, projectPath + "/invoices");
  await denied(employee, "/owner");
  await employee.goto(base + "/profile");
  await expect(employee.getByRole("table", { name: "Employment" })).toContainText("Traffic Marshal");

  await employee.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(employee).toHaveURL(/\/login$/);
  await employee.goto(base + "/forgot-password");
  await employee.getByLabel("Email", { exact: true }).fill(employeeEmail);
  await employee.getByRole("button", { name: "Send reset link" }).click();
  await verifyMail(employee, employeeEmail, "Reset your SiteFlow password");
  await expect(employee).toHaveURL(/\/reset-password$/);
  await employee.getByLabel(/^New password/).fill(newPassword);
  await employee.getByLabel("Confirm password", { exact: true }).fill(newPassword);
  await employee.getByRole("button", { name: "Save password" }).click();
  await expect(employee).toHaveURL(new RegExp(projectPath + "/gate$"));
  await employee.goto(base + "/profile");
  await employee.getByRole("button", { name: "Sign out", exact: true }).click();
  await signIn(employee, employeeEmail, newPassword);
  await expect(employee).toHaveURL(new RegExp(projectPath + "/gate$"));
  console.log("PASS role correction, mobile navigation, forbidden routes, persistent sessions, sign-out and password recovery");

  await admin.goto(base + projectPath + "/manage");
  const access = admin.locator("#access").getByRole("row", { name: /Casey Review/ });
  await access.getByText("Edit access", { exact: true }).click();
  await access.getByRole("button", { name: "Revoke access", exact: true }).click();
  await expect(admin).toHaveURL(/result=access-saved/);
  await expect(access.getByRole("cell", { name: "Revoked", exact: true })).toBeVisible();
  await denied(employee, projectPath + "/gate");
  await access.getByText("Edit access", { exact: true }).click();
  await access.locator("select[name=role]").selectOption("supervisor");
  await access.getByRole("button", { name: "Restore access", exact: true }).click();
  await expect(access.getByRole("cell", { name: "Approved", exact: true })).toBeVisible();
  await expect(access.getByRole("cell", { name: "Supervisor", exact: true })).toBeVisible();
  await employee.goto(base + "/app");
  await expect(employee).toHaveURL(new RegExp(projectPath + "/receipts$"));
  await expect(employee.getByRole("heading", { name: "Goods receiving" })).toBeVisible();
  assert.equal(await employee.evaluate(() => document.documentElement.scrollWidth), 390);
  if (capture) await employee.screenshot({ path: capture + "/mobile-receiving.png", fullPage: true });
  console.log("PASS immediate revocation and mobile Goods Receiving after approved supervisor restoration");

  async function changeRole(role, label) {
    await admin.goto(base + projectPath + "/manage");
    await access.getByText("Edit access", { exact: true }).click();
    await access.locator("select[name=role]").selectOption(role);
    await access.getByRole("button", { name: "Save role", exact: true }).click();
    await expect(access.getByRole("cell", { name: new RegExp("^" + label + "$", "i") })).toBeVisible();
  }

  await changeRole("procurement", "Procurement");
  await employee.goto(base + "/app");
  await expect(employee).toHaveURL(new RegExp(projectPath + "/orders$"));
  const supplier = panel(employee, "Add supplier");
  await supplier.locator('input[name="name"]').fill("Example Aggregates");
  await submit(employee, supplier, "Save supplier", "create_supplier");
  const order = panel(employee, "Create purchase order");
  await order.locator('select[name="supplier_id"]').selectOption({ label: "Example Aggregates" });
  await order.locator('input[name="reference"]').fill("PO-1042");
  await order.locator('input[name="material"]').fill("6F5 crushed aggregate");
  await order.locator('input[name="quantity"]').fill("100");
  await order.locator('input[name="unit"]').fill("t");
  await order.locator('input[name="unit_price"]').fill("25.00");
  await submit(employee, order, "Save purchase order", "create_order");
  const schedule = panel(employee, "Schedule a vehicle load");
  await schedule.locator('select[name="item_id"]').selectOption({ index: 1 });
  await schedule.locator('input[name="reference"]').fill("LOAD-1042");
  await schedule.locator('input[name="quantity"]').fill("20");
  await schedule.locator('input[name="scheduled_for"]').fill(new Date(Date.now() + 3_600_000).toISOString().slice(0, 16));
  await schedule.locator('input[name="gate"]').fill("Gate 1");
  await schedule.locator('input[name="unloading_location"]').fill("Plot 45");
  await schedule.locator('textarea[name="marshal_instructions"]').fill("Direct the vehicle to Plot 45.");
  await submit(employee, schedule, "Submit routing for approval", "schedule_load");
  await admin.goto(base + projectPath + "/orders");
  await submit(admin, panel(admin, "Load schedule"), "Approve routing", "approve_load");

  await changeRole("traffic_marshal", "Traffic Marshal");
  await employee.goto(base + "/app");
  const arrival = panel(employee, "Record expected arrival");
  await arrival.locator('select[name="load_id"]').selectOption({ index: 1 });
  await arrival.locator('input[name="vehicle_plate"]').fill("AB12 CDE");
  await submit(employee, arrival, "Record arrival", "record_arrival");
  await submit(employee, panel(employee, "Visit history"), "Record departure", "record_departure");
  if (capture) await employee.screenshot({ path: capture + "/mobile-gate.png", fullPage: true });

  await changeRole("supervisor", "Supervisor");
  await employee.goto(base + "/app");
  const receiving = panel(employee, "Approve goods receipt");
  await receiving.locator('select[name="visit_id"]').selectOption({ index: 1 });
  await receiving.locator('input[name="reference"]').fill("GR-1042");
  await receiving.locator('input[name="delivered_quantity"]').fill("18");
  await receiving.locator('input[name="accepted_quantity"]').fill("18");
  await receiving.locator('input[name="rejected_quantity"]').fill("0");
  await receiving.locator('textarea[name="exception_note"]').fill("Short by 2 tonnes on delivery ticket.");
  await submit(employee, receiving, "Record approved receipt", "record_receipt");
  if (capture) await employee.screenshot({ path: capture + "/mobile-receiving.png", fullPage: true });

  await changeRole("finance", "Finance");
  await employee.goto(base + "/app");
  const invoice = panel(employee, "Enter supplier invoice");
  await invoice.locator('select[name="receipt_id"]').selectOption({ index: 1 });
  await invoice.locator('input[name="reference"]').fill("INV-1042");
  await invoice.locator('input[name="invoice_date"]').fill(new Date().toISOString().slice(0, 10));
  await invoice.locator('input[name="quantity"]').fill("20");
  await invoice.locator('input[name="unit_price"]').fill("25.00");
  await submit(employee, invoice, "Record invoice", "record_invoice");
  await employee.goto(base + projectPath + "/reconciliation");
  await expect(panel(employee, "INV-1042")).toContainText("£50.00");
  if (capture) await employee.screenshot({ path: capture + "/mobile-reconciliation.png", fullPage: true });
  console.log("PASS purchase order, load approval, gate visit, goods receipt and £50 invoice discrepancy");

  await admin.goto(base + projectPath + "/reports");
  await expect(admin.getByRole("heading", { name: "Project reports", exact: true })).toBeVisible();
  await admin.goto(base + "/app/projects/reports");
  await expect(admin.getByRole("link", { name: "Review Project " + stamp, exact: true })).toBeVisible();
  await expect(admin.getByRole("region", { name: /Invoice exception totals by/ })
    .getByRole("row", { name: new RegExp("Review Project " + stamp) })).toContainText("£50.00");
  if (capture) await admin.screenshot({ path: capture + "/company-reports.png", fullPage: true });

  await owner.goto(base + "/owner");
  if (capture) await owner.screenshot({ path: capture + "/platform-owner.png", fullPage: true });
  const subscription = owner.getByRole("row", { name: new RegExp("Review Project " + stamp) });
  await subscription.getByText("Cancellation options", { exact: true }).click();
  await subscription.locator('select[name="operation"]').selectOption("end");
  await subscription.getByRole("button", { name: "Confirm cancellation", exact: true }).click();
  await expect(owner).toHaveURL(/result=subscription-saved/);
  await employee.goto(base + projectPath + "/invoices");
  await expect(employee.getByText("Read-only project", { exact: true })).toBeVisible();
  await expect(employee.getByText("INV-1042", { exact: true })).toBeVisible();
  await expect(employee.getByRole("button", { name: "Record invoice", exact: true })).toHaveCount(0);
  const csv = await employee.request.get(base + projectPath + "/invoices/export");
  assert.equal(csv.status(), 200);
  assert.match(await csv.text(), /INV-1042/);
  console.log("PASS company and project reporting, subscription end, read-only history and authorised CSV export");
} finally {
  await browser.close();
}
