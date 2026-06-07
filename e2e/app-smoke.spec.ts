import { expect, test } from "@playwright/test";

test("app critical flow: auth, intake, plan, tracking, dev sync", async ({ page }) => {
  const phone = `+88017${Date.now()}`;
  const credential = ["smoke", Date.now(), "Aa1"].join("-");
  await page.goto("http://localhost:5173/#/auth/register");
  await page.getByLabel("Phone").fill(phone);
  await page.getByLabel("Name").fill("Nusrat Akter");
  await page.getByLabel("Password").fill(credential);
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
  const admin = await createAdminUser();
  await page.goto("http://localhost:3001/");
  await expect(page.getByRole("heading", { name: "Ohonik Controller" })).toBeVisible();
  await page.getByLabel("Phone").fill(admin.phone);
  await page.getByLabel("Password").fill(admin.credential);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Controller overview" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Users" })).toBeVisible();
});

async function createAdminUser() {
  const phone = `+88019${Date.now()}`;
  const credential = ["admin", Date.now(), "Aa1"].join("-");
  const response = await fetch("http://localhost:8787/v1/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone, name: "E2E Admin", password: credential }),
  });
  if (!response.ok) throw new Error(`Admin seed registration failed: ${response.status}`);
  const body = (await response.json()) as { user: { id: string } };
  const { sql, closeDb } = await import("../server/src/db/client");
  await sql`update users set role = 'admin' where id = ${body.user.id}`;
  await closeDb();
  return { phone, credential };
}
