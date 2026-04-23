import { expect, test } from "@playwright/test";

test("login page has required controls", async ({ page }) => {
  await page.goto("/auth/login");

  await expect(page.getByRole("heading", { name: /suredeal/i })).toBeVisible();
  await expect(page.locator("#email")).toBeVisible();
  await expect(page.locator("#password")).toBeVisible();
  await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
});

test("register page has required controls", async ({ page }) => {
  await page.goto("/auth/register");

  await expect(page.getByRole("heading", { name: /create account/i })).toBeVisible();
  await expect(page.getByPlaceholder("John Doe")).toBeVisible();
  await expect(page.getByPlaceholder("name@company.com")).toBeVisible();
  await expect(page.getByPlaceholder("+1 (555) 000-0000")).toBeVisible();
  await expect(page.getByRole("button", { name: /create account/i })).toBeVisible();
});
