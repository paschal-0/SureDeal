import { expect, test } from "@playwright/test";

test("landing page renders and navigates to auth pages", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: /secure every deal with smart escrow/i })
  ).toBeVisible();
  await expect(page.getByText(/buyer funds are protected until delivery is confirmed/i)).toBeVisible();

  await page.getByRole("link", { name: /start protected deal/i }).first().click();
  await expect(page).toHaveURL(/\/auth\/register(?:\?|$)/);

  await page.goto("/");
  await page.getByRole("link", { name: /create deal/i }).first().click();
  await expect(page).toHaveURL(/\/dashboard\/escrows\/new(?:\?|$)/);
});
