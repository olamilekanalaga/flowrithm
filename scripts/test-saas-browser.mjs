import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium, expect as playwrightExpect } from "@playwright/test";

const expect = playwrightExpect.configure({ timeout: 15000 });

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
  const appOrigin = new URL(base).origin;
  const localAuth = new URL(process.env.SITEFLOW_TEST_AUTH_ORIGIN ?? "http://127.0.0.1:55331");
  assert(["localhost", "127.0.0.1"].includes(localAuth.hostname), "Mail verification stays on the isolated local Auth stack");
  let confirmation;
  for (const match of (contents.HTML ?? "").matchAll(/href=["']([^"']+)["']/g)) {
    const link = new URL(match[1].replaceAll("&amp;", "&"), appOrigin);
    if (link.origin === appOrigin && link.pathname === "/auth/confirm") {
      confirmation = link;
      break;
    }
    if (link.origin !== localAuth.origin || !["/verify", "/auth/v1/verify"].includes(link.pathname)) continue;
    const redirectTo = new URL(link.searchParams.get("redirect_to") ?? "/", appOrigin);
    const token = link.searchParams.get("token");
    const type = link.searchParams.get("type");
    if (redirectTo.origin !== appOrigin || redirectTo.pathname !== "/auth/confirm" || !token
      || !["signup", "recovery", "invite", "email"].includes(type)) continue;
    redirectTo.searchParams.set("token_hash", token);
    redirectTo.searchParams.set("type", type);
    confirmation = redirectTo;
    break;
  }
  assert(confirmation, "Message includes a confirmation link for the isolated review app");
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
  await page.goto(base + url, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Page unavailable", exact: true })).toBeVisible();
}

function panel(page, title) {
  return page.locator("section.card").filter({ has: page.getByRole("heading", { name: title, exact: true }) }).last();
}

async function submit(page, section, button, operation) {
  await section.getByRole("button", { name: button, exact: true }).click();
  await expect(page).toHaveURL(new RegExp("saved=" + operation), { timeout: 12000 });
}

async function createEmployeeInvitation(manager, role) {
  await manager.getByLabel("Employee email (optional)", { exact: true }).fill(employeeEmail);
  await manager.getByLabel("Assigned role", { exact: true }).selectOption(role);
  await manager.getByRole("button", { name: "Create invitation", exact: true }).click();
  const link = manager.getByRole("textbox", { name: "Invitation link" });
  await expect(link).toBeVisible();
  const invitation = new URL(await link.inputValue());
  assert.equal(invitation.origin, new URL(base).origin);
  assert.equal(invitation.pathname, "/join");
  assert.equal(invitation.hash.length, 65);
  return invitation.href;
}

