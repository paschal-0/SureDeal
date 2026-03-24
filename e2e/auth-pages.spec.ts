import { expect, test } from "@playwright/test";

test("login page has required controls", async ({ page }) => {
  await page.goto("/auth/login");

  await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
  await expect(page.getByPlaceholder("you@example.com")).toBeVisible();
  await expect(page.getByPlaceholder(/•|password/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
});

test("register page has required controls", async ({ page }) => {
  await page.goto("/auth/register");

  await expect(
    page.getByRole("heading", { name: /create your account/i })
  ).toBeVisible();
  await expect(page.getByPlaceholder("John Doe")).toBeVisible();
  await expect(page.getByPlaceholder("you@example.com")).toBeVisible();
  await expect(page.getByPlaceholder("08012345678")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /create account/i })
  ).toBeVisible();
});
