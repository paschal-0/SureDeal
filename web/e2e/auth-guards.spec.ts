import { expect, test } from "@playwright/test";

test("dashboard route redirects unauthenticated users to session-expired", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/session-expired(?:\?|$)/);
  await expect(page.getByRole("link", { name: /sign in/i })).toBeVisible();
});

test("admin dispute queue is protected for unauthenticated users", async ({ page }) => {
  await page.goto("/dashboard/admin/disputes");
  await expect(page).toHaveURL(/\/session-expired(?:\?|$)/);
  await expect(page.getByRole("link", { name: /sign in/i })).toBeVisible();
});
