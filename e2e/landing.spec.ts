import { expect, test } from "@playwright/test";

test("landing page renders and navigates to auth pages", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: /buy & sell online/i })
  ).toBeVisible();
  await expect(page.getByText(/without the risk/i)).toBeVisible();

  await page.getByRole("link", { name: /log in/i }).first().click();
  await expect(page).toHaveURL(/\/auth\/login$/);

  await page.goto("/");
  await page.getByRole("link", { name: /get started/i }).first().click();
  await expect(page).toHaveURL(/\/auth\/register$/);
});
