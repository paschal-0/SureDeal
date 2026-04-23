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

    const disputeRef = seeded.dispute.id.slice(0, 8);
    const disputeRow = page.locator("tbody tr").filter({ hasText: `#${disputeRef}` }).first();
    await expect(disputeRow).toBeVisible();

    await disputeRow.getByRole("button", { name: /assign to me/i }).click();
    await expect(disputeRow.getByRole("button", { name: /resolve/i })).toBeVisible();
    await disputeRow.getByRole("button", { name: /resolve/i }).click();
    await expect(page.getByRole("heading", { name: /dispute actions/i })).toBeVisible();

    await page.getByPlaceholder("Optional context for audit trail...").fill(
      "E2E automated review: refund buyer approved."
    );
    await page.getByRole("button", { name: /refund buyer/i }).click();
    await expect(page.getByRole("heading", { name: /dispute actions/i })).not.toBeVisible({
      timeout: 20000,
    });
    await page.reload();

    await expect(disputeRow).not.toBeVisible({ timeout: 20000 });
  });
});