try {
  const [admin, owner, employee] = await Promise.all([
    browser.newPage(), browser.newPage(), browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
  ]);
  await employee.goto(base + "/app");
  await expect(employee).toHaveURL(/\/login$/);
  await denied(employee, "/demo/finance/dashboard");

  await admin.goto(base + "/register");
  await admin.getByLabel("Registered company name", { exact: true }).fill(companyName);
  await admin.getByLabel("Companies House registration number").fill(stamp.toUpperCase());
  await admin.getByLabel("Authorised representative").fill("Alex Review");
  await admin.getByLabel("Work email").fill(adminEmail);
  await admin.getByLabel("Company phone number").fill("01632 960100");
  await admin.getByLabel("Registered company address").fill("1 Fictional Review Road, Chatham");
  await admin.getByLabel("Company postcode").fill("ME4 4ZZ");
  await admin.getByLabel(/^Password/).fill(password);
  await admin.getByLabel("Confirm password", { exact: true }).fill(password);
  await admin.getByRole("button", { name: "Submit registration" }).click();
  await expect(admin.getByText("Check your email", { exact: true })).toBeVisible();
  await verifyMail(admin, adminEmail, "Confirm your ");
  await expect(admin.getByRole("heading", { name: "Access status" })).toBeVisible();
  await expect(admin.getByText("Awaiting approval", { exact: true })).toBeVisible();
  await denied(admin, "/owner");
  console.log("PASS verified company signup and pending workspace");

  await signIn(owner, ownerEmail, ownerPassword);
  await expect(owner).toHaveURL(/\/owner$/);
  const companyQueue = owner.getByRole("row").filter({ hasText: companyName }).filter({ has: owner.getByRole("link", { name: "Review registration" }) });
  await companyQueue.getByRole("link", { name: "Review registration" }).click();
  await expect(owner.getByRole("table", { name: "Company registration details" })).toContainText("1 Fictional Review Road, Chatham");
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

  const inviteUrl = await createEmployeeInvitation(admin, "traffic_marshal");
  await employee.goto(inviteUrl);
  await expect(employee.getByRole("heading", { name: "Employee registration" })).toBeVisible();
  assert.equal(new URL(employee.url()).hash, "");
  await employee.getByLabel("First name", { exact: true }).fill("Casey");
  await employee.getByLabel("Last name", { exact: true }).fill("Review");
  await employee.getByLabel("Email", { exact: true }).fill(employeeEmail);
  await employee.getByLabel("Phone number", { exact: true }).fill("07700 900123");
  await expect(employee.getByLabel(/address|postcode/i)).toHaveCount(0);
  await employee.getByLabel("Password", { exact: true }).fill(password);
  await employee.getByLabel("Confirm password", { exact: true }).fill(password);
  await employee.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(employee.getByRole("status")).toContainText("Check your email");
  await verifyMail(employee, employeeEmail, "Confirm your ");
  await expect(employee).toHaveURL(base + projectPath);
  await expect(employee.getByRole("heading", { name: "Overview" })).toBeVisible();
  await employee.getByRole("button", { name: "Open project navigation", exact: true }).click();
  await employee.getByRole("dialog").getByRole("link", { name: "Vehicles", exact: true }).click();
  await expect(employee.getByRole("heading", { name: "Gate and logistics" })).toBeVisible();
  console.log("PASS verified employee gains the assigned project role directly from the invitation");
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
  await employee.getByRole("navigation", { name: "Profile settings" }).getByRole("link", { name: "Personal information", exact: true }).click();
  await expect(employee.getByRole("table", { name: "Employment" })).toContainText("Traffic Marshal");

  await employee.getByRole("navigation", { name: "Profile settings" }).getByRole("link", { name: "Account & security", exact: true }).click();
  await employee.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(employee).toHaveURL(/\/login$/);
  await employee.goto(base + "/forgot-password");
  await employee.getByLabel("Email", { exact: true }).fill(employeeEmail);
  await employee.getByRole("button", { name: "Send reset link" }).click();
  await verifyMail(employee, employeeEmail, "Reset your ");
  await expect(employee).toHaveURL(/\/reset-password$/);
  await employee.getByLabel(/^New password/).fill(newPassword);
  await employee.getByLabel("Confirm password", { exact: true }).fill(newPassword);
  await employee.getByRole("button", { name: "Save password" }).click();
  await expect(employee).toHaveURL(new RegExp(projectPath + "/gate$"));
  await employee.goto(base + "/profile");
  await employee.getByRole("navigation", { name: "Profile settings" }).getByRole("link", { name: "Account & security", exact: true }).click();
  await employee.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(employee).toHaveURL(/\/login$/);
  await signIn(employee, employeeEmail, newPassword);
  await expect(employee).toHaveURL(new RegExp(projectPath + "/gate$"));
  console.log("PASS mobile navigation, forbidden routes, persistent sessions, sign-out and password recovery");

  await admin.goto(base + projectPath + "/manage");
  const access = admin.locator("#access").getByRole("row", { name: /Casey Review/ });
  const invitation = admin.locator("#invitations").getByRole("row", { name: new RegExp(employeeEmail) });
  await invitation.getByRole("button", { name: "Revoke invitation", exact: true }).click();
  await expect(admin).toHaveURL(/result=invite-revoked/);
  await expect(access.getByRole("cell", { name: "Revoked", exact: true })).toBeVisible();
  await denied(employee, projectPath + "/gate");
  await employee.goto(inviteUrl);
  await expect(employee.getByRole("main").getByRole("alert")).toContainText("This invitation is unavailable");
  const freshInviteUrl = await createEmployeeInvitation(admin, "supervisor");
  await employee.goto(freshInviteUrl);
  await employee.getByRole("button", { name: "Join project", exact: true }).click();
  await expect(employee).toHaveURL(base + projectPath);
  await expect(employee.getByRole("heading", { name: "Overview" })).toBeVisible();
  await employee.getByRole("button", { name: "Open project navigation", exact: true }).click();
  await employee.getByRole("dialog").getByRole("link", { name: "Site Management", exact: true }).click();
  await admin.reload();
  await expect(access.getByRole("cell", { name: "Approved", exact: true })).toBeVisible();
  await expect(access.getByRole("cell", { name: "Supervisor", exact: true })).toBeVisible();
  await expect(employee.getByRole("heading", { name: "Site Management", exact: true })).toBeVisible();
  assert.equal(await employee.evaluate(() => document.documentElement.scrollWidth), 390);
  if (capture) await employee.screenshot({ path: capture + "/mobile-receiving.png", fullPage: true });
  console.log("PASS immediate same-session revocation, old invitation denied, and fresh supervisor invitation accepted");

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
  const supplier = panel(employee, "Suppliers");
  await supplier.locator('input[name="name"]').fill("Example Aggregates");
  await expect(supplier.getByLabel("Supplier name")).toHaveValue("Example Aggregates");
  await submit(employee, supplier, "Save supplier", "create_supplier");
  const order = panel(employee, "Create purchase order");
  await order.locator('select[name="supplier_id"]').selectOption({ label: "Example Aggregates" });
  await order.locator('input[name="reference"]').fill("PO-1042");
  await order.locator('select[name="activity_type"]').selectOption("materials");
  await order.locator('input[name="material"]').fill("MOT Type 1");
  await order.locator('input[name="quantity"]').fill("100");
  await order.locator('input[name="unit"]').fill("t");
  await order.locator('input[name="unit_price"]').fill("25.00");
  await submit(employee, order, "Save purchase order", "create_order");
  const today = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: "Europe/London" }).format(new Date());
  const tomorrow = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: "Europe/London" }).format(new Date(Date.now() + 86_400_000));
  for (const [reference, date] of [["LOAD-1042A", today], ["LOAD-1042B", tomorrow]]) {
    const schedule = panel(employee, "Schedule an ordered activity");
    await schedule.locator('select[name="item_id"]').selectOption({ index: 1 });
    await schedule.locator('input[name="reference"]').fill(reference);
    await schedule.locator('input[name="quantity"]').fill("20");
    await schedule.locator('input[name="scheduled_date"]').fill(date);
    await expect(schedule.locator('input[type="datetime-local"]')).toHaveCount(0);
    await submit(employee, schedule, "Send schedule to Site Management", "schedule_load");
  }

  await admin.goto(base + projectPath + "/notifications");
  await expect(admin.getByRole("table", { name: "Current project reminders" })).toContainText("Routing due tomorrow");
  await admin.goto(base + projectPath + "/site-management");
  const first = panel(admin, "Routing approvals").locator("details").filter({ hasText: "LOAD-1042A" });
  await first.locator("summary").click();
  await first.locator('input[name="gate"]').fill("Gate 1");
  await first.locator('input[name="unloading_location"]').fill("Plot 45");
  await first.locator('textarea[name="marshal_instructions"]').fill("Direct the vehicle to Plot 45.");
  await first.locator('input[name="confirmed"]').check();
  await submit(admin, first, "Approve and publish routing", "approve_load");

  await changeRole("traffic_marshal", "Traffic Marshal");
  await employee.goto(base + "/app");
  await expect(employee.getByRole("row").filter({ hasText: "LOAD-1042A" })).toBeVisible();
  await expect(employee.getByRole("row").filter({ hasText: "LOAD-1042B" })).toHaveCount(0);
  await admin.goto(base + projectPath + "/site-management");
  const second = panel(admin, "Routing approvals").locator("details").filter({ hasText: "LOAD-1042B" });
  await second.locator("summary").click();
  await second.locator('input[name="unloading_location"]').press("Space");
  await expect(second.locator('input[name="unloading_location"]')).toHaveValue("Plot 45");
  await expect(second.getByRole("button", { name: "Approve and publish routing" })).toBeDisabled();
  await second.locator('input[name="confirmed"]').check();
  await submit(admin, second, "Approve and publish routing", "approve_load");
  await expect(employee.getByRole("row").filter({ hasText: "LOAD-1042B" })).toBeVisible({ timeout: 25000 });
  if (capture) await employee.screenshot({ path: capture + "/mobile-gate.png", fullPage: true });

  await employee.getByRole("row").filter({ hasText: "LOAD-1042A" }).getByRole("link", { name: "Record arrival" }).click();
  const arrival = panel(employee, "Arrival details");
  await arrival.locator('input[name="vehicle_plate"]').fill("AB12 CDE");
  await arrival.locator('input[name="observed_quantity"]').fill("18");
  await arrival.getByLabel("Delivery note or ticket number").fill("WB-8791");
  await arrival.locator('input[name="gate"]').fill("Gate 1");
  await expect(arrival.getByRole("button", { name: "Record arrival", exact: true })).toBeDisabled();
  const fictionalPhoto = {
    name: "fictional-ticket.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAIAAABChommAAAAFUlEQVR42mM8evUpAyHAxEAEGN6KAOhAAo9wNUK7AAAAAElFTkSuQmCC", "base64"),
  };
  const photoPicker = employee.waitForEvent("filechooser");
  await arrival.getByRole("button", { name: "Choose photos", exact: true }).click();
  await (await photoPicker).setFiles(fictionalPhoto);
  await expect(arrival.getByAltText("Evidence photo 1")).toBeVisible();
  await submit(employee, arrival, "Record arrival", "record_gate_arrival");
  const viewPhoto = panel(employee, "Photos").getByRole("link", { name: "View photo 1" });
  const photoResponse = await employee.request.get(base + await viewPhoto.getAttribute("href"));
  assert.equal(photoResponse.status(), 200);
  assert.match(photoResponse.headers()["cache-control"] ?? "", /no-store/);
  await submit(employee, panel(employee, "Record departure"), "Record departure", "record_gate_departure");

  await employee.goto(base + projectPath + "/visitors");
  const visitorArrival = panel(employee, "Record visitor arrival");
  await visitorArrival.getByLabel("Full name").fill("Fictional Visitor");
  await visitorArrival.getByLabel("Purpose").fill("Site meeting");
  await visitorArrival.getByRole("button", { name: "Record arrival" }).click();
  const visitorRow = employee.getByRole("row").filter({ hasText: "Fictional Visitor" });
  await expect(visitorRow).toBeVisible();
  await admin.goto(base + projectPath + "/visitors");
  await expect(admin.getByRole("row").filter({ hasText: "Fictional Visitor" })).toBeVisible();
  await visitorRow.getByRole("button", { name: "Record departure" }).click();
  await expect(visitorRow).toBeVisible();

  await changeRole("supervisor", "Supervisor");
  await employee.goto(base + "/app");
  const receiving = panel(employee, "Receipt approvals").locator("details").filter({ hasText: "LOAD-1042A" });
  await receiving.locator("summary").click();
  await expect(receiving.getByText("PO-1042", { exact: true })).toBeVisible();
  await expect(receiving.getByLabel("Delivery note or ticket number")).toHaveValue("WB-8791");
  await expect(receiving.locator('input[name="reference"]')).toHaveCount(0);
  await receiving.locator('input[name="delivered_quantity"]').fill("18");
  await receiving.locator('input[name="accepted_quantity"]').fill("18");
  await receiving.locator('input[name="rejected_quantity"]').fill("0");
  await receiving.locator('textarea[name="exception_note"]').fill("Short by 2 tonnes on delivery ticket.");
  await submit(employee, receiving, "Approve receipt", "record_receipt");
  const approvedReceipt = panel(employee, "Approved receipts").locator("details").filter({ hasText: "MOT Type 1" });
  await approvedReceipt.locator("summary").click();
  await expect(approvedReceipt).toContainText("WB-8791");
  await expect(approvedReceipt).not.toContainText("FG-GR-");
  if (capture) await employee.screenshot({ path: capture + "/mobile-receiving.png", fullPage: true });

  await changeRole("finance", "Finance");
  await employee.goto(base + "/app");
  await denied(employee, projectPath + "/visitors");
  await employee.goto(base + projectPath + "/invoices");
  const invoice = panel(employee, "Enter supplier invoice");
  await invoice.locator('select[name="receipt_id"]').selectOption({ index: 1 });
  await invoice.locator('input[name="reference"]').fill("INV-1042");
  await invoice.locator('input[name="invoice_date"]').fill(new Date().toISOString().slice(0, 10));
  await invoice.locator('input[name="quantity"]').fill("20");
  await invoice.locator('input[name="unit_price"]').fill("25.00");
  await submit(employee, invoice, "Record invoice", "record_invoice");
  await employee.goto(base + projectPath + "/reconciliation");
  const matchingInvoice = panel(employee, "MOT Type 1");
  await expect(matchingInvoice).toContainText("INV-1042");
  await expect(matchingInvoice).toContainText("PO-1042");
  await expect(matchingInvoice).toContainText("WB-8791");
  await expect(matchingInvoice).not.toContainText("FG-GR-");
  await expect(matchingInvoice).toContainText("£50.00");
  if (capture) await employee.screenshot({ path: capture + "/mobile-reconciliation.png", fullPage: true });
  console.log("PASS date-only scheduling, routing by Space, live Gate refresh, arrival, photo upload, visitor attendance, partial receipt and £50 invoice discrepancy");

  await admin.goto(base + projectPath + "/reports");
  await expect(admin.getByRole("heading", { name: "Project reports", exact: true })).toBeVisible();
  await admin.goto(base + "/app/projects/reports");
  await expect(admin.getByRole("link", { name: "Review Project " + stamp, exact: true })).toBeVisible();
  await expect(admin.getByRole("region", { name: /Invoice exception totals by/ })
    .getByRole("row", { name: new RegExp("Review Project " + stamp) })).toContainText("£50.00");
  if (capture) await admin.screenshot({ path: capture + "/company-reports.png", fullPage: true });

  await owner.goto(base + "/owner");
  if (capture) await owner.screenshot({ path: capture + "/platform-owner.png", fullPage: true });
  const platformSubscriptions = owner.getByRole("table", { name: "Recent project subscriptions" });
  await expect(platformSubscriptions.getByRole("row", { name: new RegExp("Review Project " + stamp) })).toHaveCount(0);
  await admin.goto(base + projectPath + "/manage");
  await admin.getByRole("button", { name: "Cancel at period end", exact: true }).click();
  await expect(admin).toHaveURL(/result=billing-saved#billing/);
  await expect(admin.getByRole("table", { name: "Current subscription" })).toContainText("At period end");
  await employee.goto(base + projectPath + "/invoices");
  await expect(employee.getByText("INV-1042", { exact: true })).toBeVisible();
  const csv = await employee.request.get(base + projectPath + "/invoices/export");
  assert.equal(csv.status(), 200);
  assert.match(await csv.text(), /INV-1042/);
  console.log("PASS company and project reporting, private owner excludes development billing, project cancellation scheduling and authorised CSV export");
} finally {
  await browser.close();
}
