import { expect, test } from "@playwright/test";
import { loginViaUi } from "./helpers/auth";
import { seedAdminDisputeScenario } from "./helpers/db-seed";

test.describe("Authenticated admin dispute flow", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(120000);

  test("admin resolves dispute in favor of buyer", async ({ page }) => {
    const seeded = await seedAdminDisputeScenario();

    await loginViaUi(page, seeded.admin.email, seeded.admin.password);
    await page.goto("/dashboard/admin/disputes");

    const disputeCard = page
      .locator(".glass-card")
      .filter({ hasText: seeded.dispute.escrowTitle })
      .first();
    await expect(disputeCard).toBeVisible();

    await disputeCard.getByPlaceholder("Admin notes (optional)").fill(
      "E2E automated review: refund buyer approved."
    );
    await disputeCard.getByRole("button", { name: /refund buyer/i }).click();

    await expect(disputeCard).not.toBeVisible({ timeout: 20000 });
  });
});
