import { expect, type Page } from "@playwright/test";

export async function loginViaUi(page: Page, email: string, password: string) {
  await page.goto("/auth/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/dashboard(?:\/admin(?:\/.*)?)?(?:\?|$)/);
}
