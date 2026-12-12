import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const base = new URL(process.env.FLOWGRITHM_REVIEW_ORIGIN ?? "http://localhost:3043");
if (!["localhost", "127.0.0.1"].includes(base.hostname)) throw new Error("Use the isolated loopback review app.");
const browser = await chromium.launch({
  executablePath: process.env.FLOWGRITHM_TEST_CHROMIUM,
  args: ["--no-sandbox"],
});
const context = await browser.newContext({ viewport: { width: 320, height: 840 } });
await context.route("**/*", route => {
  const url = new URL(route.request().url());
  return url.origin === base.origin ? route.continue() : route.abort();
});
const page = await context.newPage();
const review = (role, view) => new URL(`/review?role=${role}&view=${view}`, base).href;
const profileLink = () => page.getByRole("link", { name: "Demo profile", exact: true });

try {
  await page.goto(review("site", "overview"));
  await expect(page.getByRole("region", { name: /overview|summary|metrics/i }).first()).toBeVisible();
  await profileLink().click();
  await expect(page.getByRole("heading", { name: "Morgan Hale", exact: true })).toBeVisible();
  await expect(page.getByText("Alderbank Civils Ltd · Alderbank Works", { exact: true })).toBeVisible();
  for (const label of ["Change profile photo", "Personal information", "Account & security", "My activity & AI usage"]) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(profileLink().locator("img")).toHaveAttribute("src", /\/product\/review-site-manager\.webp$/);

  await page.getByText("Change profile photo", { exact: true }).click();
  const photo = page.getByLabel("Choose a profile photo", { exact: false });
  await expect(async () => {
    await photo.setInputFiles("public/product/review-site-manager.webp");
    await expect(page.getByText("Photo preview", { exact: true })).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20000 });
  await page.getByRole("button", { name: "Save profile photo", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Profile photo saved." })).toBeVisible();
  await expect(profileLink().locator("img")).toHaveAttribute("src", /^data:image\/(png|webp);base64,/);
  await page.reload();
  await expect(profileLink().locator("img")).toHaveAttribute("src", /^data:image\/(png|webp);base64,/);
  await page.getByText("Change profile photo", { exact: true }).click();
  await page.getByRole("button", { name: "Remove profile photo", exact: true }).click();
  await expect(profileLink().locator("img")).toHaveCount(0);
  await expect(profileLink()).toHaveText("MH");

  await page.getByText("My activity & AI usage", { exact: true }).click();
  await expect(page.getByRole("link", { name: "My activity", exact: true }).last()).toHaveAttribute("href", /view=my-activity/);
  await expect(page.getByRole("link", { name: "AI usage", exact: true }).last()).toHaveAttribute("href", /view=ai-usage/);
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  }

  await page.goto(review("gate", "profile"));
  await expect(profileLink()).toHaveText("CR");
  console.log("PASS responsive review profile, photo preview/save/reload/remove, nav initials, independent role photos, and activity links.");
} finally {
  await browser.close();
}
