import { expect, test } from "@playwright/test";

test("app critical flow: auth, intake, plan, tracking, dev sync", async ({ page }) => {
  const phone = `+88017${Date.now()}`;
  await page.goto("http://localhost:5173/#/auth/register");
  await page.getByLabel("Phone").fill(phone);
  await page.getByLabel("Name").fill("Nusrat Akter");
  await page.getByLabel("Password").fill(`smoke-${Date.now()}-Aa1`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  await page.goto("http://localhost:5173/#/intake?step=health");
  await page.getByRole("button", { name: "hypertension severe" }).click();
  await page.getByRole("button", { name: "prawn" }).click();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("button", { name: "rice" })).toBeVisible();

  await page.goto("http://localhost:5173/#/");
  await page.getByRole("button", { name: "Diet plan" }).click();
  await expect(page.getByText("Bangladeshi balanced diet plan")).toBeVisible({ timeout: 15000 });

  await page.goto("http://localhost:5173/#/track");
  await page.getByRole("button", { name: "water" }).click();
  await expect(page.getByText("water").first()).toBeVisible();

  await page.goto("http://localhost:5173/#/__dev");
  await page.getByRole("button", { name: "Write local ping" }).click();
  await page.getByRole("button", { name: "Sync now" }).click();
  await expect(page.getByText(/Status: synced/)).toBeVisible({ timeout: 10000 });
});

test("controller renders overview", async ({ page }) => {
  await page.goto("http://localhost:3001/");
  await expect(page.getByRole("heading", { name: "Controller overview" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Users" })).toBeVisible();
});
