import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const base = new URL(process.env.FLOWGRITHM_REVIEW_ORIGIN ?? "http://localhost:3043");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw new Error("Use the isolated Flowgrithm review.");
const browser = await chromium.launch({ executablePath: process.env.FLOWGRITHM_TEST_CHROMIUM, args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(45_000);
  const outside = new Set();
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.origin !== base.origin) outside.add(url.origin);
  });

  const go = (role, view) => page.goto(new URL(`/review?role=${role}&view=${view}`, base).href);
  const table = name => page.getByRole("table", { name, exact: true });
  const button = name => page.getByRole("button", { name, exact: true });
  const question = page.getByLabel("Ask a question or start an action", { exact: true });
  const receipt = table("Response charge");
  const deferred = "Which vehicles are on site?";
  async function noPageOverflow(width) {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }

  await go("gate", "ask");
  await expect(table("Company AI wallet")).toContainText("2,500 credits");
  await question.fill("Who is the president of Nigeria?");
  await button("Send").click();
  await expect(table("Conversation transcript")).toContainText("only assist with Flowgrithm operations");
  await expect(receipt).toHaveCount(0);
  await question.fill("What is expected at the gate today?");
  await button("Send").click();
  await expect(receipt).toContainText("2 credits (£0.02)");
  await expect(receipt).toContainText("2,498 credits");

  const pixels = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 16;
    const context = canvas.getContext("2d");
    context.fillStyle = "#245c96";
    context.fillRect(0, 0, 16, 16);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await button("Attach photo").click();
  await page.locator('input[type=file][multiple]').setInputFiles({ name: "fictional-gate.png", mimeType: "image/png", buffer: Buffer.from(pixels, "base64") });
  await expect(page.getByText("fictional-gate.png", { exact: true })).toBeVisible();
  await question.fill("What is expected at the gate today?");
  await button("Send").click();
  await expect(table("Request estimate")).toContainText("20 credits (£0.20)");
  await expect(receipt).toHaveCount(1);
  await button("Confirm and send").click();
  await expect(receipt.last()).toContainText("20 credits (£0.20)");
  await expect(receipt.last()).toContainText("2,478 credits");
  await noPageOverflow(390);

  await go("company", "ai-wallet");
  await expect(table("Wallet transactions")).toContainText("Casey Reed");
  await button("Simulate exhaustion").click();
  await go("gate", "ask");
  await question.fill(deferred);
  await expect(button("Send")).toBeDisabled();
  await expect(page.getByText("Awaiting administrator approval", { exact: true })).toBeVisible();
  await button("Request AI Access").click();
  await expect(page.getByText("Pending approval", { exact: true })).toBeVisible();
  await expect(button("Request AI Access")).toHaveCount(0);
  await expect(question).toHaveValue(deferred);

  await go("company", "ai-wallet");
  await expect(table("AI access requests").locator("tbody tr")).toHaveCount(1);
  await expect(table("AI access requests")).toContainText("Casey Reed");
  await button("Buy £25 AI package").click();
  await page.getByRole("checkbox", { name: "Confirm simulated funding" }).check();
  await button("Confirm").click();
  await expect(table("AI access requests")).toContainText("Restored");

  await go("gate", "ask");
  await expect(page.getByText("AI access restored", { exact: true })).toBeVisible();
  await expect(question).toHaveValue(deferred);
  await expect(button("Send")).toBeEnabled();
  await expect(receipt).toHaveCount(2);
  await expect(table("Company AI wallet")).toContainText("2,500 credits");
  await noPageOverflow(390);
  await page.setViewportSize({ width: 1440, height: 900 });
  await noPageOverflow(1440);
  assert.deepEqual([...outside], [], "The fictional wallet review must make no external requests.");
  console.log("PASS employee wallet balance, refusal, charge, photo quote, approval request, restored access, preserved draft, and responsive layouts.");
} finally {
  await browser.close();
}
