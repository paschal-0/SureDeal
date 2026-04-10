import { expect, test } from "@playwright/test";
import { loginViaUi } from "./helpers/auth";
import { seedBuyerSellerScenario } from "./helpers/db-seed";

test.describe("Authenticated buyer escrow flow", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(120000);

  test("buyer logs in and creates an escrow", async ({ page }) => {
    const seeded = await seedBuyerSellerScenario();

    const title = `E2E Escrow ${Date.now()}`;

    await loginViaUi(page, seeded.buyer.email, seeded.buyer.password);

    await page.goto("/dashboard/escrows/new");
    await page
      .getByPlaceholder("e.g. Acquisition of Premium Domain Name")
      .fill(title);
    await page.getByPlaceholder("0.00").fill("15000");
    await page.getByPlaceholder("seller@example.com").fill(seeded.seller.email);
    await page.getByRole("button", { name: /^create escrow$/i }).click();

    await expect(page).toHaveURL(/\/dashboard\/escrows\/[^/]+$/);
    await expect(page.getByRole("heading", { name: new RegExp(title, "i") })).toBeVisible();
    await expect(page.getByText(/awaiting payment/i)).toBeVisible();
  });
});
