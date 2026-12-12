import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const base = new URL(process.env.FLOWGRITHM_REVIEW_ORIGIN ?? "http://127.0.0.1:3043");
assert(["localhost", "127.0.0.1"].includes(base.hostname), "Use the isolated local review app.");
const browser = await chromium.launch({
  executablePath: process.env.FLOWGRITHM_TEST_CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const conversation = page.getByRole("log", { name: "Conversation" });
const latest = () => conversation.locator("article").last();
const url = (role, view) => new URL("/review?role=" + role + "&view=" + view, base).href;
const image = {
  name: "fictional-gate-photo.png", mimeType: "image/png",
  buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2XcAAAAASUVORK5CYII=", "base64"),
};

async function ask(prompt) {
  await page.getByLabel("Ask a question or start an action", { exact: true }).fill(prompt);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

try {
  await page.goto(url("gate", "ask"));
  await expect(page.getByRole("heading", { name: "Ask Flowgrithm" })).toBeVisible();
  await ask("Record this vehicle");
  await expect(latest()).toContainText("vehicle registration and material");
  await expect(latest()).toContainText("Attach a photo before confirming");
  await latest().getByRole("button", { name: "Log unexpected vehicle" }).click();
  await expect(latest().getByLabel("Vehicle registration")).toBeVisible();
  await expect(latest().getByLabel("Material", { exact: true })).toBeVisible();
  await latest().getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(latest()).toContainText("Draft cancelled");

  await ask("Log unexpected vehicle ZZ26 AAA delivering 6F5");
  await expect(latest().getByLabel("Vehicle registration")).toHaveValue("ZZ26 AAA");
  await expect(latest().getByLabel("Material", { exact: true })).toHaveValue("6F5");
  await expect(latest().getByRole("button", { name: "Confirm arrival" })).toBeDisabled();
  await latest().getByRole("region", { name: "Arrival photo evidence" }).locator("input[type=file]").last().setInputFiles(image);
  await expect(latest().getByRole("button", { name: "Confirm arrival" })).toBeEnabled();
  await latest().getByRole("button", { name: "Confirm arrival" }).click();
  await expect(latest()).toContainText("Arrival and photo evidence recorded for ZZ26 AAA");
  await expect(latest()).not.toContainText(/\bG-\d+\b/);
  await expect(latest().getByRole("link", { name: /ZZ26 AAA/ })).toHaveAttribute("href", /view=work#G-/);
  await ask("Find Gate history for ZZ26AAA today");
  await expect(latest().getByRole("table", { name: "Gate visit history" })).toContainText("ZZ26 AAA");
  await expect(latest().getByRole("link", { name: /ZZ26 AAA/ })).toHaveAttribute("href", /view=work#G-/);
  await ask("Show Gate history for vehicles departed on 13 December 2026");
  await expect(latest().getByRole("table", { name: "Gate visit history" })).toContainText("AB26 FGH");
  await expect(latest()).not.toContainText(/\bG-\d+\b/);
  await expect(latest().getByRole("heading", { name: "Review departure" })).toHaveCount(0);

  await ask("Record equipment collection EL-120 for vehicle YY26 TOP");
  await expect(latest().getByLabel("Vehicle purpose")).toHaveValue("equipment-collection");
  await expect(latest().getByLabel("Equipment identifier")).toHaveValue("EL-120");
  await latest().getByLabel("Record an evidence exception").check();
  await expect(latest().getByRole("button", { name: "Confirm evidence exception" })).toBeDisabled();
  await latest().getByLabel("Reason photo evidence is unavailable").fill("Camera unavailable");
  await latest().getByRole("button", { name: "Confirm evidence exception" }).click();
  await expect(latest()).toContainText("Arrival recorded as an evidence exception");
  await ask("Record departure for YY26 TOP");
  await expect(latest().getByRole("button", { name: "Confirm departure", exact: true })).toBeDisabled();
  await latest().getByLabel("Record an evidence exception").check();
  await latest().getByLabel("Collection evidence exception reason").fill("Identification photograph unavailable");
  await latest().getByRole("button", { name: "Confirm departure with exception" }).click();
  await expect(latest()).toContainText("Departure recorded with an evidence exception");
  await ask("Show equipment EL-120");
  await expect(latest().getByRole("table", { name: "Equipment activity" })).toContainText("Collection unverified");

  await ask("How many visitors are on site?");
  await expect(latest()).toContainText("1 visitor is checked in");
  const fictionalVisitor = "Example Visitor Jones";
  await ask("Register visitor " + fictionalVisitor);
  await expect(latest().getByLabel("Full name")).toHaveValue(fictionalVisitor);
  await latest().getByLabel("Visit purpose").fill("Fictional site meeting");
  await latest().getByRole("button", { name: "Confirm visitor arrival" }).click();
  await expect(latest()).toContainText("Visitor arrival recorded for VIS-");
  const visitorRef = (await latest().innerText()).match(/VIS-[A-F0-9]{12}/)?.[0];
  assert(visitorRef, "A confirmed visitor reference should be visible.");
  await expect(conversation).not.toContainText(fictionalVisitor);
  await ask("How many visitors are on site?");
  await expect(latest()).toContainText("2 visitors are checked in");
  const sessionData = await page.evaluate(() => Object.values(sessionStorage).join("\n"));
  assert(!sessionData.includes(fictionalVisitor), "Visitor names should stay out of session persistence.");
  await page.goto(url("gate", "overview"));
  await expect(page.getByRole("table", { name: "Visitor register" }).getByRole("row").filter({ hasText: visitorRef })).toBeVisible();
  await page.goto(url("gate", "ask"));
  await ask("Check out visitor " + visitorRef);
  await expect(latest().getByLabel("Open visitor registration")).toHaveValue(visitorRef);
  await latest().getByRole("button", { name: "Confirm visitor departure" }).click();
  await expect(latest()).toContainText("Visitor departure recorded for " + visitorRef);
  const visitTiming = await page.evaluate(reference => JSON.parse(
    sessionStorage.getItem("flowgrithm-review-visitor-timing-v1") ?? "[]"
  ).find(visit => visit.id === reference), visitorRef);
  assert(visitTiming.departedAt > visitTiming.registeredAt, "Departure must follow registration across page reloads.");
  await ask("How many visitors are on site?");
  await expect(latest()).toContainText("1 visitor is checked in");

  await ask("Show Gate history for Rochester");
  await expect(latest()).toContainText("outside the scope");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "Mobile Gate must not overflow.");
  await page.goto(url("finance", "ask"));
  await ask("Register a visitor");
  await expect(latest()).toContainText("outside your role’s scope");
  await expect(latest().getByLabel("Full name")).toHaveCount(0);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "Mobile review must not overflow.");
  console.log("PASS Gate conversational registration, photo requirements, collection exceptions, dated history, shared visitor state, no visitor names in session storage, and role isolation.");
} finally {
  await browser.close();
}
