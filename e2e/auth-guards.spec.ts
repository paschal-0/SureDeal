import { expect, test } from "@playwright/test";

test("dashboard route redirects unauthenticated users to login", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/auth\/login(?:\?|$)/);
});

test("admin dispute queue is protected for unauthenticated users", async ({ page }) => {
  await page.goto("/dashboard/admin/disputes");
  await expect(page).toHaveURL(/\/auth\/login(?:\?|$)/);
});
